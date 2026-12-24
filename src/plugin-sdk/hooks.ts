/**
 * F1.10 — Hooks genéricos de Plugin API en `conexys-elements`.
 *
 * - `usePluginCRUD(client, table, options)`: CRUD con ETag, conflicto 409,
 *   validación 422, permisos 403 y permisos efectivos.
 * - `usePluginTable(client, table, options)`: listado con paginación,
 *   búsqueda, filtros, orden y permisos.
 * - `usePluginPermission(plugin, options)`: permisos efectivos del actor.
 *
 * La lógica vive en `controllers.ts` (probada sin React); estos hooks son un
 * envoltorio con `useSyncExternalStore`.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { PluginClient } from './client';
import {
  createPluginCrudController,
  createPluginTableController,
  pluginPermissionAllows,
  pluginPermissionScope,
  type PluginCrudActions,
  type PluginCrudOptions,
  type PluginCrudState,
  type PluginPermissionAction,
  type PluginPermissionScope,
  type PluginPermissionSummary,
  type PluginTableActions,
  type PluginTableOptions,
  type PluginTableState,
} from './controllers';
import {
  fetchPluginPermissions,
  type PluginPermissionsRequest,
} from './permissions';

export type UsePluginTableOptions<Filters = Record<string, any>> =
  PluginTableOptions<Filters> & {
    autoLoad?: boolean;
  };

export type UsePluginTableReturn<
  Row = any,
  Filters = Record<string, any>,
> = PluginTableState<Row, Filters> & PluginTableActions<Filters>;

export function usePluginTable<Row = any, Filters = Record<string, any>>(
  client: PluginClient<any>,
  table: string,
  options: UsePluginTableOptions<Filters> = {},
): UsePluginTableReturn<Row, Filters> {
  // Las opciones iniciales solo se aplican al crear el controlador; los
  // permisos se sincronizan en un efecto para no recrearlo en cada render.
  const initialOptions = useRef(options);
  const controller = useMemo(
    () =>
      createPluginTableController<Row, Filters>(
        client,
        table,
        initialOptions.current,
      ),
    [client, table],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  const autoLoad = options.autoLoad !== false;
  useEffect(() => {
    if (autoLoad) void controller.actions.load();
  }, [controller, autoLoad]);

  useEffect(() => {
    if (options.permissions !== undefined) {
      controller.actions.setPermissions(options.permissions ?? null);
    }
  }, [controller, options.permissions]);

  return { ...state, ...controller.actions };
}

export type UsePluginCRUDOptions = PluginCrudOptions & { autoLoad?: boolean };

export type UsePluginCRUDReturn<Row = any> = PluginCrudState<Row> &
  PluginCrudActions<Row>;

export function usePluginCRUD<Row = any>(
  client: PluginClient<any>,
  table: string,
  options: UsePluginCRUDOptions = {},
): UsePluginCRUDReturn<Row> {
  const initialOptions = useRef(options);
  const controller = useMemo(
    () =>
      createPluginCrudController<Row>(client, table, initialOptions.current),
    [client, table],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );

  const initialId = options.id;
  const autoLoad = options.autoLoad === true;
  useEffect(() => {
    if (autoLoad && initialId !== undefined) {
      void controller.actions.load(initialId);
    }
    // Solo en el montaje / cambio de controlador.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller]);

  useEffect(() => {
    if (options.permissions !== undefined) {
      controller.actions.setPermissions(options.permissions ?? null);
    }
  }, [controller, options.permissions]);

  return { ...state, ...controller.actions };
}

export interface UsePluginPermissionOptions extends Omit<
  PluginPermissionsRequest,
  'plugin'
> {
  enabled?: boolean;
}

export interface UsePluginPermissionReturn {
  permissions: PluginPermissionSummary | null;
  loading: boolean;
  error: Error | null;
  can: (
    action: PluginPermissionAction,
    requiredScope?: 'own' | 'all',
  ) => boolean;
  canAll: (action: PluginPermissionAction) => boolean;
  scope: (action: PluginPermissionAction) => PluginPermissionScope | null;
  reload: () => void;
}

export function usePluginPermission(
  plugin: string,
  options: UsePluginPermissionOptions = {},
): UsePluginPermissionReturn {
  const {
    baseUrl,
    fingerprint,
    sessionId,
    csrfToken,
    fetchImpl,
    enabled = true,
  } = options;
  const [permissions, setPermissions] =
    useState<PluginPermissionSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);

  useEffect(() => {
    if (!enabled || !plugin) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetchPluginPermissions({
      plugin,
      baseUrl,
      fingerprint,
      sessionId,
      csrfToken,
      fetchImpl,
    })
      .then((summary) => {
        if (!active) return;
        setPermissions(summary);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setPermissions(null);
        setError(err instanceof Error ? err : new Error(String(err)));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    plugin,
    baseUrl,
    fingerprint,
    sessionId,
    csrfToken,
    fetchImpl,
    enabled,
    reloadKey,
  ]);

  const can = useCallback(
    (action: PluginPermissionAction, requiredScope?: 'own' | 'all') => {
      if (!permissions) return true;
      return pluginPermissionAllows(permissions, action, requiredScope);
    },
    [permissions],
  );
  const canAll = useCallback(
    (action: PluginPermissionAction) => {
      if (!permissions) return false;
      return pluginPermissionAllows(permissions, action, 'all');
    },
    [permissions],
  );
  const scope = useCallback(
    (action: PluginPermissionAction) =>
      pluginPermissionScope(permissions, action),
    [permissions],
  );
  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  return { permissions, loading, error, can, canAll, scope, reload };
}
