"""Creator agent tests (run offline: no Bedrock needed). Work with stub data and the real data pack."""
import pandas as pd

import modules.creators as mc
from core.data import load_posts


def test_india_shortlist_is_ranked():
    top = [r for r in mc.shortlist("IN") if r["status"] == "shortlisted"]
    assert top, "no shortlisted creators for IN"
    assert [r["rank"] for r in top] == list(range(1, len(top) + 1))
    assert all(top[i]["score"] >= top[i + 1]["score"] for i in range(len(top) - 1))


def test_rejected_creators_name_their_failed_rule():
    for r in mc.shortlist("IN"):
        if r["status"] == "rejected":
            assert r["failed_rules"] and r["reason"]


def test_evidence_uses_only_permitted_posts():
    posts = load_posts().set_index("post_id")
    for r in mc.shortlist("IN"):
        for pid in r["evidence_post_ids"]:
            assert str(posts.loc[pid, "usage_permitted"]).lower() == "true"


def test_market_without_data_returns_empty(monkeypatch):
    monkeypatch.setattr(mc, "load_creators", lambda: pd.DataFrame())   # pretend no data
    assert mc.shortlist("BR") == []


def test_llm_reasons_kept_only_when_grounded(monkeypatch):
    def fake_call_json(system, payload, fallback):
        ev = payload["evidence"]
        reasons = {ev[0]["creator_id"]: f"{ev[0]['home_market_share_pct']}% of her audience is in India."}
        if len(ev) > 1:
            reasons[ev[1]["creator_id"]] = "She has 2 million followers and 40% engagement."   # invented numbers
        return {"reasons": reasons}, "llm", None

    monkeypatch.setattr(mc, "call_json", fake_call_json)
    top = [r for r in mc.shortlist("IN") if r["status"] == "shortlisted"]
    assert "audience is in India" in top[0]["reason"]          # grounded reason kept
    if len(top) > 1:
        assert "2 million" not in top[1]["reason"]             # invented numbers rejected
