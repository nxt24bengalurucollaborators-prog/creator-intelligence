"""Web server tests (offline: conftest forces no Bedrock)."""
import pytest
from fastapi.testclient import TestClient

import server
from modules import video_render
from core import brand_kit

client = TestClient(server.app)


def test_bootstrap_serves_python_creators_and_rules():
    b = client.get("/api/bootstrap?refresh=true").json()
    assert len(b["creators"]) >= 100
    assert b["markets"]["AE"]["label"] == "#إعلان"
    one = b["creators"][0]
    assert {"creator", "evaluate", "score"} <= set(one) and "eligible" in one["evaluate"]
    assert b["patterns"]["IN"]["hooks"]


def test_ui_and_bridge_are_served():
    assert client.get("/").status_code == 200
    assert "api.js" in client.get("/").text
    assert client.get("/js/api.js").status_code == 200


def test_check_catches_python_only_breaches():
    copy = {"hook": "Hydraveil, better than Kesmira", "headline": "Sensitive skin that still feels thirsty?",
            "productLine": "HydraVeil™ Serum with 2% niacinamide", "claim": "Up to 72-hour hydration*",
            "qualifier": "*Instrumental test, 32 participants, 2026.",
            "chips": [{"text": "Dermatologist tested", "claim": "C02"}],
            "tagline": "नमी जो दिखती है।", "cta": "Shop now", "label": "#ad"}
    f = client.post("/api/check", json={"market": "IN", "language": "en-IN", "copy": copy,
                                        "timing": {"v15": {"endCardS": 1.0, "qualifierS": 1.5}}}).json()["findings"]
    rules = {x["rule_id"] for x in f if x["severity"] == "block"}
    assert {"M01", "COMPETITOR", "M02", "M04"} <= rules


@pytest.mark.skipif(not (brand_kit.kit_root() and video_render.fonts_ready()), reason="brand kit or fonts missing")
def test_localize_returns_copy_and_mp4s(monkeypatch, tmp_path):
    monkeypatch.setattr(video_render, "EXPORTS", tmp_path)
    monkeypatch.setattr(server.claim_translations, "ensure", lambda *a, **k: {})
    r = client.post("/api/localize", json={"market": "IN", "language": "hi-IN"}).json()
    assert r["copy"]["label"] == "#ad" and r["copy"]["tagline"] == "नमी जो दिखती है।"
    assert set(r["renders"]) == {"v15", "v6"} and not r["render_errors"]
