"""Inclusive percentile ranks for regular-season player pairs."""
from sqlalchemy import case, func, select

from schema import Lineup
from app.responses import Percentile

METRICS = ("net_rating", "off_rating", "def_rating")


def league_distribution(season: str, min_minutes: float):
    """Rank before filtering by team, limiting rows or joining player memberships."""
    columns = [Lineup.id]
    for metric in METRICS:
        # Retain low-minute rows for the comparison picker but exclude them
        # from both counts, independently for each nullable metric.
        value = case((Lineup.minutes >= min_minutes, getattr(Lineup, metric)))
        order = value.desc() if metric == "def_rating" else value.asc()
        total = func.count(value).over()
        # RANGE includes every peer at the same rating. Never break ties by ID.
        matched = func.count(value).over(order_by=order.nulls_last(), range_=(None, 0))
        columns.extend([
            total.label(metric + "_size"),
            case((value.is_not(None), matched)).label(metric + "_matched"),
        ])
    return select(*columns).where(
        Lineup.season == season, Lineup.group_quantity == 2
    ).subquery("league")


def percentile_columns(league):
    return [column for column in league.c if column.key != "id"]


def percentiles(row) -> dict[str, Percentile]:
    result = {}
    for metric in METRICS:
        size = row[metric + "_size"]
        matched = row[metric + "_matched"]
        score = round(100 * matched / size, 2) if matched is not None and size >= 2 else None
        result[metric] = Percentile(value=score, sample_size=size)
    return result
