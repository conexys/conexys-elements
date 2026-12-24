/**
 * F1.12 — Vista de auditoría compartida (`PluginAuditView`).
 *
 * Lista `GET /restapi/audit/events` con filtros, muestra el detalle con diff
 * antes/después y exporta CSV/JSON. Solo lectura; los permisos se comprueban
 * con `admin.audit_read` / `admin.audit_export` salvo que el host los pase.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { usePermission } from '../../hooks/usePermission';
import type { PluginServiceConnection } from '../http';
import {
  buildAuditDiff,
  createPluginAuditService,
  type PluginAuditEventDetail,
  type PluginAuditEventListItem,
  type PluginAuditFilters,
  type PluginAuditService,
} from '../audit';

const AUDIT_ACTIONS = [
  'create',
  'update',
  'delete',
  'read',
  'export',
  'login',
  'logout',
];

export interface PluginAuditViewProps {
  /** Servicio inyectable (tests o clientes propios). */
  service?: PluginAuditService;
  /** Conexión para crear el servicio por defecto. */
  connection?: PluginServiceConnection;
  /** Filtros iniciales (p. ej. `{ module: 'plugin_api' }`). */
  defaultFilters?: PluginAuditFilters;
  pageSize?: number;
  /** Si se omiten, se consultan `admin.audit_read`/`admin.audit_export`. */
  canRead?: boolean;
  canExport?: boolean;
  /** Huella para `usePermission` cuando no se pasan `canRead`/`canExport`. */
  fpHash?: string;
  title?: string;
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export const PluginAuditView: React.FC<PluginAuditViewProps> = ({
  service,
  connection,
  defaultFilters,
  pageSize = 20,
  canRead,
  canExport,
  fpHash,
  title,
}) => {
  const { t } = useTranslation('global');
  const needsPermissionCheck = canRead === undefined;
  const readPermission = usePermission({
    permissionrequired: { admin: { audit_read: '1' } },
    permissiontype: 'admin',
    fpHash,
  });
  const exportPermission = usePermission({
    permissionrequired: { admin: { audit_export: '1' } },
    permissiontype: 'admin',
    fpHash,
  });
  const allowRead =
    canRead !== undefined ? canRead : readPermission.hasPermission === true;
  const allowExport =
    canExport !== undefined
      ? canExport
      : exportPermission.hasPermission === true;
  const permissionLoading =
    needsPermissionCheck &&
    (readPermission.loading || exportPermission.loading);

  const auditService = useMemo(
    () => service ?? createPluginAuditService(connection ?? {}),
    [service, connection],
  );

  const emptyFilters = useMemo<PluginAuditFilters>(
    () => ({ ...(defaultFilters ?? {}) }),
    [defaultFilters],
  );
  const [draft, setDraft] = useState<PluginAuditFilters>(emptyFilters);
  const [filters, setFilters] = useState<PluginAuditFilters>(emptyFilters);
  const [page, setPage] = useState<number>(1);
  const [items, setItems] = useState<PluginAuditEventListItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);
  const [notice, setNotice] = useState<string>('');
  const [detail, setDetail] = useState<PluginAuditEventDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string>('');

  const pages = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    if (!allowRead) return;
    setLoading(true);
    setError('');
    try {
      const result = await auditService.list(filters, page, pageSize);
      setItems(result.items);
      setTotal(result.total);
    } catch (err: any) {
      setError(err?.message || t('pluginAudit.error'));
    } finally {
      setLoading(false);
    }
  }, [allowRead, auditService, filters, page, pageSize, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyFilters = (): void => {
    setPage(1);
    setFilters({ ...draft });
  };

  const clearFilters = (): void => {
    setDraft({ ...emptyFilters });
    setFilters({ ...emptyFilters });
    setPage(1);
  };

  const openDetail = async (row: PluginAuditEventListItem): Promise<void> => {
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      setDetail(await auditService.get(row.id));
    } catch (err: any) {
      setDetailError(err?.message || t('pluginAudit.detailError'));
    } finally {
      setDetailLoading(false);
    }
  };

  const runExport = async (format: 'csv' | 'json'): Promise<void> => {
    setExporting(format);
    setNotice('');
    try {
      const result = await auditService.export(filters, format);
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice(
        result.truncated
          ? t('pluginAudit.exportTruncated')
          : t('pluginAudit.exported'),
      );
    } catch (err: any) {
      setError(err?.message || t('pluginAudit.exportError'));
    } finally {
      setExporting(null);
    }
  };

  const diffRows = useMemo(
    () => buildAuditDiff(detail?.before_json, detail?.after_json),
    [detail],
  );

  const field = (key: keyof PluginAuditFilters, label: string) => (
    <TextField
      size="small"
      label={label}
      value={String(draft[key] ?? '')}
      onChange={(event) =>
        setDraft((prev) => ({ ...prev, [key]: event.target.value }))
      }
      sx={{ minWidth: 150 }}
    />
  );

  if (permissionLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (!allowRead) {
    return <Alert severity="warning">{t('pluginAudit.noPermission')}</Alert>;
  }

  return (
    <Box>
      {title && (
        <Typography variant="h6" sx={{ mb: 1 }}>
          {title}
        </Typography>
      )}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={1}
        sx={{ mb: 2, flexWrap: 'wrap' }}
      >
        {field('actor', t('pluginAudit.actor'))}
        <TextField
          size="small"
          select
          label={t('pluginAudit.action')}
          value={String(draft.action ?? '')}
          onChange={(event) =>
            setDraft((prev) => ({ ...prev, action: event.target.value }))
          }
          sx={{ minWidth: 150 }}
        >
          <MenuItem value="">{t('pluginAudit.any')}</MenuItem>
          {AUDIT_ACTIONS.map((action) => (
            <MenuItem key={action} value={action}>
              {action}
            </MenuItem>
          ))}
        </TextField>
        {field('entity_type', t('pluginAudit.entityType'))}
        {field('entity_id', t('pluginAudit.entityId'))}
        {field('date_from', t('pluginAudit.dateFrom'))}
        {field('date_to', t('pluginAudit.dateTo'))}
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap' }}>
        <Button variant="contained" size="small" onClick={applyFilters}>
          {t('pluginAudit.apply')}
        </Button>
        <Button size="small" onClick={clearFilters}>
          {t('pluginAudit.clear')}
        </Button>
        <Button size="small" onClick={() => void load()}>
          {t('pluginAudit.refresh')}
        </Button>
        {allowExport && (
          <>
            <Button
              size="small"
              variant="outlined"
              disabled={exporting !== null}
              onClick={() => void runExport('csv')}
            >
              {t('pluginAudit.exportCsv')}
            </Button>
            <Button
              size="small"
              variant="outlined"
              disabled={exporting !== null}
              onClick={() => void runExport('json')}
            >
              {t('pluginAudit.exportJson')}
            </Button>
          </>
        )}
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
          <CircularProgress size={28} />
        </Box>
      ) : items.length === 0 ? (
        <Alert severity="info">{t('pluginAudit.empty')}</Alert>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>{t('pluginAudit.date')}</TableCell>
                <TableCell>{t('pluginAudit.actor')}</TableCell>
                <TableCell>{t('pluginAudit.action')}</TableCell>
                <TableCell>{t('pluginAudit.entity')}</TableCell>
                <TableCell>{t('pluginAudit.fields')}</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((row) => (
                <TableRow key={String(row.id)} hover>
                  <TableCell>{row.created_at}</TableCell>
                  <TableCell>
                    {row.actor_username ?? row.actor_id ?? '—'}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={row.action} />
                  </TableCell>
                  <TableCell>
                    {row.entity_type ?? '—'}
                    {row.entity_id ? ` #${row.entity_id}` : ''}
                  </TableCell>
                  <TableCell>
                    {(row.changed_fields ?? []).join(', ') || '—'}
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => void openDetail(row)}>
                      {t('pluginAudit.detail')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Stack
        direction="row"
        spacing={1}
        sx={{ mt: 1, alignItems: 'center', justifyContent: 'flex-end' }}
      >
        <Typography variant="body2">
          {t('pluginAudit.page')} {page} / {pages}
        </Typography>
        <Button
          size="small"
          disabled={page <= 1}
          onClick={() => setPage((value) => Math.max(1, value - 1))}
        >
          ‹
        </Button>
        <Button
          size="small"
          disabled={page >= pages}
          onClick={() => setPage((value) => Math.min(pages, value + 1))}
        >
          ›
        </Button>
      </Stack>

      <Dialog
        open={detail !== null || detailLoading || detailError !== ''}
        onClose={() => {
          setDetail(null);
          setDetailError('');
        }}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>{t('pluginAudit.detailTitle')}</DialogTitle>
        <DialogContent dividers>
          {detailLoading && <CircularProgress size={24} />}
          {detailError && <Alert severity="error">{detailError}</Alert>}
          {detail && (
            <>
              <Typography variant="body2" sx={{ mb: 1 }}>
                {detail.created_at} · {detail.actor_username ?? '—'} ·{' '}
                {detail.module}.{detail.action}
              </Typography>
              {diffRows.length === 0 ? (
                <Alert severity="info">{t('pluginAudit.noChanges')}</Alert>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{t('pluginAudit.field')}</TableCell>
                      <TableCell>{t('pluginAudit.before')}</TableCell>
                      <TableCell>{t('pluginAudit.after')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {diffRows
                      .filter((row) => row.changed)
                      .map((row) => (
                        <TableRow key={row.key}>
                          <TableCell>{row.key}</TableCell>
                          <TableCell>{asText(row.before)}</TableCell>
                          <TableCell>{asText(row.after)}</TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDetail(null);
              setDetailError('');
            }}
          >
            {t('general.close')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default PluginAuditView;
