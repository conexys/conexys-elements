/**
 * F1.13 — Utilidades puras para el diálogo de conflicto 409.
 *
 * `PluginConflictPayload` llega de `PluginConflictError` (cliente tipado) o de
 * `extractPluginConflict` (clientes legacy). Aquí solo se compara lo enviado
 * con el registro actual para mostrar el diff y decidir el reintento.
 */

import type { PluginConflictPayload } from '../utilities/pluginEtag';

export interface PluginConflictDiffRow {
  key: string;
  submitted: any;
  current: any;
  changed: boolean;
}

/** Campos de `submitted` que difieren del registro `current` del servidor. */
export function buildPluginConflictDiff(
  conflict: PluginConflictPayload | null | undefined,
  ignore: string[] = ['id', '_row_version'],
): PluginConflictDiffRow[] {
  if (!conflict) return [];
  const submitted = conflict.submitted ?? {};
  const current = conflict.current ?? {};
  const ignored = new Set(ignore);
  const keys = new Set([...Object.keys(submitted), ...Object.keys(current)]);
  const rows: PluginConflictDiffRow[] = [];
  for (const key of Array.from(keys).sort()) {
    if (ignored.has(key)) continue;
    const a = submitted[key];
    const b = current[key];
    rows.push({
      key,
      submitted: a,
      current: b,
      changed: JSON.stringify(a) !== JSON.stringify(b),
    });
  }
  return rows;
}

/** Solo los campos que el usuario intentó cambiar y difieren del servidor. */
export function pluginConflictChangedRows(
  conflict: PluginConflictPayload | null | undefined,
): PluginConflictDiffRow[] {
  return buildPluginConflictDiff(conflict).filter((row) => row.changed);
}
