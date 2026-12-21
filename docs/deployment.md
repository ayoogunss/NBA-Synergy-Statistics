# Public demo on Render

[Open the deployment blueprint](https://render.com/deploy?repo=https://github.com/ayoogunss/NBA-Synergy-Statistics/tree/deployment)

Use the **deployment** branch. The blueprint requests one free Docker web service and uses the existing Supabase database. It does not create a database, run migrations or refresh statistics. Use the [Render free service guide](https://render.com/docs/free) to check idle spin-down and monthly usage limits.

1. Connect your GitHub account in Render and select this repository. Use the link above, or choose **New → Blueprint** in the Render dashboard and select the deployment branch and root-level render.yaml.
2. Check that the web service uses **Free**. Enter DATABASE_URL directly in Render's environment settings. For this project, use a Supabase session pooler PostgreSQL URI for a role with read access to teams, players, lineups and lineup_players. Keep credentials out of Git and all VITE_ variables.
3. Deploy and open the assigned onrender.com address. Check /healthz for process health and /api/teams/coverage for database access. Load a team page, refresh /compare and verify /leaderboard. The API docs are under /api/docs.

The service builds React in a separate Node stage. FastAPI serves the built files, browser routes and the API on one origin. Only the web dependencies ship with Python. Render sets PORT and the blueprint requests TLS for PostgreSQL.

## Updating

Push changes to a feature branch and merge reviewed changes into deployment to update the hosted demo. The blueprint requests automatic deployments on commits to deployment. Other branches remain independent. Keep migration and ingestion jobs separate from web startup.

## Local verification

With a working project .env, run the following from the repository root.

```bash
docker build -t synergy-web .
docker run --rm --env-file .env -e PGSSLMODE=require -p 127.0.0.1:8080:8000 synergy-web
```

Alternatively, run the built app without Docker with the project virtual environment active.

```bash
(cd frontend && npm ci && npm run build)
PGSSLMODE=require python -m uvicorn app.production:create_app --factory --port 8080
```

Open http://localhost:8080. Vite development still uses port 5173 with /api proxied to port 8000.
