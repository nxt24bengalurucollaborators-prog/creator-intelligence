"""Compliance checker (owned by Dev 4, with Naveen as rules owner).

check(draft) -> list[finding]      pure code, no LLM; same input -> same answer
passes(findings) -> bool           True when there is no "block" finding

Severity:
  block        breaks a brand rule; release impossible until fixed
  warn         worth a human look; does not block
  cannot_check the tool cannot verify this reliably (e.g. approved translation missing) -> human must check

Rules checked: M01-M06, claims approved per market and wording, banned terms (all + language),
competitor names, unfilled placeholders. Safe zones need layout coordinates -> cannot_check for now.
"""
from __future__ import annotations

import re

from core.contracts import validate_all
from core.data import load_rules
from modules import claim_translations

PRODUCT = "HydraVeil™"
# spellings of the product name that are NOT allowed (M01): restyled, missing ™, transliterated
PRODUCT_VARIANTS = re.compile(r"hydra[\s\-_]?veil(?!™)|HYDRAVEIL|Hydraveil|ハイドラ|हाइड्रा|هيدرا", re.I)
LLM_FIXABLE = {"BANNED", "COMPETITOR", "M01", "PLACEHOLDER"}   # rules the localization agent can fix by rewriting free text


def _texts(draft: dict) -> list[tuple[str, str]]:
    """(field name, text) for every piece of copy in the draft."""
    f = draft["fields"]
    out = [(k, f.get(k, "")) for k in ("hook", "headline", "cta", "caption")]
    out += [(f"vo_lines[{i}]", v) for i, v in enumerate(f.get("vo_lines", []))]
    out += [(f"on_screen.{o['role']}" + (f".{o['claim_id']}" if o.get("claim_id") else ""), o["text"])
            for o in draft["on_screen"]]
    return out


def _approved(rules, claim_id, language):
    tr = ((rules.get("translations") or {}).get(claim_id) or {}).get(language)
    if tr is None and language.startswith("en"):
        return rules["claims"].get(claim_id, {}).get("en")   # approved master English wording
    return tr


def _f(draft, rule_id, field, expected, actual, severity="block"):
    return {"market": draft["market"], "asset_id": draft["asset_id"], "rule_id": rule_id, "field": field,
            "expected": str(expected), "actual": str(actual), "severity": severity}


