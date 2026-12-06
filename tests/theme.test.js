import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const HTML_PATH = path.join(rootDir, 'index.html');
const CSS_PATH = path.join(rootDir, 'css/app.css');
const SW_PATH = path.join(rootDir, 'sw.js');

test('Theming Engine: Theme constants, migration, and utility validation in js/theme.js', async () => {
  const { THEMES, THEME_STORAGE_KEY, THEME_COLORS, THEME_LABELS, isValidTheme, migrateThemeValue } = await import('../js/theme.js');

  assert.equal(THEMES.SYSTEM, 'system');
  assert.equal(THEMES.LIGHT, 'light');
  assert.equal(THEMES.DARK, 'dark');
  assert.equal(THEME_STORAGE_KEY, 'sv1845_theme');
  assert.equal(THEME_COLORS.dark, '#000000');
  assert.equal(THEME_COLORS.light, '#F7F9FC');
  assert.equal(THEME_LABELS.system, 'Systemstandard');
  assert.equal(THEME_LABELS.light, 'Hell');
  assert.equal(THEME_LABELS.dark, 'Dunkel');

  assert.equal(isValidTheme('system'), true);
  assert.equal(isValidTheme('light'), true);
  assert.equal(isValidTheme('dark'), true);
  assert.equal(isValidTheme('classic'), false);
  assert.equal(isValidTheme('m3-expressive'), false);
  assert.equal(isValidTheme('light-hall'), false);
  assert.equal(isValidTheme(''), false);
  assert.equal(isValidTheme(null), false);

  assert.equal(migrateThemeValue('light-hall'), 'light');
  assert.equal(migrateThemeValue('classic'), 'dark');
  assert.equal(migrateThemeValue('m3-expressive'), 'dark');
  assert.equal(migrateThemeValue('system'), 'system');
  assert.equal(migrateThemeValue('light'), 'light');
  assert.equal(migrateThemeValue('dark'), 'dark');
  assert.equal(migrateThemeValue(''), 'system');
  assert.equal(migrateThemeValue(null), 'system');
  assert.equal(migrateThemeValue(undefined), 'system');
  assert.equal(migrateThemeValue('unknown-theme'), 'system');
});

