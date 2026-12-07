"""Futbol Fantasy's chance for each of the owner's players in each of his games (plans/futbolfantasy.md, S3).

Joins three things: the owner's cards and their games (Sorare's side), the matches Futbol Fantasy's pages were last read
for (`ff_feed`), and the linking between the two (`ff_link`). A game gets a number when all of these hold, and never a
guess when one does not:

- the player is linked to a person of a squad (`ff_link`);
- one of the matches read is that game: the same two clubs on the same day;
- that match was read under a day ago and has not kicked off (a game that has started is no longer guessed);
- the club's side of the page has a lineup (an empty one is a team whose next game the site has not published yet);
- he is in that lineup or its alternatives with a percentage, or the page says he will not play at all.

Anything else gives no entry for that game, and the forecast falls back to Sorare's number and then to the app's own.
"""

from __future__ import annotations

import dataclasses
from collections.abc import Iterable, Mapping
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from app.services import team_registry
from app.sorare import ff_link, roles
from app.sorare.ff_feed import Feed, Stored
from app.sorare.forecast import GameStart
from app.sorare.start_fixes import StartFixes
from app.sources.futbolfantasy_matches import AVAILABLE, DOUBT, OUT

if TYPE_CHECKING:
    from app.sorare.projection import Round

_LESION = {OUT: "out", DOUBT: "doubt", AVAILABLE: "available"}
_NOT_PLAYING = ("out", "suspended")
SAME_KICKOFF = timedelta(hours=3)  # two sites' times for one game, when only one of its clubs can be told


def _dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def status(person: ff_link.Person) -> dict[str, Any] | None:
    """What the page says about him apart from his chance: out, doubtful, suspended, why and since when, called up, cards."""
    player, absence = person.player, person.absence
    kind: str | None = None
    if (player and player.suspended) or (absence and absence.kind == "suspended"):
        kind = "suspended"
    elif absence:
        kind = absence.kind
    elif player:
        kind = _LESION.get(player.lesion)
    out: dict[str, Any] = {}
    if kind:
        out["kind"] = kind
    if absence:
        for key, value in (("cause", absence.cause), ("since", absence.since), ("note", absence.note)):
            if value:
                out[key] = value
    if player and player.international:
        out["international"] = True
        if player.nationality:  # the country he is called up by: the two letters his card's corner shows
            out["nat"] = player.nationality
    if player and player.yellows:
        out["yellows"] = player.yellows
    return out or None


def corrected(told: GameStart, fixes: StartFixes | None) -> GameStart:
    """The chance the record says it should be (start_fixes.py), the site's own kept in `said`. Out is out: never moved."""
    if fixes is None or told.out:
        return told
    return dataclasses.replace(
        told,
        p_start=fixes.apply("futbolfantasy", told.p_start),
        said=told.p_start,
        info={**told.info, "ffSaid": told.p_start},
    )


def _role(side: Any, person: ff_link.Person) -> str | None:
    """Where the predicted eleven puts him ("RB"; roles.py), or None when he is not in it."""
    from app.sorare.ff_lineups import pitch  # ff_lineups reads this module

    if not person.ff_id:
        return None
    return roles.predicted(pitch(side.xi)[0]).get(person.ff_id)


