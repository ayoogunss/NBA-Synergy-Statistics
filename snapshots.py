"""Archive or restore permitted pair snapshots using a dedicated local database."""
import argparse
from contextlib import closing
from datetime import date, datetime, timezone
import json
import os
import re

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from sqlalchemy import create_engine, select
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from fetch_all_teams import refresh
from fetch_lineups import parse_player_ids, validate
from schema import Lineup, Player, Team


def key(season, team, day):
    return f"pairs/v1/season={season}/team={team}/date={day}.json"


def check_roster(rows, roster):
    ids = {pid for row in rows for pid in parse_player_ids(row["GROUP_ID"])}
    if len(roster) != len(ids) or {p["id"] for p in roster} != ids:
        raise ValueError("Roster mismatch")
    for p in roster:
        if (set(p) != {"id", "full_name", "display_name"} or type(p["id"]) is not int
                or not all(isinstance(p[k], str) and p[k].strip()
                           for k in ("full_name", "display_name"))):
            raise ValueError("Invalid player")


def export_team(engine, team, season, day):
    with Session(engine) as db:
        pairs = db.scalars(select(Lineup).where(
            Lineup.team_id == team, Lineup.season == season, Lineup.group_quantity == 2
        ).order_by(Lineup.group_id)).all()
        rows = [dict(GROUP_ID=p.group_id, GROUP_NAME=p.group_name, GP=p.games_played,
                     MIN=float(p.minutes), NET_RATING=float(p.net_rating),
                     OFF_RATING=float(p.off_rating), DEF_RATING=float(p.def_rating),
                     PACE=float(p.pace)) for p in pairs]
        validate(rows)
        ids = {pid for p in pairs for pid in parse_player_ids(p.group_id)}
        roster = [dict(id=p.id, full_name=p.full_name, display_name=p.display_name)
                  for p in db.scalars(select(Player).where(Player.id.in_(ids)).order_by(Player.id))]
        check_roster(rows, roster)
        oldest = min(p.fetched_at for p in pairs).astimezone(timezone.utc)
    return json.dumps(dict(key=key(season, team, day), rows=rows, roster=roster,
                           fetched_at=oldest.isoformat()), allow_nan=False, sort_keys=True).encode()


class Archive:
    def __init__(self, client, bucket, day):
        self.client, self.bucket, self.day = client, bucket, day

    def read(self, path):
        response = self.client.get_object(Bucket=self.bucket, Key=path)
        with closing(response["Body"]) as stream:
            return stream.read()

    def upload(self, engine, team, season):
        path = key(season, team, self.day)
        body = export_team(engine, team, season, self.day)
        try:
            self.client.put_object(Bucket=self.bucket, Key=path, Body=body,
                                   ContentType="application/json", IfNoneMatch="*")
        except ClientError as exc:
            if exc.response["ResponseMetadata"]["HTTPStatusCode"] != 412:
                raise
            if self.read(path) != body:
                raise FileExistsError("Different snapshot already exists") from exc
            return "unchanged"
        return "uploaded"

    def restore(self, team, season):
        path = key(season, team, self.day)
        data = json.loads(self.read(path))
        stamp = datetime.fromisoformat(data["fetched_at"])
        if data["key"] != path or stamp.tzinfo is None:
            raise ValueError("Invalid snapshot metadata")
        check_roster(data["rows"], data["roster"])
        return data["rows"], data["roster"], stamp


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["archive", "restore"])
    parser.add_argument("--season", required=True)
    parser.add_argument("--team", type=str.upper)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--date", type=date.fromisoformat)
    parser.add_argument("--storage-authorized", action="store_true")
    args = parser.parse_args()
    season = args.season
    if not re.fullmatch(r"\d{4}-\d{2}", season) or (int(season[:4])+1)%100 != int(season[-2:]):
        parser.error("Expected a season like 2025-26")
    if args.action == "archive" and (args.date or not args.storage_authorized):
        parser.error("Archive uses today's UTC date and requires --storage-authorized")
    if args.action == "restore" and not args.date:
        parser.error("Restore requires --date")
    url = make_url(os.environ.get("SNAPSHOT_DATABASE_URL") or "postgresql://")
    if (url.host not in ("localhost", "127.0.0.1", "::1") or url.query
            or not (url.database or "").endswith(("_snapshots", "_test"))):
        parser.error("Set SNAPSHOT_DATABASE_URL to a local *_snapshots or *_test database")
    engine = create_engine(url)
    with Session(engine) as db:
        query = select(Team.id).order_by(Team.id)
        if args.team:
            query = query.where(Team.abbreviation == args.team)
        teams = db.scalars(query).all()
    if len(teams) != (1 if args.team else 30):
        parser.error("Expected one matching team or all 30 seeded teams")
    client = boto3.client("s3", config=Config(retries={"mode": "standard", "total_max_attempts": 3}))
    archive = Archive(client, args.bucket, args.date or datetime.now(timezone.utc).date())
    if args.action == "restore":
        return refresh(engine, teams, season, restore=archive.restore)
    failed = False
    for team in teams:
        try:
            print(team, archive.upload(engine, team, season))
        except Exception as exc:
            print(team, type(exc).__name__)
            failed = True
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
