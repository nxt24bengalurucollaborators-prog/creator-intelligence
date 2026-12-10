"""Solvane HydraVeil™ creator & localization copilot. Team Collaborator · NXT24 N2.
Run:  streamlit run app.py
Each tab calls one module; modules marked PLACEHOLDER are filled in step by step.
"""
import json

from pathlib import Path

import pandas as pd
import streamlit as st
import streamlit.components.v1 as components

from core import brand_kit
from core.audit import AuditLog
from core.contracts import ADAPT_MARKETS, MARKETS
from core.data import inventory, load_creators, load_master_assets, load_posts, load_rules
from core.llm import llm_label
from modules import checker, claim_translations, creators, insights, localize, pipeline, preview, review, video_render

st.set_page_config(page_title="Solvane Localization Copilot", layout="wide")

if "audit" not in st.session_state:
    st.session_state.audit = AuditLog()
    st.session_state.reviews = review.ReviewStore()
    st.session_state.drafts = {}      # (market, asset_id) -> (draft, changes)
    st.session_state.audit.add("System", "App started", llm_label())
audit: AuditLog = st.session_state.audit
reviews: review.ReviewStore = st.session_state.reviews
rules = load_rules()

with st.sidebar:
    st.header("Setup")
    st.caption(f"LLM: **{llm_label()}**")
    st.caption(f"Rules: **{rules['source']}**")
    st.caption(f"Assets: **{brand_kit.kit_status()}**")
    market = st.selectbox("Market", MARKETS, index=MARKETS.index("IN"),
                          help="GB is the released reference: creators only. BR, AE, IN, JP: creators + localized creative.")

st.title("HydraVeil™ launch: the right local voices, the same brand")
st.caption("Creator shortlist → content insights → localized creative → compliance check → two approvals → audit log")

def show_html(html_: str, height: int) -> None:
    """Show trusted, escaped HTML (our previews). st.iframe on new Streamlit, components.html on old."""
    if hasattr(st, "iframe"):
        st.iframe(html_, height=height)
    else:
        components.html(html_, height=height, scrolling=False)


def render_and_store(market: str, asset_id: str, draft: dict) -> None:
    """Burn the localized text into a new MP4 and remember it for this draft version."""
    try:
        with st.spinner("Rendering the localized MP4…"):
            out = video_render.render_mp4(draft)
        st.session_state[f"mp4-{market}-{asset_id}"] = (draft["version"], str(out))
        audit.add("Video renderer", "MP4 created", out.name)
    except video_render.FontsMissing as e:
        st.error(str(e))
    except Exception as e:
        st.error(f"MP4 render failed: {type(e).__name__}: {e}")


tabs = st.tabs(["Brief & data", "Creators", "Insights", "Localize", "Compliance", "Review", "Audit log"])

with tabs[0]:
    st.subheader("Data pack inventory")
    st.dataframe(pd.DataFrame(inventory()), hide_index=True, width="stretch")
    c1, c2 = st.columns(2)
    c1.write("**Taglines (M03)**")
    c1.json(rules["taglines"])
    c2.write("**Disclosure labels (M05)**")
    c2.json(rules["labels"])
    st.write(f"Creators loaded: {len(load_creators())} · posts: {len(load_posts())} · master assets: {len(load_master_assets())}")

