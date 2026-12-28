/**
 * F1.12 — Servicio de auditoría del SDK de plugins.
 *
 * Cliente de solo lectura de `GET /restapi/audit/events`,
 * `GET /restapi/audit/events/:id` y `GET /restapi/audit/export` (CSV/JSON).
 * La escritura no se expone por HTTP: solo la hacen los servicios internos.
 *
 * La lógica de filtros, permisos y diff vive en funciones puras para poder
 * probarla en Node sin React. El componente `PluginAuditView` la consume.
 */

import { PluginApiError, PluginPermissionError } from './client';
import {
  buildPluginServiceHeaders,
  messageFromPayload,
  parsePluginServicePayload,
  pluginApiBaseUrl,
  unwrapPluginServiceData,
  type PluginServiceConnection,
} from './http';

/* ==========================================================================
 * Tipos públicos
 * ========================================================================== */

export interface PluginAuditFilters {
  module?: string;
  action?: string;
  actor?: string;
  entity_type?: string;
  entity_id?: string;
  date_from?: string;
  date_to?: string;
  /** `true`/`'1'` ordena ascendente por fecha (por defecto descendente). */
  ascending?: boolean | string;
}

export interface PluginAuditEventListItem {
  id: number | string;
  created_at: string;
  actor_id: string | null;
  actor_username: string | null;
  actor_type: string | null;
  module: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  changed_fields: string[];
  ip: string | null;
}

export interface PluginAuditEventDetail extends PluginAuditEventListItem {
  before_json: Record<string, any> | null;
  after_json: Record<string, any> | null;
  meta_json: Record<string, any> | null;
}

export interface PluginAuditEventPage {
  items: PluginAuditEventListItem[];
  total: number;
  page: number;
  per_page: number;
}

export interface PluginAuditExportResult {
  blob: Blob;
  filename: string;
  truncated: boolean;
  count: number;
}

export interface PluginAuditDiffRow {
  key: string;
  before: any;
  after: any;
  changed: boolean;
}

export type PluginAuditServiceOptions = PluginServiceConnection;

export interface PluginAuditService {
  list(
    filters?: PluginAuditFilters,
    page?: number,
    perPage?: number,
  ): Promise<PluginAuditEventPage>;
  get(id: number | string): Promise<PluginAuditEventDetail>;
  export(
    filters: PluginAuditFilters | undefined,
    format: 'csv' | 'json',
    limit?: number,
  ): Promise<PluginAuditExportResult>;
}

/* ==========================================================================
 * Utilidades puras
 * ========================================================================== */

/** Limpia filtros vacíos y normaliza `ascending` a `'0'|'1'` para el DTO. */
export function buildAuditQueryParams(
  filters: PluginAuditFilters | undefined,
): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(filters ?? {})) {
    if (value === undefined || value === null) continue;
    if (key === 'ascending') {
      if (value === true || value === '1' || value === 'true')
        params.ascending = '1';
      continue;
    }
    if (String(value).trim() !== '') params[key] = String(value).trim();
  }
  return params;
}

/** Diff legible antes/después por campo (ignora `id` y campos de sistema). */
export function buildAuditDiff(
  before: Record<string, any> | null | undefined,
  after: Record<string, any> | null | undefined,
  ignore: string[] = ['id', '_row_version'],
): PluginAuditDiffRow[] {
  const left = before ?? {};
  const right = after ?? {};
  const ignored = new Set(ignore);
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  const rows: PluginAuditDiffRow[] = [];
  for (const key of Array.from(keys).sort()) {
    if (ignored.has(key)) continue;
    const a = left[key];
    const b = right[key];
    rows.push({
      key,
      before: a,
      after: b,
      changed: JSON.stringify(a) !== JSON.stringify(b),
    });
  }
  return rows;
}

/** Nombre del fichero exportado a partir de `Content-Disposition`. */
export function auditExportFilename(
  disposition: string | undefined,
  format: 'csv' | 'json',
): string {
  const match = /filename="?([^";]+)"?/i.exec(disposition ?? '');
  return match?.[1] ?? `audit.${format}`;
}

