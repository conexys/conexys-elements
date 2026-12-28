/**
 * F1.13 — Historial de revisiones compartido (`PluginRevisionHistory`).
 *
 * Lista paginada, diff contra el registro actual y restauración con motivo.
 * Los permisos se toman del resumen efectivo del plugin
 * (`plugins.revisions_read`/`plugins.revisions_restore`) o se consultan con
 * `usePluginPermission` si el host no los pasa. Las columnas sensibles no
 * llegan del backend.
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
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import { usePluginPermission } from '../hooks';
import type { PluginPermissionSummary } from '../controllers';
import type { PluginServiceConnection } from '../http';
import {
  buildRevisionDiff,
  createPluginRevisionService,
  pluginRevisionPermissions,
  type PluginRevision,
  type PluginRevisionService,
} from '../revisions';

const OLD_VERSION_DAYS = 30;

export interface PluginRevisionHistoryProps {
  plugin: string;
  table: string;
  recordId: string | number;
  currentRecord?: Record<string, any> | null;
  permissions?: PluginPermissionSummary | null;
  service?: PluginRevisionService;
  connection?: PluginServiceConnection;
  pageSize?: number;
  fpHash?: string;
  onRestored?: () => void;
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function parseLocalDate(value: string): Date | null {
  if (!value) return null;
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/,
  );
  if (!match) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6]),
  );
}

function isOldVersion(value: string): boolean {
  const date = parseLocalDate(value);
  if (!date) return false;
  return Date.now() - date.getTime() > OLD_VERSION_DAYS * 24 * 60 * 60 * 1000;
}

export const PluginRevisionHistory: React.FC<PluginRevisionHistoryProps> = ({
  plugin,
  table,
  recordId,
  currentRecord,
  permissions,
  service,
  connection,
  pageSize = 20,
  fpHash,
  onRestored,
}) => {
  const { t } = useTranslation('global');
  const externalPermissions = permissions !== undefined;
  const fetched = usePluginPermission(plugin, {
    baseUrl: connection?.baseUrl,
    fingerprint: connection?.fingerprint ?? fpHash,
    sessionId: connection?.sessionId,
    csrfToken: connection?.csrfToken,
    fetchImpl: connection?.fetchImpl,
    enabled: !externalPermissions,
  });
  const summary = externalPermissions ? permissions : fetched.permissions;
  const permissionLoading =
    !externalPermissions && (fetched.loading || fetched.permissions === null);
  const { read: canRead, restore: canRestore } =
    pluginRevisionPermissions(summary);

  const revisionService = useMemo(
    () =>
      service ??
      createPluginRevisionService({
        ...(connection ?? {}),
        plugin,
      }),
    [service, connection, plugin],
  );

  const [revisions, setRevisions] = useState<PluginRevision[]>([]);
  const [count, setCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [selected, setSelected] = useState<PluginRevision | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<PluginRevision | null>(
    null,
  );
  const [reason, setReason] = useState<string>('');
  const [restoring, setRestoring] = useState<boolean>(false);
  const [restoreError, setRestoreError] = useState<string>('');

  const load = useCallback(
    async (reset: boolean): Promise<void> => {
      if (!canRead) return;
      if (reset) {
        setLoading(true);
        setError('');
      } else {
        setLoadingMore(true);
      }
      try {
        const result = await revisionService.list(table, recordId, {
          limit: pageSize,
          offset: reset ? 0 : revisions.length,
        });
        setRevisions((current) =>
          reset ? result.revisions : [...current, ...result.revisions],
        );
        setCount(result.count);
      } catch (err: any) {
        setError(err?.message || t('pluginRevisions.error'));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [canRead, revisionService, table, recordId, pageSize, revisions.length, t],
  );

  useEffect(() => {
    setSelected(null);
    void load(true);
    // Recarga al cambiar de registro/tabla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, recordId, canRead]);

  const diffRows = useMemo(
    () =>
      buildRevisionDiff(currentRecord ?? {}, selected?.snapshot ?? {}).filter(
        (row) => row.changed,
      ),
    [currentRecord, selected],
  );

  const openRestore = (revision: PluginRevision): void => {
    setRestoreTarget(revision);
    setReason('');
    setRestoreError('');
  };

  const confirmRestore = async (): Promise<void> => {
    if (!restoreTarget) return;
    setRestoring(true);
    setRestoreError('');
    try {
      await revisionService.restore(
        table,
        restoreTarget.id,
        recordId,
        reason.trim(),
      );
      setRestoreTarget(null);
      setSelected(null);
      onRestored?.();
      await load(true);
    } catch (err: any) {
      setRestoreError(err?.message || t('pluginRevisions.restoreError'));
    } finally {
      setRestoring(false);
    }
  };

  if (permissionLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (!canRead) {
    return (
      <Alert severity="warning">{t('pluginRevisions.noPermission')}</Alert>
    );
  }

  return (
    <Box>
      <Typography variant="subtitle1" sx={{ mb: 1 }}>
        {t('pluginRevisions.title')}
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
          <CircularProgress size={28} />
        </Box>
      ) : revisions.length === 0 ? (
        <Alert severity="info">{t('pluginRevisions.empty')}</Alert>
      ) : (
        <Box sx={{ maxHeight: '46vh', overflow: 'auto', pr: 1 }}>
          <List dense disablePadding>
            {revisions.map((revision) => (
              <ListItem
                key={revision.id}
                divider
                alignItems="flex-start"
                secondaryAction={
                  canRestore ? (
                    <Button size="small" onClick={() => openRestore(revision)}>
                      {t('pluginRevisions.restore')}
                    </Button>
                  ) : undefined
                }
              >
                <ListItemText
                  primary={
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 1,
                      }}
                    >
                      <Chip
                        size="small"
                        color={
                          revision.action === 'delete' ? 'error' : 'default'
                        }
                        label={revision.action}
                      />
                      <Typography variant="body2">
                        #{revision.id} · {revision.changed_at}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {revision.changed_by ?? '—'}
                      </Typography>
                      {isOldVersion(revision.changed_at) && (
                        <Chip
                          size="small"
                          variant="outlined"
                          color="warning"
                          label={t('pluginRevisions.oldVersion')}
                        />
                      )}
                    </Box>
                  }
                  secondary={revision.reason || undefined}
                />
                <Button
                  size="small"
                  sx={{ ml: 1 }}
                  onClick={() => setSelected(revision)}
                >
                  {t('pluginRevisions.diff')}
                </Button>
              </ListItem>
            ))}
          </List>
        </Box>
      )}
      {revisions.length < count && (
        <Box sx={{ textAlign: 'center', mt: 1 }}>
          <Button
            size="small"
            disabled={loadingMore}
            onClick={() => void load(false)}
          >
            {loadingMore
              ? t('pluginRevisions.loading')
              : t('pluginRevisions.loadMore')}
          </Button>
        </Box>
      )}

      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {t('pluginRevisions.diffTitle')} #{selected?.id ?? ''}
        </DialogTitle>
        <DialogContent dividers>
          {diffRows.length === 0 ? (
            <Alert severity="info">{t('pluginRevisions.noChanges')}</Alert>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('pluginRevisions.field')}</TableCell>
                  <TableCell>{t('pluginRevisions.current')}</TableCell>
                  <TableCell>{t('pluginRevisions.revision')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {diffRows.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell>{row.key}</TableCell>
                    <TableCell>{asText(row.current)}</TableCell>
                    <TableCell>{asText(row.revision)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelected(null)}>
            {t('general.close')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={restoreTarget !== null}
        onClose={restoring ? undefined : () => setRestoreTarget(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {t('pluginRevisions.restoreTitle')} #{restoreTarget?.id ?? ''}
        </DialogTitle>
        <DialogContent dividers>
          {restoreError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {restoreError}
            </Alert>
          )}
          {restoreTarget && isOldVersion(restoreTarget.changed_at) && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t('pluginRevisions.oldVersion')}
            </Alert>
          )}
          <TextField
            fullWidth
            multiline
            minRows={2}
            label={t('pluginRevisions.restoreReason')}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={restoring}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRestoreTarget(null)} disabled={restoring}>
            {t('pluginRevisions.restoreCancel')}
          </Button>
          <Button
            variant="contained"
            onClick={() => void confirmRestore()}
            disabled={restoring}
          >
            {restoring
              ? t('pluginRevisions.loading')
              : t('pluginRevisions.restoreConfirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default PluginRevisionHistory;
