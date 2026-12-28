/**
 * F1.10 — Lógica pura (sin React) de `usePluginCRUD`/`usePluginTable`.
 *
 * Se separa de los hooks para poder probarla con un cliente simulado en Node
 * (paginación, búsqueda, ETag/If-Match, conflicto 409, validación 422 y
 * permisos 403). Los hooks de `hooks.ts` son un envoltorio fino con React.
 */

import type { PluginClient } from './client';
import {
  PluginApiError,
  PluginConflictError,
  PluginPermissionError,
  PluginValidationError,
} from './client';
import type { PluginConflictPayload } from '../utilities/pluginEtag';

export {
  PluginApiError,
  PluginConflictError,
  PluginPermissionError,
  PluginValidationError,
} from './client';

/* ==========================================================================
 * Permisos efectivos (`GET /restapi/plugin/permissions`)
 * ========================================================================== */

export type PluginPermissionScope = 'all' | 'own' | 'none';
export type PluginPermissionAction =
  | 'read'
  | 'create'
  | 'update'
  | 'delete'
  | 'revisions.read'
  | 'revisions.restore';

export interface PluginPermissionSummary {
  plugin: string;
  isSuperadmin: boolean;
  core: Record<string, boolean>;
  module: Record<string, boolean>;
  effective: {
    read: PluginPermissionScope;
    create: PluginPermissionScope;
    update: PluginPermissionScope;
    delete: PluginPermissionScope;
    revisions: { read: boolean; restore: boolean };
  };
  revisions: { read: boolean; restore: boolean };
}

/** Alcance efectivo de una acción de plugin (null si el resumen no la trae). */
export function pluginPermissionScope(
  summary: PluginPermissionSummary | null | undefined,
  action: PluginPermissionAction,
): PluginPermissionScope | null {
  if (!summary) return null;
  if (action === 'revisions.read') {
    return summary.effective?.revisions?.read || summary.revisions?.read
      ? 'all'
      : 'none';
  }
  if (action === 'revisions.restore') {
    return summary.effective?.revisions?.restore || summary.revisions?.restore
      ? 'all'
      : 'none';
  }
  const scope = summary.effective?.[action];
  return scope === 'all' || scope === 'own' || scope === 'none' ? scope : null;
}

/**
 * ¿Permite el resumen la acción? Con `requiredScope: 'all'` exige alcance
 * global; con `'own'` basta con propio (o global). Sin resumen devuelve `true`
 * (desconocido: el backend decide y el hook expone el 403 tipado).
 */
export function pluginPermissionAllows(
  summary: PluginPermissionSummary | null | undefined,
  action: PluginPermissionAction,
  requiredScope?: 'own' | 'all',
): boolean {
  const scope = pluginPermissionScope(summary, action);
  if (scope === null) {
    if (action === 'revisions.read' || action === 'revisions.restore')
      return false;
    return true;
  }
  if (scope === 'none') return false;
  if (requiredScope === 'all') return scope === 'all';
  return true;
}

/* ==========================================================================
 * Store mínimo observable
 * ========================================================================== */

export interface PluginStore<S> {
  getState: () => S;
  subscribe: (listener: () => void) => () => void;
}

function createStore<S extends object>(initial: S) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setState: (patch: Partial<S> | ((prev: S) => Partial<S>)): void => {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      for (const listener of listeners) listener();
    },
  };
}

function isAbortError(error: unknown): boolean {
  return Boolean(
    error && typeof error === 'object' && (error as any).name === 'AbortError',
  );
}

export interface PluginErrorFields {
  error: Error | null;
  conflict: PluginConflictPayload | null;
  validationError: PluginValidationError | null;
  permissionError: PluginPermissionError | null;
}

function emptyErrors(): PluginErrorFields {
  return {
    error: null,
    conflict: null,
    validationError: null,
    permissionError: null,
  };
}

