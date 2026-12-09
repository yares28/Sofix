"""Complete, per-club foreign player indexes; a failed read preserves identity, not old forecasts."""

from __future__ import annotations

import argparse
import json
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from app.research.league_xscore_data import LEAGUES
from app.sorare import sync
from app.sorare.client import SorareClient, SorareError
from app.sorare.foreign_scores import COMPETITIONS
from app.sorare.model import SORARE_POSITION

SIZES = {"PL": 20, "BL1": 18, "FL1": 18, "CL": 36, "EL": 36, "CONF": 36}


def expired(row: dict[str, Any]) -> dict[str, Any]:
    player = dict(row.get("player") or {})
    for key in ("plan", "a0", "ahead0", "ahead1"):
        player[key] = []
    player.update(nextClassicFixtureProjectedScore=None, nextClassicFixturePlayingStatusOdds=None)
    return {**row, "projection": None, "player": player, "fresh": False}


def rows(index: dict[str, Any]) -> list[dict[str, Any]]:
    found = {}
    for club, players in index.get("clubs", {}).items():
        for row in players:
            if (row.get("player") or {}).get("position") == "Coach":
                continue
            if ((row.get("player") or {}).get("activeClub") or {}).get("slug") == club:
                found[row["slug"]] = row
    return sorted(found.values(), key=lambda p: p["slug"])


QUICK_REUSE = timedelta(hours=6)


def reusable(index: dict[str, Any] | None, fixture: str, now: datetime) -> bool:
    """A complete index of this same week read in the last six hours: a near-lock quick run keeps it instead of reading every
    squad again (plans/multi-competition-review.md C1). Start chances and plans are what matter in the last hours. A European
    index is stored compacted (no games, no odds, `compact_index`), so only a domestic league's can be kept."""
    if not index or index.get("competition") in {"CL", "EL", "CONF"}:
        return False
    if index.get("week") != fixture or index.get("complete") is not True:
        return False
    try:
        at = datetime.fromisoformat(str(index.get("at")))
    except ValueError:
        return False
    return timedelta(0) <= now - at <= QUICK_REUSE


def collect_index(
    client: Any,
    code: str,
    fixture: str,
    now: datetime,
    previous: dict[str, Any] | None = None,
    *,
    clubs: list[str] | None = None,
    squads: dict[str, list[dict[str, Any]]] | None = None,
    ahead: str | None = None,
) -> dict[str, Any]:
    if code not in COMPETITIONS:
        raise ValueError("Only the requested leagues are allowed")
    prior = (previous or {}).get("clubs") or {}
    kept = {club: [expired(row) for row in players] for club, players in prior.items()}
    errors = []
    try:
        if code in {"CL", "EL", "CONF"}:
            if clubs is None:
                raise ValueError("European index requires the full verified main-stage club list")
            source_clubs = [{"slug": slug} for slug in clubs]
        else:
            source_clubs = client.query(sync.CLUBS, {"s": LEAGUES[code]})["football"]["competition"]["teams"]["nodes"]
        slugs = {c["slug"] for c in source_clubs}
        if len(source_clubs) != SIZES[code] or len(slugs) != SIZES[code]:
            raise ValueError("Incomplete current club list")
    except (SorareError, ValueError, KeyError, TypeError) as error:
        return {
            "competition": code,
            "week": fixture,
            "at": now.isoformat(),
            "complete": False,
            "clubs": kept,
            "errors": [str(error)[:200]],
        }
    kept = {club: players for club, players in kept.items() if club in slugs}
    for club in sorted(slugs):
        try:
            players = (squads or {}).get(club)
            if players is None:
                players = sync._squad(client, club, fixture, strict=True, ahead=ahead)
                if squads is not None:
                    squads[club] = players
            if not players:
                raise ValueError("Empty squad")
            parsed = []
            for player in players:
                if player.get("position") == "Coach":
                    continue
                if player.get("position") not in SORARE_POSITION and player.get("position") != "Unknown":
                    raise ValueError(f"Unknown player position: {player.get('slug')} = {player.get('position')!r}")
                slug = player.get("slug")
                if not slug:
                    raise ValueError("Missing player identity")
                active = player.get("activeClub") or {}
                parsed.append(
                    {
                        "slug": slug,
                        "name": player.get("displayName") or slug,
                        "pos": SORARE_POSITION.get(player.get("position") or "", "UNK"),
                        "club": active.get("shortName") or active.get("name"),
                        "crest": active.get("pictureUrl"),
                        "average": player.get("average"),
                        "projection": player.get("nextClassicFixtureProjectedScore"),
                        "eur": sync._market_price(player),
                        "pic": player.get("pictureUrl") or player.get("avatarPictureUrl") or "",
                        "player": player,
                        "fresh": True,
                    }
                )
            kept[club] = parsed
        except (SorareError, ValueError, KeyError, TypeError) as error:
            errors.append(f"{club}: {str(error)[:150]}")
    return {
        "competition": code,
        "week": fixture,
        "at": now.isoformat(),
        "complete": not errors and len(kept) == SIZES[code],
        "clubs": kept,
        "errors": errors,
    }


