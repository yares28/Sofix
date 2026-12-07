"""The pieces a Sorare gameweek is made of: your cards, a competition's rules and rewards, a forecast per player.

Everything here is data only. `rules.py` builds competitions from Sorare's own rule payloads, `forecast.py`
fills the forecasts, `planner.py` turns the three into lineups and whole-gameweek plans.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any

POSITIONS = ("GK", "DEF", "MID", "FWD")
SORARE_POSITION = {"Goalkeeper": "GK", "Defender": "DEF", "Midfielder": "MID", "Forward": "FWD"}
# The slot names Sorare uses in `rules.appearances`, mapped to the positions each slot accepts.
SLOT_POSITIONS: dict[str, tuple[str, ...]] = {
    "goalkeeper": ("GK",),
    "defender": ("DEF",),
    "midfielder": ("MID",),
    "forward": ("FWD",),
    "extra": ("DEF", "MID", "FWD"),
    "sub_goalkeeper": ("GK",),
    "sub_extra": ("DEF", "MID", "FWD"),
}
# The essence a competition pays, by its league (the owner, 6 Oct 2026: LaLiga's competitions pay LaLiga essence, Champion Champion
# essence, All Star All Star essence). Sorare's reward rows carry only a rarity and an amount, so the competition decides it.
ESSENCE_KINDS = {"LALIGA EA SPORTS": "laliga", "Champion": "champion", "All Star": "all_star"}
ESSENCE_ORDER = ("laliga", "champion", "all_star")  # the owner's default (13 Oct 2026: LaLiga, Champion, All Star last)
CASH_IN_ESSENCE = 300.0
"""What $1 is worth in essence when a plan weighs one against the other (the owner, 20 Oct 2026: "$5 is better than 500 and than
1000 essence, but more essence like 2000 then prefer essence", so $1 sits between 200 and 400)."""
IN_SEASON = "In-season"
CLASSIC = "Classic"
ROOM = "Room"


@dataclass(frozen=True)
class Card:
    """One card you own. Sealed cards, cards for sale and cards inside an offer never get this far."""

    slug: str
    player: str
    name: str
    positions: tuple[str, ...]
    rarity: str
    in_season: bool
    level: int
    average: float  # Sorare's last-ten-played average, the number every cap and cap bonus counts
    birth_day: str | None = None
    league: str | None = None
    plays_in: frozenset[str] = (
        frozenset()
    )  # the competitions of his games in the gameweek being planned (`publish.in_week`)
    club: str | None = None
    club_name: str | None = None
    club_crest: str | None = None
    picture: str = ""
    avatar: str = ""
    l5: float | None = None  # last-five average score
    l40: float | None = None  # last-forty average score
    started5: float | None = None  # share of the last five games he played, 0–100
    started10: float | None = None
    started40: float | None = None
    stars: int | None = None  # gameplay tier as 1–5 stars (5 is Icon)

    def age_on(self, day: date) -> int | None:
        if not self.birth_day:
            return None
        born = date.fromisoformat(self.birth_day)
        return day.year - born.year - ((day.month, day.day) < (born.month, born.day))


@dataclass(frozen=True)
class GameChance:
    """His chance of starting one game and of coming on in it, and whose number the start chance is."""

    game: str  # Sorare's id for the game
    p_start: float
    p_on: float
    source: str  # "futbolfantasy", "sorare" or "sofix"
    info: dict[str, Any] = field(
        default_factory=dict
    )  # what the page shows with it: when it was read, his status, its link


@dataclass
class Forecast:
    """What a player is expected to do in one gameweek, from before its lock."""

    p_play: float  # chance he plays at least one of his games
    mu: float  # his score if he plays (the best of two games in a double gameweek)
    games: int = 1
    source: str = "form"  # "sorare" (its projection and starting odds) or "form" (his last five games)
    actual: float | None = None  # only for a gameweek that has been played: what he really scored
    sd: float | None = None  # the spread of his score: the planner's usual one, or 0 when the score is already known
    # The same forecast split by how he plays, for the overlay only: the planner never reads these.
    start: float | None = None  # his score if he starts (one game)
    bench: float | None = (
        None  # the old "benched" number: the chance he comes on if benched x what a substitute scores (an expectation)
    )
    on: float | None = (
        None  # his score if he comes on from the bench: a substitute starts at 35 like a starter, so about 40 (P7)
    )
    p_start: float | None = None  # the chance he starts
    p_on: float | None = None  # the chance he comes on as a substitute
    # Game by game, in kickoff order, once Futbol Fantasy speaks about any of his games; empty otherwise, and then the
    # chances above are the one answer for every game. `p_start` and `p_on` above are the first game's.
    per_game: tuple[GameChance, ...] = ()
    # Whose number `p_start` is ("futbolfantasy", "sorare" or "sofix"), and what each source says of his first game, for the page's
    # source mark and the overlay's list. Every source that has a number is in `by_source`; the page shows one.
    start_source: str | None = None
    by_source: dict[str, float] = field(default_factory=dict)
    # Of the games he does not start, how often he still plays: what a changed start chance is split with (the extension uses it).
    benched_on: float | None = None
    # His games of the gameweek as (Sorare's id for the game, "H" or "A"): players of one game score together (links.py). The planner reads it.
    links: tuple[tuple[str, str], ...] = ()
    # The picture of his first game, for the overlay only (`keeper.Outcome`): the chance of a decisive action, the score with and without one,
    # where he lands and what moves the number. `on_shape` is the same for a game he comes on in.
    # Expected decisive actions in his better game of the week: the chance of one if he starts and if he comes on, each by its chance.
    # None with no record at all.
    xd: float | None = None
    shape: Any = None
    on_shape: Any = None
    # Whose number `mu` stands on: "sofix" (the game model, scores.py), "sorare" (its projection) or "form" (his last five), and
    # Sorare's own number for his first game when it has one. The page says which; the Audit compares the two.
    score_source: str = "form"
    # whose number each game's is, kickoff order, when Sofix worked out at least one: "sofix", "sorare" or "form" (B5)
    game_sources: tuple[str, ...] = ()
    # each game on its own, kickoff order: what he is expected to score in it (his chance of playing it included) and if he starts
    # it. A Pro or Arcade card plays one game, so its number is that game's; the week's `mu` keeps the lift for the better of two.
    game_x: tuple[float, ...] = ()
    game_start: tuple[float, ...] = ()
    game_models: tuple[Any, ...] = ()
    previous_on: float | None = None
    # a game of his waits for a European board not checked in six hours: his number is Sorare's or his average (B7)
    waiting: bool = False
    sorare: float | None = None
    # where he plays (`roles.py`: "RB", "DM"...): Futbol Fantasy's predicted eleven for his first game, else his usual role
    role: str | None = None
    # his last ten games' minutes, for the overlay's "comes on" (forecast.bench_record); the planner never reads it
    bench_record: dict[str, Any] | None = None
    # The chance his score is each value from 0 to 100 or lower, if he plays, and that picture's own average. The plan draws from it
    # (moved by however far `mu` stands from `cdf_mu`); without it, a bell around `mu`.
    score_cdf: Any = field(default=None, compare=False, repr=False)
    cdf_mu: float = field(default=0.0, compare=False, repr=False)


@dataclass(frozen=True)
class Tier:
    """One row of a competition's reward table: the ranks it covers and what they get."""

    lo: int
    hi: int
    cash: float = 0.0
    essence: int = 0
    card: bool = False
    xp: int = 0  # XP for a card's level: shown apart, never counted as being paid (the owner, 6 Oct 2026)

    @property
    def pays(self) -> bool:
        return bool(self.cash or self.essence or self.card)

    @property
    def rewards(self) -> bool:
        """Anything at all: a paid level, or XP only."""
        return self.pays or bool(self.xp)


@dataclass
class Competition:
    """A Sorare competition of one gameweek, with the rules the planner has to obey."""

    key: str  # "LALIGA EA SPORTS | Limited", stable across gameweeks
    slug: str  # this gameweek's leaderboard
    name: str  # what the app shows: "LaLiga", "All Star · Cap 260"
    group: str  # IN_SEASON | CLASSIC | ROOM
    rarity: str
    starters: list[tuple[str, ...]]
    subs: list[tuple[str, ...]]
    board_id: str = ""  # Sorare's own id for that leaderboard ("So5Leaderboard:…"), what entering one takes
    rarities: frozenset[str] = frozenset()
    min_in_season: int = 0
    leagues: frozenset[str] | None = None
    age_max: int | None = None
    age_on: str | None = None  # the date the age is taken on ("2026-07-01")
    cap: float | None = None  # rooms: the sum of averages may not go over this
    season_bonus: float = 0.0
    level_bonus: float = 0.0
    captain_bonus: float = 0.0
    scarcity_bonus: dict[str, float] = field(default_factory=dict)
    club_bonus: tuple[int, float] | None = None  # (most cards from one club, bonus)
    average_bonus: tuple[float, float] | None = None  # (cap on the sum of averages, bonus)
    teams_cap: int = 4  # lineups you may enter
    fee: int = 0  # essence to enter (rooms)
    room_size: int = 0
    tiers: list[Tier] = field(default_factory=list)
    entries: int = 0  # lineups entered so far
    lock_type: str = ""
    reference: dict[int, float] = field(default_factory=dict)  # rank -> score that paid, from a past gameweek
    reference_rooms: list[float] = field(default_factory=list)  # scores from real rooms of 10
    reference_from: str = ""  # which gameweek those came from
    # How far the scores that pay may move from `reference`, as a share of them. 0 takes them as known; only the tracked cutoff tests use it.
    cut_spread: float = 0.0
    expected: bool = (
        False  # Sorare has not opened it: copied from a finished gameweek (`expected_from`), cannot be entered
    )
    expected_from: str = ""  # "GW15"
    # Pro (Sorare's Hot Streaks, `pro.py`): the step this lineup plays for and those after it, (level, target, cash, essence), and the
    # Rare Reward Bonus by card rarity: (in-season, in-season captain, classic, classic captain), added to the prize
    # What one essence of this competition is worth to the owner against one of a league he plays: the share of its leagues he
    # plays (planner.with_essence_weights; the owner, 28 Oct 2026: Champion is five leagues diluted, All Star every league).
    essence_weight: float = 1.0
    pro_steps: tuple[tuple[int, int, float, int], ...] = ()
    reward_boosts: dict[str, tuple[float, float, float, float]] = field(default_factory=dict)

    @property
    def is_room(self) -> bool:
        return self.group == ROOM

    @property
    def size(self) -> int:
        return len(self.starters)

    @property
    def paying_tiers(self) -> list[Tier]:
        return [t for t in self.tiers if t.pays]

    @property
    def rewarding_tiers(self) -> list[Tier]:
        """Every level that gives anything, XP included, best first."""
        return [t for t in self.tiers if t.rewards]

    @property
    def essence_kind(self) -> str:
        league = self.key.split(" | ")[0]
        return (
            ESSENCE_KINDS.get(league) or "".join(ch if ch.isalnum() else "_" for ch in league.lower()).strip("_")[:24]
        )

    def allows(self, card: Card, on_day: date | None = None) -> bool:
        if self.rarities and card.rarity not in self.rarities:
            return False
        if self.leagues is not None and card.league not in self.leagues and not (card.plays_in & self.leagues):
            return False
        if self.age_max is not None:
            day = date.fromisoformat(self.age_on) if self.age_on else (on_day or date.today())
            age = card.age_on(day)
            if age is None or age > self.age_max:
                return False
        return True

    def multiplier(self, card: Card) -> float:
        """A card's bonus in this competition, before the captain's and the lineup's."""
        return (
            1.0
            + (self.season_bonus if card.in_season else 0.0)
            + self.level_bonus * card.level
            + self.scarcity_bonus.get(card.rarity, 0.0)
        )


@dataclass
class Gameweek:
    """One Sorare gameweek."""

    slug: str
    number: int
    name: str
    start: datetime
    end: datetime
    lock: datetime
    state: str  # "opened" | "started" | "closed"
    competitions: tuple[str, ...] = ()  # the football competitions whose games count
    projections_at: datetime | None = None
