# Solvane HydraVeil™ localization copilot · Team Collaborator · NXT24 N2

## Start (every developer)

```bash
pip install -r requirements.txt
cp .env.example .env        # add BEDROCK_MODEL_ID after `aws configure` + `python check_bedrock.py`
streamlit run app.py
pytest -q                   # must stay green before every commit
```

**Brand kit (videos, statics, photos):** unzip the organisers' brand kit into `brand_kit/` (any folder name inside it is fine; the app looks for `05_Master_Campaign`). The sidebar shows "brand kit found" when it is in place. Master videos play in the Localize tab, with the localized text overlaid on the same scene timings. Statics are composed with the market's lifestyle photo.

**Localized MP4s:** clicking **Localize with Bedrock** on A01 (15 s) or A03 (6 s) also renders `exports/<market>_<asset>_<language>_v<n>.mp4`: the master footage with every super replaced by the localized text, at the same scene timings. A `.json` file next to it lists exactly which text appears when. Fonts are in `.fonts/` (Noto + Bodoni Moda, SIL OFL; IPAexGothic, IPA licence). Re-download them with `python tools/get_fonts.py`.

**Claims in the local language:** when `brand_rules.json` has no approved translation (for example hi-IN), Bedrock proposes one. The tool rejects any proposal whose numbers differ from the English, stores it in `stubs/claim_proposals.json`, marks the draft "legal pending", and release then needs **legal** approval too. Legal approval marks the proposal approved for future drafts.

**Sample data:** `stubs/creators.csv` (120 creators, 24 per market) and `stubs/posts.csv` (150 posts) are synthetic, made by `python tools/generate_sample_data.py`. In each market, 8 creators each fail one planted brief rule (`planted_failure` column).

The app runs today on **placeholder data** in `stubs/`. When the organisers' data pack arrives, copy it into `data_pack/` (keep its folders). The loader prefers it automatically, and the **Brief & data** tab shows which files came from the pack and which are still stubs.

## Who owns what

| Dev | File(s) | Function the app calls | Returns |
|---|---|---|---|
| 1 Platform | `core/data.py`, `core/llm.py`, `app.py` | `load_rules()`, `call_json()` | `rules` contract; LLM JSON with offline fallback |
| 2 Creators | `modules/creators.py` | `shortlist(market)` | list of `creator_result` |
| 3 Localization | `modules/localize.py` | `localize(market, asset_id)` | `asset_draft`, list of `change_log` |
| 4 Compliance | `modules/checker.py` | `check(draft)` | list of `finding` (empty = pass) |
| 5 Review + audit | `modules/review.py`, `core/audit.py` | `ReviewStore.decide()`, `can_release()` | `review_decision` records |
| 6 Insights + preview | `modules/insights.py`, `modules/preview.py` | `insights(market)`, `render(draft)` | insight rows; HTML |

All six shapes live in `core/contracts.py`. **Change a contract only after telling the team.**

## Rules of the build

- Code decides (eligibility, claims, banned terms, timings); the LLM only writes text from evidence it is given.
- Claims, taglines and labels are inserted by code from `rules`, never written by the LLM.
- Every LLM call goes through `core/llm.py` (`call_json` never crashes; it returns the fallback when offline).
- Commit at least hourly. Keep `pytest` green.

## Placeholder data (fictional)

The brand rules in `stubs/stub_rules.json` come from the brief and guidelines. They include the Arabic tagline, the #إعلان label and the Arabic banned terms read from the guideline pages. Approved claim translations for pt-BR, ar-AE, hi-IN and ja-JP are **not** in the PDFs. Until the real `campaign/brand_rules.json` arrives, the agent keeps the approved English wording (IN, AE) or shows a ⟦marker⟧ (BR, JP), and the checker flags it.

The A02 30-second master script is not in the brand kit. `stubs/master_assets.json` builds it from the approved A01 lines and says so in its `source` field.

## Vybe web UI (HTML front end + Python agents)

```bash
pip install -r requirements.txt
python server.py                     # serves ui/ and the API on port 8000
```
Open `http://localhost:8000/`, or on the Code Editor machine `<editor address>/proxy/8000/` (keep the final slash).

- `ui/` is the Vybe HTML app. `ui/js/api.js` connects it to Python: creators, eligibility and scores (`creators.py`); patterns (`insights.py` + posts); brand rules; **Localize with Bedrock** (`localize.py` + claim proposals) with **MP4 rendering** (`video_render.py`) shown in the preview; Brand check adds the independent Python checker (`checker.py`); legal approval approves the Python claim proposals; every UI event also goes to the Python audit log (`/api/audit.csv`).
- If the server is not running, the HTML still opens on its own in its built-in simulation mode.
- The Streamlit app (`streamlit run app.py`) still works as a backup.
# creator-intelligence
