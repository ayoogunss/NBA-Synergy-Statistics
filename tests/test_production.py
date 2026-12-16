import os

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def site(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["TEST_DATABASE_URL"])
    from app.production import create_site

    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "bundle.js").write_text("/* built */")
    (tmp_path / "index.html").write_text("<html>dashboard</html>")
    (tmp_path / ".env").write_text("private")
    with TestClient(create_site(tmp_path)) as client:
        yield client


@pytest.mark.parametrize("path", ["/", "/teams/1610612743", "/leaderboard", "/compare?a=1"])
def test_browser_routes(site, path):
    assert site.get(path).text == "<html>dashboard</html>"


def test_origin_boundaries(site):
    assert site.get("/assets/bundle.js").text == "/* built */"
    assert site.get("/healthz").json() == {"status": "ok"}
    assert site.get("/api/").json()["docs"] == "/api/docs"
    assert site.get("/api/openapi.json").status_code == 200
    for path in ("/.env", "/schema.py", "/api/invalid", "/assets/missing.js"):
        assert site.get(path).status_code == 404
