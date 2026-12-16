"""Single-origin deployment entry point. Local Vite development uses app.main."""
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.main import app as api


def create_site(dist: Path) -> FastAPI:
    if not (dist / "index.html").is_file():
        raise RuntimeError("Build the frontend before starting the production server")
    site = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    site.mount("/api", api)
    site.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @site.get("/healthz")
    def health():
        return {"status": "ok"}

    @site.get("/favicon.svg")
    def favicon():
        return FileResponse(dist / "favicon.svg")

    @site.get("/")
    @site.get("/compare")
    @site.get("/leaderboard")
    @site.get("/teams/{team_id:int}")
    def dashboard():
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})

    return site


def create_app() -> FastAPI:
    return create_site(Path(__file__).resolve().parents[1] / "frontend" / "dist")
