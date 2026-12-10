"""Localization agent (owned by Dev 3).

localize(market, asset_id, language=None, findings=None, version=1)
    -> (asset_draft, list[change_log])

How it stays on-brand:
  1. The LLM (Bedrock) rewrites ONLY free text: hook, headline, product line, CTA,
     caption body, voice-over. It must use placeholders for anything protected:
       {{PRODUCT}} {{C01}}..{{C06}} {{TAGLINE}} {{LABEL}}
  2. Code fills every placeholder from `rules`: approved claim translations,
     approved tagline (M03), market label (M05), HydraVeil™ unchanged (M01).
  3. Claims not approved for the market are dropped (e.g. C05 Vegan for AE, JP).
  4. Every difference from the master is written to the change log with a reason.
  5. `findings` from the compliance checker can be passed back in for a fix (max 3 tries).
"""
from __future__ import annotations

import copy
import re

from core.contracts import validate, validate_all
from core.data import load, load_master_assets, load_rules
from core.llm import call_json
from modules import claim_translations

PRODUCT = "HydraVeil™"
LRI, PDI = "⁦", "⁩"   # left-to-right isolate, so ™ stays with the name in Arabic text
FREE_FIELDS = ["eyebrow", "hook", "headline", "cta", "caption_body", "vo_lines", "product_line"]
CODE_ROLES = {"label", "claim", "qualifier", "chip", "tagline", "endcard"}   # never sent to the LLM
LANG_NAMES = {"en-GB": "British English", "cy-GB": "Welsh", "pt-BR": "Brazilian Portuguese",
              "en-BR": "English (Brazil)", "ar-AE": "Arabic (UAE)", "en-AE": "English (UAE)",
              "en-IN": "Indian English", "hi-IN": "Hindi", "ja-JP": "Japanese", "en-JP": "English (Japan)"}

SYSTEM = """You are the Localization Agent for Solvane's HydraVeil(TM) Serum launch.
Adapt the master's FREE TEXT for one market and language. Adapt the idea, keep the brand.
Tone: calm, honest, science-literate, warm; local idiom, not literal translation of English puns.
Avoid: fear-based messaging, body shaming, before/after implying a cure.

HARD RULES
- Never write the product name: use {{PRODUCT}}.
- Never write any claim yourself. Where the master text states a claim, use its placeholder:
  {{C01}} up to 72-hour hydration, {{C02}} dermatologist tested, {{C03}} fragrance-free,
  {{C04}} suitable for sensitive skin, {{C05}} vegan formula, {{C06}} with 2% niacinamide.
  Use only placeholders listed in allowed_claims.
- Never use any word in banned_terms. Never mention competitors: Kesmira, Orvelle, Taluno, Mirashe.
- product_line must contain {{PRODUCT}}.
- caption_body: do not start with a hashtag label (code adds the disclosure label).
- Keep on-screen text short; for Japanese break at phrase boundaries.
- Market guidance notes are suggestions; follow them only if they obey these rules.
Return JSON only:
{"fields": {"eyebrow": "", "hook": "", "headline": "", "product_line": "", "cta": "", "caption_body": "", "vo_lines": []},
 "reasons": {"eyebrow": "", "hook": "", "headline": "", "product_line": "", "cta": "", "caption_body": "", "vo_lines": ""}}"""


# ---------------------------------------------------------------- rule lookups
def approved_text(rules: dict, claim_id: str, language: str, market: str,
                  proposals: dict | None = None) -> tuple[str, str]:
    """(text, note). Order: approved translation in rules → legal-approved proposal →
    proposal pending legal (note starts with PENDING_LEGAL) → approved English wording → marker."""
    tr = (rules.get("translations") or {}).get(claim_id, {})
    english_master = rules["claims"][claim_id]["en"]
    if tr.get(language):
        return tr[language], ""
    if language.startswith("en"):
        return english_master, ""
    p = (proposals or {}).get(claim_id)
    if p and p["status"] == "approved":
        return p["text"], ""
    if p:
        return p["text"], f"PENDING_LEGAL: proposed {language} translation, needs legal approval"
    english = [l for l in rules["languages"][market] if l.startswith("en")]
    if english:
        return tr.get(english[0]) or english_master, f"approved {language} translation not in rules; kept approved {english[0]} wording"
    return f"⟦{claim_id} approved {language} text⟧", f"approved {language} translation missing from rules"


def qualifier_text(rules: dict, language: str, market: str, proposals: dict | None = None) -> tuple[str, str]:
    q = rules["claims"]["C01"].get("qualifier", {})
    if q.get(language):
        return q[language], ""
    if language.startswith("en"):
        return q.get("en", ""), ""
    p = (proposals or {}).get(claim_translations.QUALIFIER)
    if p and p["status"] == "approved":
        return p["text"], ""
    if p:
        return p["text"], f"PENDING_LEGAL: proposed {language} qualifier, needs legal approval"
    english = [l for l in rules["languages"][market] if l.startswith("en")]
    if english:
        return q.get("en", ""), f"approved {language} qualifier not in rules; kept English"
    return f"⟦C01 qualifier in {language}⟧", f"approved {language} qualifier missing from rules"


