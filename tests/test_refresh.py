import os
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, func, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from fetch_all_teams import refresh
from fetch_lineups import parse_player_ids, validate
from schema import Team, TeamResult, Lineup, LineupPlayer, IngestionRun

ROW = dict(GROUP_ID="-203954-201939-", GROUP_NAME="A - B", GP=5, MIN=500,
           OFF_RATING=105, DEF_RATING=105, NET_RATING=0, PACE=99)
OTHER = dict(ROW, GROUP_ID="-201939-203999-", GROUP_NAME="A - C", NET_RATING=-5)


@pytest.mark.parametrize("value", ["", "-", "-1-", "1-1", "0-5", "1-2-3", "abc-2", "1--2"])
def test_invalid_ids(value):
    with pytest.raises(ValueError):
        parse_player_ids(value)


@pytest.mark.parametrize("change", [dict(MIN=-1), dict(GP=0.5), dict(GP=-1), dict(PACE=float("inf")),
                                     dict(NET_RATING=float("nan")), dict(GROUP_NAME=" ")])
def test_invalid_stats(change):
    with pytest.raises(ValueError):
        validate([{**ROW, **change}])


def test_reversed_duplicate():
    with pytest.raises(ValueError):
        validate([ROW, dict(ROW, GROUP_ID="-201939-203954-")])


@pytest.fixture
def db(monkeypatch):
    url = os.environ["TEST_DATABASE_URL"]
    assert make_url(url).database.endswith("_test")
    monkeypatch.setenv("DATABASE_URL", url)
    from app.database import engine
    assert engine.url == make_url(url)
    with engine.connect() as connection:
        tx = connection.begin()
        connection.begin_nested()
        # Nested sessions release savepoints, outer transaction always rolls back.
        with Session(connection, join_transaction_mode="create_savepoint") as session:
            session.add_all([Team(id=i, full_name=str(i), abbreviation=str(i)) for i in (1, 2)])
            session.commit()
            yield session
        tx.rollback()


def load(db, rows, **kw):
    return refresh(db.get_bind(), [1], fetch=lambda *_: rows, sleep=lambda _: None, **kw)


def test_replay_and_update(db):
    for _ in range(3):
        assert load(db, [ROW]) == 0
    before = db.scalar(select(Lineup.id))
    assert load(db, [dict(ROW, NET_RATING=3)]) == 0
    assert db.execute(select(Lineup.id, Lineup.net_rating)).one() == (before, 3)
    assert db.scalar(select(func.count()).select_from(LineupPlayer)) == 2


def test_shrink_requires_opt_in(db):
    assert load(db, [ROW, OTHER]) == 0
    assert load(db, [ROW]) == 1
    assert len(db.scalars(select(Lineup)).all()) == 2
    assert load(db, [ROW], allow_shrink=True) == 0
    assert len(db.scalars(select(LineupPlayer)).all()) == 2


def test_db_failure_rolls_back(db):
    assert load(db, [ROW]) == 0
    def fail(conn, cursor, statement, *args):
        if statement.startswith("INSERT INTO lineup_players"):
            raise RuntimeError("simulated write failure")
    event.listen(db.get_bind(), "before_cursor_execute", fail)
    assert load(db, [dict(ROW, NET_RATING=9)]) == 1
    assert db.scalar(select(Lineup.net_rating)) == 0
    assert len(db.scalars(select(LineupPlayer)).all()) == 2


def test_partial_run(db):
    fetch = Mock(side_effect=[TimeoutError(), [], TimeoutError(), [ROW]])
    waits = []
    assert refresh(db.get_bind(), [1, 2], fetch=fetch, sleep=waits.append) == 1
    assert waits == [10, 20, 5]
    assert db.scalar(select(IngestionRun.status)) == "partial"
    assert db.execute(select(TeamResult.attempts, TeamResult.rows_written)
                      .order_by(TeamResult.team_id)).all() == [(3, 0), (1, 1)]


@pytest.fixture
def client(db):
    from app.database import get_session
    from app.main import app
    assert load(db, [ROW, OTHER]) == 0
    app.dependency_overrides[get_session] = lambda: db
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("path", ["/teams/1/lineups/", "/leaderboard/", "/players/201939/chemistry"])
def test_zero_and_sort(client, path):
    rows = client.get(path).json()["lineups"]
    assert [r["net_rating"] for r in rows] == [0, -5]
    assert client.get(path, params={"min_minutes": 501}).json()["count"] == 0


