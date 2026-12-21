"""
Endpoints for team data.
"""

import httpx
from fastapi import APIRouter, Depends, HTTPException, Path, Response
from sqlalchemy.orm import Session
from sqlalchemy import select, func

from schema import Team, Lineup, LineupPlayer
from app.database import get_session

router = APIRouter(prefix="/teams", tags=["teams"])


@router.get("/")
def list_teams(session: Session = Depends(get_session)):
    """List all 30 NBA teams."""
    teams = session.execute(select(Team).order_by(Team.full_name)).scalars().all()
    return [
        {"id": t.id, "abbreviation": t.abbreviation, "full_name": t.full_name}
        for t in teams
    ]


@router.get("/coverage")
def coverage(season: str = "2025-26", session: Session = Depends(get_session)):
    """Report stored pair coverage, including seeded teams without any data."""
    # Count a traded player once across all teams in the selected season.
    player_count = (
        select(func.count(LineupPlayer.player_id.distinct()))
        .join(Lineup, Lineup.id == LineupPlayer.lineup_id)
        .where(Lineup.season == season, Lineup.group_quantity == 2)
        .correlate(None).scalar_subquery()
    )
    rows = session.execute(
        select(Team.abbreviation, func.count(Lineup.id).label("pairs"),
               func.min(Lineup.fetched_at).label("oldest"), player_count.label("players"))
        .outerjoin(Lineup, (Team.id == Lineup.team_id) &
                   (Lineup.season == season) & (Lineup.group_quantity == 2))
        .group_by(Team.id)
        .order_by(Team.abbreviation)
    ).all()
    return {
        "season": season,
        "teams_with_pairs": sum(row.pairs > 0 for row in rows),
        "pair_count": sum(row.pairs for row in rows),
        "player_count": rows[0].players if rows else 0,
        "teams": [
            {"abbreviation": row.abbreviation, "pair_count": row.pairs, "oldest_fetch": row.oldest}
            for row in rows
        ],
    }


@router.get("/{team_id}")
def get_team(team_id: int, session: Session = Depends(get_session)):
    """Get one team by NBA team ID."""
    team = session.get(Team, team_id)
    if not team:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")
    return {
        "id": team.id,
        "abbreviation": team.abbreviation,
        "full_name": team.full_name,
    }


@router.get("/{team_id}/logo", response_class=Response, responses={200: {"content": {"image/svg+xml": {}}}})
def team_logo(team_id: int = Path(gt=0, le=2147483647)):
    """Proxy official NBA logos with browser caching and no active content."""
    try:
        logo = httpx.get(f"https://cdn.nba.com/logos/nba/{team_id}/primary/L/logo.svg", timeout=5)
        if logo.status_code == 404:
            raise HTTPException(status_code=404, detail="Logo unavailable")
        logo.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Logo service unavailable") from exc
    if logo.headers.get("content-type", "").split(";")[0] != "image/svg+xml":
        raise HTTPException(status_code=502, detail="Invalid logo")
    return Response(logo.content, media_type="image/svg+xml", headers={
        "Cache-Control": "public, max-age=43200",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        "X-Content-Type-Options": "nosniff",
    })