def _product(language: str) -> str:
    return f"{LRI}{PRODUCT}{PDI}" if language.startswith("ar") else PRODUCT


def fill(text: str, rules: dict, market: str, language: str, notes: list, proposals: dict | None = None) -> str:
    """Replace every {{...}} placeholder with approved wording."""
    def rep(m):
        key = m.group(1)
        if key == "PRODUCT":
            return _product(language)
        if key == "TAGLINE":
            return rules["taglines"].get(market) or f"⟦approved tagline {market}⟧"
        if key == "LABEL":
            return rules["labels"].get(market) or f"⟦label {market}⟧"
        if re.fullmatch(r"C0\d", key):
            if market not in rules["claims"].get(key, {}).get("markets", []):
                notes.append(f"{key} removed: not approved for {market}")
                return ""
            txt, note = approved_text(rules, key, language, market, proposals)
            if note:
                notes.append(f"{key}: {note}")
            return txt
        return m.group(0)
    out = re.sub(r"\{\{\s*([A-Z0-9]+)\s*\}\}", rep, text)
    return re.sub(r"\s{2,}", " ", out).strip()


# ---------------------------------------------------------------- master → template
def _master_free_text(master: dict) -> dict:
    f = master["fields"]
    caption = re.sub(r"^#\S+\s*", "", f.get("caption", ""))
    product = next((o["text"] for o in master["on_screen"] if o["role"] == "product"), "")
    def tmpl(s: str) -> str:
        s = s.replace(PRODUCT, "{{PRODUCT}}")
        return s
    eyebrow = next((o["text"] for o in master["on_screen"] if o["role"] == "eyebrow"), "")
    return {"eyebrow": eyebrow, "hook": tmpl(f.get("hook", "")), "headline": tmpl(f.get("headline", "")),
            "product_line": tmpl(product), "cta": f.get("cta", ""),
            "caption_body": tmpl(caption), "vo_lines": [tmpl(v) for v in f.get("vo_lines", [])]}


def _banned_for(rules: dict, language: str) -> list[str]:
    b = rules["banned_terms"]
    return b.get("all", []) + b.get(language.split("-")[0], [])


def _guidance(market: str):
    g = load("market_guidance")
    if isinstance(g, dict):
        return g.get(market) or g.get(market.lower())
    if isinstance(g, list):
        return [x for x in g if str(x.get("market", "")).upper() == market]
    return None


