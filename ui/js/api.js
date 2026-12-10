/* Vybe · Python bridge
 * Connects the Vybe UI to the Python agents behind server.py. Loaded after engine.js and
 * before app.js. If the API cannot be reached, the UI keeps its built-in simulation.
 *
 *  - Creators, eligibility, scores, evidence  <- creators.py   (GET api/bootstrap)
 *  - Patterns                                 <- posts + insights.py
 *  - Labels, taglines, banned terms, claims   <- brand rules (fixes the UAE label)
 *  - "Localize with Bedrock"                  <- localize.py + claim proposals + video_render.py (MP4s)
 *  - Brand check                              <- UI rules + independent Python checker (checker.py)
 *  - Legal approval                           -> approves Python claim proposals
 *  - Audit                                    -> every UI event also goes to the Python audit log
 */
(function (CL) {
  const PY = (CL.PY = { on: false, creators: {}, findings: {}, busy: {}, checking: {}, status: {}, error: '' });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const deep = (x) => JSON.parse(JSON.stringify(x));
  const S = () => CL.state;
  const rerender = () => { if (CL.render) CL.render(); };
  const toast = (msg, bad) => { if (CL.toast) CL.toast(msg, bad); };

  async function api(path, body) {
    const r = await fetch('api/' + path, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' });
    if (!r.ok) {
      let msg = r.status + ' ' + r.statusText;
      try { const j = await r.json(); msg = j.detail || msg; } catch (e) { /* not JSON */ }
      throw new Error(msg);
    }
    return r.json();
  }

  // ---------------------------------------------------------------- bootstrap
  function applyBootstrap(b) {
    PY.on = true;
    PY.status = b.status;
    Object.keys(b.markets).forEach((m) => {
      const x = b.markets[m];
      Object.assign(CL.MARKETS[m], { name: x.name, langs: x.langs, label: x.label, tagline: x.tagline, claims: x.claims, creators: x.creators });
      CL.SHORTLIST_SIZE[m] = x.creators;
      if (CL.DRAFTS[m]) { CL.DRAFTS[m].label = x.label; CL.DRAFTS[m].tagline = x.tagline; }
    });
    CL.BANNED = b.banned;
    CL.COMPETITORS = b.competitors;
    CL.CREATORS = b.creators.map((x) => x.creator);
    b.creators.forEach((x) => { PY.creators[x.creator.id] = x; });
    CL.PATTERNS = b.patterns;
    CL.LIMITATIONS = [
      'Creator and post data are synthetic team test data (120 creators, 150 posts); no live platform data was used.',
      'Eligibility, scores and evidence come from the Python creator agent; patterns from the posts data.',
      'Claim wording outside English uses approved translations from brand_rules.json when present; otherwise Bedrock proposals, which need legal approval before release.',
      'Brand checks run twice: the UI rules and an independent Python checker (M01–M06, claims, banned terms, timings).',
      'Localized MP4s are rendered from the master footage; human approval is required before anything is released.'
    ];
  }

  CL.pyReady = api('bootstrap')
    .then(applyBootstrap)
    .catch((e) => { PY.error = String(e.message || e); console.warn('Vybe: Python API not reachable, using the built-in simulation.', e); });

  // Python is the source of truth for eligibility and score when it is connected.
  const origEvaluate = CL.evaluate;
  const origScore = CL.score;
  CL.evaluate = (c) => (PY.creators[c.id] ? PY.creators[c.id].evaluate : origEvaluate(c));
  CL.score = (c) => (PY.creators[c.id] ? PY.creators[c.id].score : origScore(c));

  // Saved Bedrock drafts survive a page reload.
  const origInit = CL.init;
  CL.init = function () {
    const st = origInit();
    st.py = st.py || { drafts: {}, renders: {}, meta: {}, lang: {} };
    Object.keys(st.py.drafts).forEach((m) => { CL.DRAFTS[m] = deep(st.py.drafts[m]); });
    Object.keys(st.py.meta).forEach((m) => {
      CL.MARKETS[m].translation = (st.py.meta[m].pending_legal || []).length ? 'placeholder' : 'approved';
    });
    if (PY.on) CL.MARKET_ORDER.filter((m) => !CL.MARKETS[m].reference).forEach((m) => pyCheck(m, true));
    return st;
  };

  // ---------------------------------------------------------------- audit mirror
  const origAudit = CL.audit;
  CL.audit = function (type, market, detail, actor) {
    origAudit(type, market, detail, actor);
    if (PY.on) api('audit', { type, market: market || 'all', detail, actor: actor || (S() && S().user) || 'UI' }).catch(() => {});
  };
  const pyAudit = (m, detail) => origAudit('python', m, detail, 'Python agents');

  // ---------------------------------------------------------------- language
  function langFor(m) {
    const M = CL.MARKETS[m];
    const saved = S().py && S().py.lang[m];
    if (saved && M.langs.indexOf(saved) > -1) return saved;
    return M.langs.find((l) => l.indexOf('en') !== 0) || M.langs[0];
  }
  const sig = (m) => JSON.stringify({ c: S().localize[m], t: S().timing[m] });

  // ---------------------------------------------------------------- Python checker (Brand check)
  let timers = {};
  function pyCheck(m, now) {
    if (!PY.on || CL.MARKETS[m].reference) return;
    clearTimeout(timers[m]);
    timers[m] = setTimeout(async () => {
      PY.checking[m] = true;
      try {
        const r = await api('check', { market: m, language: langFor(m), copy: S().localize[m], timing: S().timing[m] });
        PY.findings[m] = r.findings;
      } catch (e) { PY.findings[m] = null; }
      PY.checking[m] = false;
      rerender();
    }, now ? 0 : 500);
  }
  ['editField', 'editChip', 'setTiming', 'applyFix'].forEach((fn) => {
    const orig = CL[fn];
    CL[fn] = function () { const out = orig.apply(this, arguments); const m = typeof arguments[0] === 'string' ? arguments[0] : S().ui.localizeMarket; pyCheck(m); return out; };
  });

  // A Python finding is shown unless the UI already shows a breach for the same rule AND the same field.
  const uiKey = (x) => {
    if (/^CL-|^BANC-/.test(x.id)) return (/^CL-/.test(x.id) ? 'CLAIM' : 'BANNED') + '|chip';
    if (/^BAN-/.test(x.id)) return 'BANNED|' + x.id.slice(4);
    return ({ M01: 'M01|productLine', M03: 'M03|tagline', M05: 'M05|label', M06: 'M06|chip', M04: 'M04|qualifier',
      M02: 'M02|timing', COMP: 'COMPETITOR|*' })[x.id] || x.id + '|*';
  };
  const pyField = (f) => {
    const x = f.field;
    if (/^vo_lines/.test(x)) return 'voice-over';
    if (/chip|^on_screen\.C0[2-6]$|^on_screen$/.test(x)) return 'chip';
    if (/product/.test(x)) return 'productLine';
    if (/qualifier/.test(x)) return f.rule_id === 'M04' && /s$/.test(f.actual) ? 'timing' : 'qualifier';
    if (/claim|C01/.test(x)) return 'claim';
    if (/endcard/.test(x)) return 'timing';
    return x.replace('on_screen.', '');
  };
  const PY_LABEL = { M01: 'Product name HydraVeil™ in every text', M02: 'End card holds final 1.5 s', M03: 'Approved tagline',
    M04: 'C01 qualifier ≥ 2 s while the claim shows', M05: 'Paid-partnership label', M06: 'Dermatologist tested in every asset',
    CLAIM: 'Approved claims and wording', BANNED: 'Banned terms (caption, voice-over, all copy)', COMPETITOR: 'No competitor names',
    PLACEHOLDER: 'No unfilled placeholders', MISSING_APPROVED_TEXT: 'Approved translation present' };
  const origAll = CL.allRules;
  CL.allRules = function (m) {
    const r = origAll(m);
    const f = PY.findings[m];
    if (!PY.on || CL.MARKETS[m].reference) return r;
    if (!f) {
      r.copyRules.push({ id: 'PY', label: 'Independent Python checker', status: 'warn', detail: PY.checking[m] ? 'Checking…' : 'Not run yet', fix: null });
      r.warns += 1;
      return r;
    }
    const uiBreach = new Set(r.copyRules.concat(r.timing).filter((x) => x.status === 'breach').map(uiKey));
    let added = 0;
    f.filter((x) => x.severity === 'block').forEach((x, i) => {
      const fld = pyField(x);
      if (uiBreach.has(x.rule_id + '|' + fld) || uiBreach.has(x.rule_id + '|*')) return;   // already shown by the UI
      r.copyRules.push({ id: 'PY-' + x.rule_id + '-' + i, label: `Python checker · ${x.rule_id} · ${PY_LABEL[x.rule_id] || ''}`,
        status: 'breach', detail: `${x.asset_id} ${x.field}: expected ${x.expected}; found ${x.actual}`, fix: null });
      added += 1;
    });
    r.breaches += added;
    const pending = f.filter((x) => x.rule_id === 'CLAIM_PENDING_LEGAL').length;
    r.copyRules.push({ id: 'PY', label: 'Independent Python checker (M01–M06, claims, banned terms, timings)',
      status: f.some((x) => x.severity === 'block') ? 'warn' : 'pass',
      detail: f.some((x) => x.severity === 'block') ? `${f.filter((x) => x.severity === 'block').length} finding(s); new ones listed above`
        : `No blocking findings${pending ? `; ${pending} proposed translation(s) await legal` : ''}`, fix: null });
    return r;
  };

  // ---------------------------------------------------------------- legal approval
  const origAct = CL.act;
  CL.act = function (market, role, action, who, note) {
    const res = origAct(market, role, action, who, note);
    if (res && res.ok && PY.on && role === 'legal' && action === 'approve') {
      api('legal_approve', { market, language: langFor(market) })
        .then((r) => { if (r.approved.length) pyAudit(market, `Legal approved proposed claim translations: ${r.approved.join(', ')}`); pyCheck(market, true); })
        .catch(() => {});
    }
    return res;
  };

  // ---------------------------------------------------------------- Localize with Bedrock
  function applyLocalize(m, r) {
    const st = S();
    st.py = st.py || { drafts: {}, renders: {}, meta: {}, lang: {} };
    CL.DRAFTS[m] = deep(r.copy);
    st.py.drafts[m] = deep(r.copy);
    st.localize[m] = deep(r.copy);
    Object.keys(r.timing).forEach((v) => { st.timing[m][v] = Object.assign({}, st.timing[m][v] || {}, r.timing[v]); });
    const now = new Date().toISOString();
    st.changeLog[m] = r.changes.map((c, i) => ({ id: 'py' + Date.now() + i, at: now, field: c.field, before: c.before, after: c.after, reason: c.reason }));
    st.py.meta[m] = { version: r.version, language: r.language, source: r.llm_source, error: r.llm_error,
      pending_legal: r.pending_legal, at: now, notes: r.notes, render_errors: r.render_errors };
    st.py.renders[m] = Object.assign({}, r.renders, { sig: sig(m) });
    CL.MARKETS[m].translation = r.pending_legal.length ? 'placeholder' : 'approved';
    PY.findings[m] = r.findings;
    CL.touch(m, 'New Bedrock draft');
    pyAudit(m, `Bedrock draft v${r.version} (${r.language}, ${r.llm_source})${r.pending_legal.length ? '; legal needed for ' + r.pending_legal.join(', ') : ''}`);
    Object.keys(r.renders).forEach((v) => pyAudit(m, `MP4 rendered: ${r.renders[v].file}`));
    CL.save();
  }

  async function pyLocalize(m) {
    PY.busy[m] = 'Bedrock is localizing and rendering the MP4s…';
    rerender();
    try {
      const r = await api('localize', { market: m, language: langFor(m) });
      applyLocalize(m, r);
      if (r.llm_source !== 'llm') toast(`Bedrock not used (${r.llm_error || 'offline'}): master text kept`, true);
      else toast(`${m} localized with Bedrock · v${r.version}${r.render_errors.length ? ' · MP4 failed' : ' · MP4s ready'}`);
    } catch (e) { toast('Localize failed: ' + e.message, true); }
    PY.busy[m] = '';
    rerender();
  }

  async function pyRender(m) {
    PY.busy[m] = 'Rendering the MP4s from the current copy…';
    rerender();
    try {
      const r = await api('render', { market: m, language: langFor(m), copy: S().localize[m], timing: S().timing[m] });
      S().py.renders[m] = Object.assign({}, r.renders, { sig: sig(m) });
      S().py.meta[m] = Object.assign({}, S().py.meta[m] || {}, { render_errors: r.render_errors });
      PY.findings[m] = r.findings;
      Object.keys(r.renders).forEach((v) => pyAudit(m, `MP4 re-rendered: ${r.renders[v].file}`));
      CL.save();
      toast(r.render_errors.length ? 'MP4 render failed: ' + r.render_errors[0] : `${m} MP4s re-rendered`, !!r.render_errors.length);
    } catch (e) { toast('Render failed: ' + e.message, true); }
    PY.busy[m] = '';
    rerender();
  }

  // Bar shown on the Localize screen (called from app.js)
  CL.pyLocalizeCard = function (m) {
    const M = CL.MARKETS[m];
    if (M.reference) return '';
    if (!PY.on) {
      return `<div class="card sand" style="margin-bottom:16px;padding:12px 16px"><span class="badge b-sim">Simulation</span>
        <span class="small">Python API not connected${PY.error ? ` (${esc(PY.error)})` : ''}. Start <b>python server.py</b> and open this page from it.</span></div>`;
    }
    const meta = (S().py && S().py.meta[m]) || null;
    const rend = (S().py && S().py.renders[m]) || null;
    const stale = rend && rend.sig !== sig(m);
    const langs = M.langs.map((l) => `<option value="${esc(l)}" ${l === langFor(m) ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const busy = PY.busy[m];
    const status = busy ? `<b>${esc(busy)}</b>`
      : meta ? `Draft <b>v${meta.version}</b> · ${esc(meta.language)} · ${meta.source === 'llm' ? 'written by Bedrock' : 'Bedrock not used: ' + esc(meta.error || 'offline')}${(meta.pending_legal || []).length ? ` · <span class="badge b-warn">legal: ${esc(meta.pending_legal.join(', '))}</span>` : ''}${rend ? (stale ? ' · <span class="badge b-warn">MP4 out of date</span>' : ' · <span class="badge b-pass">MP4s ready</span>') : ''}`
      : 'No Bedrock draft yet. The copy below is the built-in sample draft.';
    const errs = meta && (meta.render_errors || []).length ? `<div class="small" style="color:var(--breach);margin-top:6px">${esc(meta.render_errors.join(' · '))}</div>` : '';
    return `<div class="card sand" style="margin-bottom:16px;padding:14px 18px">
      <div class="row" style="gap:12px;align-items:center;flex-wrap:wrap">
        <span class="badge b-obs">Python · Bedrock</span>
        <label class="small" style="display:flex;gap:6px;align-items:center">Language
          <select data-pyl="lang" data-m="${m}" ${busy ? 'disabled' : ''}>${langs}</select></label>
        <button type="button" class="btn dew sm" data-act="py-localize" data-m="${m}" ${busy ? 'disabled' : ''}>${meta ? 'Localize again with Bedrock' : 'Localize with Bedrock'}</button>
        ${meta ? `<button type="button" class="btn ghost sm" data-act="py-render" data-m="${m}" ${busy ? 'disabled' : ''}>Re-render MP4s</button>` : ''}
        <span class="small" style="flex:1;min-width:240px">${status}</span>
      </div>${errs}</div>`;
  };

  // Preview slot: show the rendered MP4 for video variants (called from app.js)
  CL.pyPreview = function (m, variant) {
    if (!PY.on || variant.kind !== 'video') return '';
    const rend = S().py && S().py.renders[m];
    const r = rend && rend[variant.id];
    if (!r) return '';
    const stale = rend.sig !== sig(m);
    return `<div class="thumb" style="aspect-ratio:9/16;overflow:hidden;border-radius:12px;background:#000">
        <video src="${esc(r.url)}" controls autoplay muted loop playsinline style="width:100%;height:100%;object-fit:cover;display:block"></video></div>
      <div class="row small" style="margin-top:8px;gap:8px;flex-wrap:wrap;align-items:center">
        <span class="badge ${stale ? 'b-warn' : 'b-pass'}">${stale ? 'Out of date: copy or timing changed' : 'Rendered MP4'}</span>
        <a class="btn ghost sm" href="${esc(r.url)}" download="${esc(r.file)}">Download ${esc(r.file)}</a>
        ${stale ? `<button type="button" class="btn dew sm" data-act="py-render" data-m="${m}">Re-render</button>` : ''}
      </div>`;
  };

  // Clicks and changes for the bridge's own controls (app.js ignores unknown actions)
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-act^="py-"]');
    if (!el || el.disabled) return;
    const m = el.dataset.m;
    if (el.dataset.act === 'py-localize') pyLocalize(m);
    if (el.dataset.act === 'py-render') pyRender(m);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset && el.dataset.pyl === 'lang') {
      S().py = S().py || { drafts: {}, renders: {}, meta: {}, lang: {} };
      S().py.lang[el.dataset.m] = el.value;
      CL.save();
      rerender();
    }
  });
})(window.CL);
