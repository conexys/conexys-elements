/**
 * F1.9 — Cliente tipado de Plugin API (`createPluginClient`).
 *
 * Concurrencia: envía `If-Match` (y `etag` en el body como respaldo) cuando el
 * llamador aporta el ETag leído, y devuelve `{ data, etag }`.
 * Errores tipados: `PluginApiError`, `PluginPermissionError` (403),
 * `PluginConflictError` (409 con payload de conflicto) y
 * `PluginValidationError` (422 con campos/motivo de guarda o formato).
 *
 * No gestiona auth por sí mismo: usa cookies del navegador
 * (`credentials: 'include'`) y lee los mismos valores que `authStorage`
 * (cookie `csrf_token` para CSRF y cookie `cx_session` para la sesión; el
 * llamador puede pasarlos explícitamente si su flujo los tiene en memoria).
 */

import type { PluginConflictPayload } from '../utilities/pluginEtag';
import { extractPluginConflict } from '../utilities/pluginEtag';

/* ==========================================================================
 * Tipos públicos
 * ========================================================================== */

export interface PluginClientOptions<
  TTables extends Record<string, any> = Record<string, any>,
> {
  /** Slug/identificador del plugin (p. ej. `gestionactualizaciones`). */
  plugin: string;
  /** Base de la API (por defecto `/restapi`). */
  baseUrl?: string;
  /** Huella del dispositivo (si falta, no se envía). */
  fingerprint?: string;
  /** Id de sesión (si falta, se lee de authStorage). */
  sessionId?: string;
  /** Token CSRF (si falta, se lee de la cookie vía authStorage). */
  csrfToken?: string;
  /** `fetch` inyectable para tests. */
  fetchImpl?: typeof fetch;
  /** Cabeceras extra para todas las peticiones. */
  headers?: Record<string, string>;
  /** Credenciales de fetch (por defecto `include`). */
  credentials?: RequestCredentials;
  /** Mapa de tipos por tabla (solo tipos; no se usa en runtime). */
  tables?: TTables;
}

export interface PluginListQuery {
  filters?: Record<string, any> | string;
  orderBy?: string;
  orderDir?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
  id?: string | number;
}

export interface PluginListResult<Row> {
  records: Row[];
  count?: number;
  etag?: string | null;
  revisionsEnabled?: boolean;
  redactedColumns?: string[];
}

export interface PluginRecordResult<Row> {
  data: Row | null;
  etag: string | null;
}

export interface PluginWriteResult<Data> {
  data: Data;
  etag: string | null;
}

export interface PluginSearchParams {
  search: string;
  fields?: string[] | string;
  limit?: number;
  offset?: number;
}

export interface PluginSearchResult<Row> {
  records: Row[];
  count: number;
  etag?: string | null;
}

export interface PluginCreateResponse {
  id: number;
  result?: string;
  etag?: string;
  version?: number;
  updated_at?: string;
  [key: string]: any;
}

export interface PluginMutationResponse {
  affected?: number;
  changed?: number;
  result?: string;
  etag?: string;
  version?: number;
  updated_at?: string;
  [key: string]: any;
}

/* ==========================================================================
 * Errores tipados
 * ========================================================================== */

export interface PluginValidationIssue {
  field?: string;
  code?: string;
  message?: string;
  reason?: string;
  [key: string]: any;
}