with tabs[1]:
    st.subheader(f"Creator shortlist · {market}")
    res = creators.shortlist(market)
    if not res:
        st.info(f"No creator data for {market} yet. Add the data pack to data_pack/.")
    else:
        top = [r for r in res if r["status"] == "shortlisted"]
        rej = [r for r in res if r["status"] == "rejected"]
        reserve = [r for r in res if r["status"] == "reserve"]
        m1, m2, m3, m4 = st.columns(4)
        m1.metric("Profiles checked", len(res))
        m2.metric("Rejected", len(rej))
        m3.metric("Eligible", len(top) + len(reserve))
        m4.metric("Shortlisted", f"{len(top)} of {rules['creator_counts'].get(market, 5)}")
        st.write("**Shortlist (ranked)**")
        st.dataframe(pd.DataFrame([{"rank": r["rank"], "creator": r["name"], "id": r["creator_id"], "score": r["score"],
                                    **r["score_breakdown"], "why they fit": r["reason"],
                                    "evidence (permitted posts)": ", ".join(r["evidence_post_ids"])} for r in top]),
                     hide_index=True, width="stretch")
        st.write("**Rejected, with the rule each failed**")
        st.dataframe(pd.DataFrame([{"creator": r["name"], "id": r["creator_id"], "reason": r["reason"],
                                    "failed rules": ", ".join(r["failed_rules"])} for r in rej]),
                     hide_index=True, width="stretch")
        if reserve:
            st.caption("Reserve (eligible, ranked below the shortlist): "
                       + ", ".join(f"{r['name']} (#{r['rank']})" for r in reserve))
        key = f"logged-creators-{market}"
        if key not in st.session_state:
            st.session_state[key] = True
            audit.add("Creator agent", "Shortlist built", f"{market}: {len(res)} checked, {len(rej)} rejected, {len(top)} shortlisted")

with tabs[2]:
    st.subheader(f"Content insights · {market}")
    rows = insights.insights(market)
    st.dataframe(pd.DataFrame(rows), hide_index=True, width="stretch")
    st.write(insights.summary(market, rows))

with tabs[3]:
    st.subheader(f"Localize · {market}")
    masters = load_master_assets()
    if market not in ADAPT_MARKETS:
        st.info("GB is already approved and released (the reference). Pick BR, AE, IN or JP to localize.")
    else:
        c1, c2 = st.columns(2)
        asset_id = c1.selectbox("Master asset", [a["asset_id"] for a in masters])
        langs = rules["languages"][market]
        default_lang = next((i for i, l in enumerate(langs) if not l.startswith("en")), 0)
        language = c2.selectbox("Language", langs, index=default_lang)
        if st.button("Localize with Bedrock", type="primary"):
            with st.spinner("Localization agent is adapting the master…"):
                d, ch = localize.localize(market, asset_id, language)
            st.session_state.drafts[(market, asset_id)] = (d, ch)
            audit.add("Localization agent", "Draft created",
                      f"{market} {asset_id} {language} v{d['version']} ({d.get('llm_source')}); {len(ch)} changes logged")
            if d.get("pending_legal"):
                audit.add("Localization agent", "Claim translations proposed",
                          f"{market} {language}: {', '.join(d['pending_legal'])} need legal approval")
            if asset_id in preview.VIDEO_LAYOUT:       # videos: burn the localized text into a new MP4
                render_and_store(market, asset_id, d)
        if (market, asset_id) in st.session_state.drafts:
            draft, changes = st.session_state.drafts[(market, asset_id)]
            if draft.get("llm_source") != "llm":
                st.warning(f"Bedrock not used ({draft.get('llm_error')}). Free text is the master text, not translated.")
            if draft.get("pending_legal"):
                st.info("Proposed claim translations (Bedrock) for " + ", ".join(draft["pending_legal"])
                        + ". Numbers were checked against the English. Release needs LEGAL approval in the Review tab.")
            master = next(a for a in masters if a["asset_id"] == asset_id)
            locked = {"label", "claim", "qualifier", "chip", "tagline", "endcard"}
            st.write(f"**Master vs {market} ({draft['language']})** · 🔒 = filled by code from brand rules, never by the LLM")
            mo = {(o["role"], o.get("claim_id")): o for o in master["on_screen"]}
            rows = []
            for o in draft["on_screen"]:
                m = mo.get((o["role"], o.get("claim_id")), {})
                rows.append({"": "🔒" if o["role"] in locked else "✎",
                             "element": o["role"] + (f" {o['claim_id']}" if o.get("claim_id") else ""),
                             "master": m.get("text", ""), market: o["text"],
                             "time (s)": f"{o['start']}–{o['end']}" if draft["duration"] else "static",
                             "legal": "pending" if o.get("pending_legal") else ""})
            for k in ("hook", "cta", "caption"):
                rows.append({"": "✎", "element": k, "master": master["fields"].get(k, ""),
                             market: draft["fields"][k], "time (s)": "", "legal": ""})
            st.dataframe(pd.DataFrame(rows), hide_index=True, width="stretch")
            attention = [c for c in changes if c["field"] == "rules" and "PENDING_LEGAL" not in c["reason"]]
            if attention:
                st.warning("Needs attention before approval:\n\n" + "\n".join(f"- {c['reason']}" for c in attention))
            st.write(f"**Change log** ({len(changes)} entries)")
            st.dataframe(pd.DataFrame([c for c in changes if c["field"] != "rules"]), hide_index=True, width="stretch")
            st.write("**Master vs localized creative**")
            p1, p2 = st.columns(2)
            media = brand_kit.master_media(asset_id)
            with p1:
                st.caption(f"Master · {master['format']}")
                if media is None:
                    st.info("Brand kit not found: unzip it into vybe/brand_kit/")
                elif media.suffix == ".mp4":
                    st.video(str(media), loop=True, autoplay=True, muted=True)
                else:
                    st.image(str(media), width=300)
            with p2:
                if asset_id in preview.VIDEO_LAYOUT:
                    mp4 = st.session_state.get(f"mp4-{market}-{asset_id}")
                    if mp4 and mp4[0] == draft["version"]:
                        st.caption(f"Localized MP4 · {Path(mp4[1]).name}")
                        st.video(mp4[1], loop=True, autoplay=True, muted=True)
                        with open(mp4[1], "rb") as fh:
                            st.download_button("Download localized MP4", fh.read(), Path(mp4[1]).name, "video/mp4",
                                               key=f"dl-{market}-{asset_id}-{draft['version']}")
                    elif st.button(f"Render MP4 for v{draft['version']}", key=f"rr-{market}-{asset_id}-{draft['version']}"):
                        render_and_store(market, asset_id, draft)
                        st.rerun()
                else:
                    show_html(*preview.render(draft))   # statics and the A02 script

