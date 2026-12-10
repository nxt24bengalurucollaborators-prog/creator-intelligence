"""The six shared data contracts. Every module reads and writes these shapes,
so six developers can work in parallel. Agree changes as a team before editing.

Each contract is a plain dict (easy to JSON-dump and show in Streamlit).
`validate(obj, name)` raises ValueError if required keys are missing or of the
wrong type, so integration problems show up immediately.
"""
from __future__ import annotations

MARKETS = ["GB", "BR", "AE", "IN", "JP"]
ADAPT_MARKETS = ["GB", "BR", "AE", "IN", "JP"]     # GB is the released reference, but still localizable (e.g. cy-GB)
ASSET_IDS = ["A01", "A02", "A03", "S11", "S45", "S916"]  # 15 s video, 30 s script, 6 s video, statics 1:1, 4:5, 9:16

CONTRACTS: dict[str, dict[str, type | tuple]] = {
    # Dev 1 → Dev 3, Dev 4
    "rules": {
        "mandatories": dict,       # {"M01": {"element":..., "value":..., "rule":...}, ...}
        "claims": dict,            # {"C01": {"en": "...", "qualifier": {...}, "markets": {"IN": {"hi-IN": "...", "en-IN": "..."}}}}
        "banned_terms": dict,      # {"all": [...], "pt": [...], "hi": [...], "ja": [...], "ar": [...]}
        "competitors": list,
        "labels": dict,            # {"GB": "#ad", ...}
        "taglines": dict,          # {"GB": "Hydration you can see.", ...}
        "languages": dict,         # {"IN": ["en-IN", "hi-IN"], ...}
        "source": str,             # "brand_rules.json" or "stub (from PDF)"
    },
    # Dev 2 → Dev 5, app
    "creator_result": {
        "market": str, "creator_id": str, "name": str,
        "status": str,             # "shortlisted" | "rejected"
        "rank": (int, type(None)),
        "score": (float, int),
        "score_breakdown": dict,   # {"audience_fit": 0-1, "engagement_quality": 0-1, "content_fit": 0-1}
        "reason": str,
        "evidence_post_ids": list, # permitted posts only
        "failed_rules": list,      # e.g. ["consent_expires_before_window"]
    },
    # Dev 3 → Dev 4, Dev 6
    "asset_draft": {
        "market": str, "asset_id": str, "language": str, "version": int,
        "fields": dict,            # {"hook": str, "headline": str, "cta": str, "caption": str, "vo_lines": [...]}
        "on_screen": list,         # [{"text": str, "start": float, "end": float, "role": "headline|claim|qualifier|chip|label|tagline|endcard"}]
        "claims_used": list,       # ["C01", "C02", ...]
        "duration": (float, int, type(None)),  # seconds for videos, None for statics/script
    },
    # Dev 3 → Dev 6, reviewers
    "change_log": {
        "market": str, "asset_id": str, "field": str,
        "master": str, "local": str, "reason": str,
    },
    # Dev 4 → Dev 3 (fix loop), Dev 5
    "finding": {
        "market": str, "asset_id": str, "rule_id": str, "field": str,
        "expected": str, "actual": str,
        "severity": str,           # "block" | "warn" | "cannot_check"
    },
    # Dev 5 → audit log
    "review_decision": {
        "market": str, "asset_id": str, "version": int,
        "reviewer": str, "role": str,       # "brand" | "market" | "legal"
        "decision": str,                    # "approve" | "request_change" | "reject"
        "comment": str, "time": str,
    },
}


def validate(obj: dict, name: str) -> dict:
    spec = CONTRACTS[name]
    missing = [k for k in spec if k not in obj]
    if missing:
        raise ValueError(f"{name} is missing keys: {missing}")
    wrong = [k for k, t in spec.items() if not isinstance(obj[k], t)]
    if wrong:
        raise ValueError(f"{name} has wrong types for: {wrong}")
    return obj


def validate_all(items: list[dict], name: str) -> list[dict]:
    for it in items:
        validate(it, name)
    return items
