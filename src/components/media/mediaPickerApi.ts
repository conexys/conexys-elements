/**
 * @fileoverview Cliente HTTP mínimo de la biblioteca de medios para el
 * selector reutilizable (B8). Reutiliza la sesión, la huella y el CSRF del
 * host (admin o plugin) sin exigir configuración extra.
 * @module components/media/mediaPickerApi
 */

import axios from 'axios';
import { Url } from '../../constants/global';
import { authStorage } from '../../utilities/authStorage';
import { getOrSetFingerprint } from '../../shared/baseFingerprintService';
import { useConexysConfig } from '../../config/ConexysConfig';
import type {
  MediaPickerFolder,
  MediaPickerItem,
  MediaPickerListResponse,
  MediaPickerQuery,
  MediaPickerTag,
  MediaPickerUsageExtra,
  MediaPickerUsageInput,
  MediaPickerUsageRecord,
} from './mediaPicker.types';

type ConfigLogs = ReturnType<typeof useConexysConfig> | null | undefined;

async function buildHeaders(
  fpHash: string,
  configLogs?: ConfigLogs,
): Promise<Record<string, string>> {
  const config = (configLogs ?? {}) as ReturnType<typeof useConexysConfig>;
  const fingerprint = await getOrSetFingerprint(
    fpHash,
    configLogs ?? undefined,
  );
  return {
    'Content-Type': 'application/json',
    'X-Session-ID': authStorage.getSessionId(config) || '',
    'X-Fingerprint': fingerprint,
    'X-Session-Type': authStorage.getSessionTypeValue(config),
    'X-CSRF-Token': authStorage.getCsrfToken() || '',
  };
}

function dataOf<T>(response: any): T {
  return (response?.data?.data ?? response?.data) as T;
}

/** Listado paginado con búsqueda, tipo, carpeta y etiqueta. */
export async function pickerListMedia(
  fpHash: string,
  query: MediaPickerQuery,
  configLogs?: ConfigLogs,
): Promise<MediaPickerListResponse> {
  const params: Record<string, string | number> = {
    page: query.page ?? 1,
    per_page: query.per_page ?? 60,
    type: query.type ?? 'all',
    status: 'active',
    sort: '-created_at',
  };
  if (query.q?.trim()) params.q = query.q.trim();
  if (query.folder_id) params.folder_id = query.folder_id;
  if (query.tag_id) params.tag_id = query.tag_id;

  const response = await axios.get(Url + 'media', {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
    params,
  });
  return dataOf<MediaPickerListResponse>(response);
}

export async function pickerListFolders(
  fpHash: string,
  configLogs?: ConfigLogs,
): Promise<MediaPickerFolder[]> {
  const response = await axios.get(Url + 'media/folders', {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
  });
  return dataOf<MediaPickerFolder[]>(response);
}

export async function pickerListTags(
  fpHash: string,
  configLogs?: ConfigLogs,
): Promise<MediaPickerTag[]> {
  const response = await axios.get(Url + 'media/tags', {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
  });
  return dataOf<MediaPickerTag[]>(response);
}

/** Sube un archivo desde el selector y devuelve el primer medio creado. */
export async function pickerUpload(
  fpHash: string,
  file: File,
  configLogs?: ConfigLogs,
): Promise<MediaPickerItem | null> {
  const form = new FormData();
  form.append('files', file);
  const headers = await buildHeaders(fpHash, configLogs);
  delete headers['Content-Type'];

  const response = await axios.post(Url + 'media/upload', form, {
    withCredentials: true,
    headers,
  });
  const result = dataOf<{
    items: Array<{ ok: boolean; media?: MediaPickerItem }>;
  }>(response);
  return result.items?.find((item) => item.ok && item.media)?.media ?? null;
}

/** Registra el uso de un medio desde el contenido del plugin (B11). */
export async function pickerRegisterUsage(
  fpHash: string,
  mediaId: number,
  usage: MediaPickerUsageInput,
  configLogs?: ConfigLogs,
): Promise<void> {
  await axios.post(`${Url}media/${mediaId}/usages`, usage, {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
  });
}