def test_ids(client):
    pair = client.get("/teams/1/lineups/?limit=1").json()["lineups"][0]
    assert [m["id"] for m in pair["members"]] == [201939, 203954]


@pytest.mark.parametrize("query", ["limit=101", "limit=0", "group_quantity=3", "sort_by=bad",
                                    "min_minutes=-1", "order=bad"])
def test_filters(client, query):
    assert client.get("/leaderboard/?" + query).status_code == 422


def test_missing_team(client):
    assert client.get("/teams/999/lineups/").status_code == 404


def test_coverage_includes_unloaded_teams(client):
    report = client.get("/teams/coverage").json()
    assert report["teams_with_pairs"] == 1
    assert report["player_count"] == 3
    assert report["pair_count"] == 2
    assert report["teams"][0]["oldest_fetch"]
    assert report["teams"][1]["pair_count"] == 0
    assert client.get("/teams/coverage?season=2024-25").json()["pair_count"] == 0


@pytest.mark.parametrize("path", [
    "/teams/1/lineups/", "/players/201939/chemistry", "/leaderboard/",
])
def test_single_select(client, db, path):
    statements = []

    def record(conn, cursor, sql, *args):
        if sql.lstrip().upper().startswith("SELECT"):
            statements.append(sql)

    conn = db.get_bind()
    event.listen(conn, "before_cursor_execute", record)
    try:
        result = client.get(path).raise_for_status().json()
    finally:
        event.remove(conn, "before_cursor_execute", record)
    assert result["count"] == 2
    assert len(statements) == 1


@pytest.mark.parametrize("path, key", [
    ("/teams/1/lineups/", "team"), ("/players/201939/chemistry", "player"),
])
def test_empty_season_preserves_parent(client, path, key):
    result = client.get(path, params={"season": "2024-25"}).raise_for_status().json()
    assert result[key]["id"] in (1, 201939)
    assert result["count"] == 0
    assert result["lineups"] == []


def test_missing_player(client):
    assert client.get("/players/999/chemistry").status_code == 404


def test_limit_applies_to_pairs_before_joining_members(client):
    response = client.get("/teams/1/lineups/?order=asc&limit=1").raise_for_status().json()
    assert response["count"] == 1
    pair, = response["lineups"]
    assert pair["net_rating"] == -5
    assert [m["id"] for m in pair["members"]] == [201939, 203999]


@pytest.mark.parametrize("metric, order, expected", [
    ("minutes", "desc", "A - C"),
    ("off_rating", "desc", "A - C"),
    ("def_rating", "asc", "A - B"),
    ("net_rating", "desc", "A - B"),
    ("net_rating", "asc", "A - C"),
])
def test_dashboard_filters(client, db, metric, order, expected):
    other = dict(OTHER, MIN=750, OFF_RATING=110, DEF_RATING=115)
    assert load(db, [ROW, other]) == 0
    params = dict(min_minutes=500, sort_by=metric, order=order, limit=1)
    data = client.get("/teams/1/lineups/", params=params).raise_for_status().json()
    assert data["count"] == 1
    assert data["lineups"][0]["group_name"] == expected
    # Filtering precedes the limit, including pairs exactly at the threshold.
    params["min_minutes"] = 750
    filtered = client.get("/teams/1/lineups/", params=params).raise_for_status().json()
    assert filtered["lineups"][0]["group_name"] == "A - C"


def test_leaderboard_ranks_across_teams_before_loading_members(client, db):
    assert refresh(db.get_bind(), [2], fetch=lambda *_: [dict(ROW, NET_RATING=10)],
                   sleep=lambda _: None) == 0
    rows = client.get("/leaderboard/?limit=2").raise_for_status().json()["lineups"]
    assert [(r["rank"], r["team_id"], r["net_rating"]) for r in rows] == [(1, 2, 10), (2, 1, 0)]
    for row in rows:
        assert [member["id"] for member in row["members"]] == [201939, 203954]
    lowest = client.get("/leaderboard/?limit=1&order=asc").raise_for_status().json()
    assert lowest["lineups"][0]["net_rating"] == -5


