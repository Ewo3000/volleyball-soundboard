/**
 * SV 1845 Esslingen - Volleyball DJ Soundboard
 * Material 3 Expressive Theming Engine (js/theme.js)
 * Supports 'system' (Default, follows OS prefers-color-scheme), 'light', and 'dark'.
 */

export const THEMES = {
  SYSTEM: 'system',
  LIGHT: 'light',
  DARK: 'dark'
};

export const THEME_ORDER = [
  THEMES.SYSTEM,
  THEMES.LIGHT,
  THEMES.DARK
];

export const THEME_STORAGE_KEY = 'sv1845_theme';

export const THEME_COLORS = {
  dark: '#000000',
  light: '#F7F9FC'
};

export const THEME_LABELS = {
  system: 'Systemstandard',
  light: 'Hell',
  dark: 'Dunkel'
};

let _mql = null;
let _mqlHandler = null;
let _storageHandler = null;

/**
 * Checks whether the given string is a valid supported theme mode.
 * @param {string} theme
 * @returns {boolean}
 */
export function isValidTheme(theme) {
  return THEME_ORDER.includes(theme);
}

/**
 * Migrates legacy theme values ('light-hall', 'classic', 'm3-expressive')
 * and normalizes unknown/empty values to 'system'.
 * @param {string|null|undefined} raw
 * @returns {'system'|'light'|'dark'}
 */
export function migrateThemeValue(raw) {
  if (raw === THEMES.SYSTEM || raw === THEMES.LIGHT || raw === THEMES.DARK) {
    return raw;
  }
  if (raw === 'light-hall') {
    return THEMES.LIGHT;
  }
  if (raw === 'classic' || raw === 'm3-expressive') {
    return THEMES.DARK;
  }
  return THEMES.SYSTEM;
}

/**
 * Resolves the current OS color scheme via matchMedia('(prefers-color-scheme: dark)').
 * Falls back safely to 'dark' when matchMedia is unavailable.
 * @returns {'light'|'dark'}
 */
export function resolveSystemTheme() {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      if (mql && typeof mql.matches === 'boolean') {
        return mql.matches ? THEMES.DARK : THEMES.LIGHT;
      }
    } catch (_) {
      // Ignore matchMedia errors in restricted environments
    }
  }
  return THEMES.DARK;
}

/**
 * Resolves a theme mode ('system' | 'light' | 'dark') to a concrete visual scheme ('light' | 'dark').
 * @param {string} mode
 * @returns {'light'|'dark'}
 */
export function resolveTheme(mode) {
  const normalized = migrateThemeValue(mode);
  if (normalized === THEMES.LIGHT || normalized === THEMES.DARK) {
    return normalized;
  }
  return resolveSystemTheme();
}

/**
 * Retrieves the stored theme mode from localStorage with safe fallback & migration.
 * @returns {'system'|'light'|'dark'}
 */
export function getStoredTheme() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return THEMES.SYSTEM;
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return migrateThemeValue(stored);
  } catch (err) {
    console.warn('Could not read theme from localStorage:', err);
    return THEMES.SYSTEM;
  }
}

/**
 * Gets the current active theme mode ('system' | 'light' | 'dark') from documentElement or storage.
 * @returns {'system'|'light'|'dark'}
 */
export function getCurrentTheme() {
  if (typeof document !== 'undefined' && document.documentElement) {
    const attr = document.documentElement.getAttribute('data-theme-mode');
    if (isValidTheme(attr)) {
      return attr;
    }
  }
  return getStoredTheme();
}

/**
 * Gets the current resolved visual theme ('light' | 'dark') from documentElement or resolution.
 * @returns {'light'|'dark'}
 */
export function getResolvedTheme() {
  if (typeof document !== 'undefined' && document.documentElement) {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === THEMES.LIGHT || attr === THEMES.DARK) {
      return attr;
    }
  }
  return resolveTheme(getCurrentTheme());
}

/**
 * Applies the theme mode & resolved scheme to DOM attributes, meta tags, controls, and dispatches themechange.
 * @param {'system'|'light'|'dark'} mode
 * @returns {{ mode: 'system'|'light'|'dark', resolved: 'light'|'dark' }}
 */
