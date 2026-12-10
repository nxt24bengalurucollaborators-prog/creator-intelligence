/* Vybe · screens, routing and events. Depends on data.js and engine.js. */
(function (CL) {
  const S = () => CL.state;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Math.round(n).toLocaleString('en-GB');
  const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));
  const ROUTES = ['intake', 'brief', 'discover', 'creator', 'shortlist', 'patterns', 'localize', 'check', 'review', 'export', 'results', 'audit', 'dashboard'];
  const STEP = { intake: 0, brief: 1, discover: 2, creator: 2, shortlist: 3, patterns: 4, localize: 5, check: 6, review: 7, export: 8, results: 9, audit: 10, dashboard: 11 };
  const LABEL = { intake: 'Brand brief', results: 'Campaign results', brief: 'Campaign brief', discover: 'Creator discovery', creator: 'Creator profile', shortlist: 'Shortlist', patterns: 'Pattern analysis', localize: 'Localize workspace', check: 'Brand check', review: 'Review and approve', export: 'Export pack', audit: 'Audit log', dashboard: 'Dashboard' };
  const ICON = { brief: '✎', discover: '◎', creator: '◉', shortlist: '≡', patterns: '∿', localize: '⇄', check: '✓', review: '✔', export: '⇩', audit: '☰', dashboard: '▦' };

  let toastTimer = null;
  function toast(msg, bad) {
    const wrap = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast' + (bad ? ' bad' : '');
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }
  function download(name, mime, text) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  const route = () => {
    const h = (location.hash || '#/brief').replace(/^#\//, '');
    const parts = h.split('/');
    let name = ROUTES.indexOf(parts[0]) > -1 ? parts[0] : 'brief';
    // Nothing else opens until the brand brief is read
    if (!(S().intake && S().intake.done) && name !== 'intake') { name = 'intake'; history.replaceState(null, '', '#/intake'); }
    return { name, arg: parts[1] || null };
  };

  const statusBadge = (st) => {
    const map = { released: ['b-pass', 'Released'], reference: ['b-obs', 'Reference'], pending: ['b-info', 'Awaiting review'], changes: ['b-warn', 'Changes requested'], rejected: ['b-breach', 'Rejected'], blocked: ['b-breach', 'Blocked by breaches'], draft: ['b-info', 'Draft'] };
    const [c, t] = map[st] || map.draft;
    return `<span class="badge ${c}">${t}</span>`;
  };
  const simBadge = () => (CL.PY && CL.PY.on
    ? '<span class="badge b-obs" title="Scored by the Python agents on synthetic team test data">Python · synthetic data</span>'
    : '<span class="badge b-sim">Simulated</span>');
  const obsBadge = () => '<span class="badge b-obs">Observed</span>';
  const pct = (x) => Math.max(0, Math.min(100, x));

  // Sidebar groups: the Creator profile page is reached from a creator card, so it is not a menu item
  const NAV_GROUPS = [
    { title: 'Brief', items: ['brief'] },
    { title: 'Find creators', items: ['discover', 'shortlist', 'patterns'] },
    { title: 'Create', items: ['localize'] },
    { title: 'Approve', items: ['check', 'review'] },
    { title: 'Deliver', items: ['export'] },
    { title: 'Track', items: ['results', 'audit', 'dashboard'] }
  ];
  function nav(current) {
    const linkFor = (r) => {
      const done = r === 'intake' ? S().intake.done : r === 'brief' ? S().brief.submitted : (r === 'shortlist' ? CL.MARKET_ORDER.every((m) => CL.isConfirmed(m)) : (r === 'export' ? S().exported : false));
      const lock = (r === 'export' && !CL.canExport()) ? '<span class="lock">locked</span>' : '';
      const on = r === current.name || (current.name === 'creator' && r === 'discover');
      return `<a href="#/${r}" class="${done ? 'done' : ''}"${on ? ' aria-current="page"' : ''}><span class="n" aria-hidden="true">${done ? '✓' : STEP[r]}</span>${LABEL[r]}${lock}</a>`;
    };
    const items = NAV_GROUPS.map((g) => `<div class="nav-h">${g.title}</div>${g.items.map(linkFor).join('')}`).join('');
    return `
      <aside class="side" aria-label="App sidebar">
        <div class="brandline"><b>Vybe</b><span class="small muted">Client · Solvane · HydraVeil launch</span></div>
        <nav class="nav" aria-label="Campaign steps">${items}</nav>
        <div class="foot">
          <div class="small">Signed in as <b>${esc(S().user)}</b></div>
          <div class="small muted" style="margin-top:6px">Creator data is simulated. Brand rules are from the Solvane guidelines v1.0.</div>
          <div class="row" style="margin-top:10px"><button class="btn ghost sm" data-act="reset">Reset demo data</button></div>
        </div>
      </aside>`;
  }

  function hero(eyebrow, title, lede, actions) {
    return `<div class="hero"><div><div class="eyebrow">${esc(eyebrow)}</div><h1 style="margin-top:8px">${title}</h1>${lede ? `<p>${lede}</p>` : ''}</div><div class="actions">${actions || ''}</div></div>`;
  }

  function bottom(prevHash, prevLabel, nextHash, nextLabel, note, nextDisabled, nextAct) {
    const act = nextAct ? ` data-act="${nextAct}"` : '';
    const back = prevHash ? `<a class="btn on-dark sm" href="${prevHash}"><span aria-hidden="true">←</span> Back to ${esc(prevLabel)}</a>` : '';
    const next = nextHash
      ? (nextDisabled
        ? `<a class="btn on-light sm" aria-disabled="true" tabindex="-1" title="Complete the step above first">${esc(nextLabel)} <span aria-hidden="true">→</span></a>`
        : `<a class="btn on-light sm" href="${nextHash}"${act}>${esc(nextLabel)} <span aria-hidden="true">→</span></a>`)
      : '';
    return `<nav class="bottombar" aria-label="Step navigation"><div class="pill">${note ? `<span class="note">${esc(note)}</span>` : ''}${back}${next}</div></nav>`;
  }

  // Upload tiles (dummy: click adds a small sample, nothing leaves the browser)
  const UPLOADS = [
    { key: 'masters', label: 'Approved masters', file: 'master_assets.json + MASTER/' },
    { key: 'gb', label: 'GB reference diff', file: 'creative/GB/ diff + review log' },
    { key: 'rules', label: 'Brand rules', file: 'brand_rules.json' },
    { key: 'guidance', label: 'Market guidance', file: 'market_guidance.json' },
    { key: 'creators', label: 'Creator and content data', file: 'profiles, posts, metrics, rights' },
    { key: 'reviewers', label: 'Reviewers', file: 'reviewers.csv, review_policy.json' },
    { key: 'video', label: 'Creator sample clip', file: 'sample_creator_clip.mp4' }
  ];
  function uploadTiles() {
    return `<div class="uploads">${UPLOADS.map((u) => {
      const ok = !!S().uploads[u.key];
      return `<div class="up ${ok ? 'ok' : ''}"><span class="ic">${ok ? '✓' : '+'}</span><span><b>${esc(u.label)}</b><br><span class="muted">${esc(u.file)}</span></span><button class="btn ${ok ? 'dew' : 'ghost'} sm" data-act="upload" data-key="${u.key}">${ok ? 'Added' : 'Add sample'}</button></div>`;
    }).join('')}</div>
    <div class="row" style="margin-top:10px"><button class="btn ghost sm" data-act="upload-all">Add all demo inputs</button><span class="small muted">Demo tiles only: they pre-populate the flow and are not uploaded anywhere.</span></div>`;
  }

  /* ---------- Campaign results (post-campaign, simulated) ---------- */
  function screenResults() {
    const all = CL.MARKET_ORDER.map((x) => CL.resultFor(x));
    const m = S().ui.resultsMarket || 'BR';
    const R = all.find((r) => r.m === m);
    const STATUS = { 'On track': 'b-pass', Watch: 'b-warn', 'Off track': 'b-breach' };
    const fmt = (n) => n.toLocaleString('en-GB');
    const totalReach = all.reduce((n, r) => n + r.reach, 0);
    const onTrack = all.filter((r) => r.status === 'On track').length;
    const avgEng = (all.reduce((n, r) => n + r.eng, 0) / all.length).toFixed(1);
    const tabs = all.map((r) => `<button class="${r.m === m ? 'on' : ''}" data-act="res-market" data-v="${r.m}" aria-label="${r.m}: ${esc(r.status)}">${r.m} · ${esc(r.status)}</button>`).join('');
    const rows = all.map((r) => `<tr><td><b>${r.m}</b></td><td>${fmt(r.reach)}</td><td>${r.reachPct}% of forecast</td><td>${r.eng}% vs ${r.target}%</td><td>${r.completion}%</td><td><span class="badge ${STATUS[r.status]}">${esc(r.status)}</span></td></tr>`).join('');
    const maxH = Math.max(...R.hooks.map((h) => h[1]));
    const hookRows = R.hooks.map(([h, v]) => `<div style="margin-bottom:10px"><div class="spread small"><span>${esc(CL.HOOK_LABEL[h] || h)} hook${h === R.planned ? ' · planned' : ''}</span><b>${v}%</b></div><div class="bar"><i style="width:${(v / maxH) * 100}%"></i></div></div>`).join('');
    const insights = R.insights.map((i) => `<div class="card flat" style="padding:14px 16px"><div class="small">${esc(i.text)}</div>${i.actions.length ? `<div class="row" style="margin-top:10px">${i.actions.map((a) => a.type === 'adopt' ? `<button class="btn dew sm" data-act="res-adopt" data-m="${R.m}" data-v="${a.hook}">${esc(a.label)}</button>` : `<a class="btn ghost sm" href="${a.href}">${esc(a.label)}</a>`).join('')}</div>` : ''}</div>`).join('');
    return `${hero('Step 09 · Campaign results', 'How the campaign <em>performed</em>, by market.',
      'Simulated post-campaign numbers for this demo. Real results would come from the platforms. Each change suggestion has a planner action, and every action is logged.',
      `<span class="badge b-sim">Simulated results</span><span class="badge b-info">${onTrack} of 5 on track</span>`)}
      <div class="grid g3" style="margin-bottom:16px">
        <div class="card kpi"><span class="tiny muted">Total reach</span><span class="v">${fmt(totalReach)}</span><span class="small muted">Across five markets</span></div>
        <div class="card kpi"><span class="tiny muted">Average engagement</span><span class="v">${avgEng}%</span><span class="small muted">Simulated</span></div>
        <div class="card kpi"><span class="tiny muted">Markets on track</span><span class="v">${onTrack} / 5</span><span class="small muted">On track means engagement and reach meet target</span></div>
      </div>
      <div style="margin-bottom:12px"><div class="tabs">${tabs}</div></div>
      <div class="grid" style="grid-template-columns:1fr 1.1fr;align-items:start">
        <div class="card"><div class="spread"><h3>${R.m} · ${esc(R.status)}</h3></div><div class="hr"></div>
          <dl class="kv">
            <dt>Reach</dt><dd>${fmt(R.reach)} · ${R.reachPct}% of forecast</dd>
            <dt>Engagement</dt><dd>${R.eng}% (target ${R.target}%)</dd>
            <dt>Watched to end card</dt><dd>${R.completion}%</dd>
            <dt>Planned hook</dt><dd>${esc(CL.HOOK_LABEL[R.planned] || R.planned)}</dd>
          </dl>
          <div class="hr"></div><h3 style="font-size:16px">Hook performance</h3><div style="margin-top:10px">${hookRows}</div>
        </div>
        <div class="stack">
          <div class="card"><h3>What to change</h3><div class="hr"></div><div class="stack">${insights}</div></div>
          <div class="card flat"><div class="small muted">Guidance for the next flight uses the planned hook. Adopt a hook above first if it changes.</div>
            <div class="row" style="margin-top:10px"><button class="btn ghost sm" data-act="res-brief" data-m="${R.m}">Send guidance to creators</button></div></div>
        </div>
      </div>
      <div class="card" style="margin-top:16px"><h3>All markets</h3><div class="hr"></div>
        <table class="t"><thead><tr><th scope="col">Market</th><th scope="col">Reach</th><th scope="col">vs forecast</th><th scope="col">Engagement</th><th scope="col">To end card</th><th scope="col">Status</th></tr></thead><tbody>${rows}</tbody></table>
      </div>
      <div class="card" style="margin-top:16px"><div class="spread"><div><h3>Next campaign</h3><div class="small muted" style="margin-top:4px">${S().learnings ? 'Learnings saved ' + new Date(S().learnings.at).toLocaleDateString('en-GB') + ' and shown on the Campaign brief.' : 'Save these results so the next Campaign brief starts from them.'}</div></div><button class="btn dew sm" data-act="res-save">${S().learnings ? 'Update learnings' : 'Save learnings to next brief'}</button></div></div>
      ${bottom('#/export', 'Export pack', '#/audit', 'Audit log', '', false)}`;
  }

  /* ---------- 0. Brand brief (starts the flow) ---------- */
  function screenIntake() {
    const I = S().intake;
    const b = S().brief;
    const done = !!I.done;
    const size = !I.size ? 'sample' : I.size > 1e6 ? (I.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(I.size / 1e3)) + ' KB';
    const deadline = new Date(b.deadline).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const items = [
      ['Campaign', 'CMP-2027-HV01 · HydraVeil™ launch'],
      ['Objective', b.goal],
      ['Markets', CL.MARKET_ORDER.filter((m) => b.markets[m]).join(', ')],
      ['Approval deadline', deadline],
      ['Key messages', `${b.messages.split('\n').filter(Boolean).length} lines`],
      ['Brand rules', 'M01–M06, claims C01–C06, banned terms per language'],
      ['Competitors', 'Kesmira, Orvelle, Taluno, Mirashe (never named or shown)']
    ];
    const rows = items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
    return `${hero('Step 0 · Brand brief', 'Upload the <em>brand brief</em> to start.',
      'We read the brief and pre-fill the Campaign brief. The file stays in this browser. In this demo, the reading is simulated: the values come from the sample brief, not from your file.',
      `<span class="badge b-sim">Simulated reading</span>${done ? '<span class="badge b-pass">Brief read</span>' : '<span class="badge b-info">Waiting for brief</span>'}`)}
      <div class="grid" style="grid-template-columns:minmax(0,640px)">
        <div class="card">
          <h3>Brand brief file</h3><div class="hr"></div>
          <div class="stack">
            <label class="f">Choose the brief (PDF, DOCX, PPTX, MD or TXT)
              <input type="file" data-input="intake-file" accept=".pdf,.docx,.pptx,.md,.txt" aria-describedby="intake-help"></label>
            <div id="intake-help" class="small muted">The file is read in this browser only. Nothing is sent anywhere.</div>
            <div class="hr"></div>
            <div class="small">${done ? `Current source: <b>${esc(I.file)}</b> · ${size}` : 'No brief yet.'}</div>
            <div class="row"><button class="btn ghost sm" data-act="intake-sample">Use the sample brief</button></div>
          </div>
        </div>
      </div>
      ${bottom(null, '', '#/brief', 'Campaign brief', done ? 'Brief read' : 'Upload a brief to continue', !done)}`;
  }

  /* ---------- 1. Brief ---------- */
  function screenBrief() {
    const b = S().brief;
    const sel = CL.MARKET_ORDER.filter((m) => b.markets[m]);
    const need = sel.reduce((n, m) => n + CL.SHORTLIST_SIZE[m], 0);
    const errs = [];
    if (!sel.length) errs.push('Pick at least one market.');
    if (b.deadline > CL.WINDOW_START) errs.push('Approvals must be done before 1 Feb 2027.');
    if (!b.messages.trim()) errs.push('Add the key messages.');
    const LSTATUS = { 'On track': 'b-pass', Watch: 'b-warn', 'Off track': 'b-breach' };
    const learn = S().learnings ? `<div class="card" style="margin-bottom:16px"><div class="spread"><h3>From the last flight</h3><span class="small muted">Saved ${new Date(S().learnings.at).toLocaleDateString('en-GB')}</span></div><div class="hr"></div><div class="stack">${S().learnings.items.map((i) => {
      const applied = i.hook && S().patternPlan && S().patternPlan[i.m] && S().patternPlan[i.m].hook === i.hook;
      const action = !i.hook ? '' : applied ? '<span class="badge b-pass">Applied to plan</span>' : `<button class="btn dew sm" data-act="learn-apply" data-m="${i.m}">Use ${esc(CL.HOOK_LABEL[i.hook] || i.hook)} hook</button>`;
      return `<div class="spread" style="gap:12px;align-items:flex-start"><div class="small"><b>${i.m}</b> <span class="badge ${LSTATUS[i.status]}">${esc(i.status)}</span><div style="margin-top:6px">${esc(i.text)}</div></div>${action}</div>`;
    }).join('')}</div></div>` : '';
    const markets = CL.MARKET_ORDER.map((m) => {
      const M = CL.MARKETS[m];
      const on = !!b.markets[m];
      return `<label class="card flat" style="display:flex;gap:12px;align-items:flex-start;cursor:pointer">
        <input type="checkbox" data-act="toggle-market" data-m="${m}" ${on ? 'checked' : ''} style="margin-top:4px">
        <div style="flex:1"><div class="spread"><b>${m} · ${M.name}</b>${M.reference ? '<span class="badge b-obs">Reference · released</span>' : ''}</div>
        <div class="small muted">${M.langs.join(', ')} · ${M.creators} creators · ${M.formats.map((f) => f.replace('_', ' ')).join(', ')} · label ${esc(M.label)}</div></div></label>`;
    }).join('');
    return `${hero('Step 01 · Campaign brief', 'Brief the <em>right local voices</em>, the same brand.',
      'Solvane HydraVeil™ serum · in market 1 Feb to 31 Mar 2027. Pick markets, set the guardrails and load the inputs. Every later step checks against these.',
      `<span class="badge b-sim">Simulated register</span><span class="badge b-obs">Brand rules observed</span>`)}
      ${S().intake.done ? `<div class="card sand" role="status" style="margin-bottom:16px;padding:14px 18px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="badge b-sim">Simulated reading</span><span class="small">Pre-filled from <b>${esc(S().intake.file)}</b>. Check each field before you continue.</span><a class="btn ghost sm" href="#/intake" style="margin-left:auto">Upload a different brief</a></div>` : ''}
      ${learn}
      <div class="grid" style="grid-template-columns:1.25fr 1fr;align-items:stretch">
        <div class="card">
          <h3>Campaign</h3><div class="hr"></div>
          <div class="stack">
            <div class="grid g2" style="gap:12px">
              <label class="f">Campaign ID<input type="text" value="CMP-2027-HV01" readonly></label>
              <label class="f">Issued by<input type="text" value="Solvane Global Brand team" readonly></label>
            </div>
            <label class="f">Objective<textarea data-input="brief" data-field="goal">${esc(b.goal)}</textarea></label>
            <label class="f">Key messages (one per line)<textarea data-input="brief" data-field="messages">${esc(b.messages)}</textarea></label>
            <div class="grid g2" style="gap:12px">
              <label class="f">Approval deadline<input type="date" value="${b.deadline}" data-input="brief" data-field="deadline" max="2027-02-01"></label>
              <label class="f">Budget<input type="text" value="Not provided · do not quote prices" readonly title="The brief does not give a budget, so none is used"></label>
            </div>
            ${errs.length ? `<div class="field-err">${errs.map(esc).join('<br>')}</div>` : ''}
          </div>
        </div>
        <div class="card sand">
          <h3>Brand Rules</h3>
          <ul class="spec-list" style="margin-top:14px" aria-label="Six mandatory brand rules">
            <li class="spec"><span class="badge b-dew">M01</span><span>HydraVeil™ is never translated or restyled.</span></li>
            <li class="spec"><span class="badge b-dew">M02</span><span>SOLVANE end card runs for the final 1.5 s, unaltered.</span></li>
            <li class="spec"><span class="badge b-dew">M03</span><span>Use the approved tagline translation for each market.</span></li>
            <li class="spec"><span class="badge b-dew">M04</span><span>The C01 qualifier is on screen for at least 2 s.</span></li>
            <li class="spec"><span class="badge b-dew">M05</span><span>Paid-partnership label at the start of every creator post.</span></li>
            <li class="spec"><span class="badge b-dew">M06</span><span>"Dermatologist tested" appears in every asset.</span></li>
          </ul>
          <div class="hr"></div>
          <div class="small muted">Competitors never named or shown: Kesmira, Orvelle, Taluno, Mirashe.</div>
        </div>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><h3>Markets <span class="sub">${sel.length} selected · ${need} creators to shortlist</span></h3><div class="hr"></div><div class="stack">${markets}</div></div>
        <div class="card"><h3>Brand assets <span class="sub">Add sample files to pre-fill the flow</span></h3><div class="hr"></div>${uploadTiles()}</div>
      </div>
      ${bottom('#/intake', 'Brand brief', '#/discover', 'Find creators', '', !sel.length || b.deadline > CL.WINDOW_START, 'submit-brief')}`;
  }

  /* ---------- 2. Discovery ---------- */
  function screenDiscover() {
    const d = S().discover;
    const markets = d.market === 'all' ? CL.MARKET_ORDER : [d.market];
    let list = CL.CREATORS.filter((c) => markets.indexOf(c.market) > -1 && (d.platform === 'all' || c.platform === d.platform));
    const rows = list.map((c) => ({ c, ev: CL.evaluate(c), sc: CL.score(c) }));
    const shown = rows.filter((r) => d.showRejected || r.ev.eligible).sort((a, b) => (b.ev.eligible - a.ev.eligible) || (b.sc.total - a.sc.total));
    const eligibleCount = rows.filter((r) => r.ev.eligible).length;
    const tabs = ['all'].concat(CL.MARKET_ORDER).map((m) => `<button class="${d.market === m ? 'on' : ''}" data-act="disc-market" data-v="${m}">${m === 'all' ? 'All markets' : m}</button>`).join('');
    const cards = shown.map((r) => {
      const c = r.c;
      const rightsBadge = { permitted: 'b-pass', organic: 'b-warn', expired: 'b-breach', missing: 'b-breach' }[r.ev.rights.status];
      return `<div class="card ccard ${r.ev.eligible ? '' : 'rej'}" data-id="${c.id}">
        <div class="top"><div class="avatar">${esc(c.name[0])}</div><div style="flex:1"><button type="button" class="linkish nm" data-act="open" data-id="${c.id}">${esc(c.name)}</button><div class="hd">${esc(c.handle)} · ${c.market} · ${c.platform}</div></div>
          <div class="score" style="--p:${r.sc.total}"><span>${r.ev.eligible ? r.sc.total : '–'}</span></div></div>
        <div class="row" style="gap:6px"><span class="badge ${rightsBadge}">${esc(r.ev.rights.text)}</span><span class="badge b-info">${short(c.followers)} followers</span><span class="badge b-info">${c.engagement}% eng.</span></div>
        <div class="small muted">Home audience <b>${c.home}%</b> · ${c.fmt.replace('_', ' ')} · hook: ${esc(c.hook)}</div>
        ${r.ev.eligible ? `<label class="row spread select-row"><span class="row" style="gap:8px"><input type="checkbox" data-act="toggle-sl" data-id="${c.id}" ${CL.inShortlist(c.id) ? 'checked' : ''} aria-label="Select ${esc(c.name)} for the ${c.market} shortlist"><span>${CL.inShortlist(c.id) ? 'Selected' : 'Select'}</span></span><span class="badge b-pass">Eligible</span></label>` : `<label class="row small select-row muted"><input type="checkbox" disabled aria-label="${esc(c.name)} cannot be selected: not eligible"><span>Not selectable</span></label><ul class="reasons" style="margin:0">${r.ev.reasons.slice(0, 2).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`}
      </div>`;
    }).join('');
    return `${hero('Step 02 · Creator discovery', 'Find local creators on <em>evidence</em>, not follower count.',
      `${eligibleCount} of ${rows.length} candidates pass every rule in the current view. Tick the creators you want on each shortlist. Rejected creators stay visible with the reason, as the brief asks.`,
      `${simBadge()}${obsBadge()}`)}
      <div class="row" style="margin-bottom:14px"><button class="btn dew sm" data-act="select-top">Suggest top creators</button><button class="btn ghost sm" data-act="clear-all">Clear all selections</button><span class="small muted">${CL.MARKET_ORDER.reduce((n, m) => n + CL.shortlistFor(m).length, 0)} selected across all markets</span></div>
      <div class="spread" style="margin-bottom:16px"><div class="tabs">${tabs}</div>
        <div class="row"><select data-input="disc" data-field="platform" style="width:auto">
          <option value="all" ${d.platform === 'all' ? 'selected' : ''}>All platforms</option>
          <option value="tiktok" ${d.platform === 'tiktok' ? 'selected' : ''}>TikTok</option>
          <option value="reels" ${d.platform === 'reels' ? 'selected' : ''}>Reels</option>
          <option value="shorts" ${d.platform === 'shorts' ? 'selected' : ''}>Shorts</option></select>
          <label class="small row" style="gap:6px"><input type="checkbox" data-input="disc" data-field="showRejected" ${d.showRejected ? 'checked' : ''}> Show rejected</label></div></div>
      ${shown.length ? `<div class="cgrid">${cards}</div>` : '<div class="empty">No creators match these filters.</div>'}
      ${bottom('#/brief', 'Brief', '#/shortlist', 'Shortlist', `${CL.MARKET_ORDER.filter((m) => S().brief.markets[m]).length} markets`, false)}`;
  }

  /* ---------- 3. Creator profile ---------- */
  function screenCreator(id) {
    const c = CL.creatorById(id);
    if (!c) return `<div class="empty">Creator not found. <a href="#/discover">Back to discovery</a></div>`;
    const ev = CL.evaluate(c);
    const sc = CL.score(c);
    const inList = CL.inShortlist(c.id);
    const sameMarket = CL.creatorsFor(c.market);
    const idx = sameMarket.findIndex((x) => x.id === c.id);
    const prev = sameMarket[(idx - 1 + sameMarket.length) % sameMarket.length];
    const next = sameMarket[(idx + 1) % sameMarket.length];
    const homeBar = c.home;
    return `${hero('Step 02 · Creator profile', `${esc(c.name)} <em>· ${c.market}</em>`,
      `${esc(c.handle)} · ${c.platform} · ${c.age} years old. Metrics and reasons below; rights and rules come from the register.`,
      `<a class="btn ghost sm" href="#/discover">← Back to discovery</a><a class="btn ghost sm" href="#/creator/${prev.id}">‹ Prev</a><a class="btn ghost sm" href="#/creator/${next.id}">Next ›</a>`)}
      <div class="grid g-bento">
        <div class="card">
          <div class="row"><div class="avatar" style="width:64px;height:64px;font-size:26px">${esc(c.name[0])}</div>
            <div><h2>${esc(c.name)}</h2><div class="small muted">${esc(c.handle)}</div></div></div>
          <div class="hr"></div>
          <div class="grid g3">
            <div class="metric"><div class="v">${short(c.followers)}</div><div class="l">Followers ${simBadge()}</div></div>
            <div class="metric"><div class="v">${c.engagement}%</div><div class="l">Engagement ${simBadge()}</div></div>
            <div class="metric"><div class="v">${sc.total}</div><div class="l">Match score (0–100)</div></div>
          </div>
          <div class="hr"></div>
          <h3 style="margin-bottom:8px">Audience split</h3>
          <div class="small muted" style="margin-bottom:6px">${c.market} audience ${homeBar}% · Other markets ${100 - homeBar}% ${simBadge()}</div>
          <div class="bar"><i style="width:${homeBar}%"></i></div>
          <div class="hr"></div>
          <h3 style="margin-bottom:8px">Why this creator fits</h3>
          <ul class="small" style="line-height:1.9;padding-left:18px;margin:0">${sc.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
        </div>
        <div class="stack">
          <div class="card">
            <div class="spread"><h3>Rights status</h3>${obsBadge()}</div>
            <div class="hr"></div>
            <dl class="kv">
              <dt>Permission</dt><dd><span class="badge ${{ permitted: 'b-pass', organic: 'b-warn', expired: 'b-breach', missing: 'b-breach' }[ev.rights.status]}">${esc(ev.rights.text)}</span></dd>
              <dt>Consent until</dt><dd>${c.consentUntil ? fmtD(c.consentUntil) : 'None on file'}</dd>
              <dt>Scope</dt><dd>${esc(c.scope)}</dd>
              <dt>Brand safety</dt><dd>${esc(c.safety)}</dd>
              <dt>Exclusivity</dt><dd>${c.exclusive ? '<span class="badge b-breach">Competitor exclusive</span>' : 'None in window'}</dd>
              <dt>Paid partnership, 12 months</dt><dd>${c.undisclosed ? '<span class="badge b-breach">Undisclosed</span>' : 'None undisclosed'}</dd>
            </dl>
          </div>
          <div class="card ${ev.eligible ? '' : 'sand'}">
            <div class="spread"><h3>Eligibility</h3>${ev.eligible ? '<span class="badge b-pass">Eligible</span>' : '<span class="badge b-breach">Not eligible</span>'}</div>
            <div class="hr"></div>
            ${ev.eligible ? '<div class="small muted">Passes all eight rules: age, niche, safety, home share, consent, paid scope, exclusivity, disclosure.</div>' : `<ul class="reasons">${ev.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`}
            <div class="hr"></div>
            <div class="row">
              <button class="btn ${inList ? 'ghost' : 'dew'}" data-act="toggle-sl" data-id="${c.id}" ${!ev.eligible && !inList ? 'disabled' : ''}>${inList ? 'Remove from shortlist' : 'Add to shortlist'}</button>
              ${!ev.eligible ? '<span class="small muted">Ineligible creators cannot be shortlisted.</span>' : ''}
            </div>
          </div>
          <div class="card flat"><h3 style="margin-bottom:10px">Creator clip</h3>${uploadTilesSingle('video', 'Add sample clip')}</div>
        </div>
      </div>
      ${bottom('#/discover', 'Discovery', '#/shortlist', 'Shortlist', '', false)}`;
  }
  const fmtD = (iso) => CL.fmtDate(iso);
  function uploadTilesSingle(key, label) {
    const ok = !!S().uploads[key];
    return `<div class="up ${ok ? 'ok' : ''}" style="max-width:none"><span class="ic">${ok ? '✓' : '+'}</span><span><b>sample_creator_clip.mp4</b><br><span class="muted">Stand-in video, demo only</span></span><button class="btn ${ok ? 'dew' : 'ghost'} sm" data-act="upload" data-key="${key}">${ok ? 'Added' : label}</button></div>`;
  }

  /* ---------- 4. Shortlist ---------- */
  function screenShortlist() {
    const m = S().ui.shortlistMarket || 'BR';
    const need = CL.SHORTLIST_SIZE[m];
    const list = CL.shortlistFor(m);
    const short_ = need - list.length;
    const pool = CL.rankedEligible(m).filter((id) => list.indexOf(id) === -1);
    const rejected = CL.creatorsFor(m).filter((c) => !CL.evaluate(c).eligible);
    const tabs = CL.MARKET_ORDER.map((x) => `<button class="${m === x ? 'on' : ''}" data-act="sl-market" data-v="${x}">${x} · ${CL.shortlistFor(x).length}/${CL.SHORTLIST_SIZE[x]}</button>`).join('');
    const confirmed = CL.isConfirmed(m);
    const reach = CL.projectedReach(m);
    const rows = list.map((id, i) => {
      const c = CL.creatorById(id);
      const sc = CL.score(c).total;
      return `<div class="rank"><div class="no">${i + 1}</div><div class="avatar">${esc(c.name[0])}</div>
        <div class="grow"><div><b>${esc(c.name)}</b> <span class="small muted">${esc(c.handle)} · ${c.platform}</span></div>
        <div class="small muted">${CL.evaluate(c).rights.text} · ${c.home}% home · ${c.engagement}% eng.</div></div>
        <span class="badge b-dew">Score ${sc}</span>
        <button class="btn ghost sm" data-act="sl-up" data-id="${id}" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn ghost sm" data-act="sl-down" data-id="${id}" ${i === list.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn danger sm" data-act="toggle-sl" data-id="${id}">Remove</button></div>`;
    }).join('');
    const poolRows = pool.map((id) => { const c = CL.creatorById(id); return `<div class="rank" style="padding:10px 14px"><div class="grow"><b>${esc(c.name)}</b> <span class="small muted">${CL.score(c).total} score · ${c.home}% home</span></div><button class="btn ghost sm" data-act="toggle-sl" data-id="${id}" ${list.length >= need ? 'disabled' : ''}>Add</button></div>`; }).join('');
    const rejRows = rejected.map((c) => `<div class="small" style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${esc(c.name)}</b> <span class="muted">· ${esc(CL.evaluate(c).reasons[0])}</span></div>`).join('');
    return `${hero('Step 03 · Shortlist', `${m} · <em>${need} ranked creators</em>`,
      `Ranked by score, reordered by hand. Projected reach is simulated. Confirm once the list is full, or confirm with a note if it is short.`,
      `<button class="btn ghost" data-act="auto-sl" data-m="${m}">Auto-shortlist top ${need}</button>`)}
      <div class="spread" style="margin-bottom:16px"><div class="tabs">${tabs}</div>
        <div class="row">${confirmed ? '<span class="badge b-pass">Confirmed</span>' : (short_ > 0 ? `<span class="badge b-warn">Short by ${short_}</span>` : '<span class="badge b-pass">Full list</span>')}<span class="badge b-sim">Projected reach ~${short(reach)} · simulated</span></div></div>
      <div class="grid g-bento" style="grid-template-columns:1.6fr 1fr">
        <div class="stack">${rows || '<div class="empty">No creators yet. Auto-shortlist or add from the pool.</div>'}
          <div class="card flat"><h3 style="margin-bottom:10px">Eligible pool <span class="sub">not on the list</span></h3>${poolRows || '<div class="small muted">No more eligible creators.</div>'}</div>
        </div>
        <div class="stack">
          <div class="card"><h3>Confirm list</h3><div class="hr"></div>
            ${confirmed ? `<div class="small">Confirmed with ${S().confirmed[m].count} creators${S().confirmed[m].note ? ': ' + esc(S().confirmed[m].note) : ''}.</div>` : ''}
            ${short_ > 0 && !confirmed ? `<label class="f">Shortfall note (required when short)<textarea id="sl-note" placeholder="e.g. only ${list.length} creators pass the rules; sourcing more on Monday"></textarea></label>` : ''}
            <div class="row" style="margin-top:10px"><button class="btn dew" data-act="confirm-sl" data-m="${m}" ${(short_ > 0 || list.length === 0) && confirmed ? 'disabled' : ''}>${confirmed ? 'Re-confirm' : 'Confirm shortlist'}</button>${confirmed ? `<button class="btn ghost sm" data-act="unconfirm-sl" data-m="${m}">Reopen</button>` : ''}</div>
          </div>
          <div class="card sand"><h3>Rejected</h3><div class="hr"></div>${rejRows || '<div class="small muted">None rejected.</div>'}</div>
        </div>
      </div>
      ${bottom('#/discover', 'Discovery', '#/patterns', 'Patterns', `${CL.MARKET_ORDER.filter((x) => CL.isConfirmed(x)).length}/5 confirmed`, false)}`;
  }

  /* ---------- 5. Patterns ---------- */
  function screenPatterns() {
    const m = S().ui.patternMarket;
    const P = CL.PATTERNS[m];
    const segs = [
      { t0: 0, t1: 2.6, lab: "Hook", note: "lifestyle · headline", col: "#3A3A42", tc: "#FFFFFF" },
      { t0: 2.6, t1: 6.0, lab: "Product", note: "packshot · product line", col: "#55555E", tc: "#FFFFFF" },
      { t0: 6.0, t1: 9.4, lab: "Hydration", note: "texture · C01 + qualifier", col: "#74FF52", tc: "#121317" },
      { t0: 9.4, t1: 12.7, lab: "Proof", note: "flat lay · chips", col: "#A8A8AD", tc: "#121317" },
      { t0: 12.7, t1: 15, lab: "End card", note: "wordmark · tagline · CTA", col: "#E6E6EA", tc: "#121317" }
    ];
    const tl = segs.map((s) => `<div class="seg" style="left:${(s.t0 / 15) * 100}%;width:${((s.t1 - s.t0) / 15) * 100}%;background:${s.col};color:${s.tc}"><b>${s.lab}</b><span class="small" style="opacity:.8">${s.t0.toFixed(1)}–${s.t1.toFixed(1)} s · ${s.note}</span></div>`).join('');
    const tabs = CL.MARKET_ORDER.map((x) => `<button class="${m === x ? 'on' : ''}" data-act="pat-market" data-v="${x}">${x}</button>`).join('');
    const hooks = P.hooks.map(([h, v]) => `<div style="margin-bottom:10px"><div class="spread small"><span>"${esc(h)}" hook</span><b>${v}%</b></div><div class="bar"><i style="width:${v}%"></i></div></div>`).join('');
    return `${hero('Step 04 · Pattern analysis', 'What works in <em>short-form</em>, by market.',
      'The scene map is the brand\'s own 15 s structure. The market patterns are simulated from creators\' top posts, so treat them as directional and use them to check the shortlist and brief.',
      `${simBadge()}`)}
      <div class="spread" style="margin-bottom:16px"><div class="tabs">${tabs}</div><span class="small muted">Stand-in video: Solvane master 15 s</span></div>
      <div class="grid g-bento" style="grid-template-columns:1.25fr 1fr">
        <div class="card">
          <div class="spread"><h3>Video timeline</h3><span class="badge b-obs">Brand's planned scene structure</span></div>
          <div class="grid g2" style="margin-top:14px;gap:16px;align-items:start">
            <div class="thumb"><video src="${CL.ASSETS.motion15}" controls muted playsinline preload="metadata"></video></div>
            <div><div class="small muted" style="margin-bottom:6px">Scene map · 15 s · 9:16</div>
              <div class="tl">${tl}</div>
              <div class="tlscale"><span>0 s</span><span>5 s</span><span>10 s</span><span>15 s</span></div>
              <div class="hr"></div>
              <div class="small"><b>Scene notes (from the brand plan)</b><ul style="padding-left:18px;line-height:1.8;margin:6px 0 0">
                <li>Hook in the first 2.6 s, a lifestyle face with a headline question</li>
                <li>Claim with a qualifier on screen for about 3.4 s (M04 met)</li>
                <li>Proof chips in the 9.4–12.7 s window, with Dermatologist tested first (M06)</li>
                <li>End card holds 2.3 s, above the 1.5 s minimum (M02)</li></ul></div>
            </div>
          </div>
        </div>
        <div class="stack">
          <div class="card"><h3>${m} · what performs</h3><div class="hr"></div>${hooks}
            <div class="grid g2" style="gap:12px;margin-top:6px">
              <div class="card flat" style="padding:14px"><div class="tiny muted">Format</div><div class="small" style="margin-top:6px">${esc(P.formats.join(' · '))}</div></div>
              <div class="card flat" style="padding:14px"><div class="tiny muted">Length</div><div class="small" style="margin-top:6px">${esc(P.length)}</div></div>
              <div class="card flat" style="padding:14px"><div class="tiny muted">Sound</div><div class="small" style="margin-top:6px">${esc(P.sound)}</div></div>
              <div class="card flat" style="padding:14px"><div class="tiny muted">Call to action</div><div class="small" style="margin-top:6px">${esc(P.cta)}</div></div>
            </div>
          </div>
          <div class="card sand"><h3>Read-across</h3><div class="hr"></div><div class="small">Questions lead every market, but ${m} favours ${P.hooks[0][0] === 'question' ? 'questions' : esc(P.hooks[0][0]) + ' hooks'}. Creatives reuse the approved master hook and only the market idiom changes.</div></div>
        </div>
      </div>
      ${(() => {
        const fit = CL.patternFit(m);
        const plan = (S().patternPlan || {})[m];
        const brief = (S().creatorBrief || {})[m];
        const review = (S().patternReview || {})[m];
        const opts = P.hooks.map(([h, v]) => `<option value="${esc(h)}" ${plan && plan.hook === h ? 'selected' : ''}>${esc(h)} · ${v}%</option>`).join('');
        const fitLine = fit.n === 0
          ? 'The shortlist is empty, so fit cannot be checked yet.'
          : `${fit.hookMatch} of ${fit.n} shortlisted creators lead with the "${esc(fit.top)}" hook, and ${fit.fmtMatch} of ${fit.n} post a priority format for ${m}.`;
        const fitBadge = fit.n === 0 ? '<span class="badge b-info">No shortlist yet</span>'
          : (fit.hookMatch * 2 < fit.n ? '<span class="badge b-warn">Under half match the leading hook</span>' : '<span class="badge b-pass">Fit looks good</span>');
        return `<div class="grid g2" style="margin-top:16px">
          <div class="card"><div class="spread"><h3>Shortlist fit</h3>${fitBadge}</div><div class="hr"></div>
            <p class="small" style="margin:0">${fitLine}</p>
            <div class="small muted" style="margin-top:10px">Based on simulated creator hooks and formats. Treat as a prompt to check the shortlist, not as a score.</div></div>
          <div class="card"><h3>Planner actions · ${m}</h3><div class="hr"></div>
            <div class="stack">
              <label class="f">Hook for the ${m} draft
                <select id="pat-hook">${opts}</select></label>
              <label class="f">Reason (required unless you use the leading hook)
                <textarea id="pat-reason" placeholder="Why this hook for ${m}?">${esc(plan ? plan.reason : '')}</textarea></label>
              <div class="row"><button type="button" class="btn dew sm" data-act="pat-adopt" data-m="${m}">Save hook choice</button>
                <button type="button" class="btn ghost sm" data-act="pat-brief" data-m="${m}">Send guidance to creator brief</button></div>
            </div>
            <div class="hr"></div>
            <div class="small">${plan ? `Hook chosen: <b>${esc(plan.hook)}</b> on ${new Date(plan.at).toLocaleDateString('en-GB')}` : 'No hook chosen yet.'}<br>${brief ? `Creator guidance sent on ${new Date(brief.at).toLocaleDateString('en-GB')}` : 'Creator guidance not sent yet.'}</div>
            <div class="row" style="margin-top:12px;align-items:flex-end">
              <label class="f" style="flex:1">Review note<input type="text" id="pat-note" value="${esc(review ? review.note : '')}" placeholder="e.g. followed the leading pattern"></label>
              <button type="button" class="btn ghost sm" data-act="pat-review" data-m="${m}">Mark reviewed</button></div>
          </div></div>`;
      })()}
      ${bottom('#/shortlist', 'Shortlist', '#/localize', 'Localize', '', false)}`;
  }

  /* ---------- 6. Localize ---------- */
  function mockHTML(market, variant, copy, timing) {
    const M = CL.MARKETS[market];
    const ratio = variant.ratio === '1x1' ? 'ar-1x1' : variant.ratio === '4x5' ? 'ar-4x5' : 'ar-9x16';
    // Market mockups use the market's own lifestyle photo. The English master statics have text baked in, so they are never used as a background.
    const bg = M.lifestyle;
    const q = variant.kind === 'video' && timing ? timing.qualifierS : 2;
    const e = variant.kind === 'video' && timing ? timing.endCardS : 1.5;
    const chips = copy.chips.map((c) => `<span class="${M.rtl ? 'rtl' : ''}">${esc(c.text)}</span>`).join('');
    const prod = M.rtl ? esc(copy.productLine).replace('HydraVeil™', '<bdi dir="ltr">HydraVeil™</bdi>') : esc(copy.productLine);
    return `<div class="thumb mock ${ratio}" style="aspect-ratio:${variant.ratio === '1x1' ? '1/1' : variant.ratio === '4x5' ? '4/5' : '9/16'};${M.rtl ? 'direction:rtl' : ''}">
      <img src="${bg}" alt="">
      <div class="veil"></div>
      <span class="lbl">${esc(copy.label)}</span>
      <div class="inner ${M.rtl ? 'rtl' : ''}">
        <img class="wm" src="${CL.ASSETS.wordmarkTide}" alt="SOLVANE" style="position:static;height:14px;width:auto;object-fit:contain">
        <div style="flex:1"></div>
        <div class="hl" lang="${M.langs[0]}">${esc(copy.headline)}</div>
        <div class="pl" lang="${M.langs[0]}">${prod}</div>
        <div class="cl" lang="${M.langs[0]}">${esc(copy.claim)}</div>
        <div class="qf">${esc(copy.qualifier)}${variant.kind === 'video' ? ` · on screen ${q.toFixed(1)} s` : ''}</div>
        <div class="chips">${chips}</div>
        <span class="cta">${esc(copy.cta)}</span>
      </div>
      <div style="position:absolute;left:0;right:0;bottom:0;height:${variant.kind === 'video' ? (e / (variant.durationS || 15)) * 100 : 14}%;background:var(--linen);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:4px;z-index:2">
        <img src="${CL.ASSETS.wordmarkTide}" alt="" style="height:12px;width:auto">
        <span style="font-family:var(--display);font-style:italic;font-size:clamp(7px,1vw,12px);color:var(--tide)">${esc(copy.tagline)}</span>
      </div></div>`;
  }

  function field(market, key, label, value, master, opts) {
    const o = opts || {};
    const changed = master != null && String(value) !== String(master);
    const lock = o.locked;
    const inner = lock
      ? `<div class="src ${M_rtl(market)}">${esc(value)}</div><div class="small muted">Locked by brand rule</div>`
      : `<textarea data-input="copy" data-field="${key}" ${o.rtl ? 'class="rtl"' : ''} rows="${o.rows || 1}" style="min-height:${o.rows ? 84 : 44}px">${esc(value)}</textarea>`;
    return `<div class="field ${changed ? 'changed' : ''} ${lock ? 'lock' : ''}">
      <div class="lbl"><b style="color:var(--text);font-size:12.5px;letter-spacing:0">${esc(label)}</b><span class="small muted">${lock ? '🔒 locked' : (changed ? 'changed from master' : 'editable')}</span></div>
      ${inner}
      ${master != null && changed && !lock ? `<div class="small muted"><span>Draft: </span><del>${esc(master)}</del> <button class="btn ghost sm" data-act="restore" data-m="${market}" data-field="${key}">Restore draft</button></div>` : ''}
    </div>`;
  }
  const M_rtl = (m) => (CL.MARKETS[m].rtl ? 'rtl' : '');

  function screenLocalize() {
    const m = S().ui.localizeMarket;
    const vid = S().ui.localizeVariant;
    const M = CL.MARKETS[m];
    const copy = S().localize[m];
    const variant = CL.VARIANTS.find((v) => v.id === vid) || CL.VARIANTS[0];
    const timing = S().timing[m][variant.id];
    const logs = (CL.state.changeLog[m] || []);
    const pending = logs.filter((x) => !x.reason).length;
    const tabs = CL.MARKET_ORDER.map((x) => `<button class="${m === x ? 'on' : ''}" data-act="loc-market" data-v="${x}">${x}${CL.MARKETS[x].reference ? ' · ref' : ''}</button>`).join('');
    const vtabs = CL.VARIANTS.map((v) => `<button class="${vid === v.id ? 'on' : ''}" data-act="loc-variant" data-v="${v.id}">${v.code ? v.code + ' · ' : ''}${v.name.replace('Static · ', '')}</button>`).join('');
    const master = CL.MASTER;
    const readonly = M.reference;
    const chipsHTML = copy.chips.map((c, i) => `<div class="field ${(CL.DRAFTS[m].chips[i] && CL.DRAFTS[m].chips[i].text !== c.text) ? 'changed' : ''}"><div class="lbl"><b style="color:var(--text);font-size:12.5px">Proof chip ${i + 1}</b><span class="small muted">${esc(c.claim)} · ${M.claims.indexOf(c.claim) > -1 ? 'approved for ' + m : 'not approved for ' + m}</span></div>
      <input type="text" data-input="chip" data-idx="${i}" value="${esc(c.text)}" class="${M.rtl ? 'rtl' : ''}" ${readonly ? 'readonly' : ''}></div>`).join('');
    const logRows = logs.map((x) => `<tr><td class="small">${new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</td><td class="small"><b>${esc(x.field)}</b></td><td class="small"><del>${esc(x.before)}</del><br><ins>${esc(x.after)}</ins></td><td style="min-width:230px"><input type="text" data-input="reason" data-id="${x.id}" data-m="${m}" value="${esc(x.reason)}" placeholder="Why this change?" class="small"></td></tr>`).join('');
    const timingRows = CL.VARIANTS.filter((v) => v.kind === 'video').map((v) => {
      const t = S().timing[m][v.id];
      return `<div class="grid g2" style="gap:10px;align-items:center;grid-template-columns:1fr 1fr 1fr"><span class="small"><b>${v.code} · ${v.name.replace(' video', '')}</b></span>
        <label class="f">End card (s)<input type="number" step="0.1" min="0" max="15" value="${t.endCardS}" data-input="timing" data-v="${v.id}" data-key="endCardS" ${readonly ? 'readonly' : ''}></label>
        <label class="f">Qualifier (s)<input type="number" step="0.1" min="0" max="15" value="${t.qualifierS}" data-input="timing" data-v="${v.id}" data-key="qualifierS" ${readonly ? 'readonly' : ''}></label></div>`;
    }).join('<div class="hr"></div>');
    const ready = CL.approvalStatus(m);
    const base = CL.DRAFTS[m];

    return `${hero('Step 05 · Localize workspace', `${M.name} · <em>source beside local</em>`,
      `Source is the approved master. Local copy is a draft for ${m}. Locked elements cannot change. Every edit needs a reason, and any change resets approvals.`,
      `${statusBadge(ready)}${M.reference ? '<span class="badge b-obs">GB is the released reference</span>' : '<span class="badge b-warn">Draft · needs local review</span>'}`)}
      <div class="spread" style="margin-bottom:12px"><div class="tabs">${tabs}</div><div class="tabs">${vtabs}</div></div>
      ${CL.pyLocalizeCard ? CL.pyLocalizeCard(m) : ''}
      <div class="two">
        <div class="card">
          <div class="spread"><h3>Source · Master</h3><span class="badge b-obs">Approved English</span></div>
          <div class="hr"></div>
          <div class="stack small">
            <div><span class="tiny muted">Headline</span><div class="src" style="font-size:16px;font-family:var(--display)">${esc(master.headline)}</div></div>
            <div><span class="tiny muted">Product line</span><div class="src">${esc(master.productLine)}</div></div>
            <div><span class="tiny muted">Claim · C01</span><div class="src" style="font-family:var(--display);font-style:italic;color:var(--accent);font-size:16px">${esc(master.claim)}</div><div class="small muted">${esc(master.qualifier)}</div></div>
            <div><span class="tiny muted">Proof chips</span><div class="row" style="gap:6px;margin-top:4px">${master.chips.map((c) => `<span class="chip">${esc(c.text)}</span>`).join('')}</div></div>
            <div><span class="tiny muted">Tagline (M03)</span><div class="src">${esc(master.tagline)}</div></div>
            <div><span class="tiny muted">CTA · label</span><div class="src">${esc(master.cta)} · ${esc(master.label)}</div></div>
          </div>
          <div class="hr"></div>
          <div class="tiny muted" style="margin-bottom:6px">Preview · ${esc(variant.name)}</div>
          <div style="max-width:240px">${mockHTML('GB', variant, CL.DRAFTS.GB, S().timing.GB[variant.id])}</div>
        </div>
        <div class="card">
          <div class="spread"><h3>Local · ${m}</h3>${M.translation === 'placeholder' && !M.reference ? '<span class="badge b-warn">Claim wording pending approval → legal</span>' : '<span class="badge b-pass">Approved wording</span>'}</div>
          <div class="hr"></div>
          <div class="stack">
            ${(() => {
              const hp = CL.hookPlan(m);
              const planned = hp.chosen ? `Planner chose the <b>${esc(hp.label)}</b> hook on Pattern analysis${hp.reason ? ': ' + esc(hp.reason) : '.'}` : `No hook chosen on Pattern analysis yet. Leading hook: <b>${esc(hp.label)}</b>.`;
              const action = hp.mismatch && !readonly
                ? `<button type="button" class="btn dew sm" data-act="loc-hook-type" data-m="${m}">Prefill ${esc(hp.label)} placeholder</button>`
                : '';
              const note = hp.mismatch
                ? `<span class="badge b-warn">Draft hook is a question</span>`
                : `<span class="badge b-pass">Draft matches the planned hook</span>`;
              return `<div class="card sand" style="padding:12px"><div class="small">${planned}</div>
                <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">${note}${action}</div>
                <div class="tiny muted" style="margin-top:6px">The placeholder is a draft marker, not approved wording. It is logged as a change and needs a reason.</div></div>`;
            })()}
            ${field(m, 'hook', 'Hook', copy.hook, base.hook, { rtl: M.rtl, locked: readonly })}
            ${field(m, 'headline', 'Headline', copy.headline, base.headline, { rtl: M.rtl, locked: readonly })}
            ${field(m, 'productLine', 'Product line (HydraVeil™ stays Latin)', copy.productLine, base.productLine, { rtl: M.rtl, locked: readonly })}
            ${field(m, 'claim', 'Claim · C01', copy.claim, base.claim, { rtl: M.rtl, locked: readonly })}
            ${field(m, 'qualifier', 'Claim qualifier (M04)', copy.qualifier, base.qualifier, { rtl: M.rtl, locked: readonly })}
            ${field(m, 'cta', 'CTA', copy.cta, base.cta, { rtl: M.rtl, locked: readonly })}
            ${field(m, 'tagline', 'Tagline (approved translation, M03)', copy.tagline, base.tagline, { rtl: M.rtl, locked: true })}
            ${field(m, 'label', 'Paid-partnership label (M05)', copy.label, base.label, { locked: true })}
            <div><div class="tiny muted" style="margin:4px 0 6px">Proof chips · claim IDs fixed</div><div class="stack">${chipsHTML}</div></div>
          </div>
        </div>
      </div>
      <div class="grid g-bento" style="margin-top:16px;grid-template-columns:1fr 1fr">
        <div class="card"><h3>Preview · ${m} ${esc(variant.name)}</h3><div class="hr"></div>
          <div style="max-width:300px;margin:0 auto">${(CL.pyPreview && CL.pyPreview(m, variant)) || mockHTML(m, variant, copy, timing)}</div>
          <div class="small muted" style="margin-top:10px">Locked: wordmark, product name, tagline, label, end card and claim IDs. Qualifier shown ${timing ? timing.qualifierS.toFixed(1) : '2.0'} s on screen; end card ${timing ? timing.endCardS.toFixed(1) : '1.5'} s.</div>
        </div>
        <div class="card"><h3>Timing · ${m}</h3><div class="hr"></div>
          ${timingRows}
          <div class="hr"></div><div class="small muted">Limits: end card at least 1.5 s (M02), C01 qualifier at least 2 s (M04). Script variant has no timing.</div>
        </div>
      </div>
      <div class="card" style="margin-top:16px">
        <div class="spread"><h3>Change log · ${m} <span class="sub">${logs.length} change(s) · ${pending} need a reason</span></h3>${pending ? '<span class="badge b-warn">Reasons missing</span>' : '<span class="badge b-pass">All logged</span>'}</div>
        <div class="hr"></div>
        ${logs.length ? `<table class="t"><thead><tr><th>Time</th><th>Field</th><th>Before → after</th><th>Reason</th></tr></thead><tbody>${logRows}</tbody></table>` : '<div class="small muted">No changes yet. Edit a field above and it lands here.</div>'}
      </div>
      ${bottom('#/patterns', 'Patterns', '#/check', 'Brand check', pending ? `${pending} reason(s) missing` : '', false)}`;
  }

  /* ---------- 7. Brand check ---------- */
  function screenCheck() {
    const m = S().ui.checkMarket;
    const M = CL.MARKETS[m];
    const rules = CL.allRules(m);
    const openMarkets = CL.MARKET_ORDER.filter((x) => CL.allRules(x).breaches > 0);
    const allClear = openMarkets.length === 0;
    const tabs = CL.MARKET_ORDER.map((x) => {
      const r = CL.allRules(x);
      const state = r.breaches ? `${r.breaches} breach${r.breaches > 1 ? 'es' : ''} open` : 'clear';
      const label = r.breaches
        ? ` · <span style="color:var(--breach);font-weight:700">${r.breaches} open</span>`
        : ' · <span style="color:var(--accent)">✓ clear</span>';
      return `<button class="${m === x ? 'on' : ''}" data-act="chk-market" data-v="${x}" aria-label="${x}: ${state}">${x}${label}</button>`;
    }).join('');
    const openBanner = allClear ? '' : `<div class="card sand" style="margin-bottom:14px" role="status">
        <div class="spread"><h3>Finish Brand check in every market</h3><span class="badge b-breach">${openMarkets.length} of 5 still open</span></div>
        <div class="hr" style="margin-top:6px"></div>
        <div class="small" style="margin-bottom:10px">Review unlocks only when every market has zero breaches. Open markets:</div>
        <div class="row" style="gap:8px;flex-wrap:wrap">${openMarkets.map((x) => `<button class="btn ghost sm" data-act="chk-market" data-v="${x}">${x} · ${CL.allRules(x).breaches} breach${CL.allRules(x).breaches > 1 ? 'es' : ''}</button>`).join('')}</div>
      </div>`;
    const copyRows = rules.copyRules.map((r) => `<div class="rule"><span class="ico ${r.status}">${r.status === 'pass' ? '✓' : r.status === 'warn' ? '!' : '✕'}</span><div><div class="id">${esc(r.id)} · ${esc(r.label)}</div><div class="d">${esc(r.detail)}</div></div>
      ${r.fix ? `<button class="btn ${r.status === 'breach' ? 'dew' : 'ghost'} sm" data-act="fix" data-m="${m}" data-scope="copy" data-rid="${esc(r.id)}">${esc(r.fix.label)}</button>` : (r.status === 'breach' ? '<span class="badge b-breach">Manual fix</span>' : (r.status === 'warn' && r.id === 'LEGAL' ? '<span class="badge b-warn">Legal review</span>' : ''))}</div>`).join('');
    const timeRows = rules.timing.filter((r) => r.id !== 'SAFE').map((r) => `<div class="rule"><span class="ico ${r.status}">${r.status === 'pass' ? '✓' : '✕'}</span><div><div class="id">${esc(r.variant)} · ${esc(r.id)} · ${esc(r.label)}</div><div class="d">${esc(r.detail)}</div></div>
      ${r.fix ? `<button class="btn dew sm" data-act="fix" data-m="${m}" data-scope="timing" data-variant="${r.variant}" data-rid="${r.id}">${esc(r.fix.label)}</button>` : ''}</div>`).join('');
    const pins = rules.copyRules.filter((r) => r.status !== 'pass').length + rules.timing.filter((r) => r.status === 'breach').length;
    const thumbs = CL.VARIANTS.filter((v) => v.kind !== 'script').map((v) => {
      const hits = rules.timing.filter((r) => r.variant === v.id && r.status === 'breach').length + (v.kind !== 'video' ? 0 : 0);
      const copyHits = rules.copyRules.filter((r) => r.status === 'breach').length;
      const total = hits + copyHits;
      return `<div style="position:relative;cursor:default"><div style="position:relative;max-width:180px">${mockHTML(m, v, S().localize[m], S().timing[m][v.id])}${total ? `<span class="pin" style="left:-8px;top:-8px">${total}</span>` : ''}</div><div class="small muted" style="margin-top:6px">${esc(v.name)}</div></div>`;
    }).join('');
    const hasAny = rules.breaches > 0 || rules.warns > 0;
    return `${hero('Step 06 · Brand check', `${m} · <em>${rules.breaches ? rules.breaches + ' breach' + (rules.breaches > 1 ? 'es' : '') : 'no breaches'}</em>`,
      'Each rule is checked against the Solvane guidelines. Fix what can be fixed in one click. Manual breaches go back to the drafter. Nothing reaches review with an open breach.',
      `<span class="badge b-obs">Observed · guideline rules</span>${rules.breaches ? '<span class="badge b-breach">Blocked</span>' : '<span class="badge b-pass">Clear</span>'}`)}
      <div class="spread" style="margin-bottom:14px"><div class="tabs">${tabs}</div>
        <div class="row">${rules.copyRules.some((r) => r.fix && r.status === 'breach') || rules.timing.some((r) => r.fix) ? `<button class="btn dew sm" data-act="fix-all" data-m="${m}">Apply all auto-fixes</button>` : ''}
        <a class="btn ghost sm" href="#/localize">Edit copy</a></div></div>
      ${openBanner}
      <div class="grid g-bento" style="grid-template-columns:1.2fr 1fr">
        <div class="stack">
          <div class="card"><div class="spread"><h3>Copy and claims</h3><span class="small muted">${rules.copyRules.length} rules</span></div><div class="hr" style="margin-top:6px"></div><div>${copyRows}</div></div>
          <div class="card"><div class="spread"><h3>Timing by variant</h3><span class="small muted">M02 · M04</span></div><div class="hr" style="margin-top:6px"></div><div>${timeRows}</div></div>
        </div>
        <div class="stack">
          <div class="card"><div class="spread"><h3>Annotated thumbnails</h3><span class="small muted">${pins} open issue${pins === 1 ? '' : 's'}</span></div><div class="hr"></div>
            <div class="grid g2" style="gap:12px">${thumbs}</div></div>
          <div class="card ${hasAny ? 'sand' : ''}"><h3>Summary</h3><div class="hr"></div>
            <div class="small">${rules.breaches ? `${rules.breaches} breach(es) open. Review is blocked until they clear.` : 'No breaches. Ready for review.'}${rules.warns ? `<br>${rules.warns} warning(s): legal review or change reasons.` : ''}</div>
            <div class="hr"></div><div class="small muted">Claim translations for ${m} are a draft until approved wording is supplied. Those lines go to legal review.</div>
          </div>
        </div>
      </div>
      ${bottom('#/localize', 'Localize', '#/review', 'Review', allClear ? 'All markets clear' : `${openMarkets.length} market(s) still open`, !allClear)}`;
  }

  /* ---------- 8. Review ---------- */
  function screenReview() {
    const m = S().ui.reviewMarket;
    const M = CL.MARKETS[m];
    const a = S().approvals[m] || {};
    const status = CL.approvalStatus(m);
    const rules = CL.allRules(m);
    const legalNeeded = M.translation === 'placeholder';
    const NEXT_STEP = { blocked: 'Brand check open', draft: 'awaiting review', pending: 'in review', changes: 'changes requested', rejected: 'rejected', released: 'released' };
    const tabs = CL.MARKET_ORDER.map((x) => {
      const st = CL.approvalStatus(x);
      const cls = st === 'released' ? 'ok' : st === 'blocked' || st === 'rejected' ? 'bad' : 'todo';
      const color = cls === 'ok' ? 'var(--accent)' : cls === 'bad' ? 'var(--breach)' : 'var(--warn)';
      const label = st === 'released' ? '✓ released' : NEXT_STEP[st] || st;
      return `<button class="${m === x ? 'on' : ''}" data-act="rev-market" data-v="${x}" aria-label="${x}: ${NEXT_STEP[st] || st}">${x} · <span style="color:${color};font-weight:700">${label}</span></button>`;
    }).join('');
    const hist = (CL.state.audit || []).filter((e) => e.market === m && e.type === 'approval').slice(0, 6);
    const reviewerOpts = (list) => list.map((r) => `<option value="${esc(r.name)}">${esc(r.name)}</option>`).join('');
    const block = (role, title, list, need) => {
      const st = a[role];
      const disabled = rules.breaches > 0 || M.reference;
      return `<div class="card">
        <div class="spread"><h3>${title}</h3>${st ? `<span class="badge ${st.status === 'approved' ? 'b-pass' : st.status === 'changes' ? 'b-warn' : 'b-breach'}">${st.status === 'approved' ? 'Approved' : st.status === 'changes' ? 'Changes requested' : 'Rejected'}</span>` : '<span class="badge b-info">Waiting</span>'}</div>
        <div class="small muted" style="margin:6px 0 12px">${need}</div>
        ${st ? `<div class="hist" style="margin-bottom:12px">${esc(st.by)} · ${new Date(st.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}${st.note ? '<br>' + esc(st.note) : ''}</div>` : ''}
        <div class="decision">
          <label class="f">Reviewer<select id="who-${m}-${role}">${reviewerOpts(list)}</select></label>
          <div class="row"><button class="btn dew sm" data-act="act" data-m="${m}" data-role="${role}" data-action="approve" ${disabled ? 'disabled' : ''}>Approve</button>
            <button class="btn ghost sm" data-act="act" data-m="${m}" data-role="${role}" data-action="request" ${M.reference ? 'disabled' : ''}>Request changes</button>
            <button class="btn danger sm" data-act="act" data-m="${m}" data-role="${role}" data-action="reject" ${M.reference ? 'disabled' : ''}>Reject</button></div>
        </div>
      </div>`;
    };
    const noteBox = `<label class="f">Note (required for changes or rejection)<textarea id="note-${m}" placeholder="What should change, or why it is rejected"></textarea></label>`;
    return `${hero('Step 07 · Review and approve', `${m} · <em>${status === 'released' ? 'released' : 'two approvals, then release'}</em>`,
      'Brand reviewer and market reviewer both approve. Claim wording that is not yet approved also needs legal. Drafter cannot approve. Any later edit resets approvals.',
      `${statusBadge(status)}`)}
      <div class="tabs" style="margin-bottom:14px">${tabs}</div>
      ${M.reference ? '<div class="card sand" style="margin-bottom:16px"><b>GB is the released reference.</b><div class="small muted">The brief marks GB as approved. It is used as the comparison for every other market.</div></div>' : ''}
      ${rules.breaches ? `<div class="card" style="border-color:rgba(255,122,107,.4);background:var(--breach-bg);margin-bottom:16px"><b style="color:var(--breach)">Approvals are blocked: ${rules.breaches} breach(es) open.</b><div class="small">Go to <a href="#/check">Brand check</a> and apply the fixes.</div></div>` : ''}
      <div class="grid g3" style="grid-template-columns:1fr 1fr 1fr">
        ${block('brand', 'Brand reviewer', CL.REVIEWERS.brand, 'Checks mandatories, tone and imagery against the guidelines.')}
        ${block('market', `Market reviewer · ${m}`, CL.REVIEWERS.market[m], `Checks local idiom, claims and ad label in ${M.langs.join(', ')}.`)}
        <div class="card ${legalNeeded ? '' : 'flat'}">
          <div class="spread"><h3>Legal</h3>${a.legal ? `<span class="badge ${a.legal.status === 'approved' ? 'b-pass' : 'b-breach'}">${a.legal.status === 'approved' ? 'Approved' : 'Rejected'}</span>` : `<span class="badge ${legalNeeded ? 'b-warn' : 'b-info'}">${legalNeeded ? 'Required' : 'Not needed'}</span>`}</div>
          <div class="small muted" style="margin:6px 0 12px">${legalNeeded ? 'Claim wording for this market is a draft translation. Legal must approve it.' : 'Claim wording is the approved English master.'}</div>
          ${legalNeeded ? `<div class="decision"><label class="f">Reviewer<select id="who-${m}-legal">${reviewerOpts(CL.REVIEWERS.legal)}</select></label>
            <div class="row"><button class="btn dew sm" data-act="act" data-m="${m}" data-role="legal" data-action="approve" ${rules.breaches || M.reference ? 'disabled' : ''}>Approve wording</button><button class="btn danger sm" data-act="act" data-m="${m}" data-role="legal" data-action="reject">Reject wording</button></div></div>` : ''}
        </div>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><h3>Decision note</h3><div class="hr"></div>${noteBox}
          <div class="row" style="margin-top:12px"><button class="btn ghost sm" data-act="restart" data-m="${m}">Restart review cycle</button><span class="small muted">Clears approvals so the drafter can resubmit.</span></div></div>
        <div class="card"><h3>Decision history</h3><div class="hr"></div>
          ${hist.length ? hist.map((h) => `<div class="hist" style="margin-bottom:8px"><b>${esc(h.actor)}</b> · ${esc(h.detail)}<div class="muted small">${new Date(h.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div></div>`).join('') : '<div class="small muted">No decisions yet.</div>'}
        </div>
      </div>
      ${bottom('#/check', 'Brand check', '#/export', 'Export pack', CL.canExport() ? 'All markets released' : 'Export needs all markets released', !CL.canExport())}`;
  }

  /* ---------- 9. Export ---------- */
  function screenExport() {
    const ready = CL.canExport();
    const rows = CL.MARKET_ORDER.map((m) => {
      const st = CL.approvalStatus(m);
      const rules = CL.allRules(m);
      return `<div class="rank"><div class="grow"><b>${m} · ${CL.MARKETS[m].name}</b><div class="small muted">${CL.VARIANTS.length} variants · ${CL.shortlistFor(m).length} creators · ${rules.breaches} breaches · ${rules.warns} warnings</div></div>${statusBadge(st)}</div>`;
    }).join('');
    const limits = CL.LIMITATIONS.map((x) => `<li>${esc(x)}</li>`).join('');
    return `${hero('Step 08 · Export pack', ready ? 'Pack is <em>ready</em> to share' : 'Export <em>unlocks</em> when every market is released',
      'Approved assets, the one-page report and the limitations card. The pack includes only released markets and is generated from the live state.',
      `${simBadge()}<span class="badge b-obs">Observed approvals</span>`)}
      <div class="grid g-bento" style="grid-template-columns:1.2fr 1fr">
        <div class="card"><h3>Readiness</h3><div class="hr"></div><div class="stack">${rows}</div></div>
        <div class="stack">
          <div class="card tide">
            <h3>Download</h3><div class="small muted" style="margin:6px 0 14px">${ready ? 'Pack generated from approved state.' : 'Locked until all five markets are released.'}</div>
            <div class="row"><button class="btn" data-act="dl-json" ${ready ? '' : 'disabled'}>Pack · JSON</button><button class="btn ghost" data-act="dl-md" ${ready ? '' : 'disabled'}>One-page report · .md</button></div>
          </div>
          <div class="card sand"><h3>Limitations card</h3><div class="hr"></div><ul class="small" style="padding-left:18px;line-height:1.7;margin:0">${limits}</ul></div>
        </div>
      </div>
      <div class="card" style="margin-top:16px"><h3>One-page recommendation</h3><div class="hr"></div>
        <div class="grid g3">
          <div><div class="tiny muted">Use</div><p class="small">Creator shortlist for 4 markets with evidence, approved creative drafts beside the master, and a log of each change.</p></div>
          <div><div class="tiny muted">Impact</div><p class="small">Each market gets its own shortlist and brand check in one place, with two approvals before any release.</p></div>
          <div><div class="tiny muted">Limits</div><p class="small">Simulated register, draft translations pending approval, and no live publishing. See the limitations card.</p></div>
        </div></div>
      ${bottom('#/review', 'Review', '#/audit', 'Audit log', '', false)}`;
  }

  /* ---------- 10. Audit ---------- */
  function screenAudit() {
    const f = S().ui.auditFilter;
    const mk = S().ui.auditMarket;
    let list = S().audit.slice();
    if (f !== 'all') list = list.filter((e) => e.type === f);
    if (mk !== 'all') list = list.filter((e) => e.market === mk);
    const types = ['all', 'shortlist', 'pattern', 'edit', 'fix', 'log', 'approval', 'upload', 'system'];
    const rows = list.slice(0, 200).map((e) => `<tr><td class="small">${new Date(e.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'medium' })}</td><td><span class="badge b-info">${esc(e.type)}</span></td><td>${esc(e.market)}</td><td class="small">${esc(e.actor)}</td><td class="small">${esc(e.detail)}</td></tr>`).join('');
    return `${hero('Step 10 · Audit log', 'Every upload, change, fix and <em>approval</em>.',
      `${S().audit.length} events recorded in this browser. Newest first. Export as CSV for the review file.`,
      `<button class="btn ghost" data-act="dl-csv">Export CSV</button>`)}
      <div class="spread" style="margin-bottom:14px"><div class="row"><select data-input="aud" data-field="type" style="width:auto">${types.map((t) => `<option value="${t}" ${t === f ? 'selected' : ''}>${t === 'all' ? 'All events' : t}</option>`).join('')}</select>
        <select data-input="aud" data-field="market" style="width:auto"><option value="all">All markets</option>${CL.MARKET_ORDER.map((x) => `<option value="${x}" ${x === mk ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <span class="small muted">${list.length} shown</span></div>
      <div class="card" style="padding:0;overflow:hidden"><table class="t"><thead><tr><th>When</th><th>Type</th><th>Market</th><th>Actor</th><th>Detail</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">No events match.</td></tr>'}</tbody></table></div>
      ${bottom('#/export', 'Export', '#/dashboard', 'Dashboard', '', false)}`;
  }

  /* ---------- 11. Dashboard ---------- */
  function screenDashboard() {
    const k = CL.metrics();
    const maxT = 5;
    const cols = CL.MARKET_ORDER.map((m) => {
      const n = CL.shortlistFor(m).length;
      const t = CL.SHORTLIST_SIZE[m];
      return `<div class="col"><div style="position:relative;flex:1;width:100%"><div style="position:absolute;bottom:0;left:0;right:0;height:${(t / maxT) * 100}%;background:var(--bar-muted);border-radius:10px 10px 4px 4px"></div><div style="position:absolute;bottom:0;left:18%;right:18%;height:${(n / maxT) * 100}%;background:var(--accent-2);border-radius:10px 10px 4px 4px"></div></div><div class="lab"><b>${m}</b> ${n}/${t}</div></div>`;
    }).join('');
    const apRows = CL.MARKET_ORDER.map((m) => {
      const st = CL.approvalStatus(m);
      const pctDone = st === 'released' ? 100 : st === 'pending' ? 60 : st === 'changes' || st === 'rejected' ? 30 : st === 'blocked' ? 20 : 10;
      return `<div style="margin-bottom:12px"><div class="spread small"><span><b>${m}</b> · ${statusBadge(st)}</span><span class="muted">${CL.allRules(m).breaches} breach(es)</span></div><div class="bar aqua" style="margin-top:6px"><i style="width:${pctDone}%"></i></div></div>`;
    }).join('');
    const reachRows = CL.MARKET_ORDER.map((m) => {
      const r = CL.projectedReach(m);
      return `<div class="spread small" style="margin-bottom:8px"><span>${m}</span><b>${short(r)}</b></div>`;
    }).join('');
    const maxR = Math.max(1, ...CL.MARKET_ORDER.map((m) => CL.projectedReach(m)));
    const reachBars = CL.MARKET_ORDER.map((m) => `<div class="col"><div style="position:relative;flex:1;width:100%"><div style="position:absolute;bottom:0;left:18%;right:18%;height:${(CL.projectedReach(m) / maxR) * 100}%;background:var(--accent);border-radius:10px 10px 4px 4px"></div></div><div class="lab"><b>${m}</b></div></div>`).join('');
    return `${hero('Step 11 · Dashboard', 'Campaign <em>at a glance</em>.',
      'Counts come from the live state. Reach and patterns are simulated; brand checks and approvals are observed from this build.',
      `${simBadge()}${obsBadge()}`)}
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card kpi"><div class="v">${k.shortlisted}</div><div class="small muted">Creators shortlisted of 24 ${obsBadge()}</div></div>
        <div class="card kpi"><div class="v">${k.ready}/5</div><div class="small muted">Markets released ${obsBadge()}</div></div>
        <div class="card kpi"><div class="v" style="color:${k.open ? 'var(--breach)' : 'var(--pass)'}">${k.open}</div><div class="small muted">Open brand breaches ${obsBadge()}</div></div>
        <div class="card kpi"><div class="v">${k.pending}</div><div class="small muted">Markets awaiting review ${obsBadge()}</div></div>
      </div>
      <div class="grid g-bento" style="grid-template-columns:1.2fr 1fr 1fr">
        <div class="card"><div class="spread"><h3>Shortlist vs target</h3>${obsBadge()}</div><div class="hr"></div><div class="chart">${cols}</div><div class="small muted" style="margin-top:8px">Sand = target, dew = current</div></div>
        <div class="card"><div class="spread"><h3>Approval progress</h3>${obsBadge()}</div><div class="hr"></div>${apRows}</div>
        <div class="card"><div class="spread"><h3>Projected reach</h3>${simBadge()}</div><div class="hr"></div><div class="chart" style="height:150px">${reachBars}</div><div class="hr"></div>${reachRows}</div>
      </div>
      <div class="card" style="margin-top:16px"><div class="spread"><h3>Sample KPIs</h3>${simBadge()}</div><div class="hr"></div>
        <div class="grid g4"><div class="metric"><div class="v">—</div><div class="l">View-through rate · needs live data</div></div><div class="metric"><div class="v">—</div><div class="l">Saves per 1k views · needs live data</div></div><div class="metric"><div class="v">—</div><div class="l">Brand recall lift · needs survey</div></div><div class="metric"><div class="v">—</div><div class="l">Share of voice · needs market data</div></div></div>
        <div class="small muted" style="margin-top:10px">These KPIs need post-launch data, so the prototype leaves them blank rather than guessing.</div></div>
      ${bottom('#/audit', 'Audit', '', '', '', false)}`;
  }

  /* ---------- rendering and events ---------- */
  const RENDER = {
    intake: () => screenIntake(),
    brief: () => screenBrief(),
    discover: () => screenDiscover(),
    creator: (arg) => screenCreator(arg),
    shortlist: () => screenShortlist(),
    patterns: () => screenPatterns(),
    localize: () => screenLocalize(),
    results: () => screenResults(),
    check: () => screenCheck(),
    review: () => screenReview(),
    export: () => screenExport(),
    audit: () => screenAudit(),
    dashboard: () => screenDashboard()
  };

  // Accessibility pass run after every render: labels, roles, pressed states, keyboard targets.
  const FIELD_LABEL = { hook: 'Hook', headline: 'Headline', productLine: 'Product line', claim: 'Claim C01', qualifier: 'Claim qualifier', cta: 'Call to action', goal: 'Campaign objective', messages: 'Key messages', deadline: 'Approval deadline', platform: 'Platform', type: 'Event type', market: 'Market filter' };
  const STATUS_WORD = { pass: 'Pass', breach: 'Breach', warn: 'Warning' };
  function a11yPass() {
    const app = document.getElementById('app');
    if (!app) return;
    app.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.classList.contains('on'))));
    app.querySelectorAll('[data-act="sl-up"]').forEach((b) => b.setAttribute('aria-label', 'Move up in shortlist'));
    app.querySelectorAll('[data-act="sl-down"]').forEach((b) => b.setAttribute('aria-label', 'Move down in shortlist'));
    app.querySelectorAll('.score').forEach((s) => { s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Match score ' + s.textContent.trim() + ' out of 100'); });
    app.querySelectorAll('.ico').forEach((i) => {
      i.setAttribute('aria-hidden', 'true');
      const word = STATUS_WORD[(i.className.match(/pass|breach|warn/) || [''])[0]];
      const d = i.parentElement && i.parentElement.querySelector('.d');
      if (word && d && !d.querySelector('.sr')) d.insertAdjacentHTML('afterbegin', `<span class="sr">${word}: </span>`);
    });
    app.querySelectorAll('th').forEach((th) => th.setAttribute('scope', 'col'));
    app.querySelectorAll('video').forEach((v) => v.setAttribute('aria-label', 'Stand-in video: Solvane master 15 seconds, with playback controls'));
    app.querySelectorAll('img:not([alt])').forEach((img) => img.setAttribute('alt', ''));
    app.querySelectorAll('input, textarea, select').forEach((el) => {
      if (el.getAttribute('aria-label') || el.closest('label')) return;
      if (el.id && app.querySelector(`label[for="${el.id}"]`)) return;
      let name = el.dataset.field ? FIELD_LABEL[el.dataset.field] : null;
      if (el.dataset.input === 'chip') name = 'Proof chip ' + (Number(el.dataset.idx) + 1);
      if (el.dataset.input === 'timing') name = el.dataset.key === 'endCardS' ? 'End card length, seconds' : 'Qualifier length, seconds';
      if (el.dataset.input === 'reason') name = 'Reason for this change';
      if (el.dataset.input === 'copy' && FIELD_LABEL[el.dataset.field]) name = FIELD_LABEL[el.dataset.field];
      if (el.dataset.input === 'aud') name = el.dataset.field === 'type' ? 'Filter by event type' : 'Filter by market';
      if (el.id && el.id.indexOf('note-') === 0) name = 'Decision note';
      el.setAttribute('aria-label', name || el.placeholder || 'Input');
    });
  }

  function render() {
    const r = route();
    const main = RENDER[r.name](r.arg);
    const solo = r.name === 'intake';
    document.getElementById('app').classList.toggle('solo', solo);
    document.getElementById('app').innerHTML = `${solo ? '' : nav(r)}<main class="main" id="main" tabindex="-1"><div class="topbar"><div class="crumb">Vybe / ${esc(LABEL[r.name === 'creator' ? 'creator' : r.name])}</div><div class="row" style="gap:8px"><span class="small muted">Demo · saved in this browser</span></div></div>${main}</main>`;
    a11yPass();
    window.scrollTo(0, 0);
  }

  function saveAndRender() { CL.save(); render(); }

  // Events
  document.addEventListener('click', (e) => {
    // A click anywhere on a candidate card opens its profile, except on the tick box, labels and buttons.
    const card = e.target.closest ? e.target.closest('.ccard') : null;
    if (card && !e.target.closest('input, label, button, a')) {
      location.hash = '#/creator/' + card.dataset.id;
      return;
    }
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.getAttribute('data-act');
    const d = el.dataset;
    switch (act) {
      case 'reset':
        if (confirm('Reset all demo data to the seeded state?')) { CL.reset(); toast('Demo reset'); location.hash = '#/brief'; render(); }
        return;
      case 'res-market': S().ui.resultsMarket = d.v; saveAndRender(); return;
      case 'res-adopt': {
        const res = CL.adoptHook(d.m, d.v, `Post-campaign result: ${d.v} hook beat the planned hook in ${d.m}`);
        if (!res.ok) toast(res.msg, true); else toast(`${d.m} hook set to ${d.v} for the next flight`);
        saveAndRender(); return;
      }
      case 'res-save': CL.saveLearnings(); toast('Learnings saved for the next brief'); saveAndRender(); return;
      case 'learn-apply': {
        const res = CL.applyLearning(d.m);
        if (!res.ok) toast(res.msg, true); else toast(`${d.m} plan updated from the last flight`);
        saveAndRender(); return;
      }
      case 'res-brief': CL.sendBrief(d.m); toast(`${d.m} guidance sent to creators`); saveAndRender(); return;
      case 'intake-sample':
        CL.ingestBrief('Sample brand brief (demo)', 0);
        toast('Brief read. Campaign brief is pre-filled.');
        saveAndRender(); return;
      case 'upload': {
        const key = d.key;
        S().uploads[key] = true;
        CL.audit('upload', 'all', `Sample added: ${key} (demo tile, not uploaded)`);
        toast('Sample added for this demo');
        saveAndRender(); return;
      }
      case 'upload-all':
        UPLOADS.forEach((u) => { S().uploads[u.key] = true; });
        CL.audit('upload', 'all', 'All demo inputs added (demo tiles)');
        toast('All demo inputs added'); saveAndRender(); return;
      case 'submit-brief': {
        const b = S().brief;
        const picked = CL.MARKET_ORDER.filter((m) => b.markets[m]);
        if (!picked.length || b.deadline > CL.WINDOW_START || !b.messages.trim()) {
          e.preventDefault();
          toast('Fix the brief first: check markets, deadline and key messages.', true);
          render(); return;
        }
        b.submitted = true;
        CL.audit('edit', 'all', `Brief submitted for ${picked.join(', ')}`);
        CL.save(); return; // the link's own navigation moves to Discovery
      }
      case 'pat-adopt': {
        const hook = (document.getElementById('pat-hook') || {}).value;
        const reason = ((document.getElementById('pat-reason') || {}).value || '').trim();
        const res = CL.adoptHook(d.m, hook, reason);
        if (!res.ok) toast(res.msg, true); else toast(`${d.m} hook saved for the draft`);
        saveAndRender(); return;
      }
      case 'loc-hook-type': {
        const res = CL.prefillHook(d.m);
        if (!res.ok) toast(res.msg, true); else toast(`${d.m} hook placeholder added. Add a reason in the change log.`);
        saveAndRender(); return;
      }
      case 'pat-brief': CL.sendBrief(d.m); toast(`${d.m} guidance sent to the creator brief`); saveAndRender(); return;
      case 'pat-review': {
        const note = ((document.getElementById('pat-note') || {}).value || '').trim();
        const res = CL.markReviewed(d.m, note);
        if (!res.ok) toast(res.msg, true); else toast(`${d.m} pattern review recorded`);
        saveAndRender(); return;
      }
      case 'select-top': CL.selectTop(); toast('Top eligible creators selected for each market'); saveAndRender(); return;
      case 'clear-all': CL.clearAll(); toast('All selections cleared'); saveAndRender(); return;
      case 'disc-market': S().discover.market = d.v; saveAndRender(); return;
      case 'open': location.hash = '#/creator/' + d.id; return;
      case 'toggle-sl': {
        const res = CL.toggleShortlist(d.id);
        if (!res.ok) toast(res.msg, true); else toast('Shortlist updated');
        delete (S().confirmed || {})[CL.creatorById(d.id).market];
        saveAndRender(); return;
      }
      case 'sl-market': S().ui.shortlistMarket = d.v; saveAndRender(); return;
      case 'sl-up': CL.moveShortlist(CL.creatorById(d.id).market, d.id, -1); saveAndRender(); return;
      case 'sl-down': CL.moveShortlist(CL.creatorById(d.id).market, d.id, 1); saveAndRender(); return;
      case 'auto-sl': CL.autoShortlist(d.m); toast('Auto-shortlist filled'); saveAndRender(); return;
      case 'confirm-sl': {
        const note = (document.getElementById('sl-note') || {}).value || '';
        const res = CL.confirmShortlist(d.m, note.trim());
        if (!res.ok) toast(res.msg, true); else toast(`${d.m} shortlist confirmed`);
        saveAndRender(); return;
      }
      case 'unconfirm-sl': delete (S().confirmed || {})[d.m]; CL.audit('shortlist', d.m, 'Shortlist reopened'); saveAndRender(); return;
      case 'pat-market': S().ui.patternMarket = d.v; saveAndRender(); return;
      case 'loc-market': S().ui.localizeMarket = d.v; saveAndRender(); return;
      case 'loc-variant': S().ui.localizeVariant = d.v; saveAndRender(); return;
      case 'restore': {
        CL.editField(d.m, d.field, CL.DRAFTS[d.m][d.field]);
        toast('Draft restored'); saveAndRender(); return;
      }
      case 'chk-market': S().ui.checkMarket = d.v; saveAndRender(); return;
      case 'fix': case 'fix-all': {
        const m = d.m;
        const rules = CL.allRules(m);
        let toRun = act === 'fix-all'
          ? rules.copyRules.filter((r) => r.status === 'breach' && r.fix).map((r) => r.fix).concat(rules.timing.filter((r) => r.status === 'breach' && r.fix).map((r) => r.fix))
          : (d.scope === 'copy'
            ? [rules.copyRules.find((r) => r.id === d.rid).fix]
            : [rules.timing.find((r) => r.variant === d.variant && r.id === d.rid).fix]);
        // one drop per chip (two rules can point at the same chip), highest index first so indexes stay valid
        const drops = {};
        toRun.filter((f) => f.type === 'drop-chip').forEach((f) => { drops[f.index] = f; });
        toRun = toRun.filter((f) => f.type !== 'drop-chip').concat(Object.keys(drops).map(Number).sort((a, b) => b - a).map((i) => drops[i]));
        toRun.forEach((f) => CL.applyFix(m, f));
        toast(`${toRun.length} fix${toRun.length === 1 ? '' : 'es'} applied`);
        saveAndRender(); return;
      }
      case 'rev-market': S().ui.reviewMarket = d.v; saveAndRender(); return;
      case 'act': {
        const m = d.m, role = d.role, action = d.action;
        const who = (document.getElementById(`who-${m}-${role}`) || {}).value || '';
        const note = ((document.getElementById(`note-${m}`) || {}).value || '').trim();
        const res = CL.act(m, role, action, who, note);
        if (!res.ok) toast(res.msg, true);
        else toast(`${m} · ${role} ${action === 'approve' ? 'approved' : action === 'request' ? 'changes requested' : 'rejected'}`);
        saveAndRender(); return;
      }
      case 'restart': CL.clearChanges(d.m); toast('Review cycle restarted'); saveAndRender(); return;
      case 'dl-json': download('vybe_pack.json', 'application/json', JSON.stringify(CL.buildPack(), null, 2)); S().exported = true; CL.audit('system', 'all', 'Pack exported (JSON)'); saveAndRender(); return;
      case 'dl-md': download('vybe_one_page_report.md', 'text/markdown', reportMd()); S().exported = true; CL.audit('system', 'all', 'One-page report exported'); saveAndRender(); return;
      case 'dl-csv': download('vybe_audit.csv', 'text/csv', auditCsv()); toast('Audit CSV downloaded'); return;
      default: return;
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    const input = el.getAttribute && el.getAttribute('data-input');
    if (el.matches && el.matches('input[data-act="toggle-market"]')) {
      S().brief.markets[el.dataset.m] = el.checked;
      CL.audit('edit', el.dataset.m, `Market ${el.checked ? 'included in' : 'removed from'} brief`);
      CL.save(); render(); return;
    }
    if (!input) return;
    if (input === 'intake-file') {
      const f = el.files && el.files[0];
      if (f) { CL.ingestBrief(f.name, f.size); toast(`Brief read from ${f.name}. Check the pre-filled fields.`); saveAndRender(); }
      return;
    }
    if (input === 'brief') { S().brief[el.dataset.field] = el.value; CL.save(); render(); return; }
    if (input === 'disc') { S().discover[el.dataset.field] = el.type === 'checkbox' ? el.checked : el.value; saveAndRender(); return; }
    if (input === 'copy') { CL.editField(S().ui.localizeMarket, el.dataset.field, el.value); render(); return; }
    if (input === 'chip') { CL.editChip(S().ui.localizeMarket, +el.dataset.idx, el.value); render(); return; }
    if (input === 'timing') {
      const v = parseFloat(el.value);
      if (isNaN(v) || v < 0 || v > 30) { toast('Enter seconds between 0 and 30', true); render(); return; }
      CL.setTiming(S().ui.localizeMarket, el.dataset.v, el.dataset.key, v); render(); return;
    }
    if (input === 'reason') { CL.setReason(el.dataset.m, el.dataset.id, el.value); render(); return; }
    if (input === 'aud') { if (el.dataset.field === 'type') S().ui.auditFilter = el.value; else S().ui.auditMarket = el.value; saveAndRender(); return; }
  });

  window.addEventListener('hashchange', render);

  // Cards that act like buttons respond to Enter and Space, as native buttons do.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute('role') === 'button' && t.dataset.act) {
      e.preventDefault();
      t.click();
    }
  });

  function reportMd() {
    const p = CL.buildPack();
    const lines = [];
    lines.push('# Vybe · one-page recommendation');
    lines.push('');
    lines.push(`Campaign: ${p.campaign}  `);
    lines.push(`Generated: ${p.generated}`);
    lines.push('');
    lines.push('## Use');
    lines.push('Shortlist of local creators with evidence, approved creative drafts beside the master, and a change log for every market.');
    lines.push('');
    lines.push('## Impact (simulated reach)');
    CL.MARKET_ORDER.forEach((m) => lines.push(`- ${m}: ${CL.shortlistFor(m).length} creators, projected reach ~${short(CL.projectedReach(m))}, status ${CL.approvalStatus(m)}`));
    lines.push('');
    lines.push('## Limitations');
    CL.LIMITATIONS.forEach((x) => lines.push(`- ${x}`));
    return lines.join('\n') + '\n';
  }
  function auditCsv() {
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    return ['at,type,market,actor,detail'].concat(S().audit.map((e) => [e.at, e.type, e.market, e.actor, e.detail].map(q).join(','))).join('\n') + '\n';
  }

  // boot: wait for the Python bridge (api.js) to load real data, then render
  CL.render = render;
  CL.toast = toast;
  let booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    (CL.pyReady || Promise.resolve()).then(() => {
      CL.init();
      if (!location.hash) location.hash = '#/brief';
      render();
    });
  }
  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})(window.CL);
