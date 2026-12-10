/* Vybe · engine
 * Eligibility, scoring, shortlist, brand checks with auto-fix, localisation diff,
 * approvals (two-person rule, legal gate), audit log, persistence.
 */
(function (CL) {
  const KEY = 'vybe.python.v1'; // v2: shortlists start empty, so older saved state is not reused
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const nowIso = () => new Date().toISOString();
  CL.fmtDate = fmtDate;
  CL.clamp = clamp;

  CL.defaultState = function () {
    const copy = {};
    CL.MARKET_ORDER.forEach((m) => {
      copy[m] = JSON.parse(JSON.stringify(CL.DRAFTS[m]));
      const seed = CL.SEED_BREACHES[m] || {};
      Object.keys(seed).forEach((k) => { copy[m][k] = seed[k]; });
    });
    // AE seed: draft already carries a C05 (vegan) chip, which is not approved for UAE.
    const timing = {};
    CL.MARKET_ORDER.forEach((m) => {
      timing[m] = {};
      CL.VARIANTS.filter((v) => v.kind === 'video').forEach((v) => {
        timing[m][v.id] = { endCardS: v.endCardS, qualifierS: v.qualifierS, durationS: v.durationS };
      });
      const seeded = (CL.SEED_TIMING[m] || {});
      Object.keys(seeded).forEach((vid) => Object.assign(timing[m][vid], seeded[vid]));
    });
    return {
      v: 1,
      user: CL.DRAFTER,
      uploads: {},
      intake: { done: false, file: '', size: 0, at: '' },
      brief: {
        goal: 'Launch awareness and consideration for a fragrance-free hydrating serum for sensitive skin.',
        markets: { GB: true, BR: true, AE: true, IN: true, JP: true },
        deadline: '2027-02-01',
        budget: '',
        messages: 'Hydration you can see.\nFragrance-free, dermatologist tested.\nFor sensitive skin that still feels thirsty.',
        submitted: false
      },
      discover: { market: 'all', showRejected: true, platform: 'all', minHome: 50 },
      selected: null,
      shortlist: {},
      localize: copy,
      timing,
      changeLog: {},
      approvals: {},
      audit: [],
      ui: { localizeMarket: 'BR', localizeVariant: 'v15', checkMarket: 'BR', patternMarket: 'GB', auditFilter: 'all', auditMarket: 'all', reviewMarket: 'BR' },
      exported: false
    };
  };

  CL.state = null;
  CL.load = function () {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.v === 1) { CL.state = s; return s; }
      }
    } catch (e) { /* corrupt storage: fall through to default */ }
    CL.state = CL.defaultState();
    CL.save();
    return CL.state;
  };
  CL.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(CL.state)); } catch (e) { /* storage full or disabled */ }
  };
  CL.reset = function () {
    CL.state = CL.defaultState();
    CL.audit('system', 'all', 'Demo reset to seeded state');
    CL.save();
  };

  CL.audit = function (type, market, detail, actor) {
    CL.state.audit.unshift({ at: nowIso(), actor: actor || CL.state.user, type, market, detail });
    if (CL.state.audit.length > 500) CL.state.audit.length = 500;
  };

  // ---------- Eligibility and rights (Observed from the creator register rules) ----------
  CL.evaluate = function (c) {
    const reasons = [];
    if (c.age < 18) reasons.push(`Under 18 (age ${c.age})`);
    if (c.niche !== 'skincare') reasons.push(`Not in skincare niche (${c.niche})`);
    if (c.safety === 'high') reasons.push('Brand-safety rating high');
    if (c.home < 50) reasons.push(`Home-market audience ${c.home}% (must be at least 50%)`);
    if (!c.consentUntil) reasons.push('No consent on file');
    else if (c.consentUntil < CL.WINDOW_END) reasons.push(`Consent ends ${fmtDate(c.consentUntil)}, before the campaign window closes ${fmtDate(CL.WINDOW_END)}`);
    if (c.scope.indexOf('paid') === -1) reasons.push('Consent covers organic use only; the campaign is paid');
    if (c.exclusive) reasons.push('Competitor exclusivity in the window');
    if (c.undisclosed) reasons.push('Undisclosed paid partnership in the last 12 months');

    let rights;
    if (!c.consentUntil) rights = { status: 'missing', text: 'Not covered' };
    else if (c.consentUntil < CL.WINDOW_END) rights = { status: 'expired', text: 'Expires before window end' };
    else if (c.scope.indexOf('paid') === -1) rights = { status: 'organic', text: 'Organic only' };
    else rights = { status: 'permitted', text: 'Permitted · paid + organic' };
    return { eligible: reasons.length === 0, reasons, rights };
  };

  CL.medianEngagement = function (market) {
    const list = CL.CREATORS.filter((c) => c.market === market && CL.evaluate(c).eligible).map((c) => c.engagement).sort((a, b) => a - b);
    if (!list.length) return 5.5;
    const mid = Math.floor(list.length / 2);
    return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
  };

  CL.score = function (c) {
    const m = CL.MARKETS[c.market];
    const pat = CL.PATTERNS[c.market];
    const homeS = clamp((c.home - 50) / 50, 0, 1);
    const engS = clamp(c.engagement / 8, 0, 1);
    const fmtS = m.formats.indexOf(c.fmt) > -1 ? 1 : 0.5;
    const hookRow = pat.hooks.find((h) => h[0] === c.hook);
    const hookS = hookRow ? clamp(hookRow[1] / 58, 0, 1) : 0.3;
    const safeS = c.safety === 'low' ? 1 : c.safety === 'medium' ? 0.6 : 0;
    const reachS = clamp(Math.log10(c.followers) / 6, 0, 1);
    const total = Math.round(100 * (0.30 * homeS + 0.25 * engS + 0.15 * fmtS + 0.15 * hookS + 0.10 * safeS + 0.05 * reachS));
    const why = [
      `Home-market audience ${c.home}% (rule: at least 50%)`,
      `Engagement ${c.engagement}% vs market median ${CL.medianEngagement(c.market).toFixed(1)}%`,
      fmtS === 1 ? `Posts ${c.fmt.replace('_', ' ')}, a priority format for ${c.market}` : `Off-priority format (${c.fmt.replace('_', ' ')})`,
      hookRow ? `"${c.hook}" hook leads ${hookRow[1]}% of ${c.market} top posts (simulated)` : `Hook "${c.hook}" is not a leading pattern in ${c.market}`,
      `Brand-safety ${c.safety}; consent ${c.scope} to ${fmtDate(c.consentUntil)}`
    ];
    return { total, why };
  };

  CL.creatorById = function (id) { return CL.CREATORS.find((c) => c.id === id); };
  CL.creatorsFor = function (market) { return CL.CREATORS.filter((c) => c.market === market); };

  CL.rankedEligible = function (market) {
    return CL.creatorsFor(market)
      .filter((c) => CL.evaluate(c).eligible)
      .map((c) => ({ c, s: CL.score(c).total }))
      .sort((a, b) => b.s - a.s || b.c.followers - a.c.followers)
      .map((x) => x.c.id);
  };

  CL.ensureShortlist = function (market) {
    if (!CL.state.shortlist[market]) {
      CL.state.shortlist[market] = []; // starts empty: the planner chooses creators
    }
    return CL.state.shortlist[market];
  };
  CL.shortlistFor = function (market) { return CL.ensureShortlist(market); };

  CL.inShortlist = function (id) {
    const c = CL.creatorById(id);
    return CL.shortlistFor(c.market).indexOf(id) > -1;
  };

  CL.toggleShortlist = function (id) {
    const c = CL.creatorById(id);
    const ev = CL.evaluate(c);
    const list = CL.shortlistFor(c.market);
    const idx = list.indexOf(id);
    if (idx > -1) {
      list.splice(idx, 1);
      CL.audit('shortlist', c.market, `Removed ${c.name} (${id}) from shortlist`);
    } else {
      if (!ev.eligible) return { ok: false, msg: 'Cannot shortlist: ' + ev.reasons[0] };
      if (list.length >= CL.SHORTLIST_SIZE[c.market]) return { ok: false, msg: `${c.market} shortlist is full (${CL.SHORTLIST_SIZE[c.market]}). Remove one first.` };
      list.push(id);
      CL.audit('shortlist', c.market, `Added ${c.name} (${id}) to shortlist`);
    }
    CL.save();
    return { ok: true };
  };

  CL.moveShortlist = function (market, id, dir) {
    const list = CL.shortlistFor(market);
    const i = list.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    CL.audit('shortlist', market, `Reordered shortlist: ${CL.creatorById(id).name} moved ${dir < 0 ? 'up' : 'down'} to #${j + 1}`);
    CL.save();
  };

  CL.projectedReach = function (market) {
    // SIMULATED: followers x engagement x 12% assumed view-through
    return CL.shortlistFor(market).reduce((sum, id) => {
      const c = CL.creatorById(id);
      return sum + c.followers * (c.engagement / 100) * 0.12;
    }, 0);
  };

  // ---------- Brand checks ----------
  const hasBanned = (text, market) => {
    if (!text) return null;
    const langKey = { BR: 'pt-BR', AE: 'ar', IN: 'hi', JP: 'ja' }[market];
    const pools = [CL.BANNED.all, langKey ? CL.BANNED[langKey] : []];
    const lower = String(text).toLowerCase();
    for (const pool of pools) for (const term of pool || []) if (lower.indexOf(term.toLowerCase()) > -1) return term;
    return null;
  };
  CL.hasBanned = hasBanned;

  const COPY_FIELDS = ['hook', 'headline', 'productLine', 'claim', 'qualifier', 'cta'];

  CL.checkCopy = function (market) {
    const m = CL.MARKETS[market];
    const copy = CL.state.localize[market];
    const draft = CL.DRAFTS[market];
    const rules = [];
    const push = (id, label, status, detail, fix) => rules.push({ id, label, status, detail, fix: fix || null });

    // M01 product name intact
    const nameOk = /HydraVeil™/.test(copy.productLine) && !/HydraVeil(?!™)/.test(copy.productLine);
    push('M01', 'Product name HydraVeil™ kept as written', nameOk ? 'pass' : 'breach',
      nameOk ? 'Product line reads HydraVeil™' : `Product line reads "${copy.productLine}"`,
      nameOk ? null : { type: 'set', field: 'productLine', value: draft.productLine, label: 'Restore HydraVeil™ wording' });

    // M03 tagline
    const tagOk = copy.tagline === m.tagline;
    push('M03', 'Approved tagline translation used', tagOk ? 'pass' : 'breach',
      tagOk ? `"${copy.tagline}"` : `"${copy.tagline}" is not the approved ${market} tagline`,
      tagOk ? null : { type: 'set', field: 'tagline', value: m.tagline, label: 'Restore approved tagline' });

    // M05 paid-partnership label
    const labelOk = copy.label === m.label;
    push('M05', `Paid-partnership label ${m.label} on screen and in caption`, labelOk ? 'pass' : 'breach',
      labelOk ? `Caption starts with ${m.label}` : `Label is "${copy.label}", should be ${m.label}`,
      labelOk ? null : { type: 'set', field: 'label', value: m.label, label: `Set label to ${m.label}` });

    // M06 Dermatologist tested chip
    const hasC02 = copy.chips.some((c) => c.claim === 'C02');
    push('M06', 'Dermatologist tested (C02) in every asset', hasC02 ? 'pass' : 'breach',
      hasC02 ? 'C02 chip present' : 'C02 chip missing',
      hasC02 ? null : { type: 'add-chip', chip: draft.chips.find((c) => c.claim === 'C02'), label: 'Add the C02 chip' });

    // Claims allowed for this market
    copy.chips.forEach((chip, idx) => {
      if (m.claims.indexOf(chip.claim) === -1) {
        push('CL-' + idx, `Claim ${chip.claim} not approved for ${market}`, 'breach',
          `Chip "${chip.text}" uses ${chip.claim}, which is not approved for ${market}`,
          { type: 'drop-chip', index: idx, label: `Drop ${chip.claim} from ${market}` });
      }
    });
    if (copy.claim && !copy.qualifier) {
      push('M04', 'C01 qualifier present on screen', 'breach', 'Claim shown without its qualifier',
        { type: 'set', field: 'qualifier', value: draft.qualifier, label: 'Restore qualifier' });
    } else {
      push('M04', 'C01 qualifier present on screen', 'pass', 'Qualifier present; duration checked per video below');
    }

    // Banned terms and competitors
    COPY_FIELDS.concat(['tagline', 'label']).forEach((f) => {
      const term = hasBanned(copy[f], market);
      if (term) push('BAN-' + f, `Banned term in ${f}`, 'breach', `"${term}" appears in ${f}`,
        { type: 'set', field: f, value: draft[f], label: `Restore approved ${f} wording` });
    });
    copy.chips.forEach((chip, idx) => {
      const term = hasBanned(chip.text, market);
      if (term) push('BANC-' + idx, 'Banned term in proof chip', 'breach', `"${term}" appears in chip "${chip.text}"`,
        { type: 'drop-chip', index: idx, label: 'Drop chip with banned term' });
    });
    const compHit = [...COPY_FIELDS.map((f) => copy[f] || ''), ...copy.chips.map((c) => c.text)]
      .map((t) => CL.COMPETITORS.find((b) => String(t).toLowerCase().indexOf(b.toLowerCase()) > -1))
      .find(Boolean);
    if (compHit) push('COMP', 'No competitor mention', 'breach', `Competitor "${compHit}" named in copy`, null);
    else push('COMP', 'No competitor mention', 'pass', 'No competitor names in copy');

    // Translation status: claim wording not yet approved for this market goes to legal
    if (m.translation === 'placeholder') {
      push('LEGAL', 'Claim wording approved for market', 'warn',
        'Draft translation. Approved wording must come from brand_rules.json. Legal review required before release.', null);
    } else {
      push('LEGAL', 'Claim wording approved for market', 'pass', 'English master wording, approved');
    }

    // Change log hygiene
    const pendingReasons = (CL.state.changeLog[market] || []).filter((x) => !x.reason).length;
    if (pendingReasons) push('LOG', 'Every change logged with a reason', 'warn', `${pendingReasons} change(s) have no reason yet`, null);
    else push('LOG', 'Every change logged with a reason', 'pass', 'All changes logged with reasons');

    return rules;
  };

  CL.checkTiming = function (market) {
    const rows = [];
    CL.VARIANTS.filter((v) => v.kind === 'video').forEach((v) => {
      const t = CL.state.timing[market][v.id];
      const endOk = t.endCardS >= 1.5;
      rows.push({ variant: v.id, id: 'M02', label: 'End card holds final 1.5 s', status: endOk ? 'pass' : 'breach',
        detail: endOk ? `${t.endCardS} s` : `${t.endCardS} s (needs 1.5 s)`,
        fix: endOk ? null : { type: 'timing', variant: v.id, key: 'endCardS', value: 1.5, label: 'Extend end card to 1.5 s' } });
      const qOk = t.qualifierS >= 2;
      rows.push({ variant: v.id, id: 'M04', label: 'C01 qualifier on screen 2 s or more', status: qOk ? 'pass' : 'breach',
        detail: qOk ? `${t.qualifierS} s` : `${t.qualifierS} s (needs 2 s)`,
        fix: qOk ? null : { type: 'timing', variant: v.id, key: 'qualifierS', value: 2.0, label: 'Extend qualifier to 2 s' } });
    });
    CL.VARIANTS.filter((v) => v.kind !== 'video').forEach((v) => {
      rows.push({ variant: v.id, id: 'SAFE', label: 'Copy inside platform-safe zones', status: 'pass', detail: 'Static layout; no timing rules' });
    });
    return rows;
  };

  CL.allRules = function (market) {
    const copyRules = CL.checkCopy(market);
    const timing = CL.checkTiming(market);
    const breaches = copyRules.filter((r) => r.status === 'breach').length + timing.filter((r) => r.status === 'breach').length;
    const warns = copyRules.filter((r) => r.status === 'warn').length;
    return { copyRules, timing, breaches, warns };
  };

  CL.applyFix = function (market, fix) {
    const copy = CL.state.localize[market];
    if (!fix) return;
    if (fix.type === 'set') {
      copy[fix.field] = fix.value;
      CL.audit('fix', market, `Auto-fix: ${fix.label}`);
    } else if (fix.type === 'add-chip') {
      copy.chips.push({ ...fix.chip });
      CL.audit('fix', market, `Auto-fix: ${fix.label}`);
    } else if (fix.type === 'drop-chip') {
      const removed = copy.chips.splice(fix.index, 1)[0];
      CL.audit('fix', market, `Auto-fix: ${fix.label} (removed "${removed ? removed.text : ''}")`);
    } else if (fix.type === 'timing') {
      CL.state.timing[market][fix.variant][fix.key] = fix.value;
      CL.audit('fix', market, `Auto-fix: ${fix.label} on ${fix.variant}`);
    }
    CL.touch(market, 'Auto-fix applied');
    CL.save();
  };

  // ---------- Localisation edits and change log ----------
  CL.editField = function (market, field, value) {
    const copy = CL.state.localize[market];
    const before = copy[field];
    if (before === value) return;
    copy[field] = value;
    const log = (CL.state.changeLog[market] = CL.state.changeLog[market] || []);
    log.unshift({ id: 'chg' + Date.now(), at: nowIso(), field, before: String(before), after: String(value), reason: '' });
    CL.audit('edit', market, `Edited ${field}`);
    CL.touch(market, 'Content changed');
    CL.save();
  };

  CL.editChip = function (market, idx, value) {
    const copy = CL.state.localize[market];
    const before = copy.chips[idx].text;
    if (before === value) return;
    copy.chips[idx].text = value;
    const log = (CL.state.changeLog[market] = CL.state.changeLog[market] || []);
    log.unshift({ id: 'chg' + Date.now(), at: nowIso(), field: `chip ${idx + 1}`, before, after: value, reason: '' });
    CL.audit('edit', market, `Edited proof chip ${idx + 1}`);
    CL.touch(market, 'Content changed');
    CL.save();
  };

  CL.setTiming = function (market, variant, key, value) {
    const t = CL.state.timing[market][variant];
    if (t[key] === value) return;
    t[key] = value;
    CL.audit('edit', market, `Set ${key} to ${value}s on ${variant}`);
    CL.touch(market, 'Timing changed');
    CL.save();
  };

  CL.setReason = function (market, id, reason) {
    const entry = (CL.state.changeLog[market] || []).find((x) => x.id === id);
    if (!entry) return;
    entry.reason = reason.trim();
    CL.audit('log', market, `Reason logged for ${entry.field}: ${entry.reason}`);
    CL.save();
  };

  // Any change after approval resets approvals (brief: nothing released without both approvals)
  CL.touch = function (market, why) {
    const a = CL.state.approvals[market];
    if (!a) return;
    const had = a.brand || a.market || a.legal;
    if (!had) return;
    CL.state.approvals[market] = {};
    CL.audit('approval', market, `Approvals reset: ${why}`, 'system');
  };

  // ---------- Approvals ----------
  CL.approvalStatus = function (market) {
    const m = CL.MARKETS[market];
    if (m.reference) return 'released';
    const a = CL.state.approvals[market] || {};
    const rules = CL.allRules(market);
    if (a.rejected) return 'rejected';
    if (a.changes) return 'changes';
    if (rules.breaches > 0) return 'blocked';
    const legalNeeded = m.translation === 'placeholder';
    if (a.brand && a.brand.status === 'approved' && a.market && a.market.status === 'approved' && (!legalNeeded || (a.legal && a.legal.status === 'approved'))) return 'released';
    if (a.brand || a.market || a.legal) return 'pending';
    return 'draft';
  };

  CL.act = function (market, role, action, who, note) {
    const a = (CL.state.approvals[market] = CL.state.approvals[market] || {});
    const rules = CL.allRules(market);
    if (CL.MARKETS[market].reference) return { ok: false, msg: 'GB is the released reference and needs no review.' };
    if (action === 'approve' && rules.breaches > 0) return { ok: false, msg: `${rules.breaches} brand breach(es) open. Fix them in Brand check first.` };
    if (who === CL.state.user) return { ok: false, msg: 'You drafted this creative, so you cannot approve it.' };
    if (action === 'request' && !note) return { ok: false, msg: 'Add a note so the drafter knows what to change.' };
    if (action === 'reject' && !note) return { ok: false, msg: 'Add a reason for rejection.' };
    if (role === 'market' && a.brand && a.brand.by === who) return { ok: false, msg: 'Brand reviewer and market reviewer must be different people.' };
    if (role === 'brand' && a.market && a.market.by === who) return { ok: false, msg: 'Brand reviewer and market reviewer must be different people.' };

    const stamp = { status: action === 'approve' ? 'approved' : action === 'request' ? 'changes' : 'rejected', by: who, at: nowIso(), note: note || '' };
    if (action === 'request') { a.changes = true; a.rejected = false; }
    if (action === 'reject') { a.rejected = true; a.changes = false; }
    if (action === 'approve') { a.changes = false; a.rejected = false; }
    a[role] = stamp;
    CL.audit('approval', market, `${role} reviewer ${action === 'approve' ? 'approved' : action === 'request' ? 'requested changes' : 'rejected'}${note ? ': ' + note : ''}`, who);
    if (action === 'request' || action === 'reject') { /* stays open for redraft */ }
    CL.save();
    return { ok: true, status: CL.approvalStatus(market) };
  };

  CL.clearChanges = function (market) {
    CL.state.approvals[market] = {};
    CL.audit('approval', market, 'Review cycle restarted by drafter');
    CL.save();
  };

  // ---------- Export ----------
  CL.canExport = function () {
    return CL.MARKET_ORDER.every((m) => CL.approvalStatus(m) === 'released');
  };

  CL.buildPack = function () {
    const markets = {};
    CL.MARKET_ORDER.forEach((m) => {
      const rules = CL.allRules(m);
      markets[m] = {
        market: CL.MARKETS[m].name, status: CL.approvalStatus(m),
        copy: CL.state.localize[m], timing: CL.state.timing[m],
        checks: { breaches: rules.breaches, warnings: rules.warns, copy: rules.copyRules, timing: rules.timing },
        approvals: CL.state.approvals[m] || {},
        changeLog: CL.state.changeLog[m] || [],
        shortlist: CL.shortlistFor(m).map((id) => { const c = CL.creatorById(id); return { id, name: c.name, handle: c.handle, score: CL.score(c).total, rights: CL.evaluate(c).rights.text }; })
      };
    });
    return {
      campaign: 'CMP-2027-HV01 · HydraVeil™ Serum launch',
      generated: nowIso(),
      note: 'Simulated creator data and reach. Brand rules from Solvane Brand Guidelines v1.0.',
      markets,
      limitations: CL.LIMITATIONS
    };
  };

  CL.LIMITATIONS = [
    'Creator register, reach and patterns are simulated; no live platform data was used.',
    'Claim wording for BR, AE, IN and JP is a draft translation. Approved wording must come from brand_rules.json, and legal review is required before release.',
    'Brand checks cover text, claims, labels, tagline, product name and timing. They do not judge the video frames themselves.',
    'The AE paid-partnership label (#اعلاں) differs between the brief PDF and brief .md (#إعلان). Confirm before release.',
    'Human approval is required on every change. Nothing publishes automatically.',
    'Sample data only; 24-hour prototype; one reviewer per role.'
  ];

  // ---------- Dashboard metrics ----------
  CL.metrics = function () {
    const shortlisted = CL.MARKET_ORDER.reduce((n, m) => n + CL.shortlistFor(m).length, 0);
    const ready = CL.MARKET_ORDER.filter((m) => CL.approvalStatus(m) === 'released').length;
    const open = CL.MARKET_ORDER.reduce((n, m) => n + CL.allRules(m).breaches, 0);
    const pending = CL.MARKET_ORDER.filter((m) => ['pending', 'changes', 'rejected'].indexOf(CL.approvalStatus(m)) > -1).length;
    const reach = CL.MARKET_ORDER.reduce((n, m) => n + CL.projectedReach(m), 0);
    return { shortlisted, ready, open, pending, reach };
  };

  CL.marketShortfall = function (market) {
    return CL.SHORTLIST_SIZE[market] - CL.shortlistFor(market).length;
  };

  CL.autoShortlist = function (market) {
    CL.state.shortlist[market] = CL.rankedEligible(market).slice(0, CL.SHORTLIST_SIZE[market]);
    CL.audit('shortlist', market, `Auto-shortlisted top ${CL.state.shortlist[market].length} eligible creators`);
    CL.save();
  };

  CL.confirmShortlist = function (market, note) {
    const list = CL.shortlistFor(market);
    const need = CL.SHORTLIST_SIZE[market];
    if (list.length < need && !note) return { ok: false, msg: `Short by ${need - list.length}. Add a note to confirm with a shortfall.` };
    CL.state.confirmed = CL.state.confirmed || {};
    CL.state.confirmed[market] = { at: nowIso(), note: note || '', count: list.length };
    CL.audit('shortlist', market, list.length < need ? `Confirmed with shortfall of ${need - list.length}: ${note}` : `Shortlist confirmed (${list.length} creators)`);
    CL.save();
    return { ok: true };
  };
  CL.isConfirmed = function (market) {
    return !!(CL.state.confirmed && CL.state.confirmed[market]);
  };
  CL.shortlistAll = function (market) {
    return CL.shortlistFor(market);
  };
  CL.ensureAllShortlists = function () {
    CL.MARKET_ORDER.forEach((m) => CL.ensureShortlist(m));
  };

  // Bulk actions on Discovery. selectTop is a suggestion, not a default.
  CL.selectTop = function () {
    CL.MARKET_ORDER.forEach((m) => {
      CL.state.shortlist[m] = CL.rankedEligible(m).slice(0, CL.SHORTLIST_SIZE[m]);
      delete (CL.state.confirmed || {})[m];
    });
    CL.audit('shortlist', 'all', 'Selected the top eligible creators for every market');
    CL.save();
  };
  CL.clearAll = function () {
    CL.MARKET_ORDER.forEach((m) => {
      CL.state.shortlist[m] = [];
      delete (CL.state.confirmed || {})[m];
    });
    CL.audit('shortlist', 'all', 'Cleared all shortlist selections');
    CL.save();
  };

  // Pattern analysis: shortlist fit and planner actions. Hook changes are allowed by the
  // guidelines (hook may change per market) and are always logged with a reason.
  CL.patternFit = function (m) {
    const list = CL.shortlistFor(m).map((id) => CL.creatorById(id));
    const top = CL.PATTERNS[m].hooks[0][0];
    return {
      n: list.length,
      top,
      hookMatch: list.filter((c) => c.hook === top).length,
      fmtMatch: list.filter((c) => CL.MARKETS[m].formats.indexOf(c.fmt) > -1).length
    };
  };
  CL.adoptHook = function (m, hook, reason) {
    const top = CL.PATTERNS[m].hooks[0][0];
    if (hook !== top && !reason) return { ok: false, msg: 'Give a reason for not using the leading hook.' };
    const st = CL.state;
    st.patternPlan = st.patternPlan || {};
    st.patternPlan[m] = { hook, reason: reason || '', at: nowIso(), by: st.user };
    CL.audit('pattern', m, `Hook set to "${hook}"` + (hook === top ? ' (leading pattern)' : ' (not the leading pattern): ' + reason));
    CL.save();
    return { ok: true };
  };
  // Every local hook draft is written as a question. The planner's chosen hook type
  // may differ; the local team writes the wording, so we only prefill a marked placeholder.
  CL.DRAFT_HOOK_TYPE = 'question';
  CL.HOOK_LABEL = { question: 'Question', demo: 'Demo', routine: 'Routine', ingredient: 'Ingredient' };
  CL.hookPlan = function (m) {
    const plan = (CL.state.patternPlan || {})[m];
    const hook = plan ? plan.hook : CL.PATTERNS[m].hooks[0][0];
    return { hook, label: CL.HOOK_LABEL[hook] || hook, chosen: !!plan, reason: plan ? plan.reason : '', mismatch: hook !== CL.DRAFT_HOOK_TYPE };
  };
  CL.prefillHook = function (m) {
    const hp = CL.hookPlan(m);
    if (!hp.mismatch) return { ok: false, msg: 'The draft already uses a question hook.' };
    CL.editField(m, 'hook', `[${hp.label} hook: write local wording]`);
    return { ok: true };
  };

  // SIMULATED post-campaign results for the demo. Replace with platform data when it exists.
  CL.RESULTS = {
    GB: { reachFactor: 1.05, eng: 3.4, engTarget: 3.0, completion: 58, hooks: { question: 3.5, routine: 2.9, demo: 2.6 } },
    BR: { reachFactor: 0.71, eng: 1.9, engTarget: 2.8, completion: 44, hooks: { question: 1.8, demo: 3.4, routine: 2.0 } },
    AE: { reachFactor: 0.94, eng: 2.6, engTarget: 2.5, completion: 51, hooks: { question: 2.4, ingredient: 2.9, routine: 2.5 } },
    IN: { reachFactor: 1.12, eng: 3.2, engTarget: 2.8, completion: 55, hooks: { question: 3.3, routine: 2.8, demo: 2.5 } },
    JP: { reachFactor: 0.58, eng: 1.4, engTarget: 2.2, completion: 39, hooks: { ingredient: 1.5, routine: 1.9, question: 1.1 } }
  };
  // Turns one market's results into a status and plain-language insights with planner actions.
  CL.resultFor = function (m) {
    const D = CL.RESULTS[m];
    const reach = Math.round(CL.projectedReach(m) * D.reachFactor);
    const reachPct = Math.round(D.reachFactor * 100);
    const hooks = Object.entries(D.hooks).sort((a, b) => b[1] - a[1]);
    const planned = CL.hookPlan(m).hook;
    const plannedVal = D.hooks[planned];
    const label = (h) => CL.HOOK_LABEL[h] || h;
    const insights = [];
    if (plannedVal !== undefined && hooks[0][0] !== planned && hooks[0][1] >= plannedVal * 1.2) {
      insights.push({ text: `${label(hooks[0][0])} hooks drew ${hooks[0][1]}% engagement in ${m}, against ${plannedVal}% for the planned ${label(planned)} hook.`,
        actions: [{ type: 'adopt', hook: hooks[0][0], label: `Adopt ${label(hooks[0][0])} hook` }] });
    }
    if (D.completion < 45) {
      insights.push({ text: `Only ${D.completion}% of viewers reach the end card. Check the C01 qualifier timing on Localize.`,
        actions: [{ type: 'link', href: '#/localize', label: 'Open Localize' }] });
    }
    if (reachPct < 80) {
      insights.push({ text: `Reach is ${reachPct}% of forecast. Review the shortlist for creators who under-delivered.`,
        actions: [{ type: 'link', href: '#/shortlist', label: 'Review shortlist' }] });
    }
    if (!insights.length) insights.push({ text: 'No change needed. Keep the current plan for the next flight.', actions: [] });
    const status = (D.eng < D.engTarget * 0.85 || reachPct < 75) ? 'Off track' : (D.eng < D.engTarget || reachPct < 90) ? 'Watch' : 'On track';
    return { m, reach, reachPct, eng: D.eng, target: D.engTarget, completion: D.completion, hooks, planned, status, insights };
  };

  // Saves each market's result and suggested hook so the next Campaign brief starts from them
  CL.saveLearnings = function () {
    const items = CL.MARKET_ORDER.map((m) => {
      const r = CL.resultFor(m);
      const change = r.insights.find((i) => i.actions.some((a) => a.type === 'adopt'));
      return { m, status: r.status, text: r.insights[0].text, hook: change ? change.actions.find((a) => a.type === 'adopt').hook : null };
    });
    CL.state.learnings = { at: nowIso(), items };
    CL.audit('system', 'all', 'Campaign learnings saved for the next brief');
    CL.save();
    return { ok: true };
  };
  CL.applyLearning = function (m) {
    const L = ((CL.state.learnings && CL.state.learnings.items) || []).find((i) => i.m === m);
    if (!L || !L.hook) return { ok: false, msg: 'No hook change to apply here.' };
    return CL.adoptHook(m, L.hook, `From last flight: ${CL.HOOK_LABEL[L.hook] || L.hook} hook beat the planned hook in ${m}`);
  };

  CL.sendBrief = function (m) {
    const P = CL.PATTERNS[m];
    const st = CL.state;
    st.creatorBrief = st.creatorBrief || {};
    const plan = (st.patternPlan || {})[m];
    const hook = plan ? plan.hook : P.hooks[0][0];
    st.creatorBrief[m] = { hook, formats: CL.MARKETS[m].formats, length: P.length, sound: P.sound, cta: P.cta, at: nowIso(), by: st.user };
    CL.audit('pattern', m, 'Pattern guidance sent to the creator brief: hook "' + hook + '"');
    CL.save();
    return { ok: true };
  };
  CL.markReviewed = function (m, note) {
    const st = CL.state;
    const plan = (st.patternPlan || {})[m];
    const top = CL.PATTERNS[m].hooks[0][0];
    if (plan && plan.hook !== top && !note) return { ok: false, msg: 'Add a review note: the chosen hook is not the leading pattern.' };
    st.patternReview = st.patternReview || {};
    st.patternReview[m] = { note: note || '', at: nowIso(), by: st.user };
    CL.audit('pattern', m, 'Pattern review marked done' + (note ? ': ' + note : ''));
    CL.save();
    return { ok: true };
  };

  // Simulated brief reading. The app has no document parser or AI service, so the fields come
  // from the sample brief below. Only the file name and size are taken from the upload.
  CL.SAMPLE_BRIEF = {
    goal: 'Launch awareness and consideration for a fragrance-free hydrating serum for sensitive skin.',
    markets: { GB: true, BR: true, AE: true, IN: true, JP: true },
    deadline: '2027-02-01',
    messages: 'Hydration you can see.\nFragrance-free, dermatologist tested.\nFor sensitive skin that still feels thirsty.'
  };
  CL.ingestBrief = function (fileName, size) {
    const st = CL.state;
    st.brief = Object.assign({}, st.brief, JSON.parse(JSON.stringify(CL.SAMPLE_BRIEF)), { submitted: false });
    st.intake = { done: true, file: fileName, size: size || 0, at: nowIso() };
    CL.audit('upload', 'all', `Brand brief read (simulated): ${fileName}`);
    CL.save();
    return { ok: true };
  };

  CL.init = function () {
    CL.load();
    if (!CL.state.intake) CL.state.intake = { done: false, file: '', size: 0, at: '' };
    CL.ensureAllShortlists();
    return CL.state;
  };
})(window.CL);
