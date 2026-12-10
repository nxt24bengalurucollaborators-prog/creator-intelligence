/* Vybe · fixtures and brand rules
 * Brand rules, claims, taglines, banned terms and motion values come from the
 * Solvane Brand Guidelines v1.0 and the campaign brief (CMP-2027-HV01).
 * Creator register, reach and pattern data are SIMULATED stand-ins: the data pack
 * (data/, campaign/) was not provided. Claim translations outside GB are placeholders
 * until approved text from brand_rules.json is supplied, so they route to legal review.
 */
window.CL = window.CL || {};
(function (CL) {
  CL.TODAY = '2026-12-10';
  CL.WINDOW_START = '2027-02-01';
  CL.WINDOW_END = '2027-03-31';
  CL.LOOKBACK_START = '2025-12-10';

  CL.ASSETS = {
    wordmarkTide: 'assets/logo/solvane_wordmark_tide.svg',
    wordmarkLinen: 'assets/logo/solvane_wordmark_linen.svg',
    monogram: 'assets/logo/solvane_monogram_tide.svg',
    master1x1: 'assets/masters/solvane_master_static_1x1.png',
    master45: 'assets/masters/solvane_master_static_4x5.png',
    master916: 'assets/masters/solvane_master_static_9x16.png',
    motion15: 'assets/video/solvane_master_motion_15s.mp4',
    motion6: 'assets/video/solvane_master_motion_6s.mp4',
    packshot: 'assets/packshots/solvane_packshot_labelled_front_4x5.png',
    water: 'assets/packshots/solvane_packshot_water_2x3.png',
    texture: 'assets/textures/solvane_texture_drop_1x1.png'
  };

  // Market configuration (brief table + guidelines section 7 and 12)
  CL.MARKET_ORDER = ['GB', 'BR', 'AE', 'IN', 'JP'];
  CL.MARKETS = {
    GB: { code: 'GB', name: 'United Kingdom', langs: ['en-GB'], rtl: false, creators: 5,
      formats: ['tiktok_15s', 'reels_15s'], label: '#ad', reference: true,
      tagline: 'Hydration you can see.', claims: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'],
      translation: 'approved', lifestyle: 'assets/lifestyle/solvane_lifestyle_GB_2x3.png' },
    BR: { code: 'BR', name: 'Brazil', langs: ['pt-BR'], rtl: false, creators: 5,
      formats: ['reels_15s', 'tiktok_15s'], label: '#publi', reference: false,
      tagline: 'Hidratação que você vê.', claims: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'],
      translation: 'placeholder', lifestyle: 'assets/lifestyle/solvane_lifestyle_BR_2x3.png' },
    AE: { code: 'AE', name: 'United Arab Emirates', langs: ['ar-AE', 'en-AE'], rtl: true, creators: 4,
      formats: ['reels_15s', 'shorts_15s'], label: '#اعلاں', reference: false,
      tagline: 'ترطيب تراه بعينك.', claims: ['C01', 'C02', 'C03', 'C04', 'C06'],
      translation: 'placeholder', lifestyle: 'assets/lifestyle/solvane_lifestyle_AE_2x3.png' },
    IN: { code: 'IN', name: 'India', langs: ['en-IN', 'hi-IN'], rtl: false, creators: 5,
      formats: ['shorts_15s', 'reels_15s'], label: '#ad', reference: false,
      tagline: 'नमी जो दिखती है।', claims: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'],
      translation: 'placeholder', lifestyle: 'assets/lifestyle/solvane_lifestyle_IN_2x3.png' },
    JP: { code: 'JP', name: 'Japan', langs: ['ja-JP'], rtl: false, creators: 5,
      formats: ['tiktok_15s', 'reels_6s'], label: '#PR', reference: false,
      tagline: '見てわかる、うるおい。', claims: ['C01', 'C02', 'C03', 'C04', 'C06'],
      translation: 'placeholder', lifestyle: 'assets/lifestyle/solvane_lifestyle_JP_2x3.png' }
  };

  CL.CLAIMS = {
    C01: { text: 'Up to 72-hour hydration*', qualifier: '*Instrumental test, 32 participants, 2026.' },
    C02: { text: 'Dermatologist tested' },
    C03: { text: 'Fragrance-free' },
    C04: { text: 'Suitable for sensitive skin' },
    C05: { text: 'Vegan formula' },
    C06: { text: 'With 2% niacinamide' }
  };

  CL.BANNED = {
    all: ['cure', 'cures', 'heal', 'heals', 'miracle', 'clinically proven', 'medical-grade', '100% natural',
      'whitening', 'fairness', 'skin lightening', 'anti-ageing guaranteed', 'halal certified'],
    'pt-BR': ['cura', 'milagre', 'clareamento'],
    'ar': ['يعالج', 'معجزة', 'تبييض', 'حلال معتمد'],
    'hi': ['इलाज', 'चमत्कार', 'गोरापन', 'फेयरनेस'],
    'ja': ['治る', '奇跡', '美白保証', '医療用']
  };
  CL.COMPETITORS = ['Kesmira', 'Orvelle', 'Taluno', 'Mirashe'];

  CL.PRODUCT = 'HydraVeil™';

  // Master copy (English, approved). GB reference adaptation uses the same wording.
  CL.MASTER = {
    hook: 'Sensitive skin that still feels thirsty?',
    headline: 'Sensitive skin that still feels thirsty?',
    productLine: 'HydraVeil™ Serum with 2% niacinamide',
    claim: 'Up to 72-hour hydration*',
    qualifier: '*Instrumental test, 32 participants, 2026.',
    chips: [{ text: 'Dermatologist tested', claim: 'C02' }, { text: 'Fragrance-free', claim: 'C03' }, { text: 'Vegan formula', claim: 'C05' }],
    tagline: 'Hydration you can see.',
    cta: 'Shop now',
    label: '#ad'
  };

  // Market copy drafts. Non-GB claim wording is a draft translation pending approval
  // (translation: 'placeholder'), so every non-GB claim line goes to legal review.
  CL.DRAFTS = {
    GB: { hook: CL.MASTER.hook, headline: CL.MASTER.headline, productLine: CL.MASTER.productLine, claim: CL.MASTER.claim,
      qualifier: CL.MASTER.qualifier, chips: CL.MASTER.chips, tagline: CL.MASTER.tagline, cta: 'Shop now', label: '#ad' },
    BR: { hook: 'Pele sensível que ainda sente sede?', headline: 'Pele sensível que ainda sente sede?',
      productLine: 'HydraVeil™ Sérum com 2% de niacinamida', claim: 'Até 72 horas de hidratação*',
      qualifier: '*Teste instrumental, 32 participantes, 2026.',
      chips: [{ text: 'Testado por dermatologistas', claim: 'C02' }, { text: 'Sem fragrância', claim: 'C03' }, { text: 'Fórmula vegana', claim: 'C05' }],
      tagline: CL.MARKETS.BR.tagline, cta: 'Compre agora', label: '#publi' },
    AE: { hook: 'بشرة حساسة ما زالت تشعر بالعطش؟', headline: 'بشرة حساسة ما زالت تشعر بالعطش؟',
      productLine: 'HydraVeil™ سيروم مع 2% نياسيناميد', claim: 'حتى 72 ساعة من الترطيب*',
      qualifier: '*اختبار أداة، 32 مشاركًا، 2026.',
      chips: [{ text: 'مُختبر من أطباء الجلد', claim: 'C02' }, { text: 'خالٍ من العطور', claim: 'C03' }, { text: 'تركيبة نباتية', claim: 'C05' }],
      tagline: CL.MARKETS.AE.tagline, cta: 'تسوّق الآن', label: '#اعلاں' },
    IN: { hook: 'संवेदनशील त्वचा, फिर भी प्यासी?', headline: 'संवेदनशील त्वचा, फिर भी प्यासी?',
      productLine: 'HydraVeil™ सीरम, 2% नियासिनमाइड के साथ', claim: '72 घंटे तक नमी*',
      qualifier: '*इंस्ट्रूमेंटल टेस्ट, 32 प्रतिभागी, 2026।',
      chips: [{ text: 'त्वचा विशेषज्ञ द्वारा परीक्षित', claim: 'C02' }, { text: 'फ्रैग्रेंस-फ्री', claim: 'C03' }, { text: 'वीगन फ़ॉर्मूला', claim: 'C05' }],
      tagline: CL.MARKETS.IN.tagline, cta: 'अभी खरीदें', label: '#ad' },
    JP: { hook: '敏感肌なのに、乾燥が気になる？', headline: '敏感肌なのに、乾燥が気になる？',
      productLine: 'HydraVeil™ セラム 2%ナイアシンアミド配合', claim: '最大72時間の潤い*',
      qualifier: '*機器試験、32名、2026年。',
      chips: [{ text: '皮膚科医テスト済み', claim: 'C02' }, { text: '無香料', claim: 'C03' }, { text: 'ヴィーガン処方', claim: 'C05' }],
      tagline: CL.MARKETS.JP.tagline, cta: '今すぐ購入', label: '#PR' }
  };

  // Video and static variants. Timing fields are checked against the brand rules.
  CL.VARIANTS = [
    { id: 'v15', code: 'A01', name: '15 s video · 9:16', kind: 'video', ratio: '9x16', durationS: 15, endCardS: 1.5, qualifierS: 2.0 },
    { id: 'v6', code: 'A03', name: '6 s video · 9:16', kind: 'video', ratio: '9x16', durationS: 6, endCardS: 1.5, qualifierS: 2.0 },
    { id: 's11', code: '', name: 'Static · 1:1', kind: 'static', ratio: '1x1' },
    { id: 's45', code: '', name: 'Static · 4:5', kind: 'static', ratio: '4x5' },
    { id: 's916', code: '', name: 'Static · 9:16', kind: 'static', ratio: '9x16' },
    { id: 'script', code: 'A02', name: '30 s script', kind: 'script', durationS: 30 }
  ];

  // Seeded defects so the brand check has real breaches to catch and fix in the demo.
  CL.SEED_BREACHES = {
    BR: { hook: 'Milagre para sua pele sensível?' },           // banned term (pt-BR "milagre")
    AE: {},                                                      // vegan chip kept below via chips
    IN: { productLine: 'HydraVeil Serum com 2% नियासिनमाइड' },  // product name without ™ (M01)
    JP: {}
  };
  CL.SEED_TIMING = {
    BR: { v6: { endCardS: 1.0 } },   // end card shorter than 1.5 s (M02)
    JP: { v15: { qualifierS: 1.5 } } // qualifier shorter than 2 s (M04)
  };

  CL.REVIEWERS = {
    brand: [{ id: 'brand1', name: 'Solvane brand reviewer (demo)' }, { id: 'brand2', name: 'Solvane brand reviewer 2 (demo)' }],
    market: {
      BR: [{ id: 'mBR', name: 'Reviewer · Brazil (demo)' }],
      AE: [{ id: 'mAE', name: 'Reviewer · UAE (demo)' }],
      IN: [{ id: 'mIN', name: 'Reviewer · India (demo)' }],
      JP: [{ id: 'mJP', name: 'Reviewer · Japan (demo)' }],
      GB: [{ id: 'mGB', name: 'Reviewer · UK (demo)' }]
    },
    legal: [{ id: 'legal1', name: 'Legal · claims (demo)' }]
  };

  CL.DRAFTER = 'You (creator & localization partner)';

  // Market content patterns (SIMULATED stand-in analysis; not from real performance data)
  CL.PATTERNS = {
    GB: { hooks: [['question', 58], ['routine', 22], ['demo', 20]], formats: ['talking head + product close-up', 'texture macro'], sound: 'original voice, soft ambient', length: '12–15 s', cta: 'Link in bio' },
    BR: { hooks: [['question', 49], ['demo', 31], ['routine', 20]], formats: ['street-side demo', 'bathroom routine'], sound: 'trending audio, light beat', length: '12–15 s', cta: 'Compre pelo link' },
    AE: { hooks: [['question', 42], ['ingredient', 33], ['routine', 25]], formats: ['calm indoor routine', 'ingredient close-up'], sound: 'voice-over, no trending audio', length: '13–15 s', cta: 'Shop via link' },
    IN: { hooks: [['question', 51], ['routine', 30], ['demo', 19]], formats: ['morning routine', 'rain-window portrait'], sound: 'original voice in Hindi/English mix', length: '12–15 s', cta: 'अभी देखें' },
    JP: { hooks: [['ingredient', 44], ['routine', 36], ['question', 20]], formats: ['quiet product demo', 'close-up texture'], sound: 'soft ASMR, no voice-over', length: '6–15 s', cta: 'プロフィールから' }
  };

  // Creator register (SIMULATED). 8 candidates per market. Ineligible ones carry a real rule failure.
  const C = (id, market, name, handle, platform, age, followers, engagement, home, safety, consentUntil, scope, exclusive, undisclosed, niche, fmt, hook, sound) =>
    ({ id, market, name, handle, platform, age, followers, engagement, home, safety, consentUntil, scope, exclusive, undisclosed, niche, fmt, hook, sound });
  CL.CREATORS = [
    C('GB-01', 'GB', 'Lena Harrow', '@lena.harrow.gb', 'tiktok', 27, 186000, 5.8, 78, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'question', 'original voice'),
    C('GB-02', 'GB', 'Amara Cole', '@amara.cole.uk', 'reels', 29, 142000, 6.4, 81, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'routine', 'trending audio'),
    C('GB-03', 'GB', 'Jonah Reed', '@jonah.reed.skin', 'tiktok', 34, 98000, 4.9, 66, 'low', '2027-05-15', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'demo', 'original voice'),
    C('GB-04', 'GB', 'Isla Brennan', '@isla.brennan', 'reels', 25, 74000, 7.2, 72, 'medium', '2027-04-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'question', 'ASMR'),
    C('GB-05', 'GB', 'Owen Pryce', '@owen.pryce.uk', 'tiktok', 31, 61000, 5.1, 58, 'low', '2027-12-31', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'routine', 'voice-over'),
    C('GB-06', 'GB', 'Sofia Keane', '@sofia.keane', 'tiktok', 17, 88000, 6.0, 70, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'question', 'original voice'),
    C('GB-07', 'GB', 'Ben Calloway', '@ben.calloway', 'reels', 30, 53000, 4.4, 64, 'low', '2026-11-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'demo', 'trending audio'),
    C('GB-08', 'GB', 'Maddie Shaw', '@maddie.shaw', 'tiktok', 26, 120000, 5.5, 69, 'low', '2027-08-31', 'paid+organic', true, false, 'skincare', 'tiktok_15s', 'question', 'original voice'),

    C('BR-01', 'BR', 'Juliana Prado', '@ju.prado.br', 'reels', 26, 210000, 6.9, 84, 'low', '2027-05-31', 'paid+organic', false, false, 'skincare', 'reels_15s', 'question', 'trending audio'),
    C('BR-02', 'BR', 'Rafael Duarte', '@rafa.duarte', 'tiktok', 28, 154000, 5.6, 77, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'demo', 'original voice'),
    C('BR-03', 'BR', 'Camila Souza', '@camila.souza.pele', 'reels', 24, 97000, 7.5, 80, 'low', '2027-04-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'routine', 'trending audio'),
    C('BR-04', 'BR', 'Bruno Lima', '@bruno.lima.skin', 'tiktok', 32, 128000, 4.8, 73, 'medium', '2027-03-31', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'question', 'voice-over'),
    C('BR-05', 'BR', 'Larissa Melo', '@larissa.melo', 'reels', 27, 176000, 6.2, 38, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'question', 'trending audio'),
    C('BR-06', 'BR', 'Diego Ramos', '@diego.ramos.br', 'tiktok', 29, 109000, 5.3, 79, 'low', '2027-06-30', 'paid+organic', true, false, 'skincare', 'tiktok_15s', 'demo', 'original voice'),
    C('BR-07', 'BR', 'Fernanda Alves', '@fer.alves', 'reels', 23, 66000, 7.0, 82, 'high', '2027-06-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'routine', 'trending audio'),
    C('BR-08', 'BR', 'Gabriel Nunes', '@gabriel.nunes.pele', 'tiktok', 30, 83000, 5.9, 75, 'low', '2027-07-31', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'question', 'original voice'),

    C('AE-01', 'AE', 'Noor Al Mansoori', '@noor.mansoori', 'reels', 28, 132000, 6.1, 83, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'question', 'voice-over'),
    C('AE-02', 'AE', 'Hana Rahim', '@hana.rahim.uae', 'shorts', 25, 91000, 6.7, 76, 'low', '2027-05-31', 'paid+organic', false, false, 'skincare', 'shorts_15s', 'ingredient', 'voice-over'),
    C('AE-03', 'AE', 'Layla Haddad', '@layla.haddad', 'reels', 31, 74000, 5.0, 71, 'low', '2027-09-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'routine', 'voice-over'),
    C('AE-04', 'AE', 'Sara Youssef', '@sara.youssef.skin', 'shorts', 27, 68000, 7.1, 88, 'medium', '2027-04-30', 'paid+organic', false, false, 'skincare', 'shorts_15s', 'ingredient', 'voice-over'),
    C('AE-05', 'AE', 'Maya Khoury', '@maya.khoury', 'reels', 29, 102000, 6.4, 74, 'low', '2027-06-30', 'paid+organic', false, true, 'skincare', 'reels_15s', 'question', 'voice-over'),
    C('AE-06', 'AE', 'Reem Al Falasi', '@reem.falasi', 'shorts', 26, 79000, 5.7, 80, 'low', '2027-06-30', 'organic', false, false, 'skincare', 'shorts_15s', 'routine', 'voice-over'),
    C('AE-07', 'AE', 'Dana Saeed', '@dana.saeed', 'reels', 33, 96000, 5.2, 44, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'demo', 'voice-over'),
    C('AE-08', 'AE', 'Aisha Karim', '@aisha.karim.style', 'shorts', 24, 151000, 8.0, 79, 'low', '2027-06-30', 'paid+organic', false, false, 'fashion', 'shorts_15s', 'question', 'trending audio'),

    C('IN-01', 'IN', 'Ananya Iyer', '@ananya.iyer.skin', 'reels', 26, 164000, 6.6, 85, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'shorts_15s', 'question', 'original voice'),
    C('IN-02', 'IN', 'Kavya Menon', '@kavya.menon', 'shorts', 28, 118000, 5.9, 78, 'low', '2027-05-31', 'paid+organic', false, false, 'skincare', 'reels_15s', 'routine', 'original voice'),
    C('IN-03', 'IN', 'Riya Kapoor', '@riya.kapoor.glow', 'reels', 24, 92000, 7.3, 81, 'low', '2027-04-30', 'paid+organic', false, false, 'skincare', 'shorts_15s', 'question', 'trending audio'),
    C('IN-04', 'IN', 'Rohan Desai', '@rohan.desai', 'shorts', 30, 77000, 4.7, 69, 'medium', '2027-06-30', 'paid+organic', false, false, 'skincare', 'reels_15s', 'demo', 'original voice'),
    C('IN-05', 'IN', 'Meera Nair', '@meera.nair', 'reels', 27, 85000, 6.0, 75, 'low', null, 'paid+organic', false, false, 'skincare', 'reels_15s', 'routine', 'original voice'),
    C('IN-06', 'IN', 'Aditya Rao', '@aditya.rao', 'shorts', 16, 59000, 5.4, 83, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'shorts_15s', 'question', 'trending audio'),
    C('IN-07', 'IN', 'Tara Bose', '@tara.bose', 'reels', 29, 112000, 6.3, 77, 'low', '2027-06-30', 'paid+organic', true, false, 'skincare', 'reels_15s', 'question', 'original voice'),
    C('IN-08', 'IN', 'Vivek Sharma', '@vivek.sharma.skin', 'shorts', 32, 101000, 5.0, 72, 'low', '2027-08-31', 'paid+organic', false, false, 'skincare', 'shorts_15s', 'ingredient', 'original voice'),

    C('JP-01', 'JP', 'Yui Tanaka', '@yui.tanaka.jp', 'tiktok', 25, 143000, 6.5, 87, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'ingredient', 'ASMR'),
    C('JP-02', 'JP', 'Mio Sato', '@mio.sato', 'reels', 27, 96000, 5.5, 82, 'low', '2027-05-31', 'paid+organic', false, false, 'skincare', 'reels_6s', 'routine', 'ASMR'),
    C('JP-03', 'JP', 'Hana Kobayashi', '@hana.kobayashi.beauty', 'tiktok', 29, 88000, 7.0, 79, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'ingredient', 'ASMR'),
    C('JP-04', 'JP', 'Ren Mori', '@ren.mori', 'reels', 31, 71000, 4.9, 74, 'medium', '2027-04-30', 'paid+organic', false, false, 'skincare', 'reels_6s', 'routine', 'ASMR'),
    C('JP-05', 'JP', 'Saki Ito', '@saki.ito', 'tiktok', 26, 109000, 6.1, 85, 'low', '2027-03-10', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'question', 'ASMR'),
    C('JP-06', 'JP', 'Kaito Fujii', '@kaito.fujii', 'reels', 30, 84000, 5.2, 77, 'low', '2027-06-30', 'paid+organic', false, true, 'skincare', 'reels_6s', 'demo', 'ASMR'),
    C('JP-07', 'JP', 'Akari Ono', '@akari.ono', 'tiktok', 28, 93000, 6.8, 41, 'low', '2027-06-30', 'paid+organic', false, false, 'skincare', 'tiktok_15s', 'routine', 'ASMR'),
    C('JP-08', 'JP', 'Nana Hayashi', '@nana.hayashi.style', 'reels', 24, 127000, 7.7, 80, 'low', '2027-06-30', 'paid+organic', false, false, 'fashion', 'reels_6s', 'question', 'ASMR')
  ];

  // Creator-level facts that the rules rely on are simulated. Undisclosed partnership = last 12 months.
  CL.SHORTLIST_SIZE = { GB: 5, BR: 5, AE: 4, IN: 5, JP: 5 };
})(window.CL);
