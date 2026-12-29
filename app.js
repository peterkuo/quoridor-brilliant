'use strict';

// Quoridor (步步為營) interactive UI controller
(() => {
  const E = QuoridorEngine;
  const A = QuoridorAI;
  const Bril = typeof QuoridorBrilliant !== 'undefined' ? QuoridorBrilliant : null;
  const C = QuoridorClassics;
  const P = BoardPvP;

  const STORAGE_KEY = 'quoridor_brilliant_state_v1';
  const SCHEMA_VERSION = 1;
  const CANONICAL_URL = 'https://peterkuo.github.io/quoridor-brilliant/';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const $ = id => document.getElementById(id);

  // R163: Eye-care background + functional chrome palettes
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', surfaceAlt: '#ece6d8', ink: '#2c2a26', muted: '#5c564c', line: '#d5cdbd', accent: '#38574a', accentHover: '#2c463b', accentSoft: '#e3ece7', accentInk: '#ffffff', danger: '#b5382e', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', surfaceAlt: '#d5cebe', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentHover: '#294036', accentSoft: '#d3dfd4', accentInk: '#ffffff', danger: '#a82622', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', surfaceAlt: '#c8d6c9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentHover: '#224232', accentSoft: '#c5d8c8', accentInk: '#ffffff', danger: '#a42622', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', surfaceAlt: '#c8d2dc', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentHover: '#213f58', accentSoft: '#cad8e6', accentInk: '#ffffff', danger: '#a42622', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', surfaceAlt: '#3a332b', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentHover: '#6a947a', accentSoft: '#273a30', accentInk: '#141c17', danger: '#d46058', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', surfaceAlt: '#2a312e', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentHover: '#67a083', accentSoft: '#22362c', accentInk: '#111814', danger: '#d46058', dark: true }
  };
  const BG_SWATCH_KEYS = { warm: 'bgWarm', parchment: 'bgParchment', sage: 'bgSage', slate: 'bgSlate', walnut: 'bgWalnut', charcoal: 'bgCharcoal' };
  function hexToRgb(hex) {
    const clean = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!clean) return null;
    const n = parseInt(clean[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const clamp = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + clamp(r) + clamp(g) + clamp(b);
  }
  function relLum([r, g, b]) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function shiftRgb(rgb, d) { return [rgb[0] + d, rgb[1] + d, rgb[2] + d]; }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    return {
      bg: rgbToHex(...rgb),
      surface: rgbToHex(...shiftRgb(rgb, dark ? 14 : 11)),
      surfaceAlt: rgbToHex(...shiftRgb(rgb, dark ? 26 : -14)),
      line: rgbToHex(...shiftRgb(rgb, dark ? 44 : -32)),
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      accent: dark ? '#7cb396' : '#2f5242',
      accentHover: dark ? '#67a083' : '#244033',
      accentSoft: dark ? '#24382f' : '#dce8e1',
      accentInk: dark ? '#101814' : '#ffffff',
      danger: dark ? '#d46058' : '#a82622',
      dark
    };
  }
  function applyBgTheme(themeKey, customHex) {
    const p = themeKey === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[themeKey] || BG_PRESETS.warm);
    const root = document.documentElement.style;
    root.setProperty('--bg', p.bg);
    root.setProperty('--surface', p.surface);
    root.setProperty('--surface-alt', p.surfaceAlt);
    root.setProperty('--ink', p.ink);
    root.setProperty('--muted', p.muted);
    root.setProperty('--line', p.line);
    root.setProperty('--border', p.line);
    root.setProperty('--accent', p.accent);
    root.setProperty('--accent-hover', p.accentHover);
    root.setProperty('--accent-soft', p.accentSoft);
    root.setProperty('--accent-ink', p.accentInk);
    root.setProperty('--danger', p.danger);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.setAttribute('aria-checked', sw.dataset.bgTheme === themeKey ? 'true' : 'false');
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').value = themeKey === 'custom' && /^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : p.bg;
    }
  }
  let resignConfirmUntil = 0;

  let entryLang = null;
  const state = {
    lang: 'auto',
    resolvedLang: 'en',
    theme: 'wood', // 'wood' | 'green'
    bgTheme: 'warm',
    bgCustom: '#f4f1e8',
    mode: 'ai', // 'ai' | 'local' | 'online' | 'spectator' | 'study'
    level: 4,
    humanSide: E.W, // In 'ai' mode
    flipped: false,
    wallOrient: 'h', // 'h' | 'v'
    evalOn: false,
    evalStrength: 'deep',
    evalResult: null,
    aiBusy: false,
    startState: E.createInitialState(),
    history: [], // Array of move objects
    states: [E.createInitialState()],
    viewPly: 0,
    resignedSide: null,
    hoverWall: null, // { o, wr, wc, reason }
    pendingWall: null, // { o, wr, wc } for touch two-step confirmation
    // Study mode
    studyGame: null,
    studySnapshot: null,
    studyAutoTimer: null,
    studyGuessMode: false,
    // Setup mode
    setupState: E.createInitialState(),
    setupTool: 'w',
    // 2P / Online P2P
    pvpSession: null,
    pvpRoomCode: '',
    pvpMySide: E.W,
    pvpSpectators: 0,
    pvpRules: P.defaultRules(),
    pvpPendingRuleReq: null,
    pvpConnected: false,
    // Brilliant mode state
    aiStyle: 'normal',
    brilliantMode: 'prefer',
    ghostPlies: 4,
    sparringAlert: false,
    sparringHit: false,
    sparringHintStage: 0
  };

  function t(key, vars) {
    const dict = messages[state.resolvedLang] || messages.en;
    let text = dict[key] || (messages.en && messages.en[key]) || '';
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll('{' + k + '}', String(v));
      }
    }
    return text;
  }

  function currentBoardState() {
    return state.states[state.viewPly] || state.states[state.states.length - 1];
  }

  function isAtLatest() {
    return state.viewPly === state.states.length - 1;
  }

  function isTouchDevice() {
    return (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  // Toast popover near anchor (1.8s non-shifting auto-fade)
  let toastTimer = null;
  let toastHideTimer = null;
  function showToast(msg, anchorEl = null) {
    const el = $('appToast');
    if (!el) return;
    el.textContent = msg;
    if (toastTimer) clearTimeout(toastTimer);
    if (toastHideTimer) clearTimeout(toastHideTimer);
    try {
      if (!el.matches(':popover-open')) el.showPopover();
    } catch {
      el.style.display = 'block';
    }
    const toastW = Math.min(300, Math.max(80, el.offsetWidth || 120));
    if (anchorEl && anchorEl.getBoundingClientRect) {
      const rect = anchorEl.getBoundingClientRect();
      const top = Math.max(10, Math.min(window.innerHeight - 52, rect.bottom + 8));
      const left = Math.max(12, Math.min(window.innerWidth - toastW - 12, rect.left));
      el.style.top = top + 'px';
      el.style.left = left + 'px';
      el.style.transform = 'none';
    } else {
      el.style.top = '18px';
      el.style.left = '50%';
      el.style.transform = 'translateX(-50%)';
    }
    requestAnimationFrame(() => el.classList.add('is-visible'));
    toastTimer = setTimeout(() => {
      el.classList.remove('is-visible');
      toastHideTimer = setTimeout(() => {
        try { el.hidePopover(); } catch { el.style.display = 'none'; }
      }, 220);
    }, 1800);
  }

  function showRuntimeErrorBanner() {
    const banner = $('runtimeErrorBanner');
    if (banner) banner.hidden = false;
  }

  function getCleanBaseUrl() {
    try {
      if (location.protocol === 'https:' || location.protocol === 'http:') {
        const isLocal = /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
        return isLocal ? CANONICAL_URL : (location.origin + location.pathname);
      }
    } catch {}
    return CANONICAL_URL;
  }

  function getCleanShareUrl(includeState = false) {
    try {
      const url = new URL(getCleanBaseUrl());
      if (includeState) {
        if ((state.mode === 'online' || state.mode === 'spectator') && state.pvpRoomCode) {
          url.searchParams.set('room', state.pvpRoomCode);
        } else {
          const curQ = E.toQFEN(currentBoardState());
          const initQ = E.toQFEN(E.createInitialState());
          if (curQ !== initQ) url.searchParams.set('qfen', curQ);
        }
      }
      return url.toString();
    } catch {}
    return CANONICAL_URL;
  }

  function performQuickShare(anchorEl, explicitUrl = null) {
    const url = explicitUrl || getCleanShareUrl(false);
    const title = t('appTitle');
    const cur = currentBoardState();
    let text = title;
    if (state.resignedSide) text += ' — ' + (state.resignedSide === E.W ? t('resignW') : t('resignB'));
    else if (cur.winner) text += ' — ' + (cur.winner === E.W ? t('winW') : t('winB'));
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator.share({ title, text, url }).then(
        () => showToast(t('toastShared'), anchorEl),
        err => {
          if (err && err.name === 'AbortError') return;
          copyText(url, anchorEl);
        }
      );
      return;
    }
    copyText(url, anchorEl);
  }

  function copyText(text, anchorEl) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(t('toastCopied'), anchorEl),
        () => fallbackCopy(text, anchorEl)
      );
    } else {
      fallbackCopy(text, anchorEl);
    }
  }

  function fallbackCopy(text, anchorEl) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(t('toastCopied'), anchorEl); } catch {}
    document.body.removeChild(ta);
  }

  // Render QR code safely as <svg> DOM element using QrEncode('raw')
  function renderQrInto(container, url) {
    if (!container || typeof QrEncode !== 'function') return;
    container.textContent = '';
    try {
      const matrix = QrEncode(url, 'raw');
      const n = matrix.length;
      const pad = 2;
      const total = n + pad * 2;
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
      svg.setAttribute('width', '180');
      svg.setAttribute('height', '180');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'QR Code');

      const bg = document.createElementNS(SVG_NS, 'rect');
      bg.setAttribute('width', String(total));
      bg.setAttribute('height', String(total));
      bg.setAttribute('fill', '#ffffff');
      svg.appendChild(bg);

      let pathD = '';
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          if (matrix[y][x]) {
            pathD += `M${x + pad},${y + pad}h1v1h-1z`;
          }
        }
      }
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', pathD);
      path.setAttribute('fill', '#1f1d19');
      svg.appendChild(path);
      container.appendChild(svg);
    } catch {
      container.textContent = url;
    }
  }

  function savePreferences() {
    try {
      const payload = {
        schemaVersion: SCHEMA_VERSION,
        lang: state.lang,
        theme: state.theme,
        bgTheme: state.bgTheme,
        bgCustom: state.bgCustom,
        level: state.level,
        evalStrength: state.evalStrength,
        aiStyle: state.aiStyle,
        brilliantMode: state.brilliantMode,
        ghostPlies: state.ghostPlies,
        sparringAlert: state.sparringAlert,
        mode: state.mode === 'online' || state.mode === 'spectator' ? 'ai' : state.mode,
        humanSide: state.humanSide,
        startQfen: E.toQFEN(state.startState),
        moves: state.history.map(m => E.moveToStr(m)),
        viewPly: state.viewPly
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function clearSavedPreferences() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  function loadPreferences() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      clearSavedPreferences();
      return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      clearSavedPreferences();
      return;
    }
    // Migrate legacy v0 data (without schemaVersion) gracefully; ignore unknown future schemas
    const sv = data.schemaVersion === undefined ? 0 : Number(data.schemaVersion);
    if (!Number.isFinite(sv) || sv > SCHEMA_VERSION) return;
    try {
      if (typeof data.lang === 'string' && (data.lang === 'auto' || messages[data.lang])) {
        state.lang = data.lang;
      }
      if (data.theme === 'green' || data.theme === 'wood') state.theme = data.theme;
      if (data.bgTheme === 'custom' || (typeof data.bgTheme === 'string' && Object.hasOwn(BG_PRESETS, data.bgTheme))) state.bgTheme = data.bgTheme;
      if (typeof data.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(data.bgCustom)) state.bgCustom = data.bgCustom;
      if (Number.isInteger(data.level) && data.level >= 1 && data.level <= 6) state.level = data.level;
      if (data.evalStrength === 'fast' || data.evalStrength === 'deep') state.evalStrength = data.evalStrength;
      if (Bril && data.aiStyle) state.aiStyle = Bril.validAiStyle(data.aiStyle);
      if (Bril && data.brilliantMode) state.brilliantMode = Bril.validEvalMode(data.brilliantMode);
      if ([0, 2, 4].includes(Number(data.ghostPlies))) state.ghostPlies = Number(data.ghostPlies);
      if (typeof data.sparringAlert === 'boolean') state.sparringAlert = data.sparringAlert;
      if (data.humanSide === E.W || data.humanSide === E.B) state.humanSide = data.humanSide;
      if (data.mode === 'ai' || data.mode === 'local') state.mode = data.mode;
      if (typeof data.startQfen === 'string' && data.startQfen) {
        const s0 = E.fromQFEN(data.startQfen);
        if (s0) {
          const states = [s0];
          const moves = [];
          let cur = s0;
          if (Array.isArray(data.moves)) {
            for (const mStr of data.moves) {
              const m = E.strToMove(mStr);
              const next = m ? E.applyMove(cur, m) : null;
              if (!next) break;
              moves.push(m);
              states.push(next);
              cur = next;
            }
          }
          state.startState = s0;
          state.history = moves;
          state.states = states;
          const vp = Number.isInteger(data.viewPly) ? data.viewPly : states.length - 1;
          state.viewPly = Math.max(0, Math.min(states.length - 1, vp));
        }
      }
      if (sv < SCHEMA_VERSION) savePreferences();
    } catch {
      clearSavedPreferences();
    }
  }

  // Language & i18n
  function applyLanguage() {
    if (entryLang) {
      state.resolvedLang = entryLang;
    } else if (state.lang === 'auto') {
      state.resolvedLang = detectLanguage(navigator.languages || [navigator.language || 'en'], navigator.language);
    } else if (messages[state.lang]) {
      state.resolvedLang = state.lang;
    } else {
      state.resolvedLang = 'en';
    }
    document.documentElement.lang = state.resolvedLang;
    document.documentElement.dir = state.resolvedLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');

    for (const el of document.querySelectorAll('[data-text]')) {
      const key = el.getAttribute('data-text');
      if (key) el.textContent = t(key);
    }

    // Rebuild language selector
    const langSel = $('language');
    if (langSel) {
      langSel.textContent = '';
      const autoOpt = document.createElement('option');
      autoOpt.value = 'auto';
      autoOpt.textContent = t('auto');
      langSel.appendChild(autoOpt);
      for (const [code, dict] of Object.entries(messages)) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = dict.name || code;
        langSel.appendChild(opt);
      }
      langSel.value = entryLang || state.lang;
    }

    // Populate curated brilliant setups & sync brilliant controls
    const presetSel = $('setupPresetSelect');
    if (presetSel && Bril) {
      const prev = presetSel.value;
      presetSel.textContent = '';
      const ph = document.createElement('option');
      ph.value = '';
      ph.textContent = t('setupPresetPlaceholder');
      presetSel.appendChild(ph);
      for (const s of Bril.BRILLIANT_SETUPS) {
        const opt = document.createElement('option');
        opt.value = s.id;
        opt.textContent = (s.title && (s.title[state.resolvedLang] || s.title.en || s.title['zh-TW'])) || s.id;
        presetSel.appendChild(opt);
      }
      if (prev && Bril.BRILLIANT_SETUPS.some(s => s.id === prev)) presetSel.value = prev;
    }
    if ($('aiStyleSelect')) $('aiStyleSelect').value = state.aiStyle;
    if ($('ghostPliesSelect')) $('ghostPliesSelect').value = String(state.ghostPlies);
    if ($('sparringAlertToggle')) $('sparringAlertToggle').checked = !!state.sparringAlert;
    if ($('evalBrilliantSelect')) $('evalBrilliantSelect').value = state.brilliantMode;

    // Rebuild difficulty selector
    const lvSel = $('levelSelect');
    if (lvSel) {
      lvSel.textContent = '';
      for (let i = 1; i <= 6; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = t('level' + i);
        lvSel.appendChild(opt);
      }
      lvSel.value = String(state.level);
    }

    const searchInput = $('studySearchInput');
    if (searchInput) searchInput.placeholder = t('searchStudies');

    if ($('quickShareBtn')) {
      $('quickShareBtn').setAttribute('aria-label', t('shareBtn'));
      $('quickShareBtn').setAttribute('title', t('shareBtn'));
    }
    if ($('help')) {
      $('help').setAttribute('aria-label', t('help'));
      $('help').setAttribute('title', t('help'));
    }
    if ($('language')) $('language').setAttribute('aria-label', t('language'));
    if ($('levelSelect')) $('levelSelect').setAttribute('aria-label', t('levelLabel'));
    if ($('studyFirstBtn')) $('studyFirstBtn').setAttribute('aria-label', t('firstMove'));
    if ($('studyPrevBtn')) $('studyPrevBtn').setAttribute('aria-label', t('prevMove'));
    if ($('studyNextBtn')) $('studyNextBtn').setAttribute('aria-label', t('nextMove'));
    if ($('studyLastBtn')) $('studyLastBtn').setAttribute('aria-label', t('lastMove'));
    for (const btn of document.querySelectorAll('[data-close-dialog]')) {
      btn.setAttribute('aria-label', t('close'));
    }
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      const lbl = t(BG_SWATCH_KEYS[sw.dataset.bgTheme] || 'bgWarm');
      if (lbl) { sw.setAttribute('aria-label', lbl); sw.title = lbl; }
    }
    if ($('bgThemeSwatches')) $('bgThemeSwatches').setAttribute('aria-label', t('bgThemeLabel'));
    if ($('bgColorPicker')) { $('bgColorPicker').setAttribute('aria-label', t('bgCustom')); $('bgColorPicker').title = t('bgCustom'); }

    resetNewGameConfirm();
    updateAllUI();
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const lbl = $('themeLabel');
    if (lbl) lbl.textContent = state.theme === 'green' ? t('themeGreen') : t('themeWood');
  }

  // Board SVG geometry helpers (480x480 viewBox)
  const BOARD_PAD = 24;
  const CELL_SZ = 40;
  const GROOVE_SZ = 9;
  const STEP = CELL_SZ + GROOVE_SZ; // 49; 9*40 + 8*9 = 360 + 72 = 432; 24*2 + 432 = 480

  function visualRC(r, c) {
    return state.flipped ? { vr: 8 - r, vc: 8 - c } : { vr: r, vc: c };
  }

  function visualWallRC(wr, wc) {
    return state.flipped ? { vwr: 7 - wr, vwc: 7 - wc } : { vwr: wr, vwc: wc };
  }

  function cellXY(r, c) {
    const { vr, vc } = visualRC(r, c);
    return { x: BOARD_PAD + vc * STEP, y: BOARD_PAD + vr * STEP };
  }

  function wallRectAttrs(o, wr, wc) {
    const { vwr, vwc } = visualWallRC(wr, wc);
    if (o === 'h') {
      return {
        x: BOARD_PAD + vwc * STEP,
        y: BOARD_PAD + vwr * STEP + CELL_SZ,
        width: CELL_SZ * 2 + GROOVE_SZ,
        height: GROOVE_SZ
      };
    }
    return {
      x: BOARD_PAD + vwc * STEP + CELL_SZ,
      y: BOARD_PAD + vwr * STEP,
      width: GROOVE_SZ,
      height: CELL_SZ * 2 + GROOVE_SZ
    };
  }

  function canHumanInteract() {
    const cur = currentBoardState();
    if (cur.winner || state.resignedSide) return false;
    if (state.aiBusy) return false;
    if (state.mode === 'spectator') return false;
    if (state.mode === 'study') return state.studyGuessMode && state.viewPly < state.studyGame.moves.length;
    if (state.mode === 'online') {
      return state.pvpConnected && isAtLatest() && cur.turn === state.pvpMySide;
    }
    if (state.mode === 'ai') {
      if (!isAtLatest()) return true; // allow branching from history
      return cur.turn === state.humanSide;
    }
    return true;
  }

  function renderWallRack(el, count) {
    if (!el) return;
    el.textContent = '';
    for (let i = 0; i < E.INITIAL_WALLS; i++) {
      const pip = document.createElement('span');
      pip.className = 'wall-pip' + (i >= count ? ' used' : '');
      el.appendChild(pip);
    }
    const num = document.createElement('span');
    num.className = 'wall-count-num';
    num.textContent = String(count);
    el.appendChild(num);
  }

  function renderBoard() {
    const svg = $('boardSvg');
    if (!svg) return;
    svg.textContent = '';
    const cur = currentBoardState();
    const interactive = canHumanInteract();

    // Board background
    const bg = document.createElementNS(SVG_NS, 'rect');
    bg.setAttribute('x', '0');
    bg.setAttribute('y', '0');
    bg.setAttribute('width', '480');
    bg.setAttribute('height', '480');
    bg.setAttribute('rx', '10');
    bg.setAttribute('fill', 'var(--board-groove)');
    svg.appendChild(bg);

    // Subtle goal baseline indicators (synced with board flip)
    const topGoalFill = state.flipped ? 'var(--pawn-b)' : 'var(--pawn-w)';
    const botGoalFill = state.flipped ? 'var(--pawn-w)' : 'var(--pawn-b)';
    const topGoalBar = document.createElementNS(SVG_NS, 'rect');
    topGoalBar.setAttribute('x', String(BOARD_PAD));
    topGoalBar.setAttribute('y', String(BOARD_PAD - 7));
    topGoalBar.setAttribute('width', String(9 * CELL_SZ + 8 * GROOVE_SZ));
    topGoalBar.setAttribute('height', '4');
    topGoalBar.setAttribute('rx', '2');
    topGoalBar.setAttribute('fill', topGoalFill);
    topGoalBar.setAttribute('opacity', '0.78');
    topGoalBar.setAttribute('pointer-events', 'none');
    svg.appendChild(topGoalBar);

    const botGoalBar = document.createElementNS(SVG_NS, 'rect');
    botGoalBar.setAttribute('x', String(BOARD_PAD));
    botGoalBar.setAttribute('y', String(BOARD_PAD + 9 * CELL_SZ + 8 * GROOVE_SZ + 3));
    botGoalBar.setAttribute('width', String(9 * CELL_SZ + 8 * GROOVE_SZ));
    botGoalBar.setAttribute('height', '4');
    botGoalBar.setAttribute('rx', '2');
    botGoalBar.setAttribute('fill', botGoalFill);
    botGoalBar.setAttribute('opacity', '0.78');
    botGoalBar.setAttribute('pointer-events', 'none');
    svg.appendChild(botGoalBar);

    // Coordinate labels
    for (let i = 0; i < 9; i++) {
      const fileIdx = state.flipped ? 8 - i : i;
      const rankNum = state.flipped ? i + 1 : 9 - i;
      const fx = BOARD_PAD + i * STEP + CELL_SZ / 2;
      const fy = 472;
      const fTxt = document.createElementNS(SVG_NS, 'text');
      fTxt.setAttribute('x', String(fx));
      fTxt.setAttribute('y', String(fy));
      fTxt.setAttribute('text-anchor', 'middle');
      fTxt.setAttribute('font-size', '11');
      fTxt.setAttribute('font-weight', '600');
      fTxt.setAttribute('fill', '#e6dac5');
      fTxt.textContent = E.FILES[fileIdx];
      svg.appendChild(fTxt);

      const rx = 12;
      const ry = BOARD_PAD + i * STEP + CELL_SZ / 2 + 4;
      const rTxt = document.createElementNS(SVG_NS, 'text');
      rTxt.setAttribute('x', String(rx));
      rTxt.setAttribute('y', String(ry));
      rTxt.setAttribute('text-anchor', 'middle');
      rTxt.setAttribute('font-size', '11');
      rTxt.setAttribute('font-weight', '600');
      rTxt.setAttribute('fill', '#e6dac5');
      rTxt.textContent = String(rankNum);
      svg.appendChild(rTxt);
    }

    // Legal pawn moves set for highlighting
    const legalPawnSet = new Set();
    if (interactive) {
      for (const m of E.getLegalPawnMoves(cur)) {
        legalPawnSet.add(m.r * 9 + m.c);
      }
    }

    // 9x9 tiles
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const { x, y } = cellXY(r, c);
        const isGoalW = r === 0;
        const isGoalB = r === 8;
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(x));
        rect.setAttribute('y', String(y));
        rect.setAttribute('width', String(CELL_SZ));
        rect.setAttribute('height', String(CELL_SZ));
        rect.setAttribute('rx', '4');
        rect.setAttribute('fill', (r + c) % 2 === 0 ? 'var(--board-tile)' : 'var(--board-tile-alt)');
        if (isGoalW) {
          rect.setAttribute('stroke', 'rgba(192, 57, 43, 0.35)');
          rect.setAttribute('stroke-width', '1.5');
        } else if (isGoalB) {
          rect.setAttribute('stroke', 'rgba(38, 50, 56, 0.35)');
          rect.setAttribute('stroke-width', '1.5');
        }
        const sqKey = r * 9 + c;
        if (legalPawnSet.has(sqKey)) {
          rect.style.cursor = 'pointer';
          rect.addEventListener('click', () => handlePawnMoveClick(r, c));
        }
        svg.appendChild(rect);

        if (legalPawnSet.has(sqKey)) {
          const dot = document.createElementNS(SVG_NS, 'circle');
          dot.setAttribute('cx', String(x + CELL_SZ / 2));
          dot.setAttribute('cy', String(y + CELL_SZ / 2));
          dot.setAttribute('r', '7');
          dot.setAttribute('fill', cur.turn === E.W ? 'rgba(192, 57, 43, 0.42)' : 'rgba(38, 50, 56, 0.42)');
          dot.setAttribute('pointer-events', 'none');
          svg.appendChild(dot);
        }
      }
    }

    // Placed walls
    const lastMove = state.viewPly > 0 ? state.history[state.viewPly - 1] : null;
    for (let wr = 0; wr < 8; wr++) {
      for (let wc = 0; wc < 8; wc++) {
        const idx = wr * 8 + wc;
        for (const o of ['h', 'v']) {
          const placed = o === 'h' ? cur.hWalls[idx] : cur.vWalls[idx];
          if (!placed) continue;
          const a = wallRectAttrs(o, wr, wc);
          const isLast = lastMove && lastMove.type === 'w' && lastMove.o === o && lastMove.wr === wr && lastMove.wc === wc;
          const wRect = document.createElementNS(SVG_NS, 'rect');
          wRect.setAttribute('x', String(a.x));
          wRect.setAttribute('y', String(a.y));
          wRect.setAttribute('width', String(a.width));
          wRect.setAttribute('height', String(a.height));
          wRect.setAttribute('rx', '3');
          wRect.setAttribute('fill', isLast ? '#e08b26' : 'var(--wall-placed)');
          wRect.setAttribute('stroke', isLast ? '#fff3d6' : 'var(--wall-stroke)');
          wRect.setAttribute('stroke-width', isLast ? '1.8' : '1.2');
          svg.appendChild(wRect);
        }
      }
    }

    // Evaluation best move + multi-ply ghost-wall & ghost-pawn overlay (hidden in Guess mode)
    const hideEvalForGuess = state.mode === 'study' && state.studyGuessMode;
    if (state.evalOn && !hideEvalForGuess && state.evalResult && state.evalResult.bestMove && !cur.winner) {
      const topCand = state.evalResult.topMoves && state.evalResult.topMoves[0];
      const topBr = topCand && topCand.brilliant;
      const isBril = !!(topBr && topBr.isBrilliant);
      const bBadge = topBr ? topBr.badge : '';
      const bm = state.evalResult.bestMove;

      const ghostG = document.createElementNS(SVG_NS, 'g');
      ghostG.setAttribute('class', 'ghost-layer');
      ghostG.setAttribute('data-share-omit', '1');
      ghostG.setAttribute('pointer-events', 'none');

      // Multi-ply ghost sequence (ply 2..4: translucent ghost walls & numbered ghost pawns)
      if (topBr && Array.isArray(topBr.ghostPath) && topBr.ghostPath.length > 1 && state.ghostPlies > 0) {
        const nums = ['①', '②', '③', '④'];
        for (const step of topBr.ghostPath) {
          if (step.ply === 1) continue;
          const m = step.move;
          if (m.type === 'w') {
            const a = wallRectAttrs(m.o, m.wr, m.wc);
            const gw = document.createElementNS(SVG_NS, 'rect');
            gw.setAttribute('x', String(a.x));
            gw.setAttribute('y', String(a.y));
            gw.setAttribute('width', String(a.width));
            gw.setAttribute('height', String(a.height));
            gw.setAttribute('rx', '3');
            gw.setAttribute('fill', 'rgba(18, 165, 168, 0.45)');
            gw.setAttribute('stroke', '#12a5a8');
            gw.setAttribute('stroke-width', '2');
            gw.setAttribute('stroke-dasharray', '4 3');
            ghostG.appendChild(gw);

            const cx = a.x + a.width / 2;
            const cy = a.y + a.height / 2;
            const badgeC = document.createElementNS(SVG_NS, 'circle');
            badgeC.setAttribute('cx', String(cx));
            badgeC.setAttribute('cy', String(cy));
            badgeC.setAttribute('r', '9');
            badgeC.setAttribute('fill', '#12a5a8');
            badgeC.setAttribute('stroke', '#ffffff');
            badgeC.setAttribute('stroke-width', '1.2');
            ghostG.appendChild(badgeC);

            const txt = document.createElementNS(SVG_NS, 'text');
            txt.setAttribute('x', String(cx));
            txt.setAttribute('y', String(cy + 3.5));
            txt.setAttribute('fill', '#ffffff');
            txt.setAttribute('font-size', '10');
            txt.setAttribute('font-weight', '800');
            txt.setAttribute('text-anchor', 'middle');
            txt.textContent = nums[step.ply - 1] || String(step.ply);
            ghostG.appendChild(txt);
          } else if (m.type === 'm') {
            const dest = cellXY(m.r, m.c);
            const gx = dest.x + CELL_SZ / 2;
            const gy = dest.y + CELL_SZ / 2;
            if (step.from) {
              const pFrom = cellXY(step.from.r, step.from.c);
              const line = document.createElementNS(SVG_NS, 'line');
              line.setAttribute('x1', String(pFrom.x + CELL_SZ / 2));
              line.setAttribute('y1', String(pFrom.y + CELL_SZ / 2));
              line.setAttribute('x2', String(gx));
              line.setAttribute('y2', String(gy));
              line.setAttribute('stroke', '#12a5a8');
              line.setAttribute('stroke-width', '2.4');
              line.setAttribute('stroke-dasharray', '4 3');
              line.setAttribute('stroke-opacity', '0.82');
              ghostG.appendChild(line);
            }
            const gp = document.createElementNS(SVG_NS, 'circle');
            gp.setAttribute('cx', String(gx));
            gp.setAttribute('cy', String(gy));
            gp.setAttribute('r', '13.5');
            gp.setAttribute('fill', step.side === E.W ? 'rgba(192, 57, 43, 0.72)' : 'rgba(38, 50, 56, 0.78)');
            gp.setAttribute('stroke', '#12a5a8');
            gp.setAttribute('stroke-width', '2');
            gp.setAttribute('stroke-dasharray', '3.5 2.5');
            ghostG.appendChild(gp);

            const txt = document.createElementNS(SVG_NS, 'text');
            txt.setAttribute('x', String(gx));
            txt.setAttribute('y', String(gy + 4));
            txt.setAttribute('fill', '#ffffff');
            txt.setAttribute('font-size', '11');
            txt.setAttribute('font-weight', '800');
            txt.setAttribute('text-anchor', 'middle');
            txt.textContent = nums[step.ply - 1] || String(step.ply);
            ghostG.appendChild(txt);
          }
        }
      }

      // Primary ply-1 best move highlight
      const evalG = document.createElementNS(SVG_NS, 'g');
      evalG.setAttribute('class', 'eval-layer');
      evalG.setAttribute('data-share-omit', '1');
      evalG.setAttribute('pointer-events', 'none');
      const mainCol = isBril ? '#12a5a8' : '#1d8348';
      if (bm.type === 'm') {
        const { x, y } = cellXY(bm.r, bm.c);
        const cx = x + CELL_SZ / 2, cy = y + CELL_SZ / 2;
        const ring = document.createElementNS(SVG_NS, 'circle');
        ring.setAttribute('cx', String(cx));
        ring.setAttribute('cy', String(cy));
        ring.setAttribute('r', '15');
        ring.setAttribute('fill', isBril ? 'rgba(18, 165, 168, 0.24)' : 'none');
        ring.setAttribute('stroke', mainCol);
        ring.setAttribute('stroke-width', '3');
        ring.setAttribute('stroke-dasharray', isBril ? '' : '5 3');
        evalG.appendChild(ring);
        if (isBril || bBadge) {
          const pill = document.createElementNS(SVG_NS, 'rect');
          pill.setAttribute('x', String(cx - 14));
          pill.setAttribute('y', String(cy - 24));
          pill.setAttribute('width', '28');
          pill.setAttribute('height', '16');
          pill.setAttribute('rx', '8');
          pill.setAttribute('fill', mainCol);
          pill.setAttribute('stroke', '#ffffff');
          pill.setAttribute('stroke-width', '1.2');
          evalG.appendChild(pill);
          const bTxt = document.createElementNS(SVG_NS, 'text');
          bTxt.setAttribute('x', String(cx));
          bTxt.setAttribute('y', String(cy - 12.5));
          bTxt.setAttribute('fill', '#ffffff');
          bTxt.setAttribute('font-size', '10');
          bTxt.setAttribute('font-weight', '800');
          bTxt.setAttribute('text-anchor', 'middle');
          bTxt.textContent = isBril ? '!!' : bBadge;
          evalG.appendChild(bTxt);
        }
      } else if (bm.type === 'w') {
        const a = wallRectAttrs(bm.o, bm.wr, bm.wc);
        const hintW = document.createElementNS(SVG_NS, 'rect');
        hintW.setAttribute('x', String(a.x));
        hintW.setAttribute('y', String(a.y));
        hintW.setAttribute('width', String(a.width));
        hintW.setAttribute('height', String(a.height));
        hintW.setAttribute('rx', '3');
        hintW.setAttribute('fill', isBril ? 'rgba(18, 165, 168, 0.65)' : 'rgba(29, 131, 72, 0.35)');
        hintW.setAttribute('stroke', mainCol);
        hintW.setAttribute('stroke-width', '2.2');
        hintW.setAttribute('stroke-dasharray', isBril ? '' : '5 3');
        evalG.appendChild(hintW);
        if (isBril || bBadge) {
          const cx = a.x + a.width / 2, cy = a.y + a.height / 2;
          const pill = document.createElementNS(SVG_NS, 'rect');
          pill.setAttribute('x', String(cx - 14));
          pill.setAttribute('y', String(cy - 9));
          pill.setAttribute('width', '28');
          pill.setAttribute('height', '18');
          pill.setAttribute('rx', '9');
          pill.setAttribute('fill', mainCol);
          pill.setAttribute('stroke', '#ffffff');
          pill.setAttribute('stroke-width', '1.2');
          evalG.appendChild(pill);
          const bTxt = document.createElementNS(SVG_NS, 'text');
          bTxt.setAttribute('x', String(cx));
          bTxt.setAttribute('y', String(cy + 3.5));
          bTxt.setAttribute('fill', '#ffffff');
          bTxt.setAttribute('font-size', '10.5');
          bTxt.setAttribute('font-weight', '800');
          bTxt.setAttribute('text-anchor', 'middle');
          bTxt.textContent = isBril ? '!!' : bBadge;
          evalG.appendChild(bTxt);
        }
      }
      svg.appendChild(ghostG);
      svg.appendChild(evalG);
    }

    // Hover or pending wall preview
    const preview = state.pendingWall || state.hoverWall;
    if (preview && interactive) {
      const reason = E.checkWallReason(cur, preview.o, preview.wr, preview.wc);
      const a = wallRectAttrs(preview.o, preview.wr, preview.wc);
      const pRect = document.createElementNS(SVG_NS, 'rect');
      pRect.setAttribute('x', String(a.x));
      pRect.setAttribute('y', String(a.y));
      pRect.setAttribute('width', String(a.width));
      pRect.setAttribute('height', String(a.height));
      pRect.setAttribute('rx', '3');
      pRect.setAttribute('fill', reason === 'ok' ? 'rgba(46, 160, 67, 0.68)' : 'rgba(205, 55, 45, 0.68)');
      pRect.setAttribute('stroke', reason === 'ok' ? '#145a32' : '#7b241c');
      pRect.setAttribute('stroke-width', '1.8');
      pRect.setAttribute('pointer-events', 'none');
      svg.appendChild(pRect);
    }

    // Interactive groove hit targets: full groove segments + 8x8 intersections (zero dead zones)
    if (interactive && cur.wallsLeft[E.sideIndex(cur.turn)] > 0) {
      const attachGrooveHit = (hit, wr, wc, forcedOrient) => {
        hit.setAttribute('fill', 'transparent');
        hit.setAttribute('class', 'groove-hit');
        hit.style.cursor = 'pointer';
        hit.addEventListener('pointerenter', ev => {
          if (ev.pointerType === 'mouse') {
            const o = forcedOrient || state.wallOrient;
            state.hoverWall = { o, wr, wc };
            renderBoard();
          }
        });
        hit.addEventListener('pointerleave', ev => {
          if (ev.pointerType === 'mouse' && state.hoverWall && state.hoverWall.wr === wr && state.hoverWall.wc === wc) {
            state.hoverWall = null;
            renderBoard();
          }
        });
        hit.addEventListener('contextmenu', ev => {
          ev.preventDefault();
          toggleWallOrientation();
          state.hoverWall = { o: state.wallOrient, wr, wc };
          renderBoard();
        });
        hit.addEventListener('click', ev => {
          ev.stopPropagation();
          if (forcedOrient && state.wallOrient !== forcedOrient) {
            state.wallOrient = forcedOrient;
            updateControlsUI();
          }
          handleGrooveClick(wr, wc, ev);
        });
        svg.appendChild(hit);
      };

      // Horizontal groove segments between vertically adjacent cells
      for (let vwr = 0; vwr < 8; vwr++) {
        for (let vc = 0; vc < 9; vc++) {
          const vwc = vc <= 7 ? vc : 7;
          const wr = state.flipped ? 7 - vwr : vwr;
          const wc = state.flipped ? 7 - vwc : vwc;
          const hit = document.createElementNS(SVG_NS, 'rect');
          hit.setAttribute('x', String(BOARD_PAD + vc * STEP + 6));
          hit.setAttribute('y', String(BOARD_PAD + vwr * STEP + CELL_SZ - 5));
          hit.setAttribute('width', String(CELL_SZ - 12));
          hit.setAttribute('height', String(GROOVE_SZ + 10));
          attachGrooveHit(hit, wr, wc, 'h');
        }
      }

      // Vertical groove segments between horizontally adjacent cells
      for (let vr = 0; vr < 9; vr++) {
        for (let vwc = 0; vwc < 8; vwc++) {
          const vwr = vr <= 7 ? vr : 7;
          const wr = state.flipped ? 7 - vwr : vwr;
          const wc = state.flipped ? 7 - vwc : vwc;
          const hit = document.createElementNS(SVG_NS, 'rect');
          hit.setAttribute('x', String(BOARD_PAD + vwc * STEP + CELL_SZ - 5));
          hit.setAttribute('y', String(BOARD_PAD + vr * STEP + 6));
          hit.setAttribute('width', String(GROOVE_SZ + 10));
          hit.setAttribute('height', String(CELL_SZ - 12));
          attachGrooveHit(hit, wr, wc, 'v');
        }
      }

      // 8x8 intersections on top (use current wallOrient)
      for (let wr = 0; wr < 8; wr++) {
        for (let wc = 0; wc < 8; wc++) {
          const { vwr, vwc } = visualWallRC(wr, wc);
          const cx = BOARD_PAD + vwc * STEP + CELL_SZ + GROOVE_SZ / 2;
          const cy = BOARD_PAD + vwr * STEP + CELL_SZ + GROOVE_SZ / 2;
          const hit = document.createElementNS(SVG_NS, 'rect');
          hit.setAttribute('x', String(cx - 12));
          hit.setAttribute('y', String(cy - 12));
          hit.setAttribute('width', '24');
          hit.setAttribute('height', '24');
          attachGrooveHit(hit, wr, wc, null);
        }
      }
    }

    // Pawns
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const p = cur.pos[sideIdx];
      const { x, y } = cellXY(p.r, p.c);
      const cx = x + CELL_SZ / 2;
      const cy = y + CELL_SZ / 2;
      const isTurn = !cur.winner && E.sideIndex(cur.turn) === sideIdx;

      if (isTurn) {
        const halo = document.createElementNS(SVG_NS, 'circle');
        halo.setAttribute('cx', String(cx));
        halo.setAttribute('cy', String(cy));
        halo.setAttribute('r', '17');
        halo.setAttribute('fill', 'none');
        halo.setAttribute('stroke', sideIdx === 0 ? 'rgba(192, 57, 43, 0.55)' : 'rgba(38, 50, 56, 0.55)');
        halo.setAttribute('stroke-width', '2.5');
        halo.setAttribute('pointer-events', 'none');
        svg.appendChild(halo);
      }

      const pawn = document.createElementNS(SVG_NS, 'circle');
      pawn.setAttribute('cx', String(cx));
      pawn.setAttribute('cy', String(cy));
      pawn.setAttribute('r', '13.5');
      pawn.setAttribute('fill', sideIdx === 0 ? 'var(--pawn-w)' : 'var(--pawn-b)');
      pawn.setAttribute('stroke', '#fbf9f3');
      pawn.setAttribute('stroke-width', '2.4');
      pawn.setAttribute('pointer-events', 'none');
      svg.appendChild(pawn);

      // Subtle inner highlight dot
      const inner = document.createElementNS(SVG_NS, 'circle');
      inner.setAttribute('cx', String(cx - 3.5));
      inner.setAttribute('cy', String(cy - 3.5));
      inner.setAttribute('r', '3');
      inner.setAttribute('fill', 'rgba(255,255,255,0.38)');
      inner.setAttribute('pointer-events', 'none');
      svg.appendChild(inner);
    }

    // Update player strips & wall racks
    const topSide = state.flipped ? E.W : E.B;
    const botSide = state.flipped ? E.B : E.W;
    $('topPlayerName').textContent = topSide === E.W ? t('playerW') : t('playerB');
    $('bottomPlayerName').textContent = botSide === E.W ? t('playerW') : t('playerB');
    $('topPlayerStrip').classList.toggle('active-turn', !cur.winner && cur.turn === topSide);
    $('bottomPlayerStrip').classList.toggle('active-turn', !cur.winner && cur.turn === botSide);
    const topDot = $('topPlayerStrip').querySelector('.pawn-dot');
    const botDot = $('bottomPlayerStrip').querySelector('.pawn-dot');
    if (topDot) topDot.className = 'pawn-dot ' + (topSide === E.W ? 'pawn-w' : 'pawn-b');
    if (botDot) botDot.className = 'pawn-dot ' + (botSide === E.W ? 'pawn-w' : 'pawn-b');

    renderWallRack($('topWallRack'), cur.wallsLeft[E.sideIndex(topSide)]);
    renderWallRack($('bottomWallRack'), cur.wallsLeft[E.sideIndex(botSide)]);

    // Pending wall confirmation bar (floating overlay, zero layout shift)
    const pBar = $('pendingWallBar');
    if (pBar) {
      if (state.pendingWall && interactive) {
        const { vwr } = visualWallRC(state.pendingWall.wr, state.pendingWall.wc);
        pBar.classList.toggle('at-top', vwr >= 5);
        pBar.hidden = false;
        $('pendingWallLabel').textContent = E.wallToStr(state.pendingWall.o, state.pendingWall.wr, state.pendingWall.wc);
      } else {
        pBar.hidden = true;
      }
    }
  }

  function toggleWallOrientation() {
    state.wallOrient = state.wallOrient === 'h' ? 'v' : 'h';
    if (state.pendingWall) {
      state.pendingWall = { o: state.wallOrient, wr: state.pendingWall.wr, wc: state.pendingWall.wc };
    }
    if (state.hoverWall) {
      state.hoverWall = { o: state.wallOrient, wr: state.hoverWall.wr, wc: state.hoverWall.wc };
    }
    updateControlsUI();
    renderBoard();
  }

  function handlePawnMoveClick(r, c) {
    state.pendingWall = null;
    state.hoverWall = null;
    commitMove({ type: 'm', r, c });
  }

  function handleGrooveClick(wr, wc, ev) {
    const cur = currentBoardState();
    const o = state.wallOrient;
    const useTwoStep = isTouchDevice() || (ev && ev.pointerType === 'touch');

    if (useTwoStep) {
      // If tapping same pending wall again -> confirm placement
      if (state.pendingWall && state.pendingWall.wr === wr && state.pendingWall.wc === wc && state.pendingWall.o === o) {
        confirmPendingWall(ev.target);
        return;
      }
      state.pendingWall = { o, wr, wc };
      renderBoard();
      return;
    }

    const reason = E.checkWallReason(cur, o, wr, wc);
    if (reason !== 'ok') {
      showWallError(reason, ev ? ev.target : null);
      return;
    }
    state.hoverWall = null;
    commitMove({ type: 'w', o, wr, wc });
  }

  function confirmPendingWall(anchorEl) {
    if (!state.pendingWall) return;
    const cur = currentBoardState();
    const { o, wr, wc } = state.pendingWall;
    const reason = E.checkWallReason(cur, o, wr, wc);
    if (reason !== 'ok') {
      showWallError(reason, anchorEl);
      return;
    }
    state.pendingWall = null;
    commitMove({ type: 'w', o, wr, wc });
  }

  function showWallError(reason, anchorEl) {
    if (reason === 'blocksPath') showToast(t('errBlocksPath'), anchorEl);
    else if (reason === 'overlap') showToast(t('errOverlap'), anchorEl);
    else if (reason === 'noWalls') showToast(t('errNoWalls'), anchorEl);
  }

  function commitMove(move, fromRemote = false) {
    const cur = currentBoardState();
    if (state.mode === 'study' && state.studyGuessMode && state.studyGame) {
      const expected = state.studyGame.moves[state.viewPly];
      if (E.moveToStr(move) === expected) {
        state.viewPly++;
        showToast(t('toastGuessRight'));
        updateAllUI();
      } else {
        showToast(t('toastGuessWrong', { move: expected }));
      }
      return;
    }

    const next = E.applyMove(cur, move);
    if (!next) return;

    // Branch if viewing history
    if (!isAtLatest()) {
      state.history = state.history.slice(0, state.viewPly);
      state.states = state.states.slice(0, state.viewPly + 1);
    }
    state.history.push(move);
    state.states.push(next);
    state.viewPly = state.states.length - 1;
    state.pendingWall = null;
    state.hoverWall = null;
    state.evalResult = null;
    resetNewGameConfirm();

    if (state.mode === 'online' && state.pvpSession && !fromRemote) {
      const mStr = E.moveToStr(move);
      state.pvpSession.send({ type: 'move', move: mStr, ply: state.viewPly });
      if (state.pvpSession.role === 'host') {
        state.pvpSession.broadcastSpectators(buildSyncPayload());
      }
    } else if (state.mode === 'online' && state.pvpSession && fromRemote && state.pvpSession.role === 'host') {
      state.pvpSession.broadcastSpectators(buildSyncPayload());
    }

    savePreferences();
    updateAllUI();

    if (state.mode === 'ai' && !next.winner && next.turn !== state.humanSide) {
      scheduleAiMove();
    } else if (state.evalOn && !next.winner) {
      runEvaluation();
    }
  }

  let aiTimer = null;
  function cancelAiMove() {
    clearTimeout(aiTimer);
    aiTimer = null;
    state.aiBusy = false;
  }

  function scheduleAiMove() {
    if (state.aiBusy) return;
    const cur = currentBoardState();
    if (cur.winner || cur.turn === state.humanSide) return;
    state.aiBusy = true;
    updateStatusUI();
    const timer = aiTimer = setTimeout(() => {
      if (timer !== aiTimer) return;
      aiTimer = null;
      try {
        const latest = currentBoardState();
        if (latest !== cur || state.mode !== 'ai' || latest.winner || latest.turn === state.humanSide) {
          state.aiBusy = false;
          updateStatusUI();
          return;
        }
        const effStyle = state.sparringHit ? 'normal' : state.aiStyle;
        const mv = A.chooseMove(latest, state.level, { aiStyle: effStyle });
        state.aiBusy = false;
        if (mv) commitMove(mv);
      } catch {
        state.aiBusy = false;
        updateStatusUI();
      }
    }, 35);
  }

  function canUseEvalNow() {
    if (state.mode === 'ai' || state.mode === 'study') return true;
    if (state.mode === 'local') {
      const cur = currentBoardState();
      return state.pvpRules.assist === 'off' ? true : P.canUseAssist(state.pvpRules, cur.turn);
    }
    if (state.mode === 'online') {
      return P.canUseAssist(state.pvpRules, state.pvpMySide);
    }
    return false;
  }

  function runEvaluation() {
    const cur = currentBoardState();
    if (!state.evalOn || cur.winner) {
      state.evalResult = null;
      renderEvalPanel();
      renderBoard();
      return;
    }

    let opts = { profile: state.evalStrength, brilliantMode: state.brilliantMode, ghostPlies: state.ghostPlies };
    if (state.mode === 'ai' && isAtLatest()) {
      opts.opponentLevel = state.level;
    } else if ((state.mode === 'online' || state.mode === 'local') && state.pvpRules.assist !== 'off') {
      opts = Object.assign(opts, P.assistCapToEvalOptions(state.pvpRules.assistCap));
    }

    state.evalResult = A.evaluatePosition(cur, opts);
    renderEvalPanel();
    renderBoard();
  }

  function renderEvalPanel() {
    const panel = $('evalPanel');
    const thinBar = $('evalBar');
    const thinFill = $('evalBarThinFill');
    if (!panel) return;
    const cur = currentBoardState();
    if (!state.evalOn || !state.evalResult || cur.winner) {
      panel.hidden = true;
      if (thinBar) thinBar.hidden = true;
      return;
    }
    panel.hidden = false;
    const r = state.evalResult;
    const pctW = Math.round(r.whiteWinProb * 100);
    const pctB = 100 - pctW;
    $('evalBarFill').style.width = pctW + '%';
    if (thinBar && thinFill) {
      thinBar.hidden = false;
      const isDesk = window.matchMedia && window.matchMedia('(min-width: 821px)').matches;
      thinFill.style.width = isDesk ? '100%' : (pctW + '%');
      thinFill.style.height = isDesk ? (pctW + '%') : '100%';
    }

    let headline = `${t('sideFirst')} ${pctW}% · ${t('sideSecond')} ${pctB}%`;
    if (r.exact && r.mateIn != null) {
      headline = r.score > 0
        ? t('evalExactWin', { steps: r.mateIn })
        : t('evalExactLoss', { steps: r.mateIn });
    }
    $('evalHeadline').textContent = headline;

    const subParts = [];
    const topBr = r.topMoves && r.topMoves[0] && r.topMoves[0].brilliant;
    if (r.bestMoveStr) {
      const bPrefix = topBr && topBr.isBrilliant ? '!! ' : (topBr && topBr.badge ? topBr.badge + ' ' : '');
      subParts.push(bPrefix + t('evalBest', { move: r.bestMoveStr }));
    }
    if (r.opponentLevel && r.opponentLevel < 6) subParts.push(t('evalOppNote', { lv: r.opponentLevel }));
    $('evalSub').textContent = subParts.join(' · ');
    if ($('evalBrilliantSelect')) $('evalBrilliantSelect').value = state.brilliantMode;

    $('evalDetail').textContent = t('evalPaths', { w: r.wDist, b: r.bDist });
  }

  function renderMoveLog() {
    const log = $('moveLog');
    if (!log) return;
    log.textContent = '';
    if (state.history.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'move-empty';
      empty.textContent = t('noMovesYet');
      log.appendChild(empty);
      return;
    }
    for (let i = 0; i < state.history.length; i++) {
      if (i % 2 === 0) {
        const num = document.createElement('span');
        num.className = 'move-num';
        num.textContent = ((i >> 1) + 1) + '.';
        log.appendChild(num);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'move-chip' + (state.viewPly === i + 1 ? ' active' : '');
      btn.textContent = E.moveToStr(state.history[i]);
      btn.addEventListener('click', () => jumpToPly(i + 1));
      log.appendChild(btn);
    }
    log.scrollTop = log.scrollHeight;
  }

  function jumpToPly(ply) {
    const target = Math.max(0, Math.min(state.states.length - 1, ply));
    state.viewPly = target;
    state.pendingWall = null;
    state.evalResult = null;
    updateAllUI();
    if (state.evalOn) runEvaluation();
  }

  function updateStatusUI() {
    const cur = currentBoardState();
    const badge = $('modeBadge');
    if (badge) {
      const map = {
        ai: 'badgeAi',
        local: 'badgeLocal',
        online: 'badgeOnline',
        spectator: 'badgeSpectator',
        study: 'badgeStudy'
      };
      badge.textContent = t(map[state.mode] || 'badgeAi');
    }

    let status = '';
    if (state.resignedSide) {
      status = state.resignedSide === E.W ? t('resignW') : t('resignB');
    } else if (cur.winner) {
      status = cur.winner === E.W ? t('winW') : t('winB');
    } else if (state.aiBusy) {
      status = t('aiThinking');
    } else {
      status = cur.turn === E.W ? t('turnW') : t('turnB');
    }
    $('statusText').textContent = status;
    $('statusMeta').textContent = t('moveCounter', { cur: state.viewPly, total: state.states.length - 1 });

    // Resume AI button when viewing history or after swap in AI mode
    const resumeBtn = $('resumeAiBtn');
    if (resumeBtn) {
      const showResume = state.mode === 'ai' && !cur.winner && !state.aiBusy &&
        (!isAtLatest() || cur.turn !== state.humanSide);
      resumeBtn.hidden = !showResume;
    }

    const backStudyBtn = $('backToStudyBtn');
    if (backStudyBtn) {
      backStudyBtn.hidden = !(state.studySnapshot && state.mode !== 'study');
    }

    const resultShareBtn = $('resultShareBtn');
    if (resultShareBtn) {
      resultShareBtn.hidden = !(cur.winner || state.resignedSide);
    }
  }

  function updateControlsUI() {
    const isOnline = state.mode === 'online';
    const isSpec = state.mode === 'spectator';
    const isStudy = state.mode === 'study';

    $('levelSelect').hidden = state.mode !== 'ai';
    $('pvpRoomBadge').hidden = !(isOnline || isSpec);
    if (isOnline || isSpec) {
      const specText = state.pvpSpectators > 0 ? ` 👁${state.pvpSpectators}` : '';
      $('pvpRoomBadge').textContent = `#${state.pvpRoomCode}${specText}`;
    }
    $('pvpRulesBtn').hidden = !(state.mode === 'local' || isOnline);
    $('pvpActionSlot').hidden = !isOnline && !isSpec;
    $('pvpResignBtn').hidden = !isOnline;
    $('studyControls').hidden = !isStudy;

    $('undoBtn').disabled = state.viewPly <= 0 || isOnline || isSpec || state.aiBusy;
    $('redoBtn').disabled = state.viewPly >= state.states.length - 1 || isOnline || isSpec || state.aiBusy;
    $('swapBtn').disabled = isOnline || isSpec || state.aiBusy;

    const evalBtn = $('evalBtn');
    const evalAllowed = canUseEvalNow();
    if (!evalAllowed && state.evalOn) {
      state.evalOn = false;
      state.evalResult = null;
    }
    evalBtn.setAttribute('aria-pressed', state.evalOn ? 'true' : 'false');
    evalBtn.disabled = !evalAllowed;

    const cur = currentBoardState();
    const noWallsLeft = cur.wallsLeft[E.sideIndex(cur.turn)] <= 0;
    $('wallOrientBtn').disabled = isSpec || state.aiBusy || noWallsLeft || Boolean(cur.winner || state.resignedSide);
    $('wallOrientLabel').textContent = state.wallOrient === 'h' ? t('wallHoriz') : t('wallVert');
    if ($('wallOrientIcon')) $('wallOrientIcon').textContent = state.wallOrient === 'h' ? '▬' : '▮';

    const oppBar = $('pvpOppAssistBar');
    if (oppBar) {
      if ((state.mode === 'local' || isOnline) && state.pvpRules.assist !== 'off') {
        const modeMap = { both: t('assistBoth'), red: t('assistFirst'), black: t('assistSecond') };
        oppBar.textContent = `${t('assistModeLabel')}: ${modeMap[state.pvpRules.assist] || ''} (Lv.${state.pvpRules.assistCap})`;
        oppBar.hidden = false;
      } else {
        oppBar.hidden = true;
      }
    }
  }

  function updateAllUI() {
    applyTheme();
    updateStatusUI();
    updateControlsUI();
    renderBoard();
    renderEvalPanel();
    renderMoveLog();
  }

  let newGameConfirmTimer = null;
  function resetNewGameConfirm() {
    if (newGameConfirmTimer) {
      clearTimeout(newGameConfirmTimer);
      newGameConfirmTimer = null;
    }
    const btn = $('newGameBtn');
    if (!btn) return;
    delete btn.dataset.confirming;
    const lbl = btn.querySelector('.btn-label');
    if (lbl) lbl.textContent = t('newGame');
  }

  function startNewGame(customStart = null, keepMode = true) {
    cancelAiMove();
    resetNewGameConfirm();
    stopStudyAuto();
    if (!keepMode) state.mode = 'ai';
    state.startState = customStart ? E.cloneState(customStart) : E.createInitialState();
    state.history = [];
    state.states = [E.cloneState(state.startState)];
    state.viewPly = 0;
    state.resignedSide = null;
    state.pendingWall = null;
    state.hoverWall = null;
    state.evalResult = null;
    resetNewGameConfirm();
    savePreferences();
    updateAllUI();
    if (state.mode === 'ai' && !state.startState.winner && state.startState.turn !== state.humanSide) {
      scheduleAiMove();
    } else if (state.evalOn) {
      runEvaluation();
    }
  }

  // Study mode
  function stopStudyAuto() {
    if (state.studyAutoTimer) {
      clearInterval(state.studyAutoTimer);
      state.studyAutoTimer = null;
    }
  }

  function populateStudyList() {
    const listEl = $('studyList');
    if (!listEl) return;
    const q = $('studySearchInput').value;
    const cat = $('studyCategorySelect').value;
    const items = C.list(state.resolvedLang, cat, q);
    listEl.textContent = '';
    for (const g of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'study-item';
      const title = document.createElement('strong');
      title.textContent = g.title;
      const sum = document.createElement('small');
      sum.textContent = g.summary;
      btn.appendChild(title);
      btn.appendChild(sum);
      btn.addEventListener('click', () => {
        $('studyDialog').close();
        enterStudyGame(g);
      });
      listEl.appendChild(btn);
    }
  }

  function enterStudyGame(game) {
    cancelAiMove();
    stopStudyAuto();
    const s0 = game.qfen ? E.fromQFEN(game.qfen) : E.createInitialState();
    const states = [s0];
    const moves = [];
    let cur = s0;
    for (const mStr of game.moves) {
      const m = E.strToMove(mStr);
      const next = m ? E.applyMove(cur, m) : null;
      if (!next) break;
      moves.push(m);
      states.push(next);
      cur = next;
    }
    state.mode = 'study';
    state.studyGame = game;
    state.studySnapshot = null;
    state.startState = s0;
    state.history = moves;
    state.states = states;
    state.viewPly = 0;
    state.resignedSide = null;
    state.evalResult = null;
    $('studyTitle').textContent = game.title;
    $('studySummary').textContent = game.summary;
    $('studyGuessCheck').checked = state.studyGuessMode;
    if ($('studyBrilliantJumpBtn')) {
      $('studyBrilliantJumpBtn').hidden = !(Array.isArray(game.brilliantPlies) && game.brilliantPlies.length > 0);
    }
    updateAllUI();
  }

  // Endgame setup board
  function renderSetupBoard() {
    const svg = $('setupBoardSvg');
    if (!svg) return;
    svg.textContent = '';
    const s = state.setupState;
    const pad = 16, cell = 36, gr = 8, st = cell + gr; // 16*2 + 9*36 + 8*8 = 32 + 324 + 64 = 420

    const bg = document.createElementNS(SVG_NS, 'rect');
    bg.setAttribute('width', '420');
    bg.setAttribute('height', '420');
    bg.setAttribute('rx', '8');
    bg.setAttribute('fill', 'var(--board-groove)');
    svg.appendChild(bg);

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(pad + c * st));
        rect.setAttribute('y', String(pad + r * st));
        rect.setAttribute('width', String(cell));
        rect.setAttribute('height', String(cell));
        rect.setAttribute('rx', '3');
        rect.setAttribute('fill', (r + c) % 2 === 0 ? 'var(--board-tile)' : 'var(--board-tile-alt)');
        rect.style.cursor = 'pointer';
        rect.addEventListener('click', () => {
          if (state.setupTool === 'w' || state.setupTool === 'b') {
            const idx = state.setupTool === 'w' ? 0 : 1;
            const opp = 1 - idx;
            if (s.pos[opp].r === r && s.pos[opp].c === c) return;
            const prev = { r: s.pos[idx].r, c: s.pos[idx].c };
            s.pos[idx] = { r, c };
            if (E.shortestPathDist(s, E.W) < 0 || E.shortestPathDist(s, E.B) < 0) {
              s.pos[idx] = prev;
              showToast(t('errBlocksPath'));
            }
            renderSetupBoard();
          }
        });
        svg.appendChild(rect);
      }
    }

    // Placed walls
    for (let wr = 0; wr < 8; wr++) {
      for (let wc = 0; wc < 8; wc++) {
        const idx = wr * 8 + wc;
        if (s.hWalls[idx]) {
          const rEl = document.createElementNS(SVG_NS, 'rect');
          rEl.setAttribute('x', String(pad + wc * st));
          rEl.setAttribute('y', String(pad + wr * st + cell));
          rEl.setAttribute('width', String(cell * 2 + gr));
          rEl.setAttribute('height', String(gr));
          rEl.setAttribute('rx', '2');
          rEl.setAttribute('fill', 'var(--wall-placed)');
          svg.appendChild(rEl);
        }
        if (s.vWalls[idx]) {
          const rEl = document.createElementNS(SVG_NS, 'rect');
          rEl.setAttribute('x', String(pad + wc * st + cell));
          rEl.setAttribute('y', String(pad + wr * st));
          rEl.setAttribute('width', String(gr));
          rEl.setAttribute('height', String(cell * 2 + gr));
          rEl.setAttribute('rx', '2');
          rEl.setAttribute('fill', 'var(--wall-placed)');
          svg.appendChild(rEl);
        }
      }
    }

    // Groove clicks for adding/removing walls
    if (state.setupTool === 'h' || state.setupTool === 'v') {
      for (let wr = 0; wr < 8; wr++) {
        for (let wc = 0; wc < 8; wc++) {
          const cx = pad + wc * st + cell + gr / 2;
          const cy = pad + wr * st + cell + gr / 2;
          const hit = document.createElementNS(SVG_NS, 'rect');
          hit.setAttribute('x', String(cx - 10));
          hit.setAttribute('y', String(cy - 10));
          hit.setAttribute('width', '20');
          hit.setAttribute('height', '20');
          hit.setAttribute('fill', 'transparent');
          hit.style.cursor = 'pointer';
          hit.addEventListener('click', () => {
            const idx = wr * 8 + wc;
            const arr = state.setupTool === 'h' ? s.hWalls : s.vWalls;
            if (arr[idx]) {
              arr[idx] = 0;
              renderSetupBoard();
            } else {
              const reason = E.checkWallReason(s, state.setupTool, wr, wc, true);
              if (reason !== 'ok') {
                showWallError(reason);
              } else {
                arr[idx] = 1;
                renderSetupBoard();
              }
            }
          });
          svg.appendChild(hit);
        }
      }
    }

    // Pawns
    for (let i = 0; i < 2; i++) {
      const p = s.pos[i];
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(pad + p.c * st + cell / 2));
      dot.setAttribute('cy', String(pad + p.r * st + cell / 2));
      dot.setAttribute('r', '12');
      dot.setAttribute('fill', i === 0 ? 'var(--pawn-w)' : 'var(--pawn-b)');
      dot.setAttribute('stroke', '#fff');
      dot.setAttribute('stroke-width', '2');
      dot.setAttribute('pointer-events', 'none');
      svg.appendChild(dot);
    }
  }

  function readSetupStateFromInputs() {
    const s = E.cloneState(state.setupState);
    s.wallsLeft[0] = Math.max(0, Math.min(10, Number($('setupWallsW').value) || 0));
    s.wallsLeft[1] = Math.max(0, Math.min(10, Number($('setupWallsB').value) || 0));
    s.turn = $('setupTurnSelect').value === E.B ? E.B : E.W;
    s.winner = s.pos[0].r === 0 ? E.W : (s.pos[1].r === 8 ? E.B : null);
    s.hash = E.computeHash(s);
    return s;
  }

  // Save / Load IO Dialog
  function openIoDialog() {
    const cur = currentBoardState();
    $('ioQfenInput').value = E.toQFEN(cur);
    $('ioTextArea').value = E.formatMoveList(state.history.slice(0, state.viewPly), state.startState);
    $('ioDialog').showModal();
  }

  // Share Dialog
  function buildShareUrl() {
    return getCleanShareUrl(true);
  }

  function openShareDialog() {
    const url = buildShareUrl();
    $('shareUrlInput').value = url;
    renderQrInto($('shareQrBox'), url);
    $('shareDialog').showModal();
  }

  // Online P2P
  function buildSyncPayload() {
    return {
      type: 'sync',
      startQfen: E.toQFEN(state.startState),
      moves: state.history.map(m => E.moveToStr(m)),
      rules: state.pvpRules,
      resignedSide: state.resignedSide
    };
  }

  function leavePvpRoom() {
    cancelAiMove();
    if (state.pvpSession) {
      state.pvpSession.close();
      state.pvpSession = null;
    }
    state.pvpConnected = false;
    state.pvpRoomCode = '';
    state.pvpSpectators = 0;
    state.pvpPendingRuleReq = null;
    $('pvpConsentBanner').hidden = true;
    $('pvpWaitingBox').hidden = true;
    state.mode = 'ai';
    updateAllUI();
  }

  function startPvpHost() {
    leavePvpRoom();
    const code = P.generateRoomCode();
    state.pvpRoomCode = code;
    state.pvpMySide = E.W;
    state.flipped = false;
    state.mode = 'online';

    const roomUrl = new URL(getCleanBaseUrl());
    roomUrl.search = '';
    roomUrl.searchParams.set('room', code);
    $('pvpWaitingStatus').textContent = t('pvpWaiting', { code });
    renderQrInto($('pvpQrBox'), roomUrl.toString());
    $('pvpWaitingBox').hidden = false;

    state.pvpSession = P.createRoom('quoridor-brilliant', code, {
      onStatus: (status, detail) => handlePvpStatus(status, detail),
      onMessage: msg => handlePvpMessage(msg),
      onSpectator: (peerId, count) => {
        state.pvpSpectators = count;
        if (peerId && state.pvpSession) {
          state.pvpSession.sendToSpectator(peerId, buildSyncPayload());
        }
        updateControlsUI();
      }
    });
    updateAllUI();
  }

  function startPvpJoin(codeRaw) {
    const code = P.sanitizeRoomCode(codeRaw);
    if (!code || code.length < 4) return;
    leavePvpRoom();
    state.pvpRoomCode = code;
    state.pvpMySide = E.B;
    state.flipped = true;
    state.mode = 'online';
    $('pvpWaitingStatus').textContent = t('pvpWaiting', { code });
    $('pvpWaitingBox').hidden = false;

    state.pvpSession = P.joinRoom('quoridor-brilliant', code, {
      onStatus: (status, detail) => handlePvpStatus(status, detail),
      onMessage: msg => handlePvpMessage(msg)
    });
    updateAllUI();
  }

  function handlePvpStatus(status, detail) {
    if (status === 'connected') {
      state.pvpConnected = true;
      $('pvpWaitingBox').hidden = true;
      if ($('pvpDialog').open) $('pvpDialog').close();
      if (state.pvpSession && state.pvpSession.role === 'host') {
        startNewGame(null, true);
        state.pvpSession.send(buildSyncPayload());
      }
      showToast(t('pvpConnected', { code: state.pvpRoomCode }));
      updateAllUI();
    } else if (status === 'spectating') {
      state.pvpConnected = true;
      state.mode = 'spectator';
      state.flipped = false;
      $('pvpWaitingBox').hidden = true;
      if ($('pvpDialog').open) $('pvpDialog').close();
      showToast(t('pvpSpectatorJoined', { code: state.pvpRoomCode }));
      updateAllUI();
    } else if (status === 'disconnected') {
      state.pvpConnected = false;
      showToast(detail === 'peerLeft' ? t('pvpPeerLeft') : t('pvpDisconnected'));
      updateAllUI();
    } else if (status === 'error') {
      showToast(t('pvpDisconnected'));
    }
  }

  function handlePvpMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'sync') {
      const s0 = E.fromQFEN(msg.startQfen) || E.createInitialState();
      const states = [s0];
      const moves = [];
      let cur = s0;
      if (Array.isArray(msg.moves)) {
        for (const mStr of msg.moves) {
          const m = E.strToMove(mStr);
          const next = m ? E.applyMove(cur, m) : null;
          if (!next) break;
          moves.push(m);
          states.push(next);
          cur = next;
        }
      }
      state.startState = s0;
      state.history = moves;
      state.states = states;
      state.viewPly = states.length - 1;
      state.pvpRules = P.normalizeRules(msg.rules);
      state.resignedSide = msg.resignedSide || null;
      updateAllUI();
    } else if (msg.type === 'move') {
      const m = E.strToMove(msg.move);
      if (m) commitMove(m, true);
    } else if (msg.type === 'resign') {
      state.resignedSide = msg.side === E.W ? E.W : E.B;
      updateAllUI();
    } else if (msg.type === 'rules_req') {
      const nextRules = P.normalizeRules(msg.rules);
      state.pvpPendingRuleReq = nextRules;
      const modeMap = { off: t('assistOff'), both: t('assistBoth'), red: t('assistFirst'), black: t('assistSecond') };
      $('pvpConsentText').textContent = t('pvpConsentPrompt', {
        mode: modeMap[nextRules.assist] || t('assistOff'),
        cap: nextRules.assistCap
      });
      $('pvpConsentBanner').hidden = false;
    } else if (msg.type === 'rules_ack') {
      if (msg.accepted) {
        state.pvpRules = P.normalizeRules(msg.rules);
        if ($('pvpRulesDialog').open) $('pvpRulesDialog').close();
        showToast(t('toastRuleApplied'));
      } else {
        showToast(t('toastRuleDeclined'));
      }
      updateAllUI();
    }
  }

  // Event bindings
  function bindEvents() {
    $('language').addEventListener('change', ev => {
      entryLang = null;
      state.lang = ev.target.value;
      savePreferences();
      applyLanguage();
    });

    $('levelSelect').addEventListener('change', ev => {
      state.level = Math.max(1, Math.min(6, Number(ev.target.value) || 4));
      savePreferences();
      if (state.evalOn) runEvaluation();
    });

    $('quickShareBtn').addEventListener('click', openShareDialog);
    $('help').addEventListener('click', () => $('helpDialog').showModal());

    $('undoBtn').addEventListener('click', () => {
      if (state.viewPly <= 0) return;
      const step = (state.mode === 'ai' && isAtLatest() && state.viewPly >= 2) ? 2 : 1;
      jumpToPly(state.viewPly - step);
    });

    $('redoBtn').addEventListener('click', () => {
      if (state.viewPly >= state.states.length - 1) return;
      jumpToPly(state.viewPly + 1);
    });

    $('swapBtn').addEventListener('click', () => {
      state.flipped = !state.flipped;
      if (state.mode === 'ai') {
        state.humanSide = E.opponent(state.humanSide);
        const cur = currentBoardState();
        updateAllUI();
        if (!cur.winner && isAtLatest() && cur.turn !== state.humanSide) {
          scheduleAiMove();
        }
      } else {
        updateAllUI();
      }
      savePreferences();
    });

    $('evalBtn').addEventListener('click', () => {
      if (!canUseEvalNow()) return;
      state.evalOn = !state.evalOn;
      if (state.evalOn) runEvaluation();
      else {
        state.evalResult = null;
        updateAllUI();
      }
    });

    $('evalStrengthSelect').addEventListener('change', ev => {
      state.evalStrength = ev.target.value === 'fast' ? 'fast' : 'deep';
      savePreferences();
      if (state.evalOn) runEvaluation();
    });

    if ($('evalBrilliantSelect')) {
      $('evalBrilliantSelect').addEventListener('change', ev => {
        state.brilliantMode = Bril ? Bril.validEvalMode(ev.target.value) : 'prefer';
        savePreferences();
        if (state.evalOn) runEvaluation();
      });
    }

    if ($('aiStyleSelect')) {
      $('aiStyleSelect').addEventListener('change', ev => {
        state.aiStyle = Bril ? Bril.validAiStyle(ev.target.value) : 'normal';
        state.sparringHit = false;
        savePreferences();
        updateAllUI();
      });
    }

    if ($('ghostPliesSelect')) {
      $('ghostPliesSelect').addEventListener('change', ev => {
        const v = Number(ev.target.value);
        state.ghostPlies = [0, 2, 4].includes(v) ? v : 4;
        savePreferences();
        if (state.evalOn) runEvaluation();
      });
    }

    if ($('sparringAlertToggle')) {
      $('sparringAlertToggle').addEventListener('change', ev => {
        state.sparringAlert = !!ev.target.checked;
        savePreferences();
        updateAllUI();
      });
    }

    if ($('sparringHintBtn')) {
      $('sparringHintBtn').addEventListener('click', () => {
        const res = state.evalResult || A.evaluatePosition(currentBoardState(), { profile: 'fast', brilliantMode: 'prefer', ghostPlies: state.ghostPlies });
        const top = (res.topMoves || []).find(c => c.brilliant && c.brilliant.isBrilliant) || (res.topMoves || [])[0];
        if (!top || !top.move) return;
        state.sparringHintStage = (state.sparringHintStage % 3) + 1;
        if (state.sparringHintStage === 1) {
          showToast(t('sparringHintStage1'), $('sparringHintBtn'));
        } else if (state.sparringHintStage === 2) {
          showToast(t(top.move.type === 'w' ? 'sparringHintWall' : 'sparringHintPawn'), $('sparringHintBtn'));
        } else {
          showToast(t('sparringHintStage3', { move: top.str }), $('sparringHintBtn'));
        }
      });
    }

    if ($('setupPresetSelect')) {
      $('setupPresetSelect').addEventListener('change', ev => {
        if (!Bril || !ev.target.value) return;
        const preset = Bril.BRILLIANT_SETUPS.find(s => s.id === ev.target.value);
        if (!preset) return;
        const st = Bril.buildSetupState(E, preset);
        if (st) {
          state.setupState = st;
          if ($('setupWallsW')) $('setupWallsW').value = String(st.wallsLeft[0]);
          if ($('setupWallsB')) $('setupWallsB').value = String(st.wallsLeft[1]);
          if ($('setupTurnSelect')) $('setupTurnSelect').value = st.turn;
          renderSetupBoard();
        }
      });
    }

    if ($('studyBrilliantJumpBtn')) {
      $('studyBrilliantJumpBtn').addEventListener('click', () => {
        const bPlies = state.studyGame && Array.isArray(state.studyGame.brilliantPlies) ? state.studyGame.brilliantPlies : [];
        if (!bPlies.length) return;
        stopStudyAuto();
        const next = bPlies.find(p => p > state.viewPly) || bPlies[0];
        jumpToPly(next);
      });
    }

    $('wallOrientBtn').addEventListener('click', toggleWallOrientation);
    $('confirmWallBtn').addEventListener('click', ev => confirmPendingWall(ev.target));
    $('rotatePendingBtn').addEventListener('click', toggleWallOrientation);
    $('cancelPendingBtn').addEventListener('click', () => {
      state.pendingWall = null;
      renderBoard();
    });

    $('newGameBtn').addEventListener('click', () => {
      const cur = currentBoardState();
      const inProgress = state.history.length > 0 && !cur.winner && !state.resignedSide;
      const btn = $('newGameBtn');
      if (inProgress && btn.dataset.confirming !== 'true') {
        btn.dataset.confirming = 'true';
        const lbl = btn.querySelector('.btn-label');
        if (lbl) lbl.textContent = t('confirmNewGame');
        if (newGameConfirmTimer) clearTimeout(newGameConfirmTimer);
        newGameConfirmTimer = setTimeout(resetNewGameConfirm, 3000);
        return;
      }
      startNewGame(null, true);
    });
    $('modeMenuBtn').addEventListener('click', () => $('modeDialog').showModal());
    $('themeBtn').addEventListener('click', () => {
      state.theme = state.theme === 'wood' ? 'green' : 'wood';
      savePreferences();
      applyTheme();
      renderBoard();
    });

    $('resumeAiBtn').addEventListener('click', () => {
      if (state.mode !== 'ai') return;
      if (!isAtLatest()) {
        state.history = state.history.slice(0, state.viewPly);
        state.states = state.states.slice(0, state.viewPly + 1);
      }
      const cur = currentBoardState();
      state.humanSide = E.opponent(cur.turn);
      updateAllUI();
      scheduleAiMove();
    });

    $('backToStudyBtn').addEventListener('click', () => {
      if (!state.studySnapshot) return;
      const snap = state.studySnapshot;
      state.mode = 'study';
      state.studyGame = snap.game;
      state.startState = snap.startState;
      state.history = snap.history;
      state.states = snap.states;
      state.viewPly = snap.viewPly;
      state.studySnapshot = null;
      updateAllUI();
    });

    // Mode dialog cards
    $('modeAiBtn').addEventListener('click', () => {
      $('modeDialog').close();
      if (state.mode === 'online' || state.mode === 'spectator') leavePvpRoom();
      state.mode = 'ai';
      state.humanSide = E.W;
      state.flipped = false;
      startNewGame(null, true);
    });

    $('modeLocalBtn').addEventListener('click', () => {
      $('modeDialog').close();
      if (state.mode === 'online' || state.mode === 'spectator') leavePvpRoom();
      state.mode = 'local';
      state.flipped = false;
      startNewGame(null, true);
    });

    $('modeOnlineBtn').addEventListener('click', () => {
      $('modeDialog').close();
      $('pvpDialog').showModal();
    });

    const openStudy = () => {
      if ($('modeDialog').open) $('modeDialog').close();
      populateStudyList();
      $('studyDialog').showModal();
    };
    $('modeStudyBtn').addEventListener('click', openStudy);

    const openSetup = () => {
      if ($('modeDialog').open) $('modeDialog').close();
      state.setupState = E.cloneState(currentBoardState());
      $('setupWallsW').value = String(state.setupState.wallsLeft[0]);
      $('setupWallsB').value = String(state.setupState.wallsLeft[1]);
      $('setupTurnSelect').value = state.setupState.turn;
      renderSetupBoard();
      $('setupDialog').showModal();
    };
    $('modeSetupBtn').addEventListener('click', openSetup);

    $('modeIoBtn').addEventListener('click', () => {
      $('modeDialog').close();
      openIoDialog();
    });

    // Study controls
    $('studySearchInput').addEventListener('input', populateStudyList);
    $('studyCategorySelect').addEventListener('change', populateStudyList);
    $('studyFirstBtn').addEventListener('click', () => { stopStudyAuto(); jumpToPly(0); });
    $('studyPrevBtn').addEventListener('click', () => { stopStudyAuto(); jumpToPly(state.viewPly - 1); });
    $('studyNextBtn').addEventListener('click', () => { stopStudyAuto(); jumpToPly(state.viewPly + 1); });
    $('studyLastBtn').addEventListener('click', () => { stopStudyAuto(); jumpToPly(state.states.length - 1); });
    $('studyAutoBtn').addEventListener('click', () => {
      if (state.studyAutoTimer) {
        stopStudyAuto();
      } else {
        state.studyAutoTimer = setInterval(() => {
          if (state.viewPly < state.states.length - 1) jumpToPly(state.viewPly + 1);
          else stopStudyAuto();
        }, 900);
      }
    });
    $('studyGuessCheck').addEventListener('change', ev => {
      state.studyGuessMode = ev.target.checked;
      renderBoard();
    });
    $('studyPlayFromHereBtn').addEventListener('click', () => {
      stopStudyAuto();
      state.studySnapshot = {
        game: state.studyGame,
        startState: state.startState,
        history: state.history.slice(),
        states: state.states.slice(),
        viewPly: state.viewPly
      };
      const cur = currentBoardState();
      state.mode = 'ai';
      state.humanSide = cur.turn;
      startNewGame(cur, true);
    });

    // Setup controls
    for (const btn of document.querySelectorAll('[data-setup-tool]')) {
      btn.addEventListener('click', () => {
        state.setupTool = btn.getAttribute('data-setup-tool');
        for (const b of document.querySelectorAll('[data-setup-tool]')) {
          b.classList.toggle('active', b === btn);
        }
        renderSetupBoard();
      });
    }
    $('setupClearBtn').addEventListener('click', () => {
      state.setupState.hWalls.fill(0);
      state.setupState.vWalls.fill(0);
      renderSetupBoard();
    });
    $('setupCopyLinkBtn').addEventListener('click', ev => {
      const s = readSetupStateFromInputs();
      const url = new URL(getCleanBaseUrl());
      url.search = '';
      url.searchParams.set('qfen', E.toQFEN(s));
      copyText(url.toString(), ev.target);
    });
    $('setupPlayAiBtn').addEventListener('click', () => {
      const s = readSetupStateFromInputs();
      $('setupDialog').close();
      state.mode = 'ai';
      state.humanSide = s.turn;
      startNewGame(s, true);
    });
    $('setupPlayLocalBtn').addEventListener('click', () => {
      const s = readSetupStateFromInputs();
      $('setupDialog').close();
      state.mode = 'local';
      startNewGame(s, true);
    });

    // IO controls
    $('ioCopyQfenBtn').addEventListener('click', ev => copyText($('ioQfenInput').value, ev.target));
    $('ioCopyRecordBtn').addEventListener('click', ev => copyText($('ioTextArea').value, ev.target));
    $('ioDownloadTxtBtn').addEventListener('click', () => {
      const content = $('ioTextArea').value || E.toQFEN(currentBoardState());
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', blobUrl);
      a.setAttribute('download', 'quoridor-brilliant-record.txt');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    });
    $('ioImportBtn').addEventListener('click', ev => {
      const raw = $('ioTextArea').value;
      const parsed = E.parseMoveList(raw);
      if (!parsed) {
        showToast(t('toastImportFail'), ev.target);
        return;
      }
      const states = [parsed.startState];
      let cur = parsed.startState;
      for (const m of parsed.moves) {
        cur = E.applyMove(cur, m);
        states.push(cur);
      }
      state.startState = parsed.startState;
      state.history = parsed.moves;
      state.states = states;
      state.viewPly = states.length - 1;
      state.resignedSide = null;
      state.evalResult = null;
      $('ioDialog').close();
      savePreferences();
      updateAllUI();
      showToast(t('toastImported'));
    });

    // Share controls
    $('resultShareBtn').addEventListener('click', ev => performQuickShare(ev.target));
    $('shareNativeBtn').addEventListener('click', ev => performQuickShare(ev.target, $('shareUrlInput').value));
    $('shareCopyUrlBtn').addEventListener('click', ev => copyText($('shareUrlInput').value, ev.target));
    $('shareCopyRecordBtn').addEventListener('click', ev => {
      const rec = E.formatMoveList(state.history.slice(0, state.viewPly), state.startState) || E.toQFEN(currentBoardState());
      copyText(rec, ev.target);
    });

    // P2P controls
    $('pvpCreateBtn').addEventListener('click', startPvpHost);
    $('pvpJoinBtn').addEventListener('click', () => startPvpJoin($('pvpCodeInput').value));
    $('pvpCopyRoomLinkBtn').addEventListener('click', ev => {
      const url = new URL(getCleanBaseUrl());
      url.search = '';
      url.searchParams.set('room', state.pvpRoomCode);
      copyText(url.toString(), ev.target);
    });
    $('pvpCancelWaitBtn').addEventListener('click', leavePvpRoom);
    $('pvpLeaveBtn').addEventListener('click', leavePvpRoom);
    $('pvpResignBtn').addEventListener('click', ev => {
      if (state.mode !== 'online' || !state.pvpConnected) return;
      if (Date.now() > resignConfirmUntil) {
        resignConfirmUntil = Date.now() + 3000;
        showToast(t('pvpResignConfirm'), ev.target);
        return;
      }
      resignConfirmUntil = 0;
      state.resignedSide = state.pvpMySide;
      state.pvpSession.send({ type: 'resign', side: state.pvpMySide });
      updateAllUI();
    });

    // R163 eye-care background swatches & custom picker
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.addEventListener('click', () => {
        state.bgTheme = sw.dataset.bgTheme || 'warm';
        savePreferences();
        applyBgTheme(state.bgTheme, state.bgCustom);
      });
    }
    if ($('bgColorPicker')) {
      $('bgColorPicker').addEventListener('input', () => {
        state.bgTheme = 'custom';
        state.bgCustom = $('bgColorPicker').value;
        savePreferences();
        applyBgTheme('custom', state.bgCustom);
      });
    }

    // 2P Rules & Computer Assist
    $('pvpRulesBtn').addEventListener('click', () => {
      $('assistModeSelect').value = state.pvpRules.assist;
      $('assistCapSelect').value = String(state.pvpRules.assistCap);
      $('pvpRulesDialog').showModal();
    });
    $('applyRulesBtn').addEventListener('click', ev => {
      const nextRules = P.normalizeRules({
        assist: $('assistModeSelect').value,
        assistCap: Number($('assistCapSelect').value)
      });
      if (state.mode === 'online' && state.pvpSession && state.pvpConnected) {
        state.pvpSession.send({ type: 'rules_req', rules: nextRules });
        showToast(t('toastRuleRequested'), ev.target);
      } else {
        state.pvpRules = nextRules;
        $('pvpRulesDialog').close();
        showToast(t('toastRuleApplied'));
        updateAllUI();
      }
    });
    $('pvpAcceptBtn').addEventListener('click', () => {
      if (!state.pvpPendingRuleReq) return;
      state.pvpRules = state.pvpPendingRuleReq;
      state.pvpPendingRuleReq = null;
      $('pvpConsentBanner').hidden = true;
      if (state.pvpSession) {
        state.pvpSession.send({ type: 'rules_ack', accepted: true, rules: state.pvpRules });
      }
      updateAllUI();
    });
    $('pvpDeclineBtn').addEventListener('click', () => {
      state.pvpPendingRuleReq = null;
      $('pvpConsentBanner').hidden = true;
      if (state.pvpSession) {
        state.pvpSession.send({ type: 'rules_ack', accepted: false });
      }
    });

    // Dialog close buttons & backdrop click
    for (const btn of document.querySelectorAll('[data-close-dialog]')) {
      btn.addEventListener('click', () => {
        const dlg = btn.closest('dialog');
        if (dlg && dlg.open) dlg.close();
      });
    }
    for (const dlg of document.querySelectorAll('dialog.app-dialog')) {
      dlg.addEventListener('click', ev => {
        if (ev.target === dlg && dlg.open) dlg.close();
      });
    }

    // Error recovery escape hatch buttons (safe for fixed offline HTML)
    $('errResetBtn').addEventListener('click', () => {
      clearSavedPreferences();
      entryLang = null;
      state.lang = 'auto';
      state.theme = 'wood';
      state.level = 4;
      state.evalStrength = 'deep';
      state.humanSide = E.W;
      state.mode = 'ai';
      state.aiBusy = false;
      stopStudyAuto();
      const banner = $('runtimeErrorBanner');
      if (banner) banner.hidden = true;
      try {
        window.history.go(0);
      } catch {
        applyLanguage();
        startNewGame(null, false);
      }
    });
    $('errReloadBtn').addEventListener('click', () => {
      state.aiBusy = false;
      const banner = $('runtimeErrorBanner');
      if (banner) banner.hidden = true;
      try {
        window.history.go(0);
      } catch {
        updateAllUI();
      }
    });

    // Keyboard shortcuts: R to rotate wall, ? to open help, Escape to cancel pending wall
    document.addEventListener('keydown', ev => {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA' || ev.target.tagName === 'SELECT')) return;
      if (ev.key === 'r' || ev.key === 'R') {
        toggleWallOrientation();
      } else if (ev.key === '?' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        const helpDlg = $('helpDialog');
        if (helpDlg && !helpDlg.open) helpDlg.showModal();
      } else if (ev.key === 'Escape' && state.pendingWall && !document.querySelector('dialog[open]')) {
        state.pendingWall = null;
        renderBoard();
      }
    });
  }

  function init() {
    window.addEventListener('error', ev => {
      if (ev && ev.target && ev.target !== window) return;
      showRuntimeErrorBanner();
    });
    window.addEventListener('unhandledrejection', () => {
      showRuntimeErrorBanner();
    });

    if ($('version') && typeof RELEASE !== 'undefined') {
      $('version').textContent = RELEASE;
    }
    loadPreferences();
    applyBgTheme(state.bgTheme, state.bgCustom);
    const params = new URLSearchParams(location.search);
    const qLang = params.get('lang');
    if (qLang && Object.hasOwn(messages, qLang)) entryLang = qLang;

    bindEvents();
    applyLanguage();

    const qfenParam = params.get('qfen');
    const roomParam = params.get('room');
    if (qfenParam) {
      const s = E.fromQFEN(qfenParam);
      if (s) startNewGame(s, true);
    } else if (roomParam) {
      startPvpJoin(roomParam);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
