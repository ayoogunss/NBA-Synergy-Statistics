"""
Endpoints for player chemistry data.
"""

import httpx
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy.orm import Session
from sqlalchemy import select, desc, and_

from schema import Player, Lineup, LineupPlayer, Team
from app.responses import PairStats
from app.database import get_session

router = APIRouter(prefix="/players", tags=["players"])


@router.get("/{player_id}")
def get_player(player_id: int, session: Session = Depends(get_session)):
    """Get one player's basic info."""
    player = session.get(Player, player_id)
    if not player:
        raise HTTPException(status_code=404, detail=f"Player {player_id} not found")
    return {
        "id": player.id,
        "full_name": player.full_name,
        "display_name": player.display_name,
    }


@router.get("/{player_id}/chemistry")
def player_chemistry(
    player_id: int,
    season: str = Query("2025-26"),
    group_quantity: int = Query(2, ge=2, le=2),
    min_minutes: float = Query(100.0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    session: Session = Depends(get_session),
):
    """All lineups a player appears in, sorted by net rating descending."""

    # Restrict the join itself so players with no qualifying pairs still return 200.
    qualifying = (
        LineupPlayer.__table__
        .join(Lineup, Lineup.id == LineupPlayer.lineup_id)
        .join(Team, Team.id == Lineup.team_id)
    )
    query = (
        select(Player, Lineup, Team)
        .select_from(Player)
        .outerjoin(qualifying, and_(
            LineupPlayer.player_id == Player.id,
            Lineup.season == season,
            Lineup.group_quantity == group_quantity,
            Lineup.minutes >= min_minutes,
        ))
        .where(Player.id == player_id)
        .order_by(desc(Lineup.net_rating).nulls_last(), Lineup.id)
        .limit(limit)
    )
    results = session.execute(query).all()
    if not results:
        raise HTTPException(status_code=404, detail=f"Player {player_id} not found")
    player = results[0][0]
    rows = [(lineup, team) for _, lineup, team in results if lineup is not None]

    return {
        "player": {
            "id": player.id,
            "full_name": player.full_name,
            "display_name": player.display_name,
        },
        "filters": {
            "season": season,
            "group_quantity": group_quantity,
            "min_minutes": min_minutes,
            "limit": limit,
        },
        "count": len(rows),
        "lineups": [
            {
                **PairStats.model_validate(lineup).model_dump(),
                "team_abbreviation": team.abbreviation,
                "team_full_name": team.full_name,
            }
            for lineup, team in rows
        ],
    }

@router.get("/{player_id}/headshot", response_class=Response, responses={200: {"content": {"image/png": {}}}})
def player_headshot(player_id: int = Path(gt=0, le=2147483647)):
    """Fetch a small portrait from the fixed NBA image endpoint on demand."""
    url = f"https://cdn.nba.com/headshots/nba/latest/260x190/{player_id}.png"
    try:
        photo = httpx.get(url, timeout=5)
        if photo.status_code == 404:
            raise HTTPException(status_code=404, detail="Headshot unavailable")
        photo.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Headshot service unavailable") from exc
    if not photo.content.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=502, detail="Invalid headshot")
    return Response(photo.content, media_type="image/png", headers={"Cache-Control": "public, max-age=43200"})