def stored(index: dict[str, Any]) -> dict[str, Any]:
    """A domestic index as it is kept between runs: without the week after's games (half its size again, and a 1.6 MB block),
    which only the published market rows need. A quick run that reuses it gives that league's players no next-week game."""
    clubs = {
        club: [{**row, "player": {k: v for k, v in (row.get("player") or {}).items() if k != "a0"}} for row in people]
        for club, people in (index.get("clubs") or {}).items()
    }
    return {**index, "clubs": clubs}


def compact_index(index: dict[str, Any]) -> dict[str, Any]:
    """Keep failure-recovery identities, not a second raw archive of game forecasts in Neon."""
    kept = {**index, "clubs": {}}
    for club, people in index.get("clubs", {}).items():
        rows = []
        for row in people:
            old = expired(row)
            player = old["player"]
            old["player"] = {
                k: player[k]
                for k in ("slug", "displayName", "position", "activeClub", "pictureUrl", "avatarPictureUrl")
                if k in player
            }
            old["player"].update(
                plan=[],
                ahead0=[],
                ahead1=[],
                nextClassicFixtureProjectedScore=None,
                nextClassicFixturePlayingStatusOdds=None,
            )
            rows.append(old)
        kept["clubs"][club] = rows
    if len(json.dumps(kept, separators=(",", ":")).encode()) >= 1_600_000:
        raise ValueError("European identity cache exceeds its block budget")
    return kept


BLOCK_BUDGET = 1_600_000  # Next will not cache an item over 2 MB (AGENTS.md, Neon Free)
SHARDS = "0123456789abcdef"


def shard(slug: str) -> str:
    return f"{sum(ord(c) for c in slug) % 16:x}"


def blocks(
    markets: dict[str, dict[str, Any]], previous: dict[str, Any] | None = None, art: Mapping[str, str] | None = None
) -> dict[str, dict[str, Any]]:
    """Each league's player blocks and the directory; a player whose real card is known (`card_art`) is drawn as it, not as
    Sorare's photo (owner's rule, 2 Oct 2026: a LaLiga player in the Champions League showed his photo on his page)."""
    if art:
        markets = {
            code: {**m, "market": [{**p, "pic": art.get(p["slug"]) or p.get("pic") or ""} for p in m["market"]]}
            for code, m in markets.items()
        }
    out = {}
    directory = {p["slug"]: p for p in (previous or {}).get("players") or [] if p.get("league") not in markets}
    for code, market in markets.items():
        # A league too big for one cached block (the Champions League passed 1.6 MB on 21 Nov 2026) is read from its 16 shards:
        # its own key keeps the rest and names them (frontend/lib/playData.ts loadLeagueMarket, foreignPlayersData.ts).
        whole = len(json.dumps(market, separators=(",", ":")).encode()) < BLOCK_BUDGET
        out[f"players:{code}"] = market if whole else {**market, "market": [], "shards": SHARDS}
        for bucket in SHARDS:
            out[f"players:{code}:{bucket}"] = {
                **market,
                "market": [p for p in market["market"] if shard(p["slug"]) == bucket],
            }
        for player in market["market"]:
            directory[player["slug"]] = {k: player.get(k) for k in ("slug", "name", "club", "pic", "pos")} | {
                "league": code
            }
    if markets:
        out["player_index"] = {"players": sorted(directory.values(), key=lambda p: p["slug"])}
    for key, block in out.items():
        if len(json.dumps(block, separators=(",", ":")).encode()) >= BLOCK_BUDGET:
            raise ValueError(f"{key} exceeds its cache budget")
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--league", choices=LEAGUES, required=True)
    parser.add_argument("--out", type=Path, default=Path("data/raw/league-xscore-current"))
    args = parser.parse_args()
    now = datetime.now(UTC)
    with SorareClient(pause=0.75) as client:
        if not client.api_key:
            raise RuntimeError("Use the existing unattended read-only key")
        selected = sync.pick_gameweeks(sync.gameweeks(client, now=now), now)["plan"]
        index = collect_index(client, args.league, selected["slug"], now)
        index["sourceCalls"] = client.calls
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / f"{args.league}.json").write_text(json.dumps(index), encoding="utf-8")
    print(
        json.dumps(
            {
                "competition": args.league,
                "complete": index["complete"],
                "clubs": len(index["clubs"]),
                "players": len(rows(index)),
                "errors": index["errors"],
            }
        )
    )
    return 0 if index["complete"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
