/**
 * F1.13 — Servicio de revisiones del SDK de plugins.
 *
 * Cliente de `GET /restapi/plugin/revisions` y
 * `POST /restapi/plugin/revisions/:id/restore` (restauración con motivo).
 * Las columnas sensibles no las envía el backend (se redactan/depuran en
 * origen); este cliente solo muestra lo que recibe.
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
import {
  pluginPermissionAllows,
  type PluginPermissionSummary,
} from './controllers';

/* ==========================================================================
 * Tipos públicos
 * ========================================================================== */

export interface PluginRevision {
  id: number;
  action: string;
  changed_by: string | null;
  changed_at: string;
  reason: string | null;
  snapshot: Record<string, any> | null;
}

export interface PluginRevisionPage {
  revisions: PluginRevision[];
  count: number;
  limit: number;
  offset: number;
}

export interface PluginRevisionRestoreResult {
  restored: boolean;
  revisionId: number;
  newRevisionId?: number;
  affected?: number;
  etag?: string;
  version?: number;
  updated_at?: string;
}

export interface PluginRevisionDiffRow {
  key: string;
  current: any;
  revision: any;
  changed: boolean;
}

export interface PluginRevisionPermissions {
  read: boolean;
  restore: boolean;
}

export type PluginRevisionServiceOptions = PluginServiceConnection & {
  /** Slug/nombre del plugin. */
  plugin: string;
};

export interface PluginRevisionService {
  list(
    table: string,
    recordId: string | number,
    options?: { limit?: number; offset?: number },
  ): Promise<PluginRevisionPage>;
  restore(
    table: string,
    revisionId: number,
    recordId: string | number,
    reason?: string,
    options?: { etag?: string },
  ): Promise<PluginRevisionRestoreResult>;
}

/* ==========================================================================
 * Utilidades puras
 * ========================================================================== */

/** Permisos de revisiones derivados del resumen efectivo del plugin. */
export function pluginRevisionPermissions(
  summary: PluginPermissionSummary | null | undefined,
): PluginRevisionPermissions {
  return {
    read: pluginPermissionAllows(summary, 'revisions.read'),
    restore: pluginPermissionAllows(summary, 'revisions.restore'),
  };
}

/** Diff entre el registro vivo y el snapshot de una revisión. */
export function buildRevisionDiff(
  current: Record<string, any> | null | undefined,
  snapshot: Record<string, any> | null | undefined,
  ignore: string[] = ['id', '_row_version'],
): PluginRevisionDiffRow[] {
  const live = current ?? {};
  const historic = snapshot ?? {};
  const ignored = new Set(ignore);
  const keys = new Set([...Object.keys(live), ...Object.keys(historic)]);
  const rows: PluginRevisionDiffRow[] = [];
  for (const key of Array.from(keys).sort()) {
    if (ignored.has(key)) continue;
    const a = live[key];
    const b = historic[key];
    rows.push({
      key,
      current: a,
      revision: b,
      changed: JSON.stringify(a) !== JSON.stringify(b),
    });
  }
  return rows;
}

/* ==========================================================================
 * Servicio
 * ========================================================================== */

function revisionError(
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

export function createPluginRevisionService(
  options: PluginRevisionServiceOptions,
): PluginRevisionService {
  if (!options?.plugin) {
    throw new PluginApiError(
      400,
      'invalid_revision_request',
      'plugin is required',
    );
  }
  const baseUrl = pluginApiBaseUrl(options.baseUrl);
  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => fetch(input, init));

  return {
    async list(table, recordId, listOptions = {}) {
      const params = new URLSearchParams({
        plugin: options.plugin,
        table,
        recordId: String(recordId),
      });
      if (listOptions.limit !== undefined)
        params.set('limit', String(listOptions.limit));
      if (listOptions.offset !== undefined)
        params.set('offset', String(listOptions.offset));
      let response: Response;
      try {
        response = await fetchImpl(
          `${baseUrl}/plugin/revisions?${params.toString()}`,
          {
            method: 'GET',
            credentials: 'include',
            headers: buildPluginServiceHeaders(options),
          },
        );
      } catch (error: any) {
        throw new PluginApiError(
          0,
          'network_error',
          error?.message || 'Network error calling plugin revisions',
          null,
        );
      }
      const payload = await parsePluginServicePayload(response);
      if (!response.ok) {
        throw revisionError(
          response,
          payload,
          `Plugin revisions request failed (${response.status})`,
        );
      }
      const data = unwrapPluginServiceData(payload) ?? {};
      return {
        revisions: Array.isArray(data.revisions) ? data.revisions : [],
        count: Number(data.count ?? 0),
        limit: Number(data.limit ?? listOptions.limit ?? 20),
        offset: Number(data.offset ?? listOptions.offset ?? 0),
      } as PluginRevisionPage;
    },

    async restore(table, revisionId, recordId, reason, restoreOptions = {}) {
      const body: Record<string, any> = {
        plugin: options.plugin,
        table,
        recordId,
      };
      if (reason !== undefined && reason !== null && reason.trim() !== '')
        body.reason = reason.trim();
      if (restoreOptions.etag) body.etag = restoreOptions.etag;
      let response: Response;
      try {
        response = await fetchImpl(
          `${baseUrl}/plugin/revisions/${encodeURIComponent(String(revisionId))}/restore`,
          {
            method: 'POST',
            credentials: 'include',
            headers: buildPluginServiceHeaders(options, { json: true }),
            body: JSON.stringify(body),
          },
        );
      } catch (error: any) {
        throw new PluginApiError(
          0,
          'network_error',
          error?.message || 'Network error restoring plugin revision',
          null,
        );
      }
      const payload = await parsePluginServicePayload(response);
      if (!response.ok) {
        throw revisionError(
          response,
          payload,
          `Plugin revision restore failed (${response.status})`,
        );
      }
      const data = unwrapPluginServiceData(payload) ?? {};
      return {
        restored: data.restored === true,
        revisionId: Number(data.revisionId ?? revisionId),
        newRevisionId:
          data.newRevisionId === undefined
            ? undefined
            : Number(data.newRevisionId),
        affected:
          data.affected === undefined ? undefined : Number(data.affected),
        etag: typeof data.etag === 'string' ? data.etag : undefined,
        version: typeof data.version === 'number' ? data.version : undefined,
        updated_at:
          typeof data.updated_at === 'string' ? data.updated_at : undefined,
      } as PluginRevisionRestoreResult;
    },
  };
}
