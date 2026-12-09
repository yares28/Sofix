from datetime import datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, Field, model_validator

T = TypeVar("T")

DifficultyLabel = Literal["Very favourite", "Favourite", "Even", "Underdog", "Big underdog"]
Outcome = Literal["W", "D", "L"]
Venue = Literal["H", "A"]
CellStatus = Literal["scheduled", "live", "finished", "postponed"]
LensName = Literal["overall", "attack", "defence"]
# The Points lens, one per role group (app/sorare/role_points.py GROUPS): all-around points a 90 the opponent gives away.
PointsLens = Literal["pts_st", "pts_w", "pts_am", "pts_cm", "pts_dm", "pts_wb", "pts_fb", "pts_cb", "pts_gk"]
Lens = Literal["overall", "attack", "defence", "odds", "record", "market_record", PointsLens]
Bucket = Literal[1, 2, 3, 4, 5]  # 1 = easiest; a literal so the generated TypeScript type is exact


class Prob(BaseModel):
    win: float
    draw: float
    loss: float


class ModelNote(BaseModel):
    lens: LensName | None  # None = applies to every lens
    text: str


class GridMeta(BaseModel):
    last_synced_at: datetime | None
    last_predicted_at: datetime | None
    model_notes: list[ModelNote] = []


class ApiResponse(BaseModel, Generic[T]):
    success: bool
    data: T | None = None
    error: str | None = None
    meta: GridMeta | None = None


class CellPrediction(BaseModel):
    difficulty: float
    label: DifficultyLabel
    bucket: Bucket  # from the label, so colour and label always agree
    expected_points: float
    probabilities: Prob
    clean_sheet: float | None
    xg_for: float | None
    xg_against: float | None
    both_score: float | None = None  # both teams score, from the score matrix
    xd_for: float | None = (
        None  # expected decisive actions: xG times the club's decisive actions per goal (sorare/team_decisives.py)
    )


class CellRecord(BaseModel):
    """How this club has done before at the price this fixture gives it.

    Counted from bookmaker closing odds over the last five seasons, because those are the only record of
    what a club *was* priced at. `edge` is the club's rate minus the league's at the same price, shrunk
    toward 0 by sample size - what it adds to its billing, rather than the billing itself.
    """

    band: str  # "35-50%"
    games: int
    wins: int
    rate: float  # the club's own win rate in the band
    league: float  # every club together, at the same price
    edge: float


class CellResult(BaseModel):
    goals_for: int
    goals_against: int
    outcome: Outcome


class CellReview(BaseModel):
    """How the forecast did, once the game was played.

    The forecast is the last one made before kickoff, whatever model version wrote it: the point is what the
    board said at the time. `surprise` comes from services/postmortem.py.
    """

    outcome_chance: float  # the chance the forecast gave the result that happened
    points: int  # points actually won
    expected_points: float  # what the forecast expected
    surprise: float  # 1 = an ordinary result; 0.05 = one the forecast made a one-in-twenty shot


class CellMarket(BaseModel):
    """Bookmaker consensus for this team's side of the fixture, as fair probabilities (margin removed).
    Result from win/draw/loss prices; goal markets from the goal rates that reproduce the prices."""

    win: float
    draw: float
    loss: float
    scores: float
    scores_2plus: float
    clean_sheet: float
    concedes_2plus: float
    both_score: float
    expected_points: float  # 3 × win + draw from the fair prices ("market points")
    bookmakers: int
    fetched_at: datetime


class CellOpening(BaseModel):
    """This side's chances for the game as the pre-season model had them (services/opening_projection.py)."""

    win: float
    draw: float
    loss: float
    xg_for: float
    xg_against: float


class GridCell(BaseModel):
    competition: str | None = None
    phase: Literal["league", "knockout"] | None = None
    neutral: bool | None = None
    round_name: str | None = None
    forecast_at: datetime | None = None
    fixture_id: int
    opponent_code: str
    venue: Venue
    kickoff_utc: datetime
    date_confirmed: bool
    rescheduled: bool
    status: CellStatus
    result: CellResult | None
    review: CellReview | None = None  # played games only: how that forecast did
    prediction: CellPrediction | None
    market: CellMarket | None = None
    # Banded by the win chance this board shows; and by the bookmakers' price where there is one.
    record: CellRecord | None = None
    record_price: CellRecord | None = None
    opening: CellOpening | None = None  # null when the committed projection is missing or from another season
    # Games still to come in LaLiga: the opponent's all-around points a 90 given away to each role group (sorare/role_points.py)
    points: dict[str, float] | None = None


