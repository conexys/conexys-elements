/**
 * @fileoverview Hook de paginación/orden/filtros en servidor para `Table`.
 *
 * Mantiene el estado del query (página, tamaño, orden, filtros de columna y
 * búsqueda global), lanza las peticiones con debounce y descarta respuestas
 * obsoletas. El objeto `server` se pasa tal cual a `<Table server={...} />`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MRT_ColumnFiltersState,
  MRT_PaginationState,
  MRT_SortingState,
} from 'material-react-table';

export interface ServerPageParams {
  limit: number;
  offset: number;
  orderBy?: string;
  orderDir?: 'ASC' | 'DESC';
  search?: string;
  filters?: Record<string, any>;
}

export interface ServerPageResult<T = any> {
  records: T[];
  count: number;
}

export interface UseServerTableOptions<T = any> {
  fetchPage: (params: ServerPageParams) => Promise<ServerPageResult<T>>;
  initialPageSize?: number;
  initialSorting?: MRT_SortingState;
  initialColumnFilters?: MRT_ColumnFiltersState;
  enabled?: boolean;
  debounceMs?: number;
  /** Cambiar este valor (p. ej. un filtro de vista) reinicia a la página 0. */
  resetKey?: string | number;
}

export interface ServerTableBinding {
  pagination: MRT_PaginationState;
  sorting: MRT_SortingState;
  columnFilters: MRT_ColumnFiltersState;
  globalFilter: string;
  rowCount: number;
  isLoading: boolean;
  onPaginationChange: (updater: any) => void;
  onSortingChange: (updater: any) => void;
  onColumnFiltersChange: (updater: any) => void;
  onGlobalFilterChange: (updater: any) => void;
}

export interface UseServerTableReturn<T = any> {
  data: T[];
  rowCount: number;
  isLoading: boolean;
  isFetching: boolean;
  error: unknown;
  refresh: () => void;
  server: ServerTableBinding;
}

function applyUpdater<T>(updater: any, previous: T): T {
  return typeof updater === 'function' ? updater(previous) : updater;
}

function buildFilters(
  columnFilters: MRT_ColumnFiltersState,
): Record<string, any> | undefined {
  const filters: Record<string, any> = {};
  for (const filter of columnFilters ?? []) {
    const value: any = filter?.value;
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      filters[filter.id] = value;
      continue;
    }
    if (typeof value === 'object') {
      const min = value.min ?? value[0];
      const max = value.max ?? value[1];
      if (min !== undefined || max !== undefined) {
        filters[filter.id] = { min, max };
      }
      continue;
    }
    filters[filter.id] = typeof value === 'string' ? value.trim() : value;
    if (filters[filter.id] === '') delete filters[filter.id];
  }
  return Object.keys(filters).length > 0 ? filters : undefined;
}

export function useServerTable<T = any>(
  options: UseServerTableOptions<T>,
): UseServerTableReturn<T> {
  const {
    fetchPage,
    initialPageSize = 10,
    initialSorting = [],
    initialColumnFilters = [],
    enabled = true,
    debounceMs = 200,
    resetKey,
  } = options;

  const [pagination, setPagination] = useState<MRT_PaginationState>({
    pageIndex: 0,
    pageSize: initialPageSize,
  });
  const [sorting, setSorting] = useState<MRT_SortingState>(initialSorting);
  const [columnFilters, setColumnFilters] =
    useState<MRT_ColumnFiltersState>(initialColumnFilters);
  const [globalFilter, setGlobalFilter] = useState<string>('');
  const [data, setData] = useState<T[]>([]);
  const [rowCount, setRowCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(enabled);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [error, setError] = useState<unknown>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);

  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const [debouncedQuery, setDebouncedQuery] = useState({
    pagination,
    sorting,
    columnFilters,
    globalFilter,
  });
  const firstRun = useRef(true);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      setDebouncedQuery({ pagination, sorting, columnFilters, globalFilter });
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery({ pagination, sorting, columnFilters, globalFilter });
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [pagination, sorting, columnFilters, globalFilter, debounceMs]);

  // Reset a página 0 cuando cambia un filtro externo de la vista.
  const previousResetKey = useRef(resetKey);
  useEffect(() => {
    if (previousResetKey.current === resetKey) return;
    previousResetKey.current = resetKey;
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }, [resetKey]);

  const sequence = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    const requestId = ++sequence.current;
    const { pagination: page, sorting: sort, columnFilters: cols, globalFilter: search } =
      debouncedQuery;
    const params: ServerPageParams = {
      limit: page.pageSize,
      offset: page.pageIndex * page.pageSize,
      orderBy: sort?.[0]?.id,
      orderDir: sort?.[0]?.desc ? 'DESC' : sort?.[0] ? 'ASC' : undefined,
      search: search?.trim() || undefined,
      filters: buildFilters(cols),
    };

    setIsFetching(true);
    setIsLoading(true);
    setError(null);
    fetchRef
      .current(params)
      .then((result) => {
        if (requestId !== sequence.current) return;
        setData(Array.isArray(result?.records) ? result.records : []);
        setRowCount(Number(result?.count) || 0);
      })
      .catch((err) => {
        if (requestId !== sequence.current) return;
        setError(err);
      })
      .finally(() => {
        if (requestId !== sequence.current) return;
        setIsFetching(false);
        setIsLoading(false);
      });
  }, [debouncedQuery, enabled, reloadKey]);

  const refresh = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const onPaginationChange = useCallback((updater: any) => {
    setPagination((previous) => {
      const next = applyUpdater<MRT_PaginationState>(updater, previous);
      if (next.pageSize !== previous.pageSize) {
        return { ...next, pageIndex: 0 };
      }
      return next;
    });
  }, []);

  const onSortingChange = useCallback((updater: any) => {
    setSorting((previous) => applyUpdater<MRT_SortingState>(updater, previous));
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }, []);

  const onColumnFiltersChange = useCallback((updater: any) => {
    setColumnFilters((previous) =>
      applyUpdater<MRT_ColumnFiltersState>(updater, previous),
    );
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }, []);

  const onGlobalFilterChange = useCallback((updater: any) => {
    setGlobalFilter((previous) => applyUpdater<string>(updater, previous));
    setPagination((previous) => ({ ...previous, pageIndex: 0 }));
  }, []);

  const server = useMemo<ServerTableBinding>(
    () => ({
      pagination,
      sorting,
      columnFilters,
      globalFilter,
      rowCount,
      isLoading,
      onPaginationChange,
      onSortingChange,
      onColumnFiltersChange,
      onGlobalFilterChange,
    }),
    [
      pagination,
      sorting,
      columnFilters,
      globalFilter,
      rowCount,
      isLoading,
      onPaginationChange,
      onSortingChange,
      onColumnFiltersChange,
      onGlobalFilterChange,
    ],
  );

  return {
    data,
    rowCount,
    isLoading,
    isFetching,
    error,
    refresh,
    server,
  };
}