/** Detalle de un medio (B11.1); se usa para conocer su URL actual. */
export async function pickerGetMedia(
  fpHash: string,
  mediaId: number,
  configLogs?: ConfigLogs,
): Promise<MediaPickerItem> {
  const response = await axios.get(`${Url}media/${mediaId}`, {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
  });
  return dataOf<MediaPickerItem>(response);
}

/** Usos registrados de un registro de plugin (B11.1). */
export async function pickerListRecordUsages(
  fpHash: string,
  usage: MediaPickerUsageInput,
  configLogs?: ConfigLogs,
): Promise<MediaPickerUsageRecord[]> {
  const response = await axios.get(Url + 'media/usages', {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
    params: {
      plugin: usage.plugin,
      table_name: usage.table_name,
      record_id: usage.record_id,
    },
  });
  return dataOf<MediaPickerUsageRecord[]>(response);
}

/** Retira un uso concreto de un medio (B11.1). */
export async function pickerRemoveUsage(
  fpHash: string,
  mediaId: number,
  usage: MediaPickerUsageInput,
  configLogs?: ConfigLogs,
): Promise<void> {
  await axios.delete(`${Url}media/${mediaId}/usages`, {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
    data: usage,
  });
}

/**
 * Reconcilia los usos de un registro con las imágenes que siguen en el HTML
 * (B11.1).
 *
 * - `extras` son los medios elegidos en esta edición (aún sin fila de uso).
 * - Se conserva lo que sigue apareciendo en el contenido, se registra lo nuevo
 *   y se retira solo lo que ya no está. No borra y recrea: evita perder usos
 *   si una llamada falla.
 */
export async function pickerSyncRecordUsages(
  fpHash: string,
  usage: MediaPickerUsageInput,
  html: string,
  extras: MediaPickerUsageExtra[] = [],
  configLogs?: ConfigLogs,
): Promise<{ registered: number; removed: number }> {
  const field = usage.field ?? null;
  const current = (
    await pickerListRecordUsages(fpHash, usage, configLogs)
  ).filter((row) => (row.field ?? null) === field);

  const urls = new Map<number, string>();
  const unresolved = new Set<number>();
  for (const row of current) {
    if (urls.has(row.media_id)) continue;
    try {
      const media = await pickerGetMedia(fpHash, row.media_id, configLogs);
      if (media?.url) urls.set(row.media_id, media.url);
      else unresolved.add(row.media_id);
    } catch {
      // Un medio inaccesible o borrado no debe retirar un uso que no se puede
      // comprobar; se deja intacto.
      unresolved.add(row.media_id);
    }
  }
  for (const extra of extras) {
    if (extra?.id && extra.url) urls.set(extra.id, extra.url);
  }

  const origin =
    typeof window !== 'undefined' && window.location
      ? window.location.origin
      : '';
  const present = (url: string): boolean => {
    if (!url) return false;
    if (html.includes(url)) return true;
    const absolute = url.startsWith('http')
      ? url
      : new URL(url, origin || 'http://localhost').toString();
    return html.includes(absolute);
  };

  const desired = new Set<number>();
  for (const [mediaId, url] of urls) {
    if (present(url)) desired.add(mediaId);
  }

  const currentIds = new Set(current.map((row) => row.media_id));
  const toRegister = [...desired].filter((mediaId) => !currentIds.has(mediaId));
  const toRemove = [...currentIds].filter(
    (mediaId) => !desired.has(mediaId) && !unresolved.has(mediaId),
  );

  await Promise.all([
    ...toRegister.map((mediaId) =>
      pickerRegisterUsage(fpHash, mediaId, usage, configLogs),
    ),
    ...toRemove.map((mediaId) =>
      pickerRemoveUsage(fpHash, mediaId, usage, configLogs),
    ),
  ]);

  return { registered: toRegister.length, removed: toRemove.length };
}

/** Retira todos los usos de un registro (al borrar el contenido). */
export async function pickerRemoveRecordUsages(
  fpHash: string,
  usage: MediaPickerUsageInput,
  configLogs?: ConfigLogs,
): Promise<void> {
  await axios.delete(Url + 'media/usages', {
    withCredentials: true,
    headers: await buildHeaders(fpHash, configLogs),
    params: {
      plugin: usage.plugin,
      table_name: usage.table_name,
      record_id: usage.record_id,
    },
  });
}