test('Theming Engine: system default, matchMedia live updates, migration, and localStorage lifecycle', async () => {
  const {
    initTheme,
    setTheme,
    toggleTheme,
    getCurrentTheme,
    getResolvedTheme,
    cleanupThemeListeners,
    THEMES,
    THEME_STORAGE_KEY
  } = await import('../js/theme.js');

  const storageMap = new Map();
  const mockLocalStorage = {
    getItem: (key) => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: (key, val) => storageMap.set(key, String(val)),
    removeItem: (key) => storageMap.delete(key),
    clear: () => storageMap.clear()
  };

  const docAttrs = new Map();
  const mockDocElement = {
    setAttribute: (key, val) => docAttrs.set(key, String(val)),
    getAttribute: (key) => docAttrs.get(key) || null
  };

  const metaAttrs = new Map();
  const mockMeta = {
    setAttribute: (key, val) => metaAttrs.set(key, String(val)),
    getAttribute: (key) => metaAttrs.get(key) || null
  };

  const colorSchemeAttrs = new Map();
  const mockColorSchemeMeta = {
    setAttribute: (key, val) => colorSchemeAttrs.set(key, String(val)),
    getAttribute: (key) => colorSchemeAttrs.get(key) || null
  };

  const themeDesc = { textContent: '' };
  const dispatchedEvents = [];
  const windowListeners = new Map();
  const mqlListeners = [];
  let prefersDark = true;

  const mockMql = {
    get matches() { return prefersDark; },
    addEventListener: (type, fn) => {
      if (type === 'change') mqlListeners.push(fn);
    },
    removeEventListener: (type, fn) => {
      if (type === 'change') {
        const idx = mqlListeners.indexOf(fn);
        if (idx !== -1) mqlListeners.splice(idx, 1);
      }
    }
  };

  const origWindow = globalThis.window;
  const origDoc = globalThis.document;

  globalThis.window = {
    localStorage: mockLocalStorage,
    matchMedia: () => mockMql,
    addEventListener: (type, fn) => windowListeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (windowListeners.get(type) === fn) windowListeners.delete(type);
    },
    dispatchEvent: (evt) => {
      dispatchedEvents.push(evt);
      return true;
    }
  };

  globalThis.document = {
    documentElement: mockDocElement,
    querySelector: (selector) => {
      if (selector === 'meta[name="theme-color"]') return mockMeta;
      if (selector === 'meta[name="color-scheme"]') return mockColorSchemeMeta;
      return null;
    },
    querySelectorAll: () => [],
    getElementById: (id) => {
      if (id === 'settings-theme-desc') return themeDesc;
      return null;
    }
  };

  try {
    // 1. No localStorage value: defaults to 'system' and follows OS prefers-color-scheme
    assert.equal(getCurrentTheme(), 'system');
    const initialMode = initTheme();
    assert.equal(initialMode, 'system');
    assert.equal(mockLocalStorage.getItem(THEME_STORAGE_KEY), null, 'fresh system default should not force localStorage write');
    assert.equal(mockDocElement.getAttribute('data-theme-mode'), 'system');
    assert.equal(mockDocElement.getAttribute('data-theme'), 'dark');
    assert.equal(getResolvedTheme(), 'dark');
    assert.equal(metaAttrs.get('content'), '#000000');
    assert.equal(colorSchemeAttrs.get('content'), 'light dark');
    assert.equal(themeDesc.textContent, 'Aktiv: Systemstandard (Dunkel)');
    assert.equal(mqlListeners.length, 1, 'initTheme must attach matchMedia change listener');

    // 2. Live OS theme change while in 'system' mode updates resolved theme immediately
    prefersDark = false;
    mqlListeners[0]({ matches: false });
    assert.equal(mockDocElement.getAttribute('data-theme-mode'), 'system');
    assert.equal(mockDocElement.getAttribute('data-theme'), 'light');
    assert.equal(getResolvedTheme(), 'light');
    assert.equal(metaAttrs.get('content'), '#F7F9FC');
    assert.equal(colorSchemeAttrs.get('content'), 'light dark');
    assert.equal(themeDesc.textContent, 'Aktiv: Systemstandard (Hell)');
    const lastEvt = dispatchedEvents[dispatchedEvents.length - 1];
    assert.equal(lastEvt.detail.mode, 'system');
    assert.equal(lastEvt.detail.theme, 'light');

    // 3. Pinning explicit 'dark' ignores subsequent OS changes
    const appliedDark = setTheme(THEMES.DARK);
    assert.equal(appliedDark, 'dark');
    assert.equal(mockLocalStorage.getItem(THEME_STORAGE_KEY), 'dark');
    assert.equal(mockDocElement.getAttribute('data-theme-mode'), 'dark');
    assert.equal(mockDocElement.getAttribute('data-theme'), 'dark');
    assert.equal(metaAttrs.get('content'), '#000000');
    assert.equal(colorSchemeAttrs.get('content'), 'dark');
    assert.equal(themeDesc.textContent, 'Aktiv: Dunkel');

    prefersDark = false;
    mqlListeners[0]({ matches: false });
    assert.equal(mockDocElement.getAttribute('data-theme'), 'dark', 'explicit dark mode must ignore OS change');

    // 4. Toggle cycles dark -> system -> light -> dark
    assert.equal(toggleTheme(), 'system');
    assert.equal(mockDocElement.getAttribute('data-theme-mode'), 'system');
    assert.equal(mockDocElement.getAttribute('data-theme'), 'light');

    assert.equal(toggleTheme(), 'light');
    assert.equal(mockLocalStorage.getItem(THEME_STORAGE_KEY), 'light');
    assert.equal(mockDocElement.getAttribute('data-theme-mode'), 'light');
    assert.equal(mockDocElement.getAttribute('data-theme'), 'light');
    assert.equal(metaAttrs.get('content'), '#F7F9FC');
    assert.equal(colorSchemeAttrs.get('content'), 'light');
    assert.equal(themeDesc.textContent, 'Aktiv: Hell');

    assert.equal(toggleTheme(), 'dark');

    // 5. Legacy localStorage migration on initTheme
    storageMap.set(THEME_STORAGE_KEY, 'light-hall');
    assert.equal(initTheme(), 'light');
    assert.equal(mockLocalStorage.getItem(THEME_STORAGE_KEY), 'light');
    assert.equal(mockDocElement.getAttribute('data-theme'), 'light');

    storageMap.set(THEME_STORAGE_KEY, 'classic');
    assert.equal(initTheme(), 'dark');
    assert.equal(mockLocalStorage.getItem(THEME_STORAGE_KEY), 'dark');

    storageMap.set(THEME_STORAGE_KEY, 'm3-expressive');
    assert.equal(initTheme(), 'dark');
    assert.equal(mockLocalStorage.getItem(THEME_STORAGE_KEY), 'dark');

    // 6. Unknown theme value falls back safely to system
    const fallback = setTheme('invalid-theme-test');
    assert.equal(fallback, 'system');
    assert.equal(mockDocElement.getAttribute('data-theme-mode'), 'system');
  } finally {
    cleanupThemeListeners();
    globalThis.window = origWindow;
    globalThis.document = origDoc;
  }
});

