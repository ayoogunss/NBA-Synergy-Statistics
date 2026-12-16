# Local setup and refresh

Use Python 3.12, PostgreSQL 16 and Node 22. Run the following from the project root with a PostgreSQL role that owns the local databases. Use an empty development database for the initial migration.

```bash
python3.12 -m venv venv
source venv/bin/activate
python -m pip install -r requirements-dev.txt
createdb synergy
createdb synergy_test
export DATABASE_URL=postgresql+psycopg2://localhost/synergy
export TEST_DATABASE_URL=postgresql+psycopg2://localhost/synergy_test
python -m alembic upgrade head
python seed_teams.py
python fetch_all_teams.py --season 2025-26
python -m uvicorn app.main:app --reload
```

To persist local settings, use the variables in `.env.example` in your own ignored `.env`. Explicit environment variables take priority. For a legacy database, verify that the four original tables and constraints match migration 0001 before running `python -m alembic stamp 0001` and then `python -m alembic upgrade head`. Stamping records a revision without creating any tables.

In a second terminal run `cd frontend && npm ci && npm run dev`. Open http://localhost:5173 in VS Code via **Simple Browser: Show**. Vite forwards /api to FastAPI on 127.0.0.1 port 8000. For production provide the same reverse proxy or set VITE_API_BASE to the API origin at build time. Interactive API documentation lives at http://127.0.0.1:8000/docs.

## Refresh and recovery

- Use `python fetch_all_teams.py --team DEN` for a single team.
- Use `python fetch_all_teams.py --retry-failed 12` to start a new run for failed or pending teams from run 12. Check that the original process has stopped first.
- Check `GET /teams/coverage` for stored pair counts and the oldest fetch timestamp per team. Coverage reports which teams have rows. It cannot detect upstream omissions on the first import.
- The importer retries download errors and empty results up to three total attempts. It validates the entire team before updating. If a previous pair is missing, investigate before using `--allow-shrink` on that team. This option deletes omitted pairs and their membership rows for that team and season.
- A team write and its success record share a transaction. An interrupted run can remain running with pending teams. A nonzero exit indicates failure. Run one refresh at a time for a given season.
- The UI defaults to regular-season 2025–26 pairs. CLI imports for other seasons are queryable through the API season parameter.

```sql
SELECT r.id, r.season, r.status, t.abbreviation, tr.status AS team_status,
       tr.attempts, tr.rows_received, tr.rows_written, tr.error_message
FROM ingestion_runs r
JOIN ingestion_team_results tr ON tr.run_id = r.id
JOIN teams t ON tr.team_id = t.id
ORDER BY r.id DESC, t.abbreviation;
```

## Checks

Use a dedicated empty database whose name ends in _test. Tests supply fixture data and roll back each case.

```bash
DATABASE_URL="$TEST_DATABASE_URL" python -m alembic upgrade head
DATABASE_URL="$TEST_DATABASE_URL" python -m alembic check
python -m pytest -q
(cd frontend && npm run lint && npm run build)
```

## Local baseline

Run `python benchmark.py` against the development API with 2025–26 loaded. One local run used PostgreSQL 16, Uvicorn with reload, HTTPX over loopback, one client, five warmups and 50 sequential measured requests per route. Times include HTTP and response transfer. The p95 uses nearest rank. These measurements do not predict hosted latency or concurrent throughput.

| Default route | Median | p95 |
| --- | ---: | ---: |
| /teams/1610612743/lineups/ | 51.88 ms | 53.44 ms |
| /players/203999/chemistry | 47.94 ms | 51.87 ms |
| /leaderboard/ | 47.95 ms | 51.85 ms |

The preview replayed NBA responses downloaded separately for all 30 teams. PostgreSQL contained 5,403 distinct team-pair combinations, all with two distinct members. Two team responses contained exactly 250 rows. Whether the source truncates low-minute pairs remains unverified.

## Restarting against an existing Supabase database

When the project root `.env` contains a working Supabase DATABASE_URL and the database has already migrated to 0002, start the API from the project root. Clear any temporary preview connection inherited by the shell before allowing python-dotenv to load the saved connection.

```bash
source venv/bin/activate
unset DATABASE_URL
PGSSLMODE=require python -m uvicorn app.main:app --reload
```

Start Vite in a separate terminal with `cd frontend && npm run dev`. Check /teams/coverage in the FastAPI docs. Restarting requires no seeding or refresh. For a hosted database, keep migration and ingestion tables private from anonymous and authenticated browser roles. The app reads data through FastAPI.
