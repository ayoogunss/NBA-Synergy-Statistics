# NBA Synergy Statistics

Explore NBA player pairs by shared minutes and net rating. The React and TypeScript frontend displays a team network and a ranked bar chart. FastAPI serves PostgreSQL data imported from NBA Stats through nba_api.

[Local setup, migrations, refresh recovery and benchmark results](docs/refresh.md)

[Public demo deployment guide](docs/deployment.md)

## League overview

The home page spotlights the five highest net ratings among pairs with at least 500 shared minutes. Select a row to change the featured players, open the team network or compare the duo. Season totals count each player once across teams. The team explorer supports name search, exact abbreviation lookup and East/West filters. Copy its URL to share a filtered view.

Team accents are display colors. Conference groupings follow the [NBA team directory](https://www.nba.com/teams). The frontend bundles Inter and Barlow Condensed through Fontsource.

## League leaderboard

Open `/leaderboard` to rank pairs across all teams. The default view shows the 25 highest net ratings among pairs with at least 500 shared minutes. Change the order to explore the other end of the ranking. The team count covers the displayed rows only. Select a player pair or team abbreviation to visit that team’s dashboard.

## Compare duos

Open `/compare` or choose **Compare** beside a leaderboard pair. Select a team and two players on each side. Partner choices include every recorded pairing for that team in 2025–26, ordered by shared minutes. Once loaded, the URL stores both team IDs and all four player selections.

The table compares each duo’s full regular-season numbers across all opponents. A lower defensive rating is better. Games and shared minutes describe sample size. The warning below 200 shared minutes is a display heuristic and does not measure statistical significance.

## League percentiles

The leaderboard and comparison page use the same season and shared-minute cutoff, initially 500 minutes. Changing the cutoff changes the reference group. Team selection, sort order and display limits do not change it. A comparison can still show raw ratings for a pair below the cutoff.

For each rating, the API counts qualifying pairs with a recorded value. Each team-pair counts once, regardless of minutes beyond the cutoff. The inclusive percentile equals 100 times the number of qualifying pairs matched or outperformed, divided by that metric’s qualifying count. Net and offensive ratings count values at or below the duo’s value. Defensive rating counts values at or above it. A tied group receives the same percentile, including the duo itself. For example, matching or outperforming 90 of 100 pairs gives P90.

PostgreSQL computes these counts using window functions before the API narrows results to a team or applies a leaderboard limit. The API returns no percentile for missing values, ineligible pairs or fewer than two qualifying pairs. Percentiles describe observed performance and do not adjust for teammates, opponents or uncertainty.

## Reading the charts

- By default, the network shows up to 100 pairs with at least 200 shared minutes, ordered by minutes. Line thickness reflects time together. Node size sums visible pair minutes, which can overlap. Graph position comes from the layout simulation.
- The chart defaults to 15 pairs with at least 500 shared minutes. Rank by net rating, offensive rating, defensive rating or shared minutes. Defensive rating defaults to lowest first because it measures points allowed per 100 possessions.
- Adjust minimum minutes and maximum pairs independently for each view. Copy the URL to share the filters. Each reset applies only to its section. Ratings over very few minutes can be volatile.
- Select a network player to see their highest and lowest net ratings among visible pairs. Hover over a bar to see both players and the selected metric.
- Net rating describes team scoring margin per 100 possessions while both players are on the court. Teammates, opponents and rotations can all influence it. The metric alone cannot establish that the pair causes better performance.

## Engineering

The importer validates team snapshots, normalizes player IDs, records per-team outcomes and commits each successful team atomically. FastAPI exposes team, player, leaderboard and coverage routes. The GitHub Actions workflow runs migrations, PostgreSQL integration tests, frontend lint and the production build.

[Supabase query plans, latency measurements and benchmark commands](docs/performance.md)

## Optional S3 recovery

`snapshots.py` saves a team's validated pairs and roster together. Restore reuses the importer's validation, missing-pair guard and per-team transaction. It never calls NBA Stats. Live ingestion and Render need no AWS configuration.

### Recovery benchmark

In one live Amazon S3 run (2026-12-31 UTC, us-east-1), Boto3 restored **5,700 synthetic player pairs across 30 teams in 3.253 seconds** with **zero NBA API requests**. The source contained 20 synthetic players and all 190 distinct pairs per team. The 30 JSON objects totaled 942,561 bytes.

| Check | Result |
|---|---|
| S3 reads | 30 GetObject calls |
| PostgreSQL 16 | 30 teams committed, 600 players, 11,400 pair memberships |
| Data integrity | All 30 re-exported snapshots matched the originals byte for byte |
| First object | SSE-S3 confirmed, anonymous read denied (403), identical re-upload returned unchanged |

The timer covered the restore call with an existing S3 client and a separate local database seeded only with teams. It included network reads, validation, per-team commits and run tracking. Setup, upload and final comparisons were outside the timer. This is a single measurement, not a latency guarantee.

The simulated import called the lineup downloader 30 times. Restore skipped all 30 calls and player lookups. No requests were sent to NBA Stats in either phase, so the comparison measures skipped downloader calls.

### Setup and testing

For the offline test, follow [local test setup](docs/refresh.md) with a dedicated empty migrated test database, install `requirements-dev.txt` and run `python -m pytest -qs tests/test_snapshots.py::test_league_recovery`. One local Moto run took 0.997 seconds using test savepoints. This test needs no AWS account.

For live use, follow [private bucket and IAM setup](docs/s3.md). Archive authorized data from one local database and restore into a separate seeded database using the same season and UTC archive date. Use synthetic data until you confirm storage rights.