function classifyError(error: unknown): PluginErrorFields {
  if (error instanceof PluginConflictError) {
    return {
      error,
      conflict: error.conflict,
      validationError: null,
      permissionError: null,
    };
  }
  if (error instanceof PluginValidationError) {
    return {
      error,
      conflict: null,
      validationError: error,
      permissionError: null,
    };
  }
  if (error instanceof PluginPermissionError) {
    return {
      error,
      conflict: null,
      validationError: null,
      permissionError: error,
    };
  }
  if (error instanceof PluginApiError) {
    return {
      error,
      conflict: null,
      validationError: null,
      permissionError: null,
    };
  }
  return {
    error: error instanceof Error ? error : new Error(String(error)),
    conflict: null,
    validationError: null,
    permissionError: null,
  };
}

/* ==========================================================================
 * Tabla: paginación, búsqueda, orden, filtros, permisos y errores
 * ========================================================================== */

export interface PluginTableOptions<Filters = Record<string, any>> {
  pageSize?: number;
  filters?: Filters;
  search?: string;
  orderBy?: string;
  orderDir?: 'ASC' | 'DESC';
  permissions?: PluginPermissionSummary | null;
}

export interface PluginTableState<
  Row,
  Filters = Record<string, any>,
> extends PluginErrorFields {
  records: Row[];
  total: number;
  loading: boolean;
  loaded: boolean;
  page: number;
  pageSize: number;
  search: string;
  filters: Filters;
  orderBy?: string;
  orderDir: 'ASC' | 'DESC';
  permissions: PluginPermissionSummary | null;
}

export interface PluginTableActions<Filters = Record<string, any>> {
  load: () => Promise<void>;
  reload: () => Promise<void>;
  setPage: (page: number) => Promise<void>;
  nextPage: () => Promise<void>;
  prevPage: () => Promise<void>;
  setPageSize: (pageSize: number) => Promise<void>;
  setSearch: (search: string) => Promise<void>;
  setFilters: (filters: Filters) => Promise<void>;
  setSort: (
    orderBy: string | undefined,
    orderDir?: 'ASC' | 'DESC',
  ) => Promise<void>;
  setPermissions: (permissions: PluginPermissionSummary | null) => void;
  clearError: () => void;
  dismissConflict: () => void;
  can: (
    action: PluginPermissionAction,
    requiredScope?: 'own' | 'all',
  ) => boolean;
}

export interface PluginTableController<
  Row,
  Filters = Record<string, any>,
> extends PluginStore<PluginTableState<Row, Filters>> {
  actions: PluginTableActions<Filters>;
}

export function createPluginTableController<
  Row = any,
  Filters = Record<string, any>,
