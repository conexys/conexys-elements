/**
 * F1.10 — Lectura de permisos efectivos del plugin (`GET /restapi/plugin/permissions`).
 *
 * Usa el mismo esquema de sesión por cookie que `createPluginClient`
 * (`credentials: 'include'`, `X-CSRF-Token`/`X-Session-ID`/`X-Fingerprint`).
 */

import { PluginApiError, PluginPermissionError } from './client';
import type { PluginPermissionSummary } from './controllers';

export interface PluginPermissionsRequest {
  plugin: string;
  baseUrl?: string;
  fingerprint?: string;
  sessionId?: string;
  csrfToken?: string;
  fetchImpl?: typeof fetch;
}

function readCookie(name: string): string {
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

function messageFromPayload(payload: any, fallback: string): string {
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

export async function fetchPluginPermissions(
  options: PluginPermissionsRequest,
): Promise<PluginPermissionSummary> {
  if (!options?.plugin) {
    throw new PluginApiError(
      400,
      'invalid_permissions_request',
      'plugin is required',
    );
  }
  const baseUrl = (options.baseUrl ?? '/restapi').replace(/\/+$/, '');
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => fetch(input, init));
  const sessionId = options.sessionId ?? readCookie('cx_session');
  const csrfToken = options.csrfToken ?? readCookie('csrf_token');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Session-Type': 'cookie',
  };
  if (sessionId) headers['X-Session-ID'] = sessionId;
  if (options.fingerprint) headers['X-Fingerprint'] = options.fingerprint;
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;

  let response: Response;
  try {
    response = await fetchImpl(
      `${baseUrl}/plugin/permissions?plugin=${encodeURIComponent(options.plugin)}`,
      { method: 'GET', credentials: 'include', headers },
    );
  } catch (error: any) {
    throw new PluginApiError(
      0,
      'network_error',
      error?.message || 'Network error calling plugin permissions',
      null,
    );
  }

  const text = await response.text().catch(() => '');
  let payload: any = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  const bodyCode = Number(payload?.code ?? payload?.statusCode);
  const status =
    response.status >= 400
      ? response.status
      : Number.isFinite(bodyCode) && bodyCode >= 400
        ? bodyCode
        : response.status;
  if (!response.ok || status >= 400) {
    const message = messageFromPayload(
      payload,
      `Plugin permissions request failed (${status})`,
    );
    if (status === 403) {
      throw new PluginPermissionError(
        403,
        'permission_denied',
        message,
        payload,
      );
    }
    throw new PluginApiError(status, `http_${status}`, message, payload);
  }
  const data = payload?.data;
  if (!data || typeof data !== 'object' || !data.effective) {
    throw new PluginApiError(
      response.status,
      'invalid_permissions_response',
      'Invalid plugin permissions response',
      payload,
    );
  }
  return data as PluginPermissionSummary;
}