function applyThemeToDom(mode) {
  const resolved = resolveTheme(mode);

  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme-mode', mode);
    document.documentElement.setAttribute('data-theme', resolved);

    // Update meta theme-color for tablet & mobile PWA status bars
    const metaThemeColor = document.querySelector?.('meta[name="theme-color"]');
    if (metaThemeColor) {
      const color = THEME_COLORS[resolved] || THEME_COLORS.dark;
      metaThemeColor.setAttribute('content', color);
    }

    // Update meta color-scheme so scrollbars and native controls match
    const metaColorScheme = document.querySelector?.('meta[name="color-scheme"]');
    if (metaColorScheme) {
      metaColorScheme.setAttribute('content', mode === THEMES.SYSTEM ? 'light dark' : resolved);
    }

    const modeLabel = THEME_LABELS[mode] || THEME_LABELS.system;
    const resolvedLabel = THEME_LABELS[resolved] || THEME_LABELS.dark;

    // Update compact toggle button state if present
    const toggleBtn = document.getElementById?.('btn-theme-toggle');
    if (toggleBtn) {
      const isNonDefault = mode !== THEMES.SYSTEM;
      toggleBtn.setAttribute('aria-label', `Theme wechseln (Aktuell: ${modeLabel})`);
      toggleBtn.setAttribute('title', `Theme wechseln (Aktuell: ${modeLabel})`);
      toggleBtn.setAttribute('data-theme', resolved);
      toggleBtn.setAttribute('aria-pressed', isNonDefault ? 'true' : 'false');
    }

    // Update current theme text indicator in Settings modal
    const themeDesc = document.getElementById?.('settings-theme-desc');
    if (themeDesc) {
      themeDesc.textContent = mode === THEMES.SYSTEM
        ? `Aktiv: ${modeLabel} (${resolvedLabel})`
        : `Aktiv: ${modeLabel}`;
    }

    // Update segmented theme choice buttons in Settings modal
    const choiceBtns = document.querySelectorAll?.('.theme-choice-btn[data-theme-choice]');
    choiceBtns?.forEach?.((btn) => {
      const choice = btn.getAttribute?.('data-theme-choice');
      const isSelected = choice === mode;
      btn.classList?.toggle?.('is-active', isSelected);
      btn.setAttribute?.('aria-checked', String(isSelected));
      btn.setAttribute?.('tabindex', isSelected ? '0' : '-1');
    });
  }

  // Dispatch custom themechange event
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('themechange', {
        detail: {
          theme: resolved,
          mode,
          resolvedTheme: resolved
        }
      }));
    } catch (_) {
      // Ignore if CustomEvent is not available
    }
  }

  return { mode, resolved };
}

/**
 * Applies the specified theme mode to the DOM, optionally updates localStorage, and notifies listeners.
 * @param {string} themeName
 * @param {{ persist?: boolean }} [options]
 * @returns {'system'|'light'|'dark'} The applied theme mode
 */
export function setTheme(themeName, { persist = true } = {}) {
  const normalizedMode = migrateThemeValue(themeName);

  if (persist && typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalizedMode);
    } catch (err) {
      console.warn('Could not save theme to localStorage:', err);
    }
  }

  applyThemeToDom(normalizedMode);
  return normalizedMode;
}

/**
 * Cycles through 'system' -> 'light' -> 'dark' -> 'system'.
 * @returns {'system'|'light'|'dark'} The new theme mode
 */
export function toggleTheme() {
  const current = getCurrentTheme();
  const idx = THEME_ORDER.indexOf(current);
  const nextIndex = idx === -1 ? 1 : (idx + 1) % THEME_ORDER.length;
  return setTheme(THEME_ORDER[nextIndex]);
}

/**
 * Detaches any active matchMedia and storage listeners registered by initTheme().
 */
export function cleanupThemeListeners() {
  if (_mql && _mqlHandler) {
    try {
      if (typeof _mql.removeEventListener === 'function') {
        _mql.removeEventListener('change', _mqlHandler);
      } else if (typeof _mql.removeListener === 'function') {
        _mql.removeListener(_mqlHandler);
      }
    } catch (_) {}
  }
  _mql = null;
  _mqlHandler = null;

  if (_storageHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    try {
      window.removeEventListener('storage', _storageHandler);
    } catch (_) {}
  }
  _storageHandler = null;
}

/**
 * Attaches live OS prefers-color-scheme change listener and cross-tab storage sync.
 */
function attachThemeListeners() {
  cleanupThemeListeners();

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      if (mql) {
        const handler = () => {
          if (getCurrentTheme() === THEMES.SYSTEM) {
            applyThemeToDom(THEMES.SYSTEM);
          }
        };
        if (typeof mql.addEventListener === 'function') {
          mql.addEventListener('change', handler);
        } else if (typeof mql.addListener === 'function') {
          mql.addListener(handler);
        }
        _mql = mql;
        _mqlHandler = handler;
      }
    } catch (_) {}
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    _storageHandler = (e) => {
      if (e && e.key === THEME_STORAGE_KEY) {
        setTheme(migrateThemeValue(e.newValue), { persist: false });
      }
    };
    try {
      window.addEventListener('storage', _storageHandler);
    } catch (_) {
      _storageHandler = null;
    }
  }
}

/**
 * Initializes the theming engine on app startup, migrating any legacy stored value
 * and subscribing to live OS theme changes.
 * @returns {'system'|'light'|'dark'} The active theme mode
 */
export function initTheme() {
  let raw = null;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch (err) {
      console.warn('Could not read theme from localStorage:', err);
    }
  }

  const migrated = migrateThemeValue(raw);
  const shouldPersistMigration = raw !== null && raw !== '' && raw !== migrated;

  setTheme(migrated, { persist: shouldPersistMigration });
  attachThemeListeners();

  return migrated;
}
