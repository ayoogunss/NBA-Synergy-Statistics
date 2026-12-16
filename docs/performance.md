# Phase 5 · Supabase API latency

The goal was to reduce the time between a local HTTP request and the complete JSON response while returning the same data. Both versions used the same Supabase PostgreSQL 17 database over TLS, with 30 teams, 582 players, 5,403 pairs and 10,806 memberships for 2025–26.

| Request | Application SELECTs | Median before → after (ms) | p95 before → after (ms) |
| --- | ---: | ---: | ---: |
| Denver lineups, default filters | 3 → 1 | 232.90 → 133.04 | 290.92 → 157.81 |
| Denver graph, 200+ minutes, limit 100 | 3 → 1 | 230.17 → 181.56 | 285.14 → 244.52 |
| Nikola Jokić chemistry | 2 → 1 | 184.98 → 133.69 | 250.64 → 176.36 |
| League leaderboard, unchanged control | 1 → 1 | 134.69 → 134.57 | 198.32 → 193.98 |

[Raw paired samples](phase5-latency.csv)

## What changed

The original team route fetched the team, its ranked pairs and their players separately. A subquery now ranks and limits pairs before joining their members, so a limit of 15 still returns up to 15 complete pairs. The player route joins qualifying lineups and teams in the same query as the player lookup. Both use outer joins to distinguish an unknown ID (404) from a known ID with no matching pairs (200 with an empty list). Tests count application SELECTs, excluding connection checks and transaction management.

The early Supabase execution plans showed less than 1 ms of total PostgreSQL execution time per team or player request. The larger HTTP improvement is consistent with avoiding database round trips. The graph returned 59 pairs and the joined result repeats lineup columns for each member. Its improvement was smaller than for the 15-pair default request.

## Method and limitations

Two single-worker Uvicorn servers without reload served the previous and updated code on loopback. One HTTPX client issued sequential requests, alternating the first server each round. Each route and version had five warmups and 50 measured requests. All 220 comparisons, including warmups, matched on parsed JSON including array order. The timer covers the HTTP request through body receipt and excludes client JSON parsing. The p95 is the 48th sorted observation of 50. This is a single warm-connection run. Network conditions, concurrency, other teams, browser rendering and cold starts can change the result.

## Index experiment

On a local PostgreSQL 16 copy with the same pair count, I tested three B-tree indexes inside a rolled-back transaction. Each measurement used EXPLAIN ANALYZE with buffers, two warmups and ten measured executions. All three candidates were present together in the second pass. The following are median database execution times in milliseconds, measured separately from HTTP.

| Candidate | Query | Existing indexes | With candidates |
| --- | --- | ---: | ---: |
| lineups (team_id, season, group_quantity, minutes DESC NULLS LAST, id) | Graph | 0.304 | 0.278 |
| lineup_players (player_id, lineup_id) | Player | 0.451 | 0.076 |
| lineups (season, group_quantity, net_rating DESC NULLS LAST, id) WHERE minutes >= 500 | Leaderboard | 0.970 | 0.054 |

The largest local saving was under 1 ms. The leaderboard candidate also depends on a particular minutes threshold. Revisit these indexes as seasons accumulate or if concurrent load makes database CPU a bottleneck. No hosted schema changes or response cache were required.

## Running the checks

With the API running on port 8000 and the same DATABASE_URL configured for the plan inspection script, run these from the project root in the virtual environment.

```bash
python benchmark.py --port 8000 --output /tmp/latency.json
PGSSLMODE=require python explain_queries.py > /tmp/plans.json
```

To compare two running revisions against the same snapshot, serve the reference version on a separate port and run the following. The command fails on an HTTP error, empty fixture result or mismatch. Avoid refreshing data during a run.

```bash
python benchmark.py --baseline 8001 --port 8000 --samples 50 --output /tmp/paired.json
```
