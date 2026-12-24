/**
 * F1.14 — Página de tabla compartida (`PluginTablePage`).
 *
 * Construida sobre `usePluginTable`: paginación, búsqueda, filtros, acciones
 * por fila, estados de permiso y errores. Las columnas y las acciones las
 * define el plugin; los textos salen de `pluginTable.*` o de props.
 */

import React, { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { usePluginTable } from '../hooks';
import {
  pluginPermissionAllows,
  type PluginPermissionSummary,
} from '../controllers';
import type { PluginClient } from '../client';

export interface PluginTableColumn<Row = any> {
  id: string;
  label: string;
  render?: (row: Row) => React.ReactNode;
  align?: 'left' | 'center' | 'right';
}

export interface PluginTablePageProps<Row = any> {
  client: PluginClient<any>;
  table: string;
  columns: PluginTableColumn<Row>[];
  title?: string;
  pageSize?: number;
  permissions?: PluginPermissionSummary | null;
  filters?: Record<string, any>;
  rowActions?: (row: Row) => React.ReactNode;
  toolbarActions?: React.ReactNode;
  onRowClick?: (row: Row) => void;
  emptyMessage?: string;
}

export const PluginTablePage = <Row extends Record<string, any> = any>({
  client,
  table,
  columns,
  title,
  pageSize = 20,
  permissions,
  filters,
  rowActions,
  toolbarActions,
  onRowClick,
  emptyMessage,
}: PluginTablePageProps<Row>): React.ReactElement => {
  const { t } = useTranslation('global');
  const state = usePluginTable<Row>(client, table, {
    pageSize,
    permissions,
    filters,
  });
  const [searchText, setSearchText] = useState<string>(state.search ?? '');

  const canRead = permissions
    ? pluginPermissionAllows(permissions, 'read')
    : true;
  const rows = Array.isArray(state.records) ? state.records : [];

  const applySearch = (): void => {
    void state.setSearch(searchText.trim());
  };

  if (!canRead) {
    return <Alert severity="warning">{t('pluginTable.noPermission')}</Alert>;
  }

  return (
    <Box>
      {title && (
        <Typography variant="h6" sx={{ mb: 1 }}>
          {title}
        </Typography>
      )}
      <Stack
        direction="row"
        spacing={1}
        sx={{ mb: 2, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <TextField
          size="small"
          label={t('pluginTable.search')}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') applySearch();
          }}
          sx={{ minWidth: 220 }}
        />
        <Button variant="contained" size="small" onClick={applySearch}>
          {t('pluginTable.searchButton')}
        </Button>
        <Button
          size="small"
          onClick={() => void state.reload()}
          disabled={state.loading}
        >
          {t('pluginTable.refresh')}
        </Button>
        {toolbarActions}
      </Stack>

      {state.permissionError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {state.permissionError.message}
        </Alert>
      )}
      {state.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {state.error.message || t('pluginTable.error')}
        </Alert>
      )}

      {state.loading && rows.length === 0 ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
          <CircularProgress size={28} />
        </Box>
      ) : rows.length === 0 ? (
        <Alert severity="info">{emptyMessage ?? t('pluginTable.empty')}</Alert>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {columns.map((column) => (
                  <TableCell key={column.id} align={column.align ?? 'left'}>
                    {column.label}
                  </TableCell>
                ))}
                {rowActions && <TableCell align="right" />}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow
                  key={String(row?.id ?? index)}
                  hover={Boolean(onRowClick)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((column) => (
                    <TableCell key={column.id} align={column.align ?? 'left'}>
                      {column.render
                        ? column.render(row)
                        : String(row?.[column.id] ?? '—')}
                    </TableCell>
                  ))}
                  {rowActions && (
                    <TableCell
                      align="right"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {rowActions(row)}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <TablePagination
        component="div"
        count={state.total}
        page={Math.max(0, state.page - 1)}
        rowsPerPage={state.pageSize}
        rowsPerPageOptions={[10, 20, 50, 100]}
        onPageChange={(_event, nextPage) => void state.setPage(nextPage + 1)}
        onRowsPerPageChange={(event) =>
          void state.setPageSize(Number(event.target.value))
        }
        labelRowsPerPage={t('pluginTable.rowsPerPage')}
      />
    </Box>
  );
};

export default PluginTablePage;