/** Permisos de auditoría efectivos (`admin.audit_read` / `admin.audit_export`). */
export interface PluginAuditPermissions {
  read: boolean;
  export: boolean;
}

export interface PluginAuditPermissionInput {
  read: boolean | null | undefined;
  export: boolean | null | undefined;
}

export function pluginAuditPermissions(
  input: PluginAuditPermissionInput,
): PluginAuditPermissions {
  return { read: input.read === true, export: input.export === true };
}

/* ==========================================================================
 * Servicio
 * ========================================================================== */

function auditError(
  response: Response,
  payload: any,
  fallback: string,
): PluginApiError {
  const bodyCode = Number(payload?.code ?? payload?.statusCode);
  const status =
    response.status >= 400
      ? response.status
      : Number.isFinite(bodyCode) && bodyCode >= 400
        ? bodyCode
        : response.status;
  const message = messageFromPayload(payload, fallback);
  if (status === 403 || status === 401) {
    return new PluginPermissionError(
      status === 401 ? 403 : status,
      'permission_denied',
      message,
      payload,
    );
  }
  return new PluginApiError(status, `http_${status}`, message, payload);
}

async function auditRequest(
  options: PluginAuditServiceOptions,
  path: string,
  query: Record<string, string>,
  init: { method?: string; accept?: string } = {},
): Promise<Response> {
  const baseUrl = pluginApiBaseUrl(options.baseUrl);
  const qs = new URLSearchParams(query).toString();
  const url = `${baseUrl}${path}${qs ? `?${qs}` : ''}`;
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, initReq) => fetch(input, initReq));
  const headers = buildPluginServiceHeaders(options);
  if (init.accept) headers.Accept = init.accept;
  try {
    return await fetchImpl(url, {
      method: init.method ?? 'GET',
      credentials: 'include',
      headers,
    });
  } catch (error: any) {
    throw new PluginApiError(
      0,
      'network_error',
      error?.message || 'Network error calling audit API',
      null,
    );
  }
}

export function createPluginAuditService(
  options: PluginAuditServiceOptions,
): PluginAuditService {
  const handleJson = async (response: Response, fallback: string) => {
    const payload = await parsePluginServicePayload(response);
    if (!response.ok) {
      throw auditError(response, payload, `${fallback} (${response.status})`);
    }
    return unwrapPluginServiceData(payload);
  };

  return {
    async list(filters = {}, page = 1, perPage = 20) {
      const params = {
        ...buildAuditQueryParams(filters),
        page: String(page),
        per_page: String(perPage),
      };
      const response = await auditRequest(options, '/audit/events', params);
      const data = await handleJson(response, 'Audit request failed');
      return {
        items: Array.isArray(data?.items) ? data.items : [],
        total: Number(data?.total ?? 0),
        page: Number(data?.page ?? page),
        per_page: Number(data?.per_page ?? perPage),
      } as PluginAuditEventPage;
    },

    async get(id: number | string) {
      const response = await auditRequest(
        options,
        `/audit/events/${encodeURIComponent(String(id))}`,
        {},
      );
      return (await handleJson(
        response,
        'Audit detail request failed',
      )) as PluginAuditEventDetail;
    },

    async export(filters = {}, format = 'csv', limit) {
      const params: Record<string, string> = {
        ...buildAuditQueryParams(filters),
        format,
      };
      if (limit !== undefined && Number.isFinite(limit) && limit > 0)
        params.limit = String(Math.floor(limit));
      const accept = format === 'json' ? 'application/json' : 'text/csv';
      const response = await auditRequest(options, '/audit/export', params, {
        accept,
      });
      if (!response.ok) {
        const payload = await parsePluginServicePayload(response);
        throw auditError(
          response,
          payload,
          `Audit export failed (${response.status})`,
        );
      }
      const blob = await response.blob();
      return {
        blob,
        filename: auditExportFilename(
          response.headers?.get?.('content-disposition') ?? undefined,
          format,
        ),
        truncated: response.headers?.get?.('x-audit-export-truncated') === '1',
        count: Number(response.headers?.get?.('x-audit-export-count') ?? 0),
      } as PluginAuditExportResult;
    },
  };
}
