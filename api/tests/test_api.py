from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def test_interpret_returns_actions():
    r = client.post("/interpret", json={"transcript": "open wikipedia and search elon musk", "confidence": 0.9})
    assert r.status_code == 200
    body = r.json()
    assert body["mode"] == "rules"
    assert [a["type"] for a in body["actions"]] == ["open_url", "search"]
    assert body["unmatched"] == []


def test_interpret_reports_unmatched():
    body = client.post("/interpret", json={"transcript": "flibber the jabberwock"}).json()
    assert body["actions"] == [] and body["unmatched"] == ["flibber the jabberwock"]


def test_interpret_rejects_empty_and_oversized():
    assert client.post("/interpret", json={"transcript": ""}).status_code == 422
    assert client.post("/interpret", json={"transcript": "x" * 2001}).status_code == 422
    assert client.post("/interpret", json={}).status_code == 422


def test_whitespace_only_is_a_clean_no_op():
    body = client.post("/interpret", json={"transcript": "   "}).json()
    assert body["actions"] == [] and body["unmatched"] == []


def test_health():
    assert client.get("/api/health").json() == {"status": "ok", "mode": "rules", "provider": "none", "key_set": False}


def test_best_alternative_is_chosen():
    body = client.post("/interpret", json={"transcript": "flibber wikipedia", "alternatives": ["open wikipedia", "oven wiki"]}).json()
    assert body["transcript"] == "open wikipedia" and body["actions"][0]["type"] == "open_url"


def test_first_guess_kept_when_it_is_understood():
    body = client.post("/interpret", json={"transcript": "open claude", "alternatives": ["open cloud nine"]}).json()
    assert body["transcript"] == "open claude"


def test_too_many_alternatives_rejected():
    assert client.post("/interpret", json={"transcript": "x", "alternatives": ["a"] * 6}).status_code == 422
