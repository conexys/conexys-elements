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
  MediaPickerUsageInput,
} from './mediaPicker.types';

type ConfigLogs = ReturnType<typeof useConexysConfig> | null | undefined;

async function buildHeaders(
  fpHash: string,
  configLogs?: ConfigLogs,
): Promise<Record<string, string>> {
  const config = (configLogs ?? {}) as ReturnType<typeof useConexysConfig>;
  const fingerprint = await getOrSetFingerprint(fpHash, configLogs ?? undefined);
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
  const result = dataOf<{ items: Array<{ ok: boolean; media?: MediaPickerItem }> }>(
    response,
  );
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