with tabs[4]:
    st.subheader(f"Compliance · {market}")
    st.caption("Pure code checks: M01–M06, approved claims per market, banned terms, competitors. "
               "block = must fix · warn = human look · cannot_check = the tool cannot verify, a person must")
    mine = {k: v for k, v in st.session_state.drafts.items() if k[0] == market}
    if not mine:
        st.info("Localize an asset first.")
    for (m, a), (draft, changes) in mine.items():
        findings = checker.check(draft)
        ok = checker.passes(findings)
        with st.container(border=True):
            st.markdown(f"**{a} v{draft['version']} ({draft['language']})** · "
                        + (":green[passes: no blocking findings]" if ok else
                           f":red[{sum(f['severity'] == 'block' for f in findings)} blocking finding(s)]")
                        + (" · :orange[planted demo violation]" if draft.get("planted") else ""))
            order = {"block": 0, "warn": 1, "cannot_check": 2}
            st.dataframe(pd.DataFrame(sorted(findings, key=lambda f: order[f["severity"]]))[
                ["severity", "rule_id", "field", "expected", "actual"]], hide_index=True, width="stretch")
            b1, b2 = st.columns(2)
            if b1.button("Check and auto-fix (max 3 tries)", key=f"fix-{m}-{a}", type="primary", disabled=ok):
                with st.spinner("Sending fixable findings back to the localization agent…"):
                    res = pipeline.run(m, a, draft["language"], first_draft=(draft, changes))
                st.session_state.drafts[(m, a)] = (res["draft"], res["changes"])
                for h in res["history"]:
                    audit.add("Compliance checker", "Checked", f"{m} {a} v{h['version']}: "
                              + ("pass" if h["passed"] else f"{sum(f['severity'] == 'block' for f in h['findings'])} blocking"))
                audit.add("Pipeline", res["status"], f"{m} {a} → v{res['draft']['version']} {res['escalation_reason']}")
                st.session_state[f"result-{m}-{a}"] = res
                st.rerun()
            if b2.button("Plant a violation (demo)", key=f"plant-{m}-{a}"):
                st.session_state.drafts[(m, a)] = (pipeline.plant_violation(draft), changes)
                audit.add("Demo", "Violation planted", f"{m} {a}: misspelled product name, banned terms in caption")
                st.rerun()
            res = st.session_state.get(f"result-{m}-{a}")
            if res:
                st.write("Attempts: " + " → ".join(f"v{h['version']} {'✅' if h['passed'] else '❌'}" for h in res["history"]))
                if res["status"] == "escalate":
                    st.error(f"Escalated to a human: {res['escalation_reason']}")