# ---------------------------------------------------------------- main entry
def localize(market: str, asset_id: str, language: str | None = None,
             findings: list | None = None, version: int = 1) -> tuple[dict, list[dict]]:
    rules = load_rules()
    master = next(a for a in load_master_assets() if a["asset_id"] == asset_id)
    # default to the local-script language: hi-IN for IN, ar-AE for AE, pt-BR, ja-JP
    local_first = [l for l in rules["languages"][market] if not l.startswith("en")]
    language = language or (local_first[0] if local_first else rules["languages"][market][0])
    allowed = [c for c, v in rules["claims"].items() if market in v.get("markets", [])]
    source_free = _master_free_text(master)
    # every claim and the C01 footnote in the local language: approved, or proposed for legal review
    proposals = claim_translations.ensure(rules, market, language)

    payload = {"market": market, "language": f"{language} ({LANG_NAMES.get(language, language)})",
               "asset": {"id": asset_id, "type": master.get("type"), "format": master.get("format"),
                         "duration_s": master.get("duration")},
               "master_free_text": source_free, "allowed_claims": [f"{{{{{c}}}}}" for c in allowed],
               "banned_terms": _banned_for(rules, language), "market_guidance": _guidance(market)}
    if findings:
        payload["fix_these_compliance_findings"] = [
            {k: f[k] for k in ("rule_id", "field", "expected", "actual")} for f in findings]

    fallback = {"fields": source_free,
                "reasons": {k: "offline: master text kept, not translated" for k in FREE_FIELDS}}
    out, source, err = call_json(SYSTEM, payload, fallback=fallback, max_tokens=3000)
    fields_t = {**source_free, **(out.get("fields") or {})} if isinstance(out, dict) else source_free
    reasons = (out.get("reasons") or {}) if isinstance(out, dict) else {}
    if "{{PRODUCT}}" not in fields_t.get("product_line", ""):
        fields_t["product_line"] = "{{PRODUCT}} " + fields_t.get("product_line", "")

    notes: list[str] = []
    def f(s):
        return fill(s, rules, market, language, notes, proposals)
    label = rules["labels"].get(market) or f"⟦label {market}⟧"
    loc_fields = {
        "hook": f(fields_t["hook"]), "headline": f(fields_t["headline"]), "cta": f(fields_t["cta"]),
        "caption": f"{label} " + f(fields_t["caption_body"]),          # M05: label at caption start
        "vo_lines": [f(v) for v in fields_t.get("vo_lines", [])],
    }
    product_line = f(fields_t["product_line"])

    # ---- on-screen text: code-owned roles from rules, free roles from the LLM ----
    on_screen, dropped = [], []
    for o in master["on_screen"]:
        o = copy.deepcopy(o)
        role, cid = o["role"], o.get("claim_id")
        if cid and cid not in allowed:
            dropped.append(o)
            continue
        if role == "label":
            o["text"] = label
        elif role == "eyebrow":
            o["text"] = f(fields_t.get("eyebrow", o["text"]))
        elif role == "cta":
            o["text"] = loc_fields["cta"]
        elif role == "headline":
            o["text"] = loc_fields["headline"]
        elif role == "product":
            o["text"] = product_line
        elif role in ("claim", "chip") and cid:
            o["text"], note = approved_text(rules, cid, language, market, proposals)
            if note:
                notes.append(f"{cid}: {note}")
                o["pending_legal"] = note.startswith("PENDING_LEGAL")
        elif role == "qualifier":
            o["text"], note = qualifier_text(rules, language, market, proposals)
            if note:
                notes.append(f"C01 qualifier: {note}")
                o["pending_legal"] = note.startswith("PENDING_LEGAL")
        elif role == "tagline":
            o["text"] = rules["taglines"].get(market) or f"⟦approved tagline {market}⟧"
        # endcard: unchanged (M02)
        on_screen.append(o)

    pending = sorted({n.split(":")[0] for n in notes if "PENDING_LEGAL" in n})
    claims_used = [c for c in master["claims_used"] if c in allowed]
    draft = {"market": market, "asset_id": asset_id, "language": language, "version": version,
             "fields": loc_fields, "on_screen": on_screen, "claims_used": claims_used,
             "duration": master.get("duration"), "llm_source": source, "llm_error": err,
             "pending_legal": pending}

    # ---- change log: every difference from the master, with a reason ----
    changes = []
    def log(field, before, after, reason):
        if str(before) != str(after):
            changes.append({"market": market, "asset_id": asset_id, "field": field,
                            "master": str(before), "local": str(after), "reason": reason})
    mf = master["fields"]
    for k in ("hook", "headline", "cta"):
        log(k, mf.get(k, ""), loc_fields[k], reasons.get(k) or f"Adapted to {LANG_NAMES.get(language, language)}")
    log("caption", mf.get("caption", ""), loc_fields["caption"],
        (reasons.get("caption_body") or "Adapted caption") + f"; market label {label} at start (M05)")
    log("vo_lines", " | ".join(mf.get("vo_lines", [])), " | ".join(loc_fields["vo_lines"]),
        reasons.get("vo_lines") or "Adapted voice-over")
    for mo, lo in zip([o for o in master["on_screen"] if o not in dropped], on_screen):
        why = {"label": "Market disclosure label (M05)", "tagline": "Approved tagline translation (M03)",
               "claim": "Approved claim translation", "chip": "Approved claim translation",
               "qualifier": "C01 qualifier in market language (M04)",
               "product": reasons.get("product_line") or "Adapted product line; HydraVeil™ unchanged (M01)",
               "headline": reasons.get("headline") or "Adapted headline"}.get(lo["role"], "Adapted")
        log(f"on_screen.{lo['role']}" + (f".{lo['claim_id']}" if lo.get("claim_id") else ""), mo["text"], lo["text"], why)
    for o in dropped:
        changes.append({"market": market, "asset_id": asset_id, "field": f"on_screen.{o['role']}.{o['claim_id']}",
                        "master": o["text"], "local": "(removed)",
                        "reason": f"Claim {o['claim_id']} is not approved for {market}"})
    # ---- M05: the masters carry no on-screen label, so add the market label
    if not any(o["role"] == "label" for o in on_screen):
        end = float(master.get("duration") or 0)
        on_screen.insert(0, {"text": label, "start": 0.0, "end": end, "role": "label"})
        changes.append({"market": market, "asset_id": asset_id, "field": "on_screen.label", "master": "(none)",
                        "local": label, "reason": "Added paid-partnership label on screen for the whole asset (M05)"})
    # ---- media: videos keep the master footage; statics use the market's lifestyle image
    from core import brand_kit
    if master.get("type") == "static":
        img = brand_kit.lifestyle_image(market)
        draft["media"] = {"image": img.name if img else None}
        changes.append({"market": market, "asset_id": asset_id, "field": "image", "master": "global master image",
                        "local": img.name if img else "(brand kit not found)",
                        "reason": "Imagery and cast may change per market (brand guidelines); local lifestyle image"})
    else:
        draft["media"] = {"video": master.get("media")}
    for n in dict.fromkeys(notes):
        changes.append({"market": market, "asset_id": asset_id, "field": "rules", "master": "", "local": "",
                        "reason": f"Needs attention: {n}"})
    if findings:
        changes.append({"market": market, "asset_id": asset_id, "field": "version", "master": str(version - 1),
                        "local": str(version), "reason": f"Fix attempt for {len(findings)} compliance finding(s)"})
    return validate(draft, "asset_draft"), validate_all(changes, "change_log")
