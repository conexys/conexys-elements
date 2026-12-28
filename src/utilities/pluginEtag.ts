/**
 * F0.15 — token de concurrencia opaco para clientes de Plugin API.
 *
 * El backend devuelve un ETag fuerte (`"<id>-<_row_version>"`) y mantiene
 * `version`/`updated_at` como compatibilidad legacy. El cliente prioriza el
 * ETag y cae a los tokens legacy cuando el backend todavía no lo expone.
 */

export interface PluginConcurrencyToken {
  etag?: string;
  version?: number;
  updated_at?: string;
}

export interface PluginConflictToken {
  field: 'version' | 'updated_at' | 'etag' | '_row_version';
  submitted: number | string;
  current: number | string;
}

export interface PluginConflictPayload {
  token: PluginConflictToken;
  submitted: Record<string, any>;
  current: Record<string, any>;
}

/** Extrae el token de un registro o de la respuesta de una escritura. */
export function extractPluginConcurrencyToken(
  record: Record<string, any> | null | undefined,
): PluginConcurrencyToken | null {
  if (!record) return null;
  if (typeof record.etag === 'string' && record.etag.trim() !== '') {
    return { etag: record.etag };
  }
  if (typeof record.version === 'number') return { version: record.version };
  if (typeof record.updated_at === 'string' && record.updated_at !== '') {
    return { updated_at: record.updated_at };
  }
  return null;
}

/**
 * Campos de concurrencia que viajan en el nivel superior del body (nunca dentro
 * de `data`). Prefiere `etag`; conserva legacy si el backend aún no lo da.
 */
export function buildPluginConcurrencyFields(
  token?: PluginConcurrencyToken | null,
): Record<string, string | number> {
  const fields: Record<string, string | number> = {};
  if (!token) return fields;
  if (typeof token.etag === 'string' && token.etag.trim() !== '') {
    fields.etag = token.etag;
  }
  if (typeof token.version === 'number') fields.version = token.version;
  if (typeof token.updated_at === 'string' && token.updated_at !== '') {
    fields.updated_at = token.updated_at;
  }
  return fields;
}

function responseStatus(error: any): number | null {
  const status = error?.response?.status ?? error?.status;
  return typeof status === 'number' ? status : null;
}

/** 409 de bloqueo optimista con payload utilizable por el diálogo de conflicto. */
export function extractPluginConflict(
  error: any,
): PluginConflictPayload | null {
  if (responseStatus(error) !== 409) return null;
  const data = error?.response?.data;
  if (!data || typeof data !== 'object' || !data.token || !data.current)
    return null;
  return {
    token: data.token,
    submitted: data.submitted ?? data?.response?.data?.submitted ?? {},
    current: data.current,
  };
}

/** 422 de guardas declarativas (validación semántica del registro). */
export function isPluginValidationError(error: any): boolean {
  return responseStatus(error) === 422;
}

/** Mensaje legible de un error 422/400/403 sin volcar valores sensibles. */
export function extractPluginErrorMessage(error: any): string {
  const data = error?.response?.data;
  const candidates = [data?.message, data?.error, error?.message];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim() !== '')
      return candidate.trim();
    if (Array.isArray(candidate)) {
      const joined = candidate
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
        .join('. ');
      if (joined) return joined;
    }
  }
  return '';
}
