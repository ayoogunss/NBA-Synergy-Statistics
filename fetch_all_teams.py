"""Refresh NBA pairs. Each team's data and success record commit together."""
import argparse
import re
import time

from nba_api.stats.static.teams import get_teams
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from schema import Team, TeamResult, IngestionRun
from fetch_lineups import SEASON, download, validate, parse_player_ids, player_record, write_snapshot


def refresh(engine, team_ids, season=SEASON, *, fetch=download, sleep=time.sleep, allow_shrink=False, restore=None):
    if not team_ids:
        raise ValueError("No teams selected")
    with Session(engine) as db, db.begin():
        run = IngestionRun(season=season)
        db.add(run)
        db.flush()
        run_id = run.id
        db.add_all(TeamResult(run_id=run_id, team_id=t) for t in team_ids)

    failures = 0
    for index, team_id in enumerate(team_ids):
        if index and restore is None:
            sleep(5)
        received = 0
        key = (run_id, team_id)
        try:
            attempt = 1
            fetched_at = None
            if restore is not None:
                rows, roster, fetched_at = restore(team_id, season)
                received = len(rows)
            else:
                for attempt in range(1, 4):
                    try:
                        rows = fetch(team_id, season)
                        received = len(rows)
                        if not rows:
                            raise ValueError("Empty NBA response")
                        break
                    except Exception:
                        if attempt == 3:
                            raise
                        sleep(10 * attempt)
            pairs = validate(rows)
            if restore is None:
                ids = {pid for group in pairs for pid in parse_player_ids(group)}
                roster = [player_record(pid) for pid in sorted(ids)]
            with Session(engine) as db, db.begin():
                write_snapshot(db, team_id, season, pairs, roster, allow_shrink, fetched_at=fetched_at)
                result = db.get(TeamResult, key)
                result.status = "completed"
                result.attempts = attempt
                result.rows_received = received
                result.rows_written = len(pairs)
            print(f"{team_id}: {received} pairs")
        except Exception as exc:
            failures += 1
            # Avoid logging connection strings, SQL parameters or upstream payloads.
            message = type(exc).__name__
            if isinstance(exc, ValueError) and str(exc).startswith("Snapshot omits"):
                message = str(exc)
            with Session(engine) as db, db.begin():
                result = db.get(TeamResult, key)
                result.status = "failed"
                result.attempts = attempt
                result.rows_received = received
                result.error_message = message
            print(f"{team_id}: {message}")

    with Session(engine) as db, db.begin():
        run = db.get(IngestionRun, run_id)
        run.finished_at = func.now()
        run.status = "completed" if not failures else "failed" if failures == len(team_ids) else "partial"
    print(f"Run {run_id}: {len(team_ids)-failures}/{len(team_ids)} successful")
    return int(bool(failures))


def main(argv=None):
    from app.database import engine
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season")
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--team", type=str.upper)
    target.add_argument("--retry-failed", type=int, metavar="RUN_ID")
    parser.add_argument("--allow-shrink", action="store_true", help="Remove pairs absent from this snapshot")
    args = parser.parse_args(argv)
    season = args.season or SEASON
    with Session(engine) as db:
        if args.retry_failed is not None:
            run = db.get(IngestionRun, args.retry_failed)
            if not run or (args.season and run.season != args.season):
                parser.error("Unknown run or mismatched season")
            season = run.season
            ids = list(db.scalars(select(TeamResult.team_id).where(
                TeamResult.run_id == run.id, TeamResult.status != "completed")))
        else:
            teams = {t.abbreviation: t.id for t in db.scalars(select(Team))}
            if args.team is not None:
                ids = [teams[args.team]] if args.team in teams else []
            else:
                ids = sorted(t["id"] for t in get_teams())
                if not set(ids).issubset(teams.values()):
                    parser.error("Run seed_teams.py first")
    if not ids:
        parser.error("No teams selected")
    if not re.fullmatch(r"\d{4}-\d{2}", season) or (int(season[:4])+1)%100 != int(season[-2:]):
        parser.error("Expected a season like 2025-26")
    return refresh(engine, ids, season, allow_shrink=args.allow_shrink)


if __name__ == "__main__":
    raise SystemExit(main())