def check(draft: dict) -> list[dict]:
    rules = load_rules()
    m, lang = draft["market"], draft["language"]
    texts = _texts(draft)
    on = draft["on_screen"]
    is_video = bool(draft.get("duration"))
    dur = float(draft.get("duration") or 0)
    out: list[dict] = []

    # ---- M01 product name never translated / restyled / missing ™
    for field, t in texts:
        for hit in PRODUCT_VARIANTS.findall(t.replace(PRODUCT, "")):
            out.append(_f(draft, "M01", field, PRODUCT, hit))
    if not any(PRODUCT in t for _, t in texts):
        out.append(_f(draft, "M01", "all", f"{PRODUCT} appears at least once", "not found"))

    # ---- M02 end card holds the final 1.5 s of every video, unaltered
    if is_video:
        end = [o for o in on if o["role"] == "endcard"]
        if not end:
            out.append(_f(draft, "M02", "on_screen.endcard", "SOLVANE end card", "missing"))
        else:
            e = end[0]
            if e["text"] != "SOLVANE":
                out.append(_f(draft, "M02", "on_screen.endcard", "SOLVANE", e["text"]))
            if round(dur - e["start"], 2) < 1.5 or round(e["end"], 2) != round(dur, 2):
                out.append(_f(draft, "M02", "on_screen.endcard", f"{dur - 1.5:.1f}–{dur:.1f} s",
                              f"{e['start']}–{e['end']} s"))

    # ---- M03 approved tagline translation only
    tag_expected = rules["taglines"].get(m)
    tags = [o["text"] for o in on if o["role"] == "tagline"]
    if tag_expected is None:
        out.append(_f(draft, "M03", "on_screen.tagline", f"approved {m} tagline", tags[0] if tags else "none", "cannot_check"))
    elif not tags:
        out.append(_f(draft, "M03", "on_screen.tagline", tag_expected, "missing"))
    elif tags[0] != tag_expected:
        out.append(_f(draft, "M03", "on_screen.tagline", tag_expected, tags[0]))

    # ---- M04 C01 qualifier on screen, market language, >= 2 s, while the claim shows
    c01 = [o for o in on if o.get("claim_id") == "C01" and o["role"] in ("claim", "chip")]
    if c01:
        q = [o for o in on if o["role"] == "qualifier"]
        q_expected = (rules["claims"]["C01"].get("qualifier") or {}).get(lang)
        if not q:
            out.append(_f(draft, "M04", "on_screen.qualifier", "qualifier shown with C01", "missing"))
        else:
            qo = q[0]
            if is_video and qo["end"] - qo["start"] < 2.0:
                out.append(_f(draft, "M04", "on_screen.qualifier", ">= 2.0 s", f"{qo['end'] - qo['start']:.1f} s"))
            if is_video and not (qo["start"] <= c01[0]["start"] and qo["end"] >= min(c01[0]["end"], qo["start"] + 2)):
                out.append(_f(draft, "M04", "on_screen.qualifier", "on screen while C01 shows",
                              f"qualifier {qo['start']}–{qo['end']} s, claim {c01[0]['start']}–{c01[0]['end']} s"))
            qp = claim_translations.get(lang).get(claim_translations.QUALIFIER)
            if q_expected is None and qp and qo["text"] == qp["text"]:
                if qp["status"] != "approved":
                    out.append(_f(draft, "CLAIM_PENDING_LEGAL", "on_screen.qualifier",
                                  "legal approval of proposed qualifier", qo["text"], "warn"))
            elif q_expected is None and not lang.startswith("en"):
                out.append(_f(draft, "M04", "on_screen.qualifier", f"approved {lang} qualifier", qo["text"], "cannot_check"))
            elif q_expected and qo["text"] != q_expected:
                out.append(_f(draft, "M04", "on_screen.qualifier", q_expected, qo["text"]))

    # ---- M05 disclosure label at caption start and on screen
    label = rules["labels"].get(m)
    if label is None:
        out.append(_f(draft, "M05", "caption", f"approved {m} label", draft["fields"]["caption"][:20], "cannot_check"))
    else:
        if not draft["fields"]["caption"].startswith(label):
            out.append(_f(draft, "M05", "caption", f"starts with {label}", draft["fields"]["caption"][:30]))
        if not any(o["role"] == "label" and o["text"] == label for o in on):
            out.append(_f(draft, "M05", "on_screen.label", label, "missing"))

    # ---- M06 "Dermatologist tested" (C02) in every asset
    if not any(o.get("claim_id") == "C02" for o in on):
        out.append(_f(draft, "M06", "on_screen", "C02 Dermatologist tested", "missing"))

    # ---- claims: approved for this market, approved wording only
    props = claim_translations.get(lang)
    for o in on:
        cid = o.get("claim_id")
        if not cid or o["role"] not in ("claim", "chip"):
            continue
        if m not in rules["claims"].get(cid, {}).get("markets", []):
            out.append(_f(draft, "CLAIM", f"on_screen.{cid}", f"{cid} not used in {m}", o["text"]))
            continue
        approved = _approved(rules, cid, lang)
        prop = props.get(cid)
        if approved is None and prop and o["text"] == prop["text"]:
            if prop["status"] != "approved":
                out.append(_f(draft, "CLAIM_PENDING_LEGAL", f"on_screen.{cid}", "legal approval of proposed translation",
                              o["text"], "warn"))
        elif approved is None:
            sev = "warn" if any(_approved(rules, cid, l) == o["text"] for l in rules["languages"][m]) else "cannot_check"
            out.append(_f(draft, "CLAIM", f"on_screen.{cid}", f"approved {lang} wording", o["text"], sev))
        elif o["text"] != approved:
            out.append(_f(draft, "CLAIM", f"on_screen.{cid}", approved, o["text"]))

    # ---- banned terms (all markets + this language) and competitor names
    banned = rules["banned_terms"].get("all", []) + rules["banned_terms"].get(lang.split("-")[0], [])
    for field, t in texts:
        low = t.lower()
        for term in banned:
            ascii_term = term.isascii()
            hit = re.search(rf"(?<!\w){re.escape(term.lower())}(?!\w)", low) if ascii_term else term in t
            if hit:
                out.append(_f(draft, "BANNED", field, f"no '{term}'", t))
        for comp in rules.get("competitors", []):
            if re.search(rf"(?<!\w){re.escape(comp.lower())}(?!\w)", low):
                out.append(_f(draft, "COMPETITOR", field, f"no '{comp}'", t))
        if "{{" in t:
            out.append(_f(draft, "PLACEHOLDER", field, "no unfilled placeholder", t))
        if "⟦" in t:
            out.append(_f(draft, "MISSING_APPROVED_TEXT", field, "approved text from brand_rules.json", t))

    # ---- what this prototype cannot verify yet (said honestly)
    out.append(_f(draft, "SAFE_ZONE", "layout", "claims outside 9:16 top 250 px / bottom 270 px",
                  "no layout coordinates in draft", "cannot_check"))
    return validate_all(out, "finding")


def passes(findings: list[dict]) -> bool:
    return not any(f["severity"] == "block" for f in findings)


def fixable(findings: list[dict]) -> list[dict]:
    """Blocking findings the localization agent can fix by rewriting free text."""
    return [f for f in findings if f["severity"] == "block" and f["rule_id"] in LLM_FIXABLE]