def test_comparison_includes_low_minutes_and_preserves_zero(client, db):
    assert load(db, [ROW, dict(OTHER, MIN=1)]) == 0
    rows = client.get("/teams/1/lineups/comparison").raise_for_status().json()
    assert [row["minutes"] for row in rows] == [500, 1]
    assert rows[0]["net_rating"] == 0
    assert rows[0]["games_played"] == 5
    assert [m["id"] for m in rows[1]["members"]] == [201939, 203999]


def test_comparison_scopes_team_and_season(client):
    assert client.get("/teams/2/lineups/comparison").json() == []
    assert client.get("/teams/1/lineups/comparison?season=2024-25").json() == []
    assert client.get("/teams/1/lineups/comparison?season=invalid").status_code == 422
    assert client.get("/teams/999/lineups/comparison").status_code == 404


def test_percentiles_use_full_league_before_team_or_limit(client, db):
    assert refresh(db.get_bind(), [2], fetch=lambda *_: [
        dict(ROW, NET_RATING=5, OFF_RATING=110, DEF_RATING=100)
    ], sleep=lambda _: None) == 0
    pairs = client.get("/teams/1/lineups/comparison").raise_for_status().json()
    zero = next(row for row in pairs if row["net_rating"] == 0)
    assert zero["percentiles"]["net_rating"] == {"value": 66.67, "sample_size": 3}
    assert zero["percentiles"]["def_rating"]["value"] == 66.67
    worst = client.get("/leaderboard/?order=asc&limit=1").raise_for_status().json()["lineups"][0]
    assert worst["percentiles"]["net_rating"] == {"value": 33.33, "sample_size": 3}
    best = client.get("/leaderboard/?sort_by=def_rating&order=asc&limit=1").json()["lineups"][0]
    assert best["team_id"] == 2
    assert best["percentiles"]["def_rating"]["value"] == 100


def test_percentile_ties_and_nulls_are_metric_specific(client, db):
    assert refresh(db.get_bind(), [2], fetch=lambda *_: [dict(ROW, NET_RATING=10)],
                   sleep=lambda _: None) == 0
    db.query(Lineup).filter(Lineup.team_id == 2).update({Lineup.off_rating: None})
    rows = client.get("/leaderboard/").raise_for_status().json()["lineups"]
    assert rows[0]["percentiles"]["off_rating"] == {"value": None, "sample_size": 2}
    assert rows[0]["percentiles"]["net_rating"]["sample_size"] == 3
    for row in rows[1:]:
        assert row["percentiles"]["off_rating"] == {"value": 100, "sample_size": 2}


def test_percentile_cutoff_preserves_raw_values_and_requires_two_pairs(client, db):
    assert load(db, [ROW, dict(OTHER, MIN=499)]) == 0
    path = "/teams/1/lineups/comparison"
    rows = client.get(path).raise_for_status().json()
    assert [r["net_rating"] for r in rows] == [0, -5]
    assert all(r["percentiles"]["net_rating"] == {"value": None, "sample_size": 1} for r in rows)
    rows = client.get(path + "?min_minutes=499").json()
    assert rows[1]["percentiles"]["net_rating"]["value"] == 50
    assert client.get(path + "?min_minutes=-1").status_code == 422


def test_percentile_excludes_below_cutoff_and_other_seasons(client, db):
    assert refresh(db.get_bind(), [2], fetch=lambda *_: [dict(ROW, MIN=499)],
                   sleep=lambda _: None) == 0
    assert load(db, [ROW], season="2024-25") == 0
    pair = client.get("/teams/2/lineups/comparison").json()[0]
    assert pair["percentiles"]["net_rating"] == {"value": None, "sample_size": 2}


def test_dashboard_counts_distinct_players_across_teams(client, db):
    assert refresh(db.get_bind(), [2], fetch=lambda *_: [ROW], sleep=lambda _: None) == 0
    report = client.get("/teams/coverage").raise_for_status().json()
    assert (report["teams_with_pairs"], report["player_count"], report["pair_count"]) == (2, 3, 3)
    assert client.get("/teams/coverage?season=2024-25").json()["player_count"] == 0
