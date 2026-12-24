/**
 * S10 — Utilidades HTTP compartidas por los servicios del SDK de plugins
 * (auditoría, revisiones y uploads).
 *
 * Reutiliza el mismo esquema de sesión que `createPluginClient`
 * (`credentials: 'include'`, cookies `cx_session`/`csrf_token` y cabeceras
 * `X-CSRF-Token`/`X-Session-ID`/`X-Fingerprint`). No gestiona login.
 */

export interface PluginServiceConnection {
  /** Base de la API (por defecto `/restapi`). */
  baseUrl?: string;
  /** Huella del dispositivo (si falta, no se envía). */
  fingerprint?: string;
  /** Id de sesión (si falta, se lee de la cookie `cx_session`). */
  sessionId?: string;
  /** Token CSRF (si falta, se lee de la cookie `csrf_token`). */
  csrfToken?: string;
  /** `fetch` inyectable para tests. */
  fetchImpl?: typeof fetch;
  /** Cabeceras extra para todas las peticiones. */
  headers?: Record<string, string>;
}

export function readCookieValue(name: string): string {
  try {
    const cookie = (globalThis as any)?.document?.cookie;
    if (typeof cookie !== 'string' || cookie === '') return '';
    for (const part of cookie.split(';')) {
      const index = part.indexOf('=');
      if (index < 0) continue;
      if (part.slice(0, index).trim() !== name) continue;
      const raw = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  } catch {
    // Sin document (SSR/tests): el llamador aporta sessionId/csrfToken.
  }
  return '';
}

export function pluginApiBaseUrl(baseUrl?: string): string {
  return (baseUrl ?? '/restapi').replace(/\/+$/, '');
}

/**
 * Cabeceras de sesión/fingerprint/CSRF. `JSON` es opcional porque las
 * peticiones multipart deben dejar que el navegador fije el boundary.
 */
export function buildPluginServiceHeaders(
  options: PluginServiceConnection,
  opts: { json?: boolean } = {},
): Record<string, string> {
  const sessionId = options.sessionId ?? readCookieValue('cx_session');
  const csrfToken = options.csrfToken ?? readCookieValue('csrf_token');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Session-Type': 'cookie',
    ...(options.headers ?? {}),
  };
  if (opts.json) headers['Content-Type'] = 'application/json';
  if (sessionId) headers['X-Session-ID'] = sessionId;
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  if (options.fingerprint) headers['X-Fingerprint'] = options.fingerprint;
  return headers;
}

export function messageFromPayload(payload: any, fallback: string): string {
  const candidates = [payload?.message, payload?.error];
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
  return fallback;
}

export async function parsePluginServicePayload(
  response: Response,
): Promise<any> {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Payload `{ data: ... }` de las respuestas del backend. */
export function unwrapPluginServiceData(payload: any): any {
  if (payload && typeof payload === 'object' && 'data' in payload)
    return payload.data;
  return payload;
}