export class PluginApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly payload: any;

  constructor(
    status: number,
    code: string,
    message: string,
    payload: any = null,
  ) {
    super(message);
    this.name = 'PluginApiError';
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export class PluginPermissionError extends PluginApiError {
  constructor(
    status: number,
    code: string,
    message: string,
    payload: any = null,
  ) {
    super(status, code, message, payload);
    this.name = 'PluginPermissionError';
  }
}

export class PluginConflictError extends PluginApiError {
  readonly conflict: PluginConflictPayload | null;
  readonly token: PluginConflictPayload['token'] | null;
  readonly submitted: Record<string, any> | null;
  readonly current: Record<string, any> | null;

  constructor(
    message: string,
    payload: any,
    conflict: PluginConflictPayload | null,
  ) {
    super(
      409,
      typeof payload?.error === 'string' && payload.error.trim() !== ''
        ? payload.error
        : 'conflict',
      message,
      payload,
    );
    this.name = 'PluginConflictError';
    this.conflict = conflict;
    this.token = conflict?.token ?? null;
    this.submitted = conflict?.submitted ?? null;
    this.current = conflict?.current ?? null;
  }
}

export class PluginValidationError extends PluginApiError {
  readonly field: string | null;
  readonly fields: string[];
  readonly reason: string | null;
  readonly validationCode: string | null;
  readonly errors: PluginValidationIssue[];

  constructor(message: string, payload: any) {
    super(422, 'validation_error', message, payload);
    this.name = 'PluginValidationError';
    const field = typeof payload?.field === 'string' ? payload.field : null;
    const fields = Array.isArray(payload?.fields)
      ? payload.fields.filter(
          (value: unknown): value is string => typeof value === 'string',
        )
      : [];
    this.field = field;
    this.fields = fields;
    this.reason = typeof payload?.reason === 'string' ? payload.reason : null;
    this.validationCode =
      typeof payload?.error === 'string'
        ? payload.error
        : typeof payload?.errorKey === 'string'
          ? payload.errorKey
          : null;
    const issues = Array.isArray(payload?.errors) ? payload.errors : [];
    this.errors =
      issues.length > 0
        ? issues
        : fields.map((name: string) => ({ field: name }));
  }
}

/* ==========================================================================
 * Tipos por tabla (genéricos; compatible con `PluginTables` generado)
 * ========================================================================== */

type RowOf<T> = T extends { row: infer R } ? R : T;
type CreateOf<T> = T extends { createInput: infer C } ? C : Partial<RowOf<T>>;
type UpdateOf<T> = T extends { updateInput: infer U } ? U : Partial<RowOf<T>>;
type FiltersOf<T> = T extends { filters: infer F } ? F : Record<string, any>;

export interface PluginClient<
  TTables extends Record<string, any> = Record<string, any>,
> {
  list<T extends keyof TTables & string>(
    table: T,
    query?: PluginListQuery,
  ): Promise<PluginListResult<RowOf<TTables[T]>>>;
  get<T extends keyof TTables & string>(
    table: T,
    id: string | number,
  ): Promise<PluginRecordResult<RowOf<TTables[T]>>>;
  create<T extends keyof TTables & string>(
    table: T,
    data: CreateOf<TTables[T]>,
  ): Promise<PluginWriteResult<PluginCreateResponse>>;
  update<T extends keyof TTables & string>(
    table: T,
    id: string | number,
    data: UpdateOf<TTables[T]>,
    options?: { etag?: string | null },
  ): Promise<PluginWriteResult<PluginMutationResponse>>;
  remove<T extends keyof TTables & string>(
    table: T,
    id: string | number,
    options?: { etag?: string | null },
  ): Promise<PluginWriteResult<PluginMutationResponse>>;
  search<T extends keyof TTables & string>(
    table: T,
    params: PluginSearchParams,
  ): Promise<PluginSearchResult<RowOf<TTables[T]>>>;
  count<T extends keyof TTables & string>(
    table: T,
    filters?: FiltersOf<TTables[T]> | Record<string, any>,
  ): Promise<number>;
}

/* ==========================================================================
 * Helpers internos
 * ========================================================================== */

function readCookie(name: string): string {
  try {
    const cookie = (globalThis as any)?.document?.cookie;
    if (typeof cookie !== 'string' || cookie === '') return '';
    for (const part of cookie.split(';')) {
      const index = part.indexOf('=');
      if (index < 0) continue;
      const key = part.slice(0, index).trim();
      if (key !== name) continue;
      const raw = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  } catch {
    // Entornos sin document (SSR/tests): el llamador pasa la sesión/CSRF.
  }
  return '';
}

// Mismos nombres de cookie que lee `authStorage` (modo cookie, VIII-C4).
function readDefaultSessionId(): string {
  return readCookie('cx_session');
}

function readDefaultCsrfToken(): string {
  return readCookie('csrf_token');
}

function serializeFilters(filters: unknown): string | undefined {
  if (filters === undefined || filters === null) return undefined;
  if (typeof filters === 'string') return filters;
  try {
    return JSON.stringify(filters);
  } catch {
    return undefined;
  }
}

function toQueryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function messageFromPayload(payload: any, fallback: string): string {
  const candidates = [payload?.message, payload?.error, payload?.errorKey];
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

function resolveStatus(response: Response, payload: any): number {
  if (response.status >= 400) return response.status;
  const code = Number(payload?.code ?? payload?.statusCode);
  if (Number.isFinite(code) && code >= 400) return code;
  return response.status;
}

function buildError(status: number, payload: any): PluginApiError {
  const fallback = `Plugin API request failed (${status})`;
  const message = messageFromPayload(payload, fallback);
  const code =
    typeof payload?.error === 'string' && payload.error.trim() !== ''
      ? payload.error
      : status === 409
        ? 'conflict'
        : status === 422
          ? 'validation_error'
          : `http_${status}`;
  if (status === 422) return new PluginValidationError(message, payload);
  if (status === 409) {
    const conflict = extractPluginConflict({
      response: { status: 409, data: payload },
    });
    return new PluginConflictError(message, payload, conflict);
  }
  if (status === 403)
    return new PluginPermissionError(status, code, message, payload);
  return new PluginApiError(status, code, message, payload);
}

function pickEtag(
  response: Response,
  payload: any,
  record?: any,
): string | null {
  const header = response.headers?.get?.('etag');
  if (typeof header === 'string' && header.trim() !== '') return header.trim();
  if (
    typeof payload?.data?.etag === 'string' &&
    payload.data.etag.trim() !== ''
  ) {
    return payload.data.etag;
  }
  if (typeof payload?.etag === 'string' && payload.etag.trim() !== '')
    return payload.etag;
  if (typeof record?.etag === 'string' && record.etag.trim() !== '')
    return record.etag;
  return null;
}

/* ==========================================================================
 * Factory
 * ========================================================================== */

export function createPluginClient<
  TTables extends Record<string, any> = Record<string, any>,
>(options: PluginClientOptions<TTables>): PluginClient<TTables> {
  if (!options?.plugin || typeof options.plugin !== 'string') {
    throw new PluginApiError(
      400,
      'invalid_client_options',
      'createPluginClient requires a plugin name',
    );
  }
  const baseUrl = (options.baseUrl ?? '/restapi').replace(/\/+$/, '');
  const credentials = options.credentials ?? 'include';
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => fetch(input, init));

  const buildHeaders = (
    method: string,
    etag?: string | null,
  ): Record<string, string> => {
    const sessionId = options.sessionId ?? readDefaultSessionId();
    const csrfToken = options.csrfToken ?? readDefaultCsrfToken();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Session-Type': 'cookie',
    };
    if (sessionId) headers['X-Session-ID'] = sessionId;
    if (options.fingerprint) headers['X-Fingerprint'] = options.fingerprint;
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
    }
    if (etag) headers['If-Match'] = etag;
    Object.assign(headers, options.headers ?? {});
    return headers;
  };

  const request = async (
    method: 'GET' | 'POST' | 'DELETE',
    endpoint: string,
    args: {
      query?: Record<string, unknown>;
      body?: Record<string, any>;
      etag?: string | null;
    } = {},
  ): Promise<{ payload: any; etag: string | null }> => {
    const url = `${baseUrl}/${endpoint}${toQueryString(args.query ?? {})}`;
    const body = args.body !== undefined ? { ...args.body } : undefined;
    if (body && args.etag) body.etag = args.etag;

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        credentials,
        headers: buildHeaders(method, args.etag),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch (networkError: any) {
      throw new PluginApiError(
        0,
        'network_error',
        networkError?.message || 'Network error calling Plugin API',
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

    const status = resolveStatus(response, payload);
    if (!response.ok || status >= 400) {
      throw buildError(status, payload);
    }

    return { payload, etag: pickEtag(response, payload) };
  };

  const client: PluginClient<TTables> = {
    async list(table, query = {}) {
      const { payload, etag } = await request('GET', 'plugin/get', {
        query: {
          plugin: options.plugin,
          table: String(table),
          id: query.id,
          filters: serializeFilters(query.filters),
          orderBy: query.orderBy,
          orderDir: query.orderDir,
          limit: query.limit,
          offset: query.offset,
        },
      });
      const data = payload?.data ?? {};
      return {
        records: Array.isArray(data.records) ? data.records : [],
        ...(typeof data.count === 'number' ? { count: data.count } : {}),
        etag,
        ...(data.revisionsEnabled === true ? { revisionsEnabled: true } : {}),
        ...(Array.isArray(data.redactedColumns)
          ? { redactedColumns: data.redactedColumns }
          : {}),
      };
    },

    async get(table, id) {
      const { payload, etag } = await request('GET', 'plugin/get', {
        query: { plugin: options.plugin, table: String(table), id: String(id) },
      });
      const data = payload?.data ?? {};
      const records = Array.isArray(data.records) ? data.records : [];
      const record = records.length > 0 ? records[0] : null;
      const finalEtag =
        etag ??
        (typeof data.etag === 'string' ? data.etag : null) ??
        (typeof record?.etag === 'string' ? record.etag : null);
      return { data: record, etag: finalEtag };
    },

    async create(table, data) {
      const { payload, etag } = await request('POST', 'plugin/create', {
        body: { plugin: options.plugin, table: String(table), data },
      });
      return { data: payload?.data ?? {}, etag };
    },

    async update(table, id, data, updateOptions = {}) {
      const etag = updateOptions.etag ?? null;
      const { payload, etag: responseEtag } = await request(
        'POST',
        'plugin/update',
        {
          body: {
            plugin: options.plugin,
            table: String(table),
            id: typeof id === 'number' ? id : Number(id),
            data,
          },
          etag,
        },
      );
      return { data: payload?.data ?? {}, etag: responseEtag };
    },

    async remove(table, id, removeOptions = {}) {
      const etag = removeOptions.etag ?? null;
      const { payload, etag: responseEtag } = await request(
        'DELETE',
        'plugin/delete',
        {
          body: {
            plugin: options.plugin,
            table: String(table),
            id: typeof id === 'number' ? id : Number(id),
          },
          etag,
        },
      );
      return { data: payload?.data ?? {}, etag: responseEtag };
    },

    async search(table, params) {
      const fields = Array.isArray(params.fields)
        ? params.fields.join(',')
        : params.fields;
      const { payload, etag } = await request('GET', 'plugin/search', {
        query: {
          plugin: options.plugin,
          table: String(table),
          search: params.search,
          fields,
          limit: params.limit,
          offset: params.offset,
        },
      });
      const data = payload?.data ?? {};
      const records = Array.isArray(data.records) ? data.records : [];
      return {
        records,
        count: typeof data.count === 'number' ? data.count : records.length,
        etag,
      };
    },

    async count(table, filters) {
      const { payload } = await request('GET', 'plugin/count', {
        query: {
          plugin: options.plugin,
          table: String(table),
          filters: serializeFilters(filters),
        },
      });
      return Number(payload?.data?.count ?? 0);
    },
  };

  return client;
}
