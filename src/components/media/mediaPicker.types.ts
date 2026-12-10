/**
 * @fileoverview Tipos públicos del selector de medios (B8).
 * @module components/media/mediaPicker.types
 */

export interface MediaPickerTag {
  id: number;
  name: string;
  media_count?: number;
}

export interface MediaPickerItem {
  id: number;
  uuid: string;
  original_name: string;
  title: string | null;
  alt_text: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  folder_id: number | null;
  tags: MediaPickerTag[];
  url: string;
  thumb_url: string | null;
  status: 'active' | 'deleted';
}

export interface MediaPickerFolder {
  id: number;
  name: string;
  parent_id: number | null;
  media_count: number;
}

export interface MediaPickerListResponse {
  items: MediaPickerItem[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface MediaPickerQuery {
  q?: string;
  type?: 'all' | 'image' | 'document';
  folder_id?: number | null;
  tag_id?: number | null;
  page?: number;
  per_page?: number;
}

/** Uso que registra el plugin al guardar contenido (B11). */
export interface MediaPickerUsageInput {
  plugin: string;
  table_name: string;
  record_id: string;
  field?: string | null;
}

/** Uso tal y como lo devuelve la API (B11.1). */
export interface MediaPickerUsageRecord {
  media_id: number;
  plugin: string | null;
  table_name: string | null;
  record_id: string | null;
  field: string | null;
}

/** Medio seleccionado en la sesión de edición, aún sin guardar. */
export interface MediaPickerUsageExtra {
  id: number;
  url: string;
}
