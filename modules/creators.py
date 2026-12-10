"""Creator agent (owned by Dev 2).

shortlist(market) -> list[creator_result]
  status "shortlisted" : top N eligible creators, ranked (N from rules["creator_counts"])
  status "reserve"     : eligible but ranked below N
  status "rejected"    : failed at least one brief requirement (failed_rules says which)

Decisions are made in CODE (eligibility, score, evidence). The LLM only writes the
one-sentence `reason` for shortlisted creators, from the evidence we pass it, and a
critic rejects any reason that contains a number not in that evidence.
"""
from __future__ import annotations

import re
from datetime import date

import pandas as pd

from core.contracts import validate_all
from core.data import load_creators, load_posts, load_rules
from core.llm import call_json

# ---- eligibility rules from the brief (rule_id, plain-English failure reason, check) ----
FAKE_FOLLOWER_LIMIT = 0.20   # ASSUMPTION: "authentic engagement" = under 20% suspected fake followers. Confirm with data pack.


def _consent_ok(row, market, window_end):
    until = pd.to_datetime(row["consent_valid_until"], errors="coerce")
    scope_ok = market in str(row.get("consent_scope", ""))
    return pd.notna(until) and until.date() >= window_end and scope_ok


ELIGIBILITY = [
    ("age_18_plus", "Under 18", lambda r, m, w: r["age"] >= 18),
    ("skincare_niche", "Not a skincare creator", lambda r, m, w: "skincare" in str(r["niche"]).lower()),
    ("brand_safety_low", "Brand-safety rating is not low risk", lambda r, m, w: str(r["brand_safety"]).lower() == "low"),
    ("home_audience_50", "Less than 50% of audience in the home market", lambda r, m, w: r["home_market_share"] >= 0.5),
    ("authentic_engagement", "Engagement looks inauthentic (suspected fake followers)",
     lambda r, m, w: r["suspected_fake_followers_pct"] < FAKE_FOLLOWER_LIMIT),
    ("consent_valid_window", "Consent or usage scope does not cover this market to 31 March 2027", _consent_ok),
    ("no_competitor_exclusivity", "Has competitor exclusivity in the campaign window",
     lambda r, m, w: not bool(r["competitor_exclusivity"])),
    ("no_undisclosed_paid", "Undisclosed paid partnership in the last 12 months",
     lambda r, m, w: not bool(r["undisclosed_paid_12m"])),
]

MARKET_NAMES = {"GB": "the UK", "BR": "Brazil", "AE": "the UAE", "IN": "India", "JP": "Japan"}

WEIGHTS = {"audience_fit": 0.35, "engagement_quality": 0.35, "content_fit": 0.30}

REASON_SYSTEM = """You write one-sentence reasons why each creator fits a skincare campaign brief.
Brief: HydraVeil(TM) Serum, fragrance-free hydrating serum for sensitive skin; audience women 18-34 (all genders welcome).
Rules: use ONLY facts and numbers in the evidence; never invent numbers, followers or results; calm, factual tone;
max 30 words each. Return JSON only: {"reasons": {"<creator_id>": "<sentence>", ...}}"""


def _check(row, market, window_end) -> list[str]:
    return [rid for rid, _, fn in ELIGIBILITY if not fn(row, market, window_end)]


def _rank_pct(s: pd.Series) -> pd.Series:
    return s.rank(pct=True) if len(s) > 1 else pd.Series(1.0, index=s.index)


def _permitted_posts(posts: pd.DataFrame) -> pd.DataFrame:
    if posts.empty:
        return posts
    p = posts[posts["usage_permitted"].astype(str).str.lower().isin(["true", "1", "yes"])].copy()
    p["saves_per_1k"] = p["saves"] / p["views"] * 1000
    return p


