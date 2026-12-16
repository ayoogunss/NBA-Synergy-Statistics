"""
League-wide leaderboard endpoints — best and worst lineups across all teams.
"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import select, desc, asc

from schema import Lineup, Team
from app.responses import TeamPair
from app.percentiles import league_distribution, percentile_columns, percentiles
from app.database import get_session

router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])


@router.get("/")
def leaderboard(
    season: str = Query("2025-26"),
    group_quantity: int = Query(2, ge=2, le=2),
    min_minutes: float = Query(500.0, ge=0, description="Higher defaults for league-wide ranking"),
    sort_by: str = Query("net_rating", pattern="^(net_rating|off_rating|def_rating|minutes)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
    limit: int = Query(25, ge=1, le=100),
    session: Session = Depends(get_session),
):
    """Top (or bottom) lineups league-wide, across all 30 teams."""

    sort_column = getattr(Lineup, sort_by)
    direction = desc if order == "desc" else asc

    league = league_distribution(season, min_minutes)
    query = (
        select(Lineup, Team, *percentile_columns(league))
        .join(league, league.c.id == Lineup.id)
        .options(joinedload(Lineup.members))
        .join(Team, Team.id == Lineup.team_id)
        .where(
            Lineup.season == season,
            Lineup.group_quantity == group_quantity,
            Lineup.minutes >= min_minutes,
        )
        .order_by(direction(sort_column).nulls_last(), Lineup.id)
        .limit(limit)
    )

    rows = session.execute(query).unique().all()

    return {
        "filters": {
            "season": season,
            "group_quantity": group_quantity,
            "min_minutes": min_minutes,
            "sort_by": sort_by,
            "order": order,
            "limit": limit,
        },
        "count": len(rows),
        "lineups": [
            {
                "rank": i + 1,
                "percentiles": percentiles(row._mapping),
                **TeamPair.model_validate(row.Lineup).model_dump(),
                "team_id": row.Team.id,
                "team_abbreviation": row.Team.abbreviation,
                "team_full_name": row.Team.full_name,
            }
            for i, row in enumerate(rows)
        ],
    }
