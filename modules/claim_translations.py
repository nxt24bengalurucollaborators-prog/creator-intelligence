"""Proposed claim translations (Dev 3, approved by the legal reviewer).

The brand rules allow ONLY approved claim translations. When brand_rules.json has none for a
language (e.g. hi-IN), this module asks Bedrock for a conservative, literal PROPOSAL for each
claim and the C01 qualifier, then:
  - rejects any proposal whose numbers differ from the English (72, 2, 32, 2026...)
  - stores it in stubs/claim_proposals.json with status "proposed"
  - the draft uses it, marked pending_legal; release needs LEGAL approval (review_policy)
  - when legal approves, status becomes "approved" and later drafts reuse it without a flag
"""
from __future__ import annotations

import json
import re
import unicodedata
from datetime import datetime
from pathlib import Path

from core.llm import call_json

PATH = Path(__file__).resolve().parent.parent / "stubs" / "claim_proposals.json"
QUALIFIER = "C01_qualifier"

SYSTEM = """You translate APPROVED cosmetic claim wording for legal review.
Translate each English claim literally and conservatively into the target language.
Rules: never make a claim stronger or broader; keep every number exactly (72, 2%, 32, 2026);
keep the asterisk * where it is; never translate "HydraVeil™"; use none of the banned terms;
natural wording a regulator would accept. Return JSON only: {"<key>": "<translation>", ...} with the same keys."""


def _load() -> dict:
    try:
        return json.loads(PATH.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _save(data: dict) -> None:
    PATH.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def _digits(text: str) -> list[str]:
    """Numbers in any script (Devanagari ७२, Arabic-Indic ٧٢ ...) normalised to ASCII."""
    norm = "".join(str(unicodedata.digit(ch)) if ch.isdigit() else ch for ch in text)
    return re.findall(r"\d+", norm)


def english_sources(rules: dict) -> dict[str, str]:
    src = {cid: c["en"] for cid, c in rules["claims"].items()}
    q = (rules["claims"].get("C01", {}).get("qualifier") or {}).get("en")
    if q:
        src[QUALIFIER] = q
    return src


def get(language: str) -> dict:
    """{key: {"text", "status", "time", "by"}} for one language."""
    return _load().get(language, {})


def ensure(rules: dict, market: str, language: str) -> dict:
    """Make sure every claim usable in this market has an approved or proposed translation."""
    if language.startswith("en"):
        return {}
    data = _load()
    have = data.setdefault(language, {})
    tr = rules.get("translations") or {}
    allowed = [c for c, v in rules["claims"].items() if market in v.get("markets", [])]
    src = english_sources(rules)
    missing = {k: src[k] for k in allowed + [QUALIFIER]
               if k in src and not (tr.get(k) or {}).get(language) and k not in have}
    if missing:
        banned = rules["banned_terms"].get("all", []) + rules["banned_terms"].get(language.split("-")[0], [])
        out, source, _ = call_json(SYSTEM, {"target_language": language, "banned_terms": banned, "claims": missing},
                                   fallback={})
        if source == "llm" and isinstance(out, dict):
            for k, en in missing.items():
                t = str(out.get(k, "")).strip()
                if t and _digits(t) == _digits(en):          # numbers must survive translation
                    have[k] = {"text": t, "status": "proposed", "time": datetime.now().isoformat(timespec="seconds"),
                               "by": "Bedrock (proposal)"}
            _save(data)
    return have


def approve(language: str, keys: list[str], reviewer: str) -> None:
    data = _load()
    for k in keys:
        if k in data.get(language, {}):
            data[language][k].update(status="approved", by=reviewer, time=datetime.now().isoformat(timespec="seconds"))
    _save(data)
