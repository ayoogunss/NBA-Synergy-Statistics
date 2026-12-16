"""
Endpoints for lineup chemistry data.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, aliased, joinedload
from app.responses import ComparedPair, TeamPair
from app.percentiles import league_distribution, percentile_columns, percentiles
from sqlalchemy import select, desc, asc

from schema import Lineup, Team
from app.database import get_session

router = APIRouter(prefix="/teams/{team_id}/lineups", tags=["lineups"])


@router.get("/")
def list_team_lineups(
    team_id: int,
    season: str = Query("2025-26", description="Season in YYYY-YY format"),
    group_quantity: int = Query(2, ge=2, le=2, description="Two-player pairs"),
    min_minutes: float = Query(100.0, ge=0, description="Filter to lineups with at least this many minutes"),
    sort_by: str = Query("net_rating", pattern="^(net_rating|off_rating|def_rating|minutes)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
    limit: int = Query(15, ge=1, le=100),
    session: Session = Depends(get_session),
):
    """Lineups for one team, with filtering and sorting."""

    sort_column = getattr(Lineup, sort_by)
    direction = desc if order == "desc" else asc

    # Apply the limit to pairs before expanding each pair to two player rows.
    ranked = (
        select(Lineup)
        .where(
            Lineup.team_id == team_id,
            Lineup.season == season,
            Lineup.group_quantity == group_quantity,
            Lineup.minutes >= min_minutes,
        )
        .order_by(direction(sort_column).nulls_last(), Lineup.id)
        .limit(limit)
        .subquery()
    )
    pair = aliased(Lineup, ranked)
    query = (
        select(Team, pair)
        .outerjoin(pair, Team.id == pair.team_id)
        .options(joinedload(pair.members))
        .where(Team.id == team_id)
        .order_by(direction(getattr(pair, sort_by)).nulls_last(), pair.id)
    )
    # The outer join preserves a known team even when no pairs qualify.
    rows = session.execute(query).unique().all()
    if not rows:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")
    team = rows[0][0]
    lineups = [lineup for _, lineup in rows if lineup is not None]

    return {
        "team": {
            "id": team.id,
            "abbreviation": team.abbreviation,
            "full_name": team.full_name,
        },
        "filters": {
            "season": season,
            "group_quantity": group_quantity,
            "min_minutes": min_minutes,
            "sort_by": sort_by,
            "order": order,
            "limit": limit,
        },
        "count": len(lineups),
        "lineups": [TeamPair.model_validate(pair) for pair in lineups],
    }


@router.get("/comparison", response_model=list[ComparedPair])
def comparison_pairs(
    team_id: int,
    season: str = Query("2025-26", pattern=r"^\d{4}-\d{2}$"),
    min_minutes: float = Query(500, ge=0, description="Minutes required for league percentiles only"),
    session: Session = Depends(get_session),
):
    """All pairs for one team and season, including low-minute combinations."""
    league = league_distribution(season, min_minutes)
    query = (
        select(Team.id, Lineup, *percentile_columns(league))
        .outerjoin(Lineup, (Lineup.team_id == Team.id) &
                   (Lineup.group_quantity == 2) & (Lineup.season == season))
        .outerjoin(league, league.c.id == Lineup.id)
        .options(joinedload(Lineup.members))
        .where(Team.id == team_id)
        .order_by(Lineup.minutes.desc().nulls_last(), Lineup.id)
    )
    rows = session.execute(query).unique().all()
    if not rows:
        raise HTTPException(status_code=404, detail=f"Team {team_id} not found")
    return [
        ComparedPair(**TeamPair.model_validate(row.Lineup).model_dump(),
                     percentiles=percentiles(row._mapping))
        for row in rows if row.Lineup is not None and len(row.Lineup.members) == 2
    ]