def _numbers(text: str) -> set[str]:
    return {n.replace(",", "") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def _template_reason(ev: dict) -> str:
    return (f"{ev['home_market_share_pct']}% of audience in {MARKET_NAMES.get(ev['market'], ev['market'])}, {ev['engagement_rate_pct']}% engagement, "
            f"and permitted skincare posts averaging {ev['avg_saves_per_1k']} saves per 1k views.")


def shortlist(market: str, use_llm: bool = True) -> list[dict]:
    rules = load_rules()
    window_end = date.fromisoformat(rules["campaign_window"]["end"])
    n_needed = rules["creator_counts"].get(market, 5)
    creators = load_creators()
    if creators.empty or "market" not in creators:
        return []
    creators = creators[creators["market"] == market].copy()
    if creators.empty:
        return []
    posts = _permitted_posts(load_posts())

    creators["failed"] = [_check(r, market, window_end) for _, r in creators.iterrows()]
    eligible = creators[creators["failed"].str.len() == 0].copy()

    # ---- scores for eligible creators (all 0-1, relative within the market) ----
    if not eligible.empty:
        content = posts.groupby("creator_id")["saves_per_1k"].mean() if not posts.empty else pd.Series(dtype=float)
        eligible["avg_saves_per_1k"] = eligible["creator_id"].map(content).fillna(0.0)
        eligible["audience_fit"] = eligible["home_market_share"].clip(0, 1)
        eligible["engagement_quality"] = (_rank_pct(eligible["engagement_rate"])
                                          * (1 - eligible["suspected_fake_followers_pct"])).round(3)
        eligible["content_fit"] = _rank_pct(eligible["avg_saves_per_1k"]).round(3)
        eligible["score"] = sum(eligible[k] * w for k, w in WEIGHTS.items()).round(3)
        eligible = eligible.sort_values("score", ascending=False)

    results: list[dict] = []
    evidence_by_id: dict[str, dict] = {}
    for rank, (_, r) in enumerate(eligible.iterrows(), start=1):
        mine = posts[posts["creator_id"] == r["creator_id"]].nlargest(3, "saves_per_1k") if not posts.empty else posts
        ev = {"creator_id": r["creator_id"], "market": market,
              "home_market_share_pct": round(100 * r["home_market_share"]),
              "engagement_rate_pct": round(100 * r["engagement_rate"], 1),
              "avg_saves_per_1k": round(float(r["avg_saves_per_1k"]), 1),
              "top_permitted_posts": [{"post_id": p.post_id, "hook": p.hook, "format": p.format,
                                       "saves_per_1k": round(p.saves_per_1k, 1)} for p in mine.itertuples()]}
        evidence_by_id[r["creator_id"]] = ev
        results.append({
            "market": market, "creator_id": r["creator_id"], "name": r["name"],
            "status": "shortlisted" if rank <= n_needed else "reserve",
            "rank": rank, "score": float(r["score"]),
            "score_breakdown": {k: float(r[k]) for k in WEIGHTS},
            "reason": _template_reason(ev) if rank <= n_needed else f"Eligible; ranked {rank}, below the top {n_needed}.",
            "evidence_post_ids": [p["post_id"] for p in ev["top_permitted_posts"]],
            "failed_rules": [],
        })

    # ---- LLM writes the reasons for the shortlist; critic keeps only grounded ones ----
    top = [x for x in results if x["status"] == "shortlisted"]
    if top and use_llm:
        payload = {"evidence": [evidence_by_id[x["creator_id"]] for x in top]}
        out, source, _ = call_json(REASON_SYSTEM, payload, fallback={"reasons": {}})
        for x in top:
            text = (out.get("reasons") or {}).get(x["creator_id"], "") if isinstance(out, dict) else ""
            allowed = _numbers(str(evidence_by_id[x["creator_id"]])) | {"18", "34"}
            if text and _numbers(text) <= allowed:
                x["reason"] = text.strip()

    # ---- rejected creators, with every failed rule ----
    reasons = {rid: msg for rid, msg, _ in ELIGIBILITY}
    for _, r in creators[creators["failed"].str.len() > 0].iterrows():
        results.append({
            "market": market, "creator_id": r["creator_id"], "name": r["name"], "status": "rejected",
            "rank": None, "score": 0.0,
            "score_breakdown": {k: 0.0 for k in WEIGHTS},
            "reason": "; ".join(reasons[f] for f in r["failed"]),
            "evidence_post_ids": [], "failed_rules": list(r["failed"]),
        })
    return validate_all(results, "creator_result")