test('index.html contains zero-FOUC head bootstrap script with legacy migration and prefers-color-scheme', () => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');

  const scriptIndex = html.indexOf("localStorage.getItem('sv1845_theme')");
  const stylesheetIndex = html.indexOf('rel="stylesheet" href="css/app.css"');

  assert.ok(scriptIndex !== -1, 'index.html must contain inline FOUC prevention script in head');
  assert.ok(stylesheetIndex !== -1, 'index.html must link css/app.css');
  assert.ok(scriptIndex < stylesheetIndex, 'FOUC prevention script must run before stylesheet is loaded');
  assert.ok(html.includes('data-theme-mode'), 'FOUC script must set data-theme-mode attribute');
  assert.ok(html.includes('data-theme'), 'FOUC script must set data-theme attribute');
  assert.ok(html.includes('prefers-color-scheme: dark'), 'FOUC script must resolve prefers-color-scheme');
  assert.ok(html.includes("'light-hall'"), 'FOUC script must migrate light-hall');
  assert.ok(html.includes("'classic'") && html.includes("'m3-expressive'"), 'FOUC script must migrate classic and m3-expressive');
});

test('index.html contains M3 Segmented Theme Control with Systemstandard, Hell, Dunkel', () => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');

  assert.ok(html.includes('id="theme-segmented-group"'), 'must contain #theme-segmented-group');
  assert.ok(html.includes('class="m3-segmented-group"'), 'must use .m3-segmented-group');
  assert.ok(html.includes('role="radiogroup"'), 'segmented group must have role="radiogroup"');

  assert.match(html, /data-theme-choice="system"[\s\S]*?Systemstandard/);
  assert.match(html, /data-theme-choice="light"[\s\S]*?Hell/);
  assert.match(html, /data-theme-choice="dark"[\s\S]*?Dunkel/);

  assert.ok(!html.includes('data-theme-choice="classic"'), 'legacy classic button must be removed');
  assert.ok(!html.includes('data-theme-choice="m3-expressive"'), 'legacy m3-expressive button must be removed');
  assert.ok(!html.includes('data-theme-choice="light-hall"'), 'legacy light-hall button must be removed');
});

test('css/app.css defines unified Material 3 Expressive tokens, OLED dark & Pixel light surfaces, and squircle/pill radii', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  // Unified data-theme selectors & no legacy theme blocks
  assert.ok(css.includes('[data-theme="dark"]'), 'CSS must define [data-theme="dark"]');
  assert.ok(css.includes('[data-theme="light"]'), 'CSS must define [data-theme="light"]');
  assert.ok(!css.includes('[data-theme="classic"]'), 'CSS must remove legacy [data-theme="classic"]');
  assert.ok(!css.includes('[data-theme="m3-expressive"]'), 'CSS must remove legacy [data-theme="m3-expressive"]');
  assert.ok(!css.includes('[data-theme="light-hall"]'), 'CSS must remove legacy [data-theme="light-hall"]');

  // M3 Expressive tokens & OLED / Light surfaces
  assert.ok(css.includes('--md-sys-color-background: #000000'), 'OLED Dark background must be #000000');
  assert.ok(css.includes('--md-sys-color-background: #F7F9FC'), 'Pixel Light background must be #F7F9FC');
  assert.ok(css.includes('--md-sys-color-surface-container-low: #101216'), 'must define #101216 surface');
  assert.ok(css.includes('--md-sys-color-surface-container: #171A20'), 'must define #171A20 surface');
  assert.ok(css.includes('--md-sys-color-surface-container-high: #20242C'), 'must define #20242C surface');
  assert.ok(css.includes('--md-sys-color-surface-container-highest: #2A2F3A'), 'must define #2A2F3A surface');

  // Cleanup items: --flame-gold, .col-count base styling, .btn-stop 14dvh
  assert.ok(css.includes('--flame-gold:'), 'CSS must define --flame-gold');
  assert.match(css, /\.col-count[\s\S]*?border-radius:\s*var\(--radius-pill\)/, 'CSS must define base .col-count pill styling');
  assert.match(css, /\.btn-stop[\s\S]*?height:\s*clamp\(\s*108px,\s*14dvh,\s*140px\s*\)/, '.btn-stop must use 14dvh instead of 14vh');
  assert.ok(!css.includes('14vh'), 'CSS must not use 14vh');

  // Spring Cubic Bezier & Squircle / Pill radii
  assert.ok(
    css.includes('cubic-bezier(0.34, 1.56, 0.64, 1)'),
    'CSS must specify elastic spring bezier cubic-bezier(0.34, 1.56, 0.64, 1)'
  );
  assert.ok(css.includes('--radius-track: 16px'), 'must specify 16px squircle for track buttons');
  assert.ok(css.includes('--radius-action-btn: 24px'), 'must specify expressive squircle for action buttons');
  assert.ok(css.includes('--radius-container: 22px'), 'must specify squircle container radius');
  assert.ok(css.includes('--radius-pill: 9999px'), 'must specify pill radius');

  // M3 Segmented control & comprehensive reduced-motion rules
  assert.ok(css.includes('.m3-segmented-group'), 'CSS must style .m3-segmented-group');
  assert.ok(css.includes('.m3-segmented-btn.is-active'), 'CSS must style active segmented button');
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)[\s\S]*?\.pause-hourglass-icon[\s\S]*?\.fx-flame-container[\s\S]*?\.fx-shield-container[\s\S]*?animation:\s*none\s*!important/, 'prefers-reduced-motion must stop hourglass and FX animations');
});