class TeamDecisives(BaseModel):
    """A club's positive decisive actions per game by kind, from Sorare's game stats (sorare/team_decisives.py)."""

    games: int
    attack: float  # goals, assists, penalties won
    defence: float  # clearances off the line, last-man tackles
    keeper: float  # penalties saved, a keeper's clean sheet


class GridTeam(BaseModel):
    source_competition: str | None = None
    source_code: str | None = None
    sorare_slug: str | None = None
    source_id: int | None = None  # stable football-data.org club identity; code is its display abbreviation
    history_name: str | None = None  # exact CSV club key used by this league's fitted football model
    code: str
    name: str
    color: str
    crest_url: str | None  # always https://crests.football-data.org/…, or null
    cells: list[list[GridCell]]
    # Where the pre-season model had this club after each gameweek, one entry per matchday column
    # (services/opening_projection.py). Null when the committed projection is missing or from another season.
    opening: list[int] | None = None
    decisives: TeamDecisives | None = None  # null when the committed file does not know the club


class GridMatchday(BaseModel):
    number: int
    date_from: datetime
    date_to: datetime
    finished: bool


class LensScale(BaseModel):
    """Four cut points splitting a lens into buckets 1 (easiest) … 5 (hardest).

    higher_is_easier=False (overall difficulty): bucket = 1 + number of cuts the value exceeds.
    higher_is_easier=True (xG, clean sheet, market win chance): cuts are descending; bucket = 1 + number of cuts the value is below.
    """

    cuts: list[float] = Field(min_length=4, max_length=4)
    higher_is_easier: bool


class LensScales(BaseModel):
    """One scale per lens (named fields rather than a dict, so clients get a typed object)."""

    overall: LensScale
    attack: LensScale
    defence: LensScale
    odds: LensScale  # bookmakers' win chance; only games with a market are rated
    record: LensScale  # how far the club beats the price we give it; every fixture
    market_record: LensScale  # the same, banded by the bookmakers' price; priced games only
    points: dict[str, LensScale] | None = None  # the Points lens per role group (st, w, ...); LaLiga only


RunStatus = Literal["running", "succeeded", "failed", "abandoned"]
StepStatus = Literal["succeeded", "failed"]


class RefreshRunOut(BaseModel):
    id: int
    trigger: str
    status: RunStatus
    step: str | None
    started_at: datetime
    finished_at: datetime | None
    error: str | None
    steps: dict[str, StepStatus]


class RefreshStatus(BaseModel):
    run: RefreshRunOut | None
    retry_after: int  # seconds until a new refresh may start; 0 when one can start now


class FixtureGrid(BaseModel):
    missing_competitions: list[str] = Field(default_factory=list)
    competition: Literal["PD", "PL", "BL1", "FL1", "CL", "EL", "CONF", "ALL"] = "PD"
    season: str
    current_matchday: int | None
    model_version: str | None
    lens_scales: LensScales
    matchdays: list[GridMatchday]
    teams: list[GridTeam]
    # The lenses that colour something on this board: the model's three always, the others only where a game still to be
    # played has a price or a record (plans/multi-competition-review.md B4). Filled from the cells; None in older blocks.
    lenses: list[Lens] | None = None

    @model_validator(mode="after")
    def _lenses(self) -> "FixtureGrid":
        if self.lenses is None and self.teams:
            cells = [c for t in self.teams for col in t.cells for c in col if c.status != "finished"]
            found: dict[Lens, bool] = {
                "odds": any(c.market for c in cells),
                "record": any(c.record for c in cells),
                "market_record": any(c.record_price for c in cells),
            }
            groups = sorted({g for c in cells for g in c.points or {}})
            points = [f"pts_{g}" for g in ("st", "w", "am", "cm", "dm", "wb", "fb", "cb", "gk") if g in groups]
            self.lenses = ["overall", "attack", "defence", *(lens for lens, seen in found.items() if seen), *points]  # type: ignore[list-item]
        return self
