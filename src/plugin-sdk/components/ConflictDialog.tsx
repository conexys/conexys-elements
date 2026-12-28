/**
 * F1.13 — Diálogo de conflicto 409 (`ConflictDialog`).
 *
 * Muestra el token que provocó el conflicto, los campos que difieren del
 * registro actual y permite **recargar** el registro del servidor o
 * **reintentar** con el token nuevo. La recarga y el reintento los ejecuta el
 * host (normalmente `reloadAfterConflict` + guardar del hook de CRUD).
 */

import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import type {
  PluginConflictPayload,
  PluginConflictToken,
} from '../../utilities/pluginEtag';
import { buildPluginConflictDiff } from '../conflict';

export interface ConflictDialogRetryPayload {
  current: Record<string, any>;
  submitted: Record<string, any>;
  token: PluginConflictToken;
}

export interface ConflictDialogProps {
  conflict: PluginConflictPayload | null;
  /** Callback para recargar el registro actual del servidor. */
  onReload: () => void | Promise<void>;
  /** Reintenta la escritura con el registro/token nuevos. */
  onRetry: (payload: ConflictDialogRetryPayload) => void | Promise<void>;
  onCancel: () => void;
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export const ConflictDialog: React.FC<ConflictDialogProps> = ({
  conflict,
  onReload,
  onRetry,
  onCancel,
}) => {
  const { t } = useTranslation('global');
  const [busy, setBusy] = useState<'reload' | 'retry' | null>(null);
  const [error, setError] = useState<string>('');

  const rows = useMemo(
    () => buildPluginConflictDiff(conflict).filter((row) => row.changed),
    [conflict],
  );

  if (!conflict) return null;

  const run = async (kind: 'reload' | 'retry'): Promise<void> => {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'reload') {
        await onReload();
      } else {
        await onRetry({
          current: conflict.current ?? {},
          submitted: conflict.submitted ?? {},
          token: conflict.token,
        });
      }
    } catch (err: any) {
      setError(err?.message || t('pluginConflict.actionError'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open
      onClose={busy ? undefined : onCancel}
      maxWidth="sm"
      fullWidth
      aria-labelledby="plugin-conflict-title"
    >
      <DialogTitle id="plugin-conflict-title">
        {t('pluginConflict.title')}
      </DialogTitle>
      <DialogContent dividers>
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t('pluginConflict.warning')}
        </Alert>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Typography variant="body2" sx={{ mb: 1 }}>
          <strong>{t('pluginConflict.token')}:</strong> {conflict.token.field} ·{' '}
          {asText(conflict.token.submitted)} → {asText(conflict.token.current)}
        </Typography>
        {rows.length === 0 ? (
          <Typography variant="body2">
            {t('pluginConflict.noFields')}
          </Typography>
        ) : (
          <Box sx={{ maxHeight: '40vh', overflow: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('pluginConflict.field')}</TableCell>
                  <TableCell>{t('pluginConflict.yourValue')}</TableCell>
                  <TableCell>{t('pluginConflict.currentValue')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell>{row.key}</TableCell>
                    <TableCell>{asText(row.submitted)}</TableCell>
                    <TableCell>{asText(row.current)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} disabled={busy !== null}>
          {t('pluginConflict.cancel')}
        </Button>
        <Button onClick={() => void run('reload')} disabled={busy !== null}>
          {busy === 'reload'
            ? t('pluginConflict.reloading')
            : t('pluginConflict.reload')}
        </Button>
        <Button
          variant="contained"
          onClick={() => void run('retry')}
          disabled={busy !== null}
        >
          {busy === 'retry'
            ? t('pluginConflict.retrying')
            : t('pluginConflict.retry')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ConflictDialog;
