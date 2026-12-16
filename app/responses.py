from datetime import datetime
from pydantic import BaseModel, ConfigDict


class PlayerInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    full_name: str
    display_name: str


class PairStats(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    group_name: str
    minutes: float | None
    net_rating: float | None
    off_rating: float | None
    def_rating: float | None
    fetched_at: datetime | None


class TeamPair(PairStats):
    games_played: int | None
    pace: float | None
    members: list[PlayerInfo]


class Percentile(BaseModel):
    value: float | None
    sample_size: int


class ComparedPair(TeamPair):
    percentiles: dict[str, Percentile]