test('css/app.css hardware-accelerated transitions: strictly transform and background-color', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  // Find the M3 hardware acceleration rule block
  const match = css.match(/transition-property:\s*transform,\s*background-color;/);
  assert.ok(
    match,
    'M3 Expressive must restrict active transitions strictly to transform and background-color for GPU acceleration'
  );

  // Check scale transform on active
  assert.ok(css.includes('transform: var(--tap-scale)'), 'must apply tap scale on active');
  assert.ok(css.includes('transform: var(--tap-scale-large)'), 'must apply tap scale on large action buttons');
  assert.ok(css.includes('will-change: transform'), 'must promote active buttons with will-change: transform');
});

test('Strict Offline Autonomy: Zero external CDN or Google Fonts imports in css/app.css', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  // No remote URLs in CSS
  assert.ok(!css.includes('@import url('), 'Must not import external stylesheets or web fonts');
  assert.ok(!css.includes('fonts.googleapis.com'), 'Must not link to Google Fonts CDN');
  assert.ok(!css.includes('cdnjs.cloudflare.com'), 'Must not link to external icon CDNs');
  assert.ok(!css.includes('unpkg.com'), 'Must not link to unpkg CDN');
  assert.ok(!css.includes('http://'), 'Must not contain http external links in CSS');
  assert.ok(!css.includes('https://'), 'Must not contain https external links in CSS');
});

test('sw.js invalidates cache version and includes js/theme.js & js/sfx-engine.js in APP_SHELL_ASSETS', () => {
  const sw = fs.readFileSync(SW_PATH, 'utf8');

  // Verify version incremented to 1.19.0
  assert.ok(sw.includes('sv1845-dj-v1.19.0'), 'sw.js cache version must be incremented to v1.19.0');

  // Verify js/theme.js and js/sfx-engine.js are cached
  assert.ok(sw.includes('js/theme.js'), 'sw.js must cache js/theme.js for 100% offline capability');
  assert.ok(fs.existsSync(path.join(rootDir, 'js/theme.js')), 'js/theme.js must exist on disk');
  assert.ok(sw.includes('js/sfx-engine.js'), 'sw.js must cache js/sfx-engine.js for 100% offline capability');
  assert.ok(fs.existsSync(path.join(rootDir, 'js/sfx-engine.js')), 'js/sfx-engine.js must exist on disk');
});

test('App version 1.19.0 is synchronized across version.json, sw.js, js/app.js, index.html, and package.json', async () => {
  const { APP_VERSION } = await import('../js/app.js');
  const versionJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'version.json'), 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const sw = fs.readFileSync(SW_PATH, 'utf8');
  const html = fs.readFileSync(HTML_PATH, 'utf8');

  assert.equal(APP_VERSION, '1.19.0');
  assert.equal(versionJson.version, '1.19.0');
  assert.equal(pkgJson.version, '1.19.0');
  assert.ok(sw.includes('sv1845-dj-v1.19.0'), 'sw.js must use sv1845-dj-v1.19.0');
  assert.ok(html.includes('v1.19.0'), 'index.html settings footer must display v1.19.0');
});

