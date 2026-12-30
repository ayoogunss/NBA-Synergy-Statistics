from itertools import combinations
import json
from time import perf_counter
from unittest.mock import Mock

import boto3
from moto import mock_aws
import pytest
from sqlalchemy import delete, select, func

from fetch_all_teams import refresh
from fetch_lineups import SEASON
from schema import Lineup, LineupPlayer, Player, Team, TeamResult
from snapshots import Archive, key
from test_refresh import db, load, ROW, OTHER


@pytest.fixture
def archive():
    with mock_aws():
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket="synthetic-pairs")
        yield Archive(client, "synthetic-pairs", "2026-06-01")


def test_conditional_upload(db, archive):
    engine = db.get_bind()
    assert load(db, [ROW]) == 0
    assert archive.upload(engine, 1, SEASON) == "uploaded"
    assert archive.upload(engine, 1, SEASON) == "unchanged"
    assert load(db, [OTHER]) == 1
    assert load(db, [ROW, OTHER]) == 0
    with pytest.raises(FileExistsError):
        archive.upload(engine, 1, SEASON)
    assert refresh(engine, [1], restore=archive.restore) == 1
    assert db.query(Lineup).count() == 2


@pytest.mark.parametrize("problem", ["missing", "invalid", "wrong_team", "stats", "roster", "timeout"])
def test_failed_restore_preserves_data(db, archive, problem):
    engine = db.get_bind()
    assert load(db, [ROW]) == 0
    path = key(SEASON, 1, archive.day)
    if problem == "timeout":
        archive.client.get_object = Mock(side_effect=TimeoutError())
    elif problem != "missing":
        archive.upload(engine, 1, SEASON)
        data = json.loads(archive.read(path))
        if problem == "wrong_team":
            data["key"] = key(SEASON, 2, archive.day)
        if problem == "stats":
            data["rows"][0]["MIN"] = -1
        if problem == "roster":
            data["roster"].pop()
        archive.client.put_object(Bucket=archive.bucket, Key=path,
                                  Body=b"{" if problem == "invalid" else json.dumps(data).encode())
    assert load(db, [dict(ROW, GP=7)]) == 0
    assert refresh(engine, [1], restore=archive.restore) == 1
    assert db.scalar(select(Lineup.games_played)) == 7
    assert db.scalar(select(TeamResult.status).order_by(TeamResult.run_id.desc())) == "failed"


def test_league_recovery(db, archive, monkeypatch):
    engine = db.get_bind()
    teams = list(range(1, 31))
    db.add_all(Team(id=i, full_name=str(i), abbreviation=str(i)) for i in teams[2:])
    db.commit()
    fetch = Mock(side_effect=lambda t, _: [
        dict(ROW, GROUP_ID=f"-{a}-{b}-", GROUP_NAME=f"Pair {a} {b}")
        for a, b in combinations(range(t*100, t*100+20), 2)])
    player = Mock(side_effect=lambda i: dict(id=i, full_name=f"Player {i}", display_name=str(i)))
    monkeypatch.setattr("fetch_all_teams.player_record", player)
    assert refresh(engine, teams, fetch=fetch, sleep=lambda _: None) == 0
    assert fetch.call_count == 30
    for team in teams:
        archive.upload(engine, team, SEASON)
    oldest = db.scalar(select(func.min(Lineup.fetched_at)))
    db.execute(delete(Lineup))
    db.execute(delete(Player))
    db.commit()
    fetch.reset_mock()
    player.reset_mock()
    sleep = Mock()
    start = perf_counter()
    assert refresh(engine, teams, fetch=fetch, sleep=sleep, restore=archive.restore) == 0
    elapsed = perf_counter() - start
    fetch.assert_not_called()
    player.assert_not_called()
    sleep.assert_not_called()
    assert db.query(Lineup).count() == 5700
    assert db.query(Player).count() == 600
    assert db.query(LineupPlayer).count() == 11400
    assert db.scalar(select(func.min(Lineup.fetched_at))) == oldest
    print(f"Local Moto recovery of 5,700 synthetic pairs in {elapsed:.3f}s")
