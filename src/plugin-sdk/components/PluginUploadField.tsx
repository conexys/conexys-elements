/**
 * F1.14 — Campo de subida compartido (`PluginUploadField`).
 *
 * Envía el fichero a `POST /restapi/pluginupload` con CSRF, valida tipo y
 * tamaño antes de subir, muestra progreso y devuelve la respuesta con
 * `url`/`hash`/nombre original. El host decide qué campos del formulario
 * rellenar con el resultado.
 */

import React, { useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';
import type { PluginServiceConnection } from '../http';
import {
  PLUGIN_UPLOAD_DEFAULT_MAX_BYTES,
  uploadPluginFile,
  type PluginUploadResult,
} from '../uploads';

export interface PluginUploadFieldProps {
  plugin: string;
  onUploaded: (result: PluginUploadResult) => void;
  onError?: (error: Error) => void;
  accept?: string;
  maxBytes?: number;
  allowedTypes?: string[];
  connection?: PluginServiceConnection;
  disabled?: boolean;
  label?: string;
  currentName?: string | null;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PluginUploadField: React.FC<PluginUploadFieldProps> = ({
  plugin,
  onUploaded,
  onError,
  accept,
  maxBytes = PLUGIN_UPLOAD_DEFAULT_MAX_BYTES,
  allowedTypes,
  connection,
  disabled,
  label,
  currentName,
}) => {
  const { t } = useTranslation('global');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string>('');
  const [uploaded, setUploaded] = useState<PluginUploadResult | null>(null);

  const pick = (): void => {
    if (!uploading && !disabled) inputRef.current?.click();
  };

  const handleFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setError('');
    setUploaded(null);
    setUploading(true);
    setProgress(0);
    try {
      const result = await uploadPluginFile({
        ...(connection ?? {}),
        file,
        fileName: file.name,
        plugin,
        maxBytes,
        allowedTypes,
        onProgress: (value) => setProgress(value),
      });
      setUploaded(result);
      onUploaded(result);
    } catch (err: any) {
      const code = typeof err?.code === 'string' ? err.code : '';
      const message =
        code === 'file_too_large'
          ? t('pluginUpload.tooLarge')
          : code === 'invalid_type'
            ? t('pluginUpload.invalidType')
            : err?.message || t('pluginUpload.error');
      setError(message);
      onError?.(err instanceof Error ? err : new Error(message));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const shownName = uploaded?.original_name ?? currentName ?? null;

  return (
    <Box>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}
      >
        <Button
          variant="outlined"
          size="small"
          onClick={pick}
          disabled={uploading || disabled}
        >
          {uploading
            ? t('pluginUpload.uploading')
            : (label ?? t('pluginUpload.selectFile'))}
        </Button>
        {shownName && (
          <Typography variant="body2">
            {shownName}
            {uploaded ? ` · ${formatBytes(uploaded.size)}` : ''}
          </Typography>
        )}
      </Box>
      {uploading && (
        <LinearProgress
          variant={progress > 0 ? 'determinate' : 'indeterminate'}
          value={progress}
          sx={{ mt: 1 }}
        />
      )}
      {uploaded?.hash && (
        <Typography variant="caption" color="text.secondary">
          {t('pluginUpload.hash')}: {uploaded.hash.slice(0, 16)}…
        </Typography>
      )}
      {error && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {error}
        </Alert>
      )}
    </Box>
  );
};

export default PluginUploadField;
