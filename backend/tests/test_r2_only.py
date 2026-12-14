from app.jobs import price_history, timelines
from app.services import r2
from app.sorare import coach_sheet, game_preview, goal_share, misses, player_desk, role_points, scouting, verdict


def test_every_block_the_timelines_job_writes_to_r2_alone_survives_the_sync() -> None:
    # The last step of every job (r2.sync) deletes an R2 block Neon does not hold unless its key is listed as R2-only:
    # until 9 Dec 2026 the Team page's and Audit's why-xS-missed blocks were deleted that way after each run.
    keys = [
        timelines.INDEX_KEY,
        misses.KEY,
        f"{coach_sheet.PREFIX}GET",
        player_desk.ROLES_KEY,
        f"{player_desk.DESK_PREFIX}a",
        role_points.KEY,
        scouting.KEY,
        goal_share.KEY,  # deleted after every run from 10 Dec, when it shipped, until it was listed
        verdict.KEY,
        game_preview.KEY,
        f"{price_history.LINES}v",
        "price_watch_state",  # the clock writes it (clock/src/prices.js): what was already said, and the Telegram chat
    ]
    assert [k for k in keys if not k.startswith(r2.R2_ONLY)] == []
