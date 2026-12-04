/**
 * Versioned localStorage cache for i18n resources, shared by every Conexys
 * frontend (admin, home and plugins).
 *
 * The cached blob is invalidated when the stored signature no longer matches
 * the current backend one (app version + installed language versions), instead
 * of relying only on the 24h TTL. Update screens should call `clearI18nCache()`
 * before reloading so new translations are fetched immediately.
 *
 * Namespaces:
 * - No namespace: shared keys (`app_i18n_cache`), used by apps served from the
 *   same origin that fetch the same payload (admin and home).
 * - `namespace`: isolated keys (`app_i18n_cache:<appId>`), recommended for
 *   plugins so one plugin cannot invalidate or overwrite another's blob.
 */

export const I18N_CACHE_KEY = 'app_i18n_cache';
export const I18N_CACHE_TIMESTAMP_KEY = 'app_i18n_cache_timestamp';
export const I18N_CACHE_SIGNATURE_KEY = 'app_i18n_cache_signature';
export const I18N_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface I18nCacheKeys {
  key: string;
  timestampKey: string;
  signatureKey: string;
}

export interface I18nCacheEntry<T> {
  resources: T;
  timestamp: number;
  signature: string | null;
}

export interface I18nLanguageVersion {
  dir?: string | null;
  tag?: string | null;
  name?: string | null;
  native_name?: string | null;
  version?: string | null;
}

/**
 * Returns the storage keys for a namespace. An empty namespace returns the
 * shared keys, so existing admin caches keep working after the move to the
 * shared library.
 */
export const getI18nCacheKeys = (namespace?: string | null): I18nCacheKeys => {
  const suffix = String(namespace ?? '').trim();
  if (!suffix) {
    return {
      key: I18N_CACHE_KEY,
      timestampKey: I18N_CACHE_TIMESTAMP_KEY,
      signatureKey: I18N_CACHE_SIGNATURE_KEY,
    };
  }
  return {
    key: `${I18N_CACHE_KEY}:${suffix}`,
    timestampKey: `${I18N_CACHE_TIMESTAMP_KEY}:${suffix}`,
    signatureKey: `${I18N_CACHE_SIGNATURE_KEY}:${suffix}`,
  };
};

/**
 * Builds the version signature: `v1|<appVersion>|<dir:version|...>`.
 *
 * The caller fetches the app version (`settings.version`) and the installed
 * languages (`getlanguages`) with its own HTTP client; this helper only
 * normalises them, so it stays free of axios/URL coupling.
 *
 * Returns `null` when the data needed to sign is missing, which tells the
 * consumer to fall back to TTL-only caching.
 */
export const buildI18nCacheSignature = (
  appVersion: string | null | undefined,
  languages: I18nLanguageVersion[] | null | undefined,
): string | null => {
  if (appVersion == null || !Array.isArray(languages)) return null;

  const languageSignature = languages
    .map(
      (language) =>
        `${language.dir ?? language.tag ?? language.name ?? ''}:${
          language.version ?? ''
        }`,
    )
    .sort()
    .join('|');

  return `v1|${String(appVersion).trim()}|${languageSignature}`;
};

export const readI18nCache = <T>(
  namespace?: string | null,
): I18nCacheEntry<T> | null => {
  try {
    const { key, timestampKey, signatureKey } = getI18nCacheKeys(namespace);
    const raw = localStorage.getItem(key);
    const timestamp = Number(localStorage.getItem(timestampKey));
    const signature = localStorage.getItem(signatureKey);

    if (!raw || !Number.isFinite(timestamp) || timestamp <= 0) return null;

    return {
      resources: JSON.parse(raw) as T,
      timestamp,
      signature,
    };
  } catch {
    return null;
  }
};

export const isI18nCacheUsable = (
  entry: I18nCacheEntry<unknown>,
  currentSignature: string | null,
): boolean => {
  const age = Date.now() - entry.timestamp;
  if (!Number.isFinite(age) || age < 0 || age > I18N_CACHE_TTL_MS) {
    return false;
  }

  // When the backend signature is available it must match. If the signature
  // request failed (null), fall back to the TTL so an offline boot still works.
  if (currentSignature && entry.signature !== currentSignature) {
    return false;
  }

  return true;
};

export const writeI18nCache = <T>(
  resources: T,
  signature: string | null,
  namespace?: string | null,
): void => {
  try {
    const { key, timestampKey, signatureKey } = getI18nCacheKeys(namespace);
    localStorage.setItem(key, JSON.stringify(resources));
    localStorage.setItem(timestampKey, Date.now().toString());
    if (signature) {
      localStorage.setItem(signatureKey, signature);
    } else {
      localStorage.removeItem(signatureKey);
    }
  } catch {
    // Storage can be full or disabled; logging must keep working without cache.
  }
};

export const clearI18nCache = (namespace?: string | null): void => {
  try {
    const { key, timestampKey, signatureKey } = getI18nCacheKeys(namespace);
    localStorage.removeItem(key);
    localStorage.removeItem(timestampKey);
    localStorage.removeItem(signatureKey);
  } catch {
    // ignore
  }
};
