import httpx

from app.jobs.neon_switch import LIMIT_BYTES, endpoint_id, move_to, pick, sent_bytes, table_order, to_merge

GB = 1024**3


def test_endpoint_id_drops_pooler_and_login() -> None:
    url = "postgresql+psycopg://fdr_app:pw@ep-cold-cloud-b9akf8sh-pooler.c-7.eu-central-1.aws.neon.tech/neondb?sslmode=require"
    assert endpoint_id(url) == "ep-cold-cloud-b9akf8sh"


def test_live_project_is_the_one_written_last_among_those_answering() -> None:
    assert pick([100.0, 200.0]) == 1
    assert pick([300.0, 200.0]) == 0
    assert pick([None, 50.0]) == 1  # Sofix out of quota: FDR answers
    assert pick([None, None]) is None


def test_moves_at_the_limit_to_the_answering_project_that_sent_least() -> None:
    up = [1.0, 1.0, 1.0]
    assert move_to(0, [int(3.9 * GB), GB, GB], up) is None  # under the limit: stay
    assert move_to(0, [int(4.2 * GB), int(3 * GB), int(0.5 * GB)], up) == 2
    assert move_to(0, [int(4.2 * GB), int(3 * GB), int(0.5 * GB)], [1.0, 1.0, None]) == 1  # least-used one is down
    assert move_to(1, [int(5.2 * GB), int(4.5 * GB), None], up) is None  # nowhere with room, or usage unknown
    assert LIMIT_BYTES < 5 * GB


def test_tables_load_parents_first() -> None:
    refs = [("teams", "stadiums"), ("fixtures", "teams"), ("fixtures", "competitions"), ("predictions", "fixtures")]
    order = table_order(["predictions", "fixtures", "teams", "stadiums", "competitions", "read_models"], refs)
    for child, parent in refs:
        assert order.index(parent) < order.index(child)
    assert sorted(order) == sorted(["predictions", "fixtures", "teams", "stadiums", "competitions", "read_models"])


def fake_neon(personal: bool) -> httpx.MockTransport:
    """Neon's API as seen with a personal key (must name the organization) or an organization key."""

    def answer(request: httpx.Request) -> httpx.Response:
        path, org = request.url.path.removeprefix("/api/v2"), request.url.params.get("org_id")
        if path == "/users/me/organizations":
            return httpx.Response(200, json={"organizations": [{"id": "org-1"}]}) if personal else httpx.Response(403)
        if path == "/projects":
            if personal and org != "org-1":
                return httpx.Response(400, json={"message": "org_id is required"})
            return httpx.Response(200, json={"projects": [{"id": "p-b", "name": "Sofix B"}]})
        if path == "/projects/p-b/endpoints":
            return httpx.Response(200, json={"endpoints": [{"id": "ep-morning-paper-baxx0rh5"}]})
        if path == "/projects/p-b":
            return httpx.Response(200, json={"project": {"data_transfer_bytes": 3 * GB}})
        return httpx.Response(404)

    return httpx.MockTransport(answer)


def test_usage_is_read_with_a_personal_or_an_organization_key() -> None:
    urls = [
        "postgresql://u:p@ep-dead-1-pooler.c-7.x.neon.tech/db",
        "postgresql://u:p@ep-morning-paper-baxx0rh5-pooler.c-8.x.neon.tech/db",
    ]
    for personal in (True, False):
        assert sent_bytes(urls, "key", transport=fake_neon(personal)) == ([None, 3 * GB], None)


def test_merges_only_projects_written_since_their_last_merge() -> None:
    urls = [f"postgresql://u:p@ep-{name}-pooler.c-8.x.neon.tech/db" for name in ("a", "b", "c", "d")]
    merged = {"ep-a": 100.0, "ep-b": 100.0, "ep-c": 100.0}
    # d is live; b wrote after its merge (production fell back while it refused for quota); a did not; c still refuses.
    assert to_merge(3, [100.0, 250.0, None, 300.0], merged, urls) == [1]
    # A project never recorded is only recorded, never merged; the live one never merges into itself.
    assert to_merge(3, [100.0, 100.0, 100.0, 300.0], {"ep-d": 1.0}, urls) == []
    # The stranded project answers again on the 1st: its writes since the merge come back.
    assert to_merge(1, [100.0, 400.0, 500.0, 300.0], merged | {"ep-d": 200.0}, urls) == [2, 3]


def test_a_project_last_written_before_the_live_one_was_copied_is_not_merged_again() -> None:
    # 13 Nov 2026: production moved FDR -> Sofix B at 17:23; FDR's last write was 17:12 but its last merge was recorded
    # on 15 Oct, so every refresh re-merged a month of FDR's rows into the copy, timed out and recorded nothing.
    urls = ["postgres://u@ep-a.x/db", "postgres://u@ep-b.x/db", "postgres://u@ep-c.x/db"]
    merged = {"ep-a": 10.0, "ep-c": 10.0}
    assert to_merge(1, [100.0, 300.0, 50.0], merged, urls, copied_at=200.0) == []
    assert to_merge(1, [250.0, 300.0, 50.0], merged, urls, copied_at=200.0) == [0]  # written after the copy: merged
    assert to_merge(1, [100.0, 300.0, 50.0], merged, urls) == [0, 2]


def test_merge_sends_the_games_in_one_batch_not_one_round_trip_each(monkeypatch) -> None:
    # 1 Dec 2026: 20,757 game rows went one INSERT at a time from GitHub's US runner to Frankfurt; the merge ran 11 minutes,
    # failed at COMMIT, and the refresh's 25-minute budget ran out every time.
    from contextlib import nullcontext

    from app.jobs import neon_switch

    games = [(f'{{"player": "p{i}", "game_id": "g"}}',) for i in range(500)]

    class Rows(list):
        def fetchall(self):
            return list(self)

        def fetchone(self):
            return self[0] if self else None

    class Cursor:
        def __init__(self, log):
            self.log = log

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def executemany(self, statement, rows):
            self.log.append(("many", len(list(rows))))

    class Conn:
        def __init__(self, source):
            self.source, self.log = source, []

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def transaction(self):
            return nullcontext()

        def cursor(self):
            return Cursor(self.log)

        def execute(self, statement, params=None):
            text = str(statement)
            self.log.append(("one", text[:30]))
            if self.source:
                return Rows(games if "player_games" in text else [])
            if "information_schema" in text:
                return Rows([("score",)])
            return Rows([])

    conns = {"src": Conn(True), "dst": Conn(False)}
    monkeypatch.setattr(neon_switch.psycopg, "connect", lambda url, **_: conns[url])
    done, _ = neon_switch.merge_from("src", "dst", 0.0)
    assert done["player_games"] == 500
    assert ("many", 500) in conns["dst"].log
    assert sum(1 for kind, _ in conns["dst"].log if kind == "one") < 10