class Lineups:
    """What Futbol Fantasy says about each of the owner's players, game by game, at `now`."""

    def __init__(
        self,
        feed: Feed,
        cards: Iterable[dict[str, Any]],
        now: datetime,
        kept: Mapping[str, Mapping[str, Any]] | None = None,
        overrides: Mapping[str, str] | None = None,
        fixes: StartFixes | None = None,
    ) -> None:
        self.now = now
        self.fixes = fixes
        self.usable: list[Stored] = feed.usable(now)
        wanted = {w.slug: w for row in cards if (w := ff_link.wanted(row))}
        self.wanted = wanted  # the owner's players as the linking knows them: the page names the ones it could not link
        # Who is who does not depend on how fresh a reading is, so every match held is used to find it.
        self.links = ff_link.link_cards(
            wanted.values(),
            [item.match for item in feed.matches.values()],
            now.date(),
            kept,
            ff_link.OVERRIDES if overrides is None else overrides,
        )
        self._stored = {item.match.match_id: item for item in self.usable}
        self._all = list(feed.matches.values())

    def starts(self, player: str, games: list[dict[str, Any]]) -> list[GameStart]:
        """Futbol Fantasy's number for each of these games of his (Sorare's game dicts) that it has one for."""
        link = self.links.links.get(player)
        if link is None:
            return []
        out: list[GameStart] = []
        for game in games:
            kickoff = _dt(game["kickoff"])
            if kickoff <= self.now:
                continue
            found = ff_link.match_of_game(game.get("team") or "", game.get("opponent") or "", kickoff, self._matches())
            if found is None:
                continue
            match, side = found
            person = ff_link.find_person(side, link) if side.xi else None
            if person is None:
                continue
            role = _role(side, person)
            told = self._told(game["id"], person, self._stored[match.match_id], side.club_id, role)
            if told is not None:
                out.append(corrected(told, self.fixes))
        return out

    def joins(self, player: str, games: list[dict[str, Any]]) -> list[tuple[str, int, str]]:
        """Which Futbol Fantasy match and person each of these games of his is: (Sorare game id, match id, his id on the site).

        Only who is who: any match held counts, played or not, with a percentage or without (a Champions League page gives an
        eleven and none), so the Lineups page can show another source's number beside the same man (13 Oct 2026)."""
        link = self.links.links.get(player)
        if link is None:
            return []
        held = [item.match for item in self._all]
        out: list[tuple[str, int, str]] = []
        for game in games:
            team, kickoff = game.get("team") or "", _dt(game["kickoff"])
            found = ff_link.match_of_game(team, game.get("opponent") or "", kickoff, held)
            if found is None:
                # A foreign opponent is named differently on the two sites ("Man United", "Manchester United") and the registry
                # holds LaLiga's clubs only: his own club's one match at that hour is the game.
                own = [
                    (match, side)
                    for match in held
                    if match.kickoff is not None and abs(match.kickoff - kickoff) <= SAME_KICKOFF
                    for side in (match.home, match.away)
                    if ff_link.same_club([team], side)
                ]
                if len(own) != 1:
                    continue
                found = own[0]
            person = ff_link.find_person(found[1], link)
            if person is not None and person.ff_id:
                out.append((game["id"], found[0].match_id, person.ff_id))
        return out

    def covers(self, round_: Round) -> bool:
        """Whether the site holds a match of this LaLiga round: it has each club's next game, so one round at a time.

        Any match held counts, a stale reading too: the early plan of that round is made again either way, with the site's
        numbers while they can be used and without them once they cannot.
        """
        held = [item.match for item in self._all]
        return any(
            ff_link.match_of_game(match.home.name, match.away.name, match.kickoff, held) is not None
            for match in round_.matches
        )

    def _matches(self) -> list[Any]:
        return [item.match for item in self.usable]

    @staticmethod
    def _told(
        game: str, person: ff_link.Person, item: Stored, club_id: str | None, role: str | None = None
    ) -> GameStart | None:
        said = status(person)
        out = bool(said and said.get("kind") in _NOT_PLAYING)
        chance = person.player.chance if person.player else None
        if chance is None and not out:
            return None
        info: dict[str, Any] = {
            "startAt": item.read_at.isoformat(),
            "ffMatch": {"id": item.match.match_id, "url": item.match.url},
        }
        if person.ff_id:
            info["ffPlayer"] = person.ff_id
        if role:
            info["ffRole"] = role
        if said:
            info["ffStatus"] = said
        changed = item.changed.get(club_id or "")
        if changed:
            info["ffChanged"] = changed.isoformat()
        return GameStart(game=game, p_start=0.0 if out else float(chance or 0.0), out=out, info=info)

    def missing(self, games: Iterable[dict[str, Any]]) -> list[str]:
        """The upcoming games of a LaLiga club for which no match was read at all, as "Team - Opponent 10 Oct".

        That is a game the site has not published yet (a European matchday, a team that has not played its last game), or one
        whose clubs or day the two sites do not agree on: either way the players in it fall back, and the run says so.
        """
        held = [item.match for item in self._all]
        found: set[str] = set()
        for game in games:
            kickoff = _dt(game["kickoff"])
            team, opponent = game.get("team") or "", game.get("opponent") or ""
            clubs = (team_registry.by_odds_name(team), team_registry.by_odds_name(opponent))
            if kickoff <= self.now or not any(club and club.ff_id for club in clubs):
                continue
            if ff_link.match_of_game(team, opponent, kickoff, held) is None:
                found.add(f"{team} - {opponent} {kickoff:%d %b}")
        return sorted(found)

    def report(self, players: Iterable[str]) -> dict[str, Any]:
        """For the run's summary and /control: how many players are linked, and who could not be and why."""
        wanted = list(players)
        return {
            "linked": sum(1 for slug in wanted if slug in self.links.links),
            "unlinked": {
                slug: {"why": miss.reason, "could": list(miss.candidates)}
                for slug, miss in sorted(self.links.misses.items())
                if slug in wanted
            },
        }
