/**
 * F1.14 — Subida de ficheros de plugins (`POST /restapi/pluginupload`).
 *
 * Envía `FormData` con `file` y `plugin`, con sesión/fingerprint/CSRF. No fija
 * `Content-Type` para que el navegador ponga el boundary multipart.
 *
 * `fetch` no expone progreso de subida; si hay `XMLHttpRequest` disponible y
 * el llamador no inyecta `fetchImpl`, se usa XHR para emitir `onProgress`.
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

export const PLUGIN_UPLOAD_DEFAULT_MAX_BYTES = 50 * 1024 * 1024;

export interface PluginUploadResult {
  path?: string;
  url: string;
  stored_name?: string;
  original_name: string;
  filename: string;
  size: number;
  hash: string;
  mime_type: string;
  deduplicated: boolean;
}

export interface PluginUploadFileOptions extends PluginServiceConnection {
  file: File | Blob;
  fileName?: string;
  plugin?: string;
  maxBytes?: number;
  allowedTypes?: string[];
  onProgress?: (percent: number) => void;
}

export interface PluginUploadValidationInput {
  name: string;
  size: number;
  type?: string;
}

export type PluginUploadValidationError =
  'file_required' | 'file_too_large' | 'invalid_type';

/** Valida tipo/tamaño antes de enviar (el backend vuelve a validar). */
export function validatePluginUpload(
  file: PluginUploadValidationInput | null | undefined,
  options: { maxBytes?: number; allowedTypes?: string[] } = {},
): PluginUploadValidationError | null {
  if (!file) return 'file_required';
  const maxBytes = options.maxBytes ?? PLUGIN_UPLOAD_DEFAULT_MAX_BYTES;
  if (Number.isFinite(maxBytes) && maxBytes > 0 && file.size > maxBytes)
    return 'file_too_large';
  const allowed = (options.allowedTypes ?? [])
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length > 0) {
    const name = String(file.name ?? '').toLowerCase();
    const mime = String(file.type ?? '').toLowerCase();
    const matches = allowed.some((rule) => {
      if (rule.endsWith('/*')) return mime.startsWith(rule.slice(0, -1));
      if (rule.startsWith('.')) return name.endsWith(rule);
      return mime === rule || name.endsWith(rule);
    });
    if (!matches) return 'invalid_type';
  }
  return null;
}

/** Normaliza la respuesta `{ data: {...} }` de `pluginupload`. */
export function parsePluginUploadResponse(
  payload: any,
  status: number,
): PluginUploadResult {
  const data = unwrapPluginServiceData(payload);
  if (!data || typeof data !== 'object' || !data.url) {
    throw new PluginApiError(
      status >= 400 ? status : 502,
      'invalid_upload_response',
      messageFromPayload(payload, 'Invalid upload response'),
      payload,
    );
  }
  return {
    path: data.path,
    url: String(data.url),
    stored_name: data.stored_name,
    original_name: String(data.original_name ?? data.filename ?? 'file'),
    filename: String(data.filename ?? data.original_name ?? 'file'),
    size: Number(data.size ?? 0),
    hash: String(data.hash ?? ''),
    mime_type: String(data.mime_type ?? ''),
    deduplicated: data.deduplicated === true,
  };
}

function uploadError(response: Response, payload: any): PluginApiError {
  const bodyCode = Number(payload?.code ?? payload?.statusCode);
  const status =
    response.status >= 400
      ? response.status
      : Number.isFinite(bodyCode) && bodyCode >= 400
        ? bodyCode
        : response.status;
  const message = messageFromPayload(payload, `Upload failed (${status})`);
  if (status === 403 || status === 401)
    return new PluginPermissionError(
      status === 401 ? 403 : status,
      'permission_denied',
      message,
      payload,
    );
  if (status === 413)
    return new PluginApiError(413, 'file_too_large', message, payload);
  return new PluginApiError(status, `http_${status}`, message, payload);
}

export async function uploadPluginFile(
  options: PluginUploadFileOptions,
): Promise<PluginUploadResult> {
  const fileName =
    options.fileName ??
    (options.file instanceof File ? options.file.name : 'file');
  const validation = validatePluginUpload(
    { name: fileName, size: options.file?.size ?? 0 },
    { maxBytes: options.maxBytes, allowedTypes: options.allowedTypes },
  );
  if (validation === 'file_required')
    throw new PluginApiError(400, 'file_required', 'A file is required', null);
  if (validation === 'file_too_large')
    throw new PluginApiError(
      413,
      'file_too_large',
      'File exceeds the maximum size',
      null,
    );
  if (validation === 'invalid_type')
    throw new PluginApiError(
      415,
      'invalid_type',
      'File type is not allowed',
      null,
    );

  const formData = new FormData();
  formData.append('file', options.file, fileName);
  if (options.plugin) formData.append('plugin', options.plugin);
  const url = `${pluginApiBaseUrl(options.baseUrl)}/pluginupload`;
  const headers = buildPluginServiceHeaders(options);

  const useXhr =
    !options.fetchImpl &&
    typeof XMLHttpRequest !== 'undefined' &&
    typeof options.onProgress === 'function';

  if (useXhr) {
    return await new Promise<PluginUploadResult>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      for (const [key, value] of Object.entries(headers))
        xhr.setRequestHeader(key, value);
      if (xhr.upload && options.onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable)
            options.onProgress?.(
              Math.min(100, Math.round((event.loaded / event.total) * 100)),
            );
        };
      }
      xhr.onerror = () =>
        reject(
          new PluginApiError(
            0,
            'network_error',
            'Network error uploading',
            null,
          ),
        );
      xhr.onload = () => {
        let payload: any;
        try {
          payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          payload = xhr.responseText;
        }
        const response = { status: xhr.status } as Response;
        if (xhr.status >= 400) {
          reject(uploadError(response, payload));
          return;
        }
        try {
          resolve(parsePluginUploadResponse(payload, xhr.status));
        } catch (error) {
          reject(error);
        }
      };
      xhr.send(formData);
    });
  }

  const fetchImpl: typeof fetch =
    options.fetchImpl ?? ((input, init) => fetch(input, init));
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: formData,
    });
  } catch (error: any) {
    throw new PluginApiError(
      0,
      'network_error',
      error?.message || 'Network error uploading',
      null,
    );
  }
  const payload = await parsePluginServicePayload(response);
  if (!response.ok) throw uploadError(response, payload);
  options.onProgress?.(100);
  return parsePluginUploadResponse(payload, response.status);
}