with tabs[5]:
    st.subheader(f"Review · {market}")
    st.caption("Release needs brand AND market approval, plus LEGAL when a claim uses a new (proposed) translation. "
               "Approval is locked while blocking compliance findings remain.")
    for (m, a), (draft, _) in {k: v for k, v in st.session_state.drafts.items() if k[0] == market}.items():
        ok = checker.passes(checker.check(draft))
        props = claim_translations.get(draft["language"])
        pending_keys = [k for k, v in props.items() if v["status"] == "proposed"]
        with st.container(border=True):
            version = draft["version"]
            latest = reviews.latest(m, a, version)
            status = latest["decision"] if latest else None
            st.write(f"**{a}** v{version} ({draft['language']}) · status: {status or 'none'}")
            if pending_keys:
                st.warning("Proposed translations pending approval for " + ", ".join(draft.get("pending_legal", [])))
                src = claim_translations.english_sources(rules)
                st.dataframe(pd.DataFrame([{"claim": k, "approved English": src.get(k, ""),
                                            f"proposed {draft['language']}": v["text"], "status": v["status"]}
                                           for k, v in props.items()]), hide_index=True, width="stretch")
            if not ok:
                st.warning("Locked: fix the blocking compliance findings first.")

            reject_pending_key = f"reject-pending-{m}-{a}-{version}"
            b1, b2 = st.columns(2)
            if b1.button("Approve", key=f"ap-{m}-{a}-{version}", disabled=not ok or status == "reject"):
                reviews.decide(m, a, version, "demo-reviewer", "approve")
                audit.add("Reviewer", "Approved", f"{m} {a} v{version}")
                if pending_keys:
                    claim_translations.approve(draft["language"], pending_keys, "demo-reviewer")
                    audit.add("Reviewer", "Claim translations approved", f"{draft['language']}: {', '.join(pending_keys)}")
                st.session_state.pop(reject_pending_key, None)
                st.rerun()
            if b2.button("Reject", key=f"rej-{m}-{a}-{version}", disabled=status == "approve"):
                st.session_state[reject_pending_key] = True

            if st.session_state.get(reject_pending_key):
                reason = st.text_input("Reason for rejection", key=f"reason-{m}-{a}-{version}")
                if st.button("Submit rejection", key=f"submit-rej-{m}-{a}-{version}"):
                    if reason.strip():
                        reviews.decide(m, a, version, "demo-reviewer", "reject", reason.strip())
                        audit.add("Reviewer", "Rejected", f"{m} {a} v{version}: {reason.strip()}")
                        st.session_state.pop(reject_pending_key, None)
                        st.rerun()
                    else:
                        st.warning("Please provide a reason.")
            elif status == "reject":
                st.write(f"Rejected with reason: {latest['comment']}")

            released = ok and reviews.can_release(m, a, version)
            st.write("Release:", "🔓 unlocked" if released else "🔒 locked")

with tabs[6]:
    st.dataframe(pd.DataFrame(audit.rows), hide_index=True, width="stretch")
    st.download_button("Download audit log (CSV)", audit.to_csv(), "audit_log.csv")
