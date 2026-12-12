/**
 * Single source of truth for the UI language in every Conexys frontend.
 *
 * - `userLanguage` is the user's effective preference (account settings or the
 *   language picked on the login page).
 * - `app_language` was the old admin-only key; it is migrated once and removed.
 *
 * The initial language is resolved with this precedence:
 *   account preference > stored preference > system default > browser > first
 *   installed language.
 */

export const USER_LANGUAGE_KEY = 'userLanguage';
export const LEGACY_APP_LANGUAGE_KEY = 'app_language';
export const FALLBACK_LANGUAGE = 'en';

export interface LanguageOption {
  dir?: string | null;
  tag?: string | null;
  name?: string | null;
  native_name?: string | null;
}

export const normalizeLanguageCode = (
  value: string | null | undefined,
): string => {
  if (!value) return '';
  return String(value).trim().toLowerCase().split(/[-_]/)[0];
};

/**
 * Reads `userLanguage`, migrating the legacy `app_language` key on first use.
 */
export const readStoredUserLanguage = (): string => {
  try {
    const current = localStorage.getItem(USER_LANGUAGE_KEY);
    const legacy = localStorage.getItem(LEGACY_APP_LANGUAGE_KEY);

    if (current) {
      if (legacy) localStorage.removeItem(LEGACY_APP_LANGUAGE_KEY);
      return current;
    }

    if (legacy) {
      localStorage.setItem(USER_LANGUAGE_KEY, legacy);
      localStorage.removeItem(LEGACY_APP_LANGUAGE_KEY);
      return legacy;
    }
  } catch {
    // Storage may be disabled; fall back to the browser language upstream.
  }
  return '';
};

export const writeUserLanguage = (language: string): void => {
  try {
    localStorage.setItem(USER_LANGUAGE_KEY, language);
    localStorage.removeItem(LEGACY_APP_LANGUAGE_KEY);
  } catch {
    // ignore
  }
};

/**
 * Matches a stored value (dir, tag, name, native name or "english"-style
 * system default) against the installed languages and returns its `dir`.
 */
export const matchSupportedLanguage = (
  value: string | null | undefined,
  languages: LanguageOption[],
): string | null => {
  const wanted = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!wanted) return null;
  const base = normalizeLanguageCode(wanted);

  for (const language of languages) {
    const dir = String(language.dir ?? '').toLowerCase();
    const tag = String(language.tag ?? '').toLowerCase();
    if (
      dir === wanted ||
      tag === wanted ||
      dir === base ||
      tag.split('-')[0] === base
    ) {
      return language.dir || null;
    }
  }

  for (const language of languages) {
    const names = [language.name, language.native_name]
      .filter(Boolean)
      .map((name) => String(name).toLowerCase());
    if (names.some((name) => name === wanted || name.startsWith(wanted))) {
      return language.dir || null;
    }
  }

  return null;
};

export interface ResolveLanguageOptions {
  languages: LanguageOption[];
  systemDefault?: string | null;
  accountLanguage?: string | null;
  storedLanguage?: string | null;
  browserLanguage?: string | null;
}

export const resolveInitialLanguage = (
  options: ResolveLanguageOptions,
): string => {
  const {
    languages,
    systemDefault,
    accountLanguage,
    storedLanguage,
    browserLanguage,
  } = options;

  // If the language list could not be loaded, keep the best local candidate.
  if (languages.length === 0) {
    return (
      normalizeLanguageCode(accountLanguage) ||
      normalizeLanguageCode(storedLanguage) ||
      normalizeLanguageCode(browserLanguage) ||
      normalizeLanguageCode(systemDefault) ||
      FALLBACK_LANGUAGE
    );
  }

  // 1. The user's account preference (Settings > User) wins over the system
  //    default.
  const account = matchSupportedLanguage(accountLanguage, languages);
  if (account) return account;

  // 2. Last language chosen in this browser (login page or previous session).
  const stored = matchSupportedLanguage(storedLanguage, languages);
  if (stored) return stored;

  // 3. System default (`defaultLocale`, legacy `language`).
  const system = matchSupportedLanguage(systemDefault, languages);
  if (system) return system;

  // 4. Browser language.
  const browser = matchSupportedLanguage(browserLanguage, languages);
  if (browser) return browser;

  // 5. First installed language.
  return languages.find((language) => language.dir)?.dir || FALLBACK_LANGUAGE;
};

/**
 * Returns the browser language normalised to its base code (`es-ES` -> `es`).
 */
export const getBrowserLanguageCode = (): string =>
  normalizeLanguageCode(
    typeof navigator !== 'undefined' ? navigator.language : '',
  ) || FALLBACK_LANGUAGE;

/**
 * Reads `datauser.language` when there is an active session. The `datauser`
 * blob is only written at login, so without a session it could belong to a
 * previous user.
 */
export const readAccountLanguage = (
  hasActiveSession: boolean,
): string | null => {
  if (!hasActiveSession) return null;
  try {
    const datauser = JSON.parse(localStorage.getItem('datauser') || '{}');
    return datauser?.language ?? null;
  } catch {
    return null;
  }
};
