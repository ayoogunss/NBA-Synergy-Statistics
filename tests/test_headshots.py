from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def api(monkeypatch):
    import os
    monkeypatch.setenv("DATABASE_URL", os.getenv("TEST_DATABASE_URL", "postgresql://localhost/synergy_test"))
    from app.main import app
    return TestClient(app)


def test_headshot(api):
    png = b"\x89PNG\r\n\x1a\nfixture"
    with patch("app.routes_players.httpx.get", return_value=httpx.Response(
        200, content=png, request=httpx.Request("GET", "https://cdn.nba.com")
    )) as get:
        response = api.get("/players/203999/headshot")
        get.assert_called_once_with("https://cdn.nba.com/headshots/nba/latest/260x190/203999.png", timeout=5)
    assert response.content == png
    assert response.headers["content-type"] == "image/png"
    assert "max-age=43200" in response.headers["cache-control"]


@pytest.mark.parametrize("status, expected", [(200, 502), (404, 404), (503, 502)])
def test_unavailable_headshot(api, status, expected):
    with patch("app.routes_players.httpx.get", return_value=httpx.Response(
        status, text="no image", request=httpx.Request("GET", "https://cdn.nba.com")
    )):
        assert api.get("/players/1/headshot").status_code == expected


@pytest.mark.parametrize("mime, expected", [("image/svg+xml", 200), ("text/html", 502)])
def test_logo(api, mime, expected):
    with patch("app.routes_teams.httpx.get", return_value=httpx.Response(
        200, headers={"content-type": mime}, content=b"<svg/>",
        request=httpx.Request("GET", "https://cdn.nba.com")
    )):
        response = api.get("/teams/1610612743/logo")
    assert response.status_code == expected
    if expected == 200:
        assert "sandbox" in response.headers["content-security-policy"]
        assert response.headers["content-type"] == mime