>(
  client: PluginClient<any>,
  table: string,
  options: PluginTableOptions<Filters> = {},
): PluginTableController<Row, Filters> {
  const store = createStore<PluginTableState<Row, Filters>>({
    records: [],
    total: 0,
    loading: false,
    loaded: false,
    page: 0,
    pageSize: Math.max(1, options.pageSize ?? 20),
    search: options.search ?? '',
    filters: options.filters ?? ({} as Filters),
    orderBy: options.orderBy,
    orderDir: options.orderDir ?? 'ASC',
    permissions: options.permissions ?? null,
    ...emptyErrors(),
  });

  let sequence = 0;

  const load = async (): Promise<void> => {
    const current = store.getState();
    const requestId = ++sequence;
    store.setState({ loading: true, ...emptyErrors() });
    try {
      const offset = current.page * current.pageSize;
      const query = {
        filters: current.filters as Record<string, any>,
        orderBy: current.orderBy,
        orderDir: current.orderDir,
        limit: current.pageSize,
        offset,
      };
      let records: Row[];
      let total: number;
      if (current.search.trim() !== '') {
        const result = await client.search(table, {
          search: current.search.trim(),
          limit: current.pageSize,
          offset,
        });
        records = result.records as Row[];
        total = result.count;
      } else {
        const result = await client.list(table, query);
        records = result.records as Row[];
        total =
          typeof result.count === 'number' ? result.count : records.length;
      }
      if (requestId !== sequence) return;
      store.setState({
        records,
        total,
        loading: false,
        loaded: true,
        ...emptyErrors(),
      });
    } catch (error) {
      if (requestId !== sequence || isAbortError(error)) return;
      store.setState({ loading: false, ...classifyError(error) });
    }
  };

  const setPage = async (page: number): Promise<void> => {
    const nextPage = Number.isFinite(page) ? Math.max(0, Math.floor(page)) : 0;
    store.setState({ page: nextPage });
    await load();
  };

  const actions: PluginTableActions<Filters> = {
    load,
    reload: load,
    setPage,
    nextPage: async () => {
      const state = store.getState();
      const lastPage = Math.max(0, Math.ceil(state.total / state.pageSize) - 1);
      if (state.page >= lastPage) return;
      await setPage(state.page + 1);
    },
    prevPage: async () => {
      const state = store.getState();
      if (state.page <= 0) return;
      await setPage(state.page - 1);
    },
    setPageSize: async (pageSize: number) => {
      const size = Number.isFinite(pageSize)
        ? Math.max(1, Math.floor(pageSize))
        : 20;
      store.setState({ pageSize: size, page: 0 });
      await load();
    },
    setSearch: async (search: string) => {
      store.setState({ search: search ?? '', page: 0 });
      await load();
    },
    setFilters: async (filters: Filters) => {
      store.setState({ filters: filters ?? ({} as Filters), page: 0 });
      await load();
    },
    setSort: async (orderBy: string | undefined, orderDir?: 'ASC' | 'DESC') => {
      store.setState({
        orderBy,
        ...(orderDir ? { orderDir } : {}),
        page: 0,
      });
      await load();
    },
    setPermissions: (permissions) => {
      store.setState({ permissions });
    },
    clearError: () => {
      store.setState(emptyErrors());
    },
    dismissConflict: () => {
      store.setState({ conflict: null });
    },
    can: (action, requiredScope) => {
      const summary = store.getState().permissions;
      if (!summary) return true;
      return pluginPermissionAllows(summary, action, requiredScope);
    },
  };

  return { getState: store.getState, subscribe: store.subscribe, actions };
}

/* ==========================================================================
 * CRUD: lectura por id, create/update/delete con ETag y errores tipados
 * ========================================================================== */

export interface PluginCrudOptions {
  id?: string | number;
  permissions?: PluginPermissionSummary | null;
}

export interface PluginCrudState<Row = any> extends PluginErrorFields {
  record: Row | null;
  etag: string | null;
  loading: boolean;
  saving: boolean;
  deleting: boolean;
  lastAction: 'load' | 'create' | 'update' | 'remove' | null;
  lastResult: any;
  permissions: PluginPermissionSummary | null;
}

export interface PluginCrudActions<Row = any> {
  load: (id: string | number) => Promise<Row | null>;
  create: (data: any) => Promise<any | null>;
  update: (
    id: string | number,
    data: any,
    options?: { etag?: string | null },
  ) => Promise<any | null>;
  remove: (
    id: string | number,
    options?: { etag?: string | null },
  ) => Promise<any | null>;
  reloadAfterConflict: (id?: string | number) => Promise<Row | null>;
  setRecord: (record: Row | null, etag?: string | null) => void;
  setPermissions: (permissions: PluginPermissionSummary | null) => void;
  clearErrors: () => void;
  clearConflict: () => void;
  can: (
    action: PluginPermissionAction,
    requiredScope?: 'own' | 'all',
  ) => boolean;
}

export interface PluginCrudController<Row = any> extends PluginStore<
  PluginCrudState<Row>
> {
  actions: PluginCrudActions<Row>;
}

