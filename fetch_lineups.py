"""Download, validate and atomically reconcile one regular-season team snapshot."""
import math
import re
from functools import lru_cache

from nba_api.stats.endpoints import teamdashlineups, commonplayerinfo
from nba_api.stats.static import players
from sqlalchemy import delete, select, func
from sqlalchemy.dialects.postgresql import insert

from schema import Team, Lineup, LineupPlayer, Player

SEASON = "2025-26"
GROUP_QUANTITY = 2


def download(team_id, season):
    response = teamdashlineups.TeamDashLineups(
        team_id=team_id, season=season, season_type_all_star="Regular Season",
        group_quantity=2, measure_type_detailed_defense="Advanced",
        per_mode_detailed="Per100Possessions", timeout=90,
    )
    return response.get_data_frames()[1].to_dict("records")


def parse_player_ids(group_id):
    if not re.fullmatch(r"-?[1-9]\d*-[1-9]\d*-?", group_id):
        raise ValueError("Expected two positive NBA IDs")
    ids = sorted(map(int, group_id.strip("-").split("-")))
    if ids[0] == ids[1]:
        raise ValueError("Repeated player")
    return ids


def validate(rows):
    pairs = {}
    for row in rows:
        a, b = parse_player_ids(row["GROUP_ID"])
        key = f"-{a}-{b}-"
        name = row["GROUP_NAME"]
        if key in pairs or not isinstance(name, str) or not name.strip():
            raise ValueError("Duplicate pair or missing name")
        stats = {k.lower(): float(row[k]) for k in
                 ("MIN", "GP", "NET_RATING", "OFF_RATING", "DEF_RATING", "PACE")}
        if not all(map(math.isfinite, stats.values())):
            raise ValueError("Non-finite statistic")
        if stats["min"] < 0 or stats["gp"] < 0 or not stats["gp"].is_integer():
            raise ValueError("Invalid minutes or games")
        stats["minutes"] = stats.pop("min")
        stats["games_played"] = int(stats.pop("gp"))
        pairs[key] = dict(group_id=key, group_name=name, **stats)
    if not pairs:
        raise ValueError("Empty snapshot")
    return pairs


@lru_cache(maxsize=4096)
def player_record(pid):
    info = players.find_player_by_id(pid)
    if info:
        name = info["full_name"]
    else:
        row = commonplayerinfo.CommonPlayerInfo(player_id=pid, timeout=30).get_data_frames()[0].iloc[0]
        name = f"{row['FIRST_NAME']} {row['LAST_NAME']}"
    first, _, rest = name.partition(" ")
    return dict(id=pid, full_name=name, display_name=f"{first[0]}. {rest}" if rest else first)


def write_snapshot(session, team_id, season, pairs, roster, allow_shrink=False, *, fetched_at=None):
    session.execute(select(Team.id).where(Team.id == team_id).with_for_update()).scalar_one()
    scope = (Lineup.team_id == team_id, Lineup.season == season, Lineup.group_quantity == 2)
    previous = set(session.scalars(select(Lineup.group_id).where(*scope)))
    existing = {tuple(parse_player_ids(key)) for key in previous}
    current = {tuple(parse_player_ids(key)) for key in pairs}
    if existing - current and not allow_shrink:
        raise ValueError("Snapshot omits existing pairs. Review before using --allow-shrink")
    session.execute(insert(Player).values(roster).on_conflict_do_nothing())
    stale = previous - pairs.keys()
    if stale:
        session.execute(delete(Lineup).where(*scope, Lineup.group_id.in_(stale)))
    timestamp = {} if fetched_at is None else {"fetched_at": fetched_at}
    stmt = insert(Lineup).values([
        dict(team_id=team_id, season=season, group_quantity=2, **timestamp, **pair)
        for pair in pairs.values()
    ])
    updates = {k: stmt.excluded[k] for k in next(iter(pairs.values())) if k != "group_id"}
    updates["fetched_at"] = stmt.excluded.fetched_at
    saved = session.execute(stmt.on_conflict_do_update(
        constraint="uq_lineup", set_=updates
    ).returning(Lineup.id, Lineup.group_id)).all()
    session.execute(delete(LineupPlayer).where(LineupPlayer.lineup_id.in_([i for i, _ in saved])))
    session.execute(insert(LineupPlayer), [
        dict(lineup_id=i, player_id=pid) for i, key in saved for pid in parse_player_ids(key)
    ])


if __name__ == "__main__":
    from fetch_all_teams import main
    raise SystemExit(main(["--team", "DEN"]))