test('Mobile Portrait Song Loading UX: accessible buttons, non-directory Android file input, and drawer empty state', async () => {
  const html = fs.readFileSync(HTML_PATH, 'utf8');

  assert.ok(html.includes('id="btn-mobile-load-files"'), 'Mobile view must expose #btn-mobile-load-files');
  assert.ok(html.includes('id="btn-mobile-load-folder"'), 'Mobile view must expose #btn-mobile-load-folder');
  assert.ok(html.includes('id="btn-drawer-load-files"'), 'Drawer header must expose #btn-drawer-load-files');

  const audioInputMatch = html.match(/<input[^>]*id="file-audio-input"[^>]*>/i);
  assert.ok(audioInputMatch, 'index.html must include #file-audio-input');
  assert.ok(audioInputMatch[0].includes('multiple'), '#file-audio-input must allow multiple selection');
  assert.ok(!audioInputMatch[0].includes('webkitdirectory'), '#file-audio-input must NOT set webkitdirectory so Android file selection works');

  // Verify renderDrawer shows empty state when allTracks is empty and omits it when populated
  const app = await import(`../js/app.js?t=${Date.now()}`);
  const origTracks = app.allTracks.splice(0, app.allTracks.length);
  const drawerContent = { innerHTML: '' };
  const prevDoc = globalThis.document;

  globalThis.document = {
    getElementById: (id) => (id === 'drawer-content' ? drawerContent : null),
    querySelectorAll: () => []
  };

  try {
    app.renderDrawer();
    assert.ok(drawerContent.innerHTML.includes('drawer-empty-state'), 'Empty drawer must show .drawer-empty-state');
    assert.ok(drawerContent.innerHTML.includes('data-trigger-load="files"'), 'Empty state must offer files load trigger');
    assert.ok(drawerContent.innerHTML.includes('data-trigger-load="folder"'), 'Empty state must offer folder load trigger');
    assert.ok(drawerContent.innerHTML.includes('data-trigger-load="demo"'), 'Empty state must offer demo soundpack trigger');

    app.allTracks.push({ id: 'm1', name: 'Test.mp3', cleanTitle: 'Test', category: 'sonstiges', playCount: 0 });
    app.renderDrawer();
    assert.ok(!drawerContent.innerHTML.includes('drawer-empty-state'), 'Populated drawer must hide .drawer-empty-state');
  } finally {
    app.allTracks.splice(0, app.allTracks.length, ...origTracks);
    globalThis.document = prevDoc;
  }

  // Verify setupEventListeners wires #btn-mobile-load-files -> #file-audio-input.click() and #file-audio-input -> processSelectedFiles
  const { MemoryStorageEngine, setDefaultStorage } = await import('../js/db.js');
  const memDb = new MemoryStorageEngine();
  await memDb.init();
  setDefaultStorage(memDb);

  const listeners = {};
  const makeMockEl = (id) => ({
    id,
    clicked: false,
    value: 'C:\\fakepath\\song.mp3',
    click() { this.clicked = true; },
    addEventListener(evt, fn) {
      if (!listeners[id]) listeners[id] = {};
      listeners[id][evt] = fn;
    },
    getAttribute: () => null,
    setAttribute: () => {},
    removeAttribute: () => {},
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }
  });

  const elements = {
    'btn-mobile-load-files': makeMockEl('btn-mobile-load-files'),
    'btn-mobile-load-folder': makeMockEl('btn-mobile-load-folder'),
    'btn-drawer-load-files': makeMockEl('btn-drawer-load-files'),
    'file-audio-input': makeMockEl('file-audio-input'),
    'file-folder-input': makeMockEl('file-folder-input')
  };

  const prevWin = globalThis.window;
  globalThis.window = { addEventListener() {} };
  globalThis.document = {
    fullscreenElement: null,
    documentElement: { requestFullscreen: async () => {} },
    getElementById: (id) => elements[id] || makeMockEl(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}
  };

  try {
    app.setupEventListeners();
    assert.equal(typeof listeners['btn-mobile-load-files']?.click, 'function');
    assert.equal(typeof listeners['file-audio-input']?.change, 'function');

    listeners['btn-mobile-load-files'].click();
    assert.equal(elements['file-audio-input'].clicked, true, 'Tapping #btn-mobile-load-files must open #file-audio-input');

    await listeners['file-audio-input'].change({
      target: {
        files: [{ name: 'Mobile_Ace_ACE.mp3', type: 'audio/mpeg' }]
      }
    });
    assert.equal(elements['file-audio-input'].value, '', '#file-audio-input value must reset after import');
    const saved = await memDb.getAllTracks();
    assert.ok(saved.some((t) => t.name === 'Mobile_Ace_ACE.mp3'), 'Audio file selected via #file-audio-input must be imported');
  } finally {
    app.allTracks.splice(0, app.allTracks.length, ...origTracks);
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});