export function createPluginCrudController<Row = any>(
  client: PluginClient<any>,
  table: string,
  options: PluginCrudOptions = {},
): PluginCrudController<Row> {
  const store = createStore<PluginCrudState<Row>>({
    record: null,
    etag: null,
    loading: false,
    saving: false,
    deleting: false,
    lastAction: null,
    lastResult: null,
    permissions: options.permissions ?? null,
    ...emptyErrors(),
  });

  const load = async (id: string | number): Promise<Row | null> => {
    store.setState({ loading: true, lastAction: 'load', ...emptyErrors() });
    try {
      const result = await client.get(table, id);
      store.setState({
        record: (result.data as Row | null) ?? null,
        etag: result.etag ?? null,
        loading: false,
        lastAction: 'load',
      });
      return (result.data as Row | null) ?? null;
    } catch (error) {
      store.setState({ loading: false, ...classifyError(error) });
      return null;
    }
  };

  const create = async (data: any): Promise<any | null> => {
    store.setState({
      saving: true,
      lastAction: 'create',
      lastResult: null,
      ...emptyErrors(),
    });
    try {
      const result = await client.create(table, data);
      store.setState({
        saving: false,
        etag: result.etag ?? store.getState().etag,
        lastResult: result.data,
        lastAction: 'create',
      });
      return result.data;
    } catch (error) {
      store.setState({ saving: false, ...classifyError(error) });
      return null;
    }
  };

  const update = async (
    id: string | number,
    data: any,
    updateOptions: { etag?: string | null } = {},
  ): Promise<any | null> => {
    const etag = updateOptions.etag ?? store.getState().etag;
    store.setState({
      saving: true,
      lastAction: 'update',
      lastResult: null,
      ...emptyErrors(),
    });
    try {
      const result = await client.update(table, id, data, { etag });
      const currentRecord = store.getState().record as any;
      const record =
        currentRecord && typeof currentRecord === 'object'
          ? ({ ...currentRecord, ...data } as Row)
          : store.getState().record;
      store.setState({
        saving: false,
        record,
        etag: result.etag ?? store.getState().etag,
        lastResult: result.data,
        lastAction: 'update',
      });
      return result.data;
    } catch (error) {
      const fields = classifyError(error);
      store.setState({ saving: false, ...fields });
      return null;
    }
  };

  const remove = async (
    id: string | number,
    removeOptions: { etag?: string | null } = {},
  ): Promise<any | null> => {
    const etag = removeOptions.etag ?? store.getState().etag;
    store.setState({
      deleting: true,
      lastAction: 'remove',
      lastResult: null,
      ...emptyErrors(),
    });
    try {
      const result = await client.remove(table, id, { etag });
      store.setState({
        deleting: false,
        record: null,
        etag: null,
        lastResult: result.data,
        lastAction: 'remove',
      });
      return result.data;
    } catch (error) {
      store.setState({ deleting: false, ...classifyError(error) });
      return null;
    }
  };

  const reloadAfterConflict = async (
    id?: string | number,
  ): Promise<Row | null> => {
    const state = store.getState();
    const targetId =
      id ?? (state.record as any)?.id ?? (state.conflict?.current as any)?.id;
    if (targetId === undefined || targetId === null) {
      store.setState({ conflict: null });
      return null;
    }
    store.setState({ conflict: null });
    return load(targetId);
  };

  const actions: PluginCrudActions<Row> = {
    load,
    create,
    update,
    remove,
    reloadAfterConflict,
    setRecord: (record, etag) => {
      store.setState({ record, ...(etag !== undefined ? { etag } : {}) });
    },
    setPermissions: (permissions) => {
      store.setState({ permissions });
    },
    clearErrors: () => {
      store.setState(emptyErrors());
    },
    clearConflict: () => {
      store.setState({ conflict: null });
    },
    can: (action, requiredScope) => {
      const summary = store.getState().permissions;
      if (!summary) return true;
      return pluginPermissionAllows(summary, action, requiredScope);
    },
  };

  return { getState: store.getState, subscribe: store.subscribe, actions };
}
