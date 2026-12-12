import type { CommandPaletteItem } from './commandPalette.types';

export const DEFAULT_RECENT_STORAGE_KEY = 'conexys.commandPalette.recent';
export const MAX_RECENT_ITEMS = 8;

/** Puntuación difusa 0–1: exacto > prefijo > palabra > subcadena > subsequence. */
export function fuzzyScore(text: string, term: string): number {
  const value = String(text ?? '')
    .toLowerCase()
    .trim();
  const needle = String(term ?? '')
    .toLowerCase()
    .trim();
  if (!value || !needle) return 0;
  if (value === needle) return 1;
  if (value.startsWith(needle)) return 0.9;

  const words = value.split(/[\s\-_/·.,:;()]+/).filter(Boolean);
  if (words.some((word) => word.startsWith(needle))) return 0.8;
  if (value.includes(needle)) return 0.6;

  let index = 0;
  for (const char of value) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return 0.4;
  }
  return 0;
}

function isItem(value: any): value is CommandPaletteItem {
  return (
    value &&
    typeof value === 'object' &&
    typeof value.id === 'string' &&
    typeof value.title === 'string'
  );
}

export function readRecentItems(key: string): CommandPaletteItem[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isItem).slice(0, MAX_RECENT_ITEMS)
      : [];
  } catch {
    return [];
  }
}

export function writeRecentItems(
  key: string,
  items: CommandPaletteItem[],
): CommandPaletteItem[] {
  const next = items.slice(0, MAX_RECENT_ITEMS);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Almacenamiento no disponible (modo privado/cuota): el palette sigue.
  }
  return next;
}

export function pushRecentItem(
  key: string,
  item: CommandPaletteItem,
): CommandPaletteItem[] {
  const current = readRecentItems(key).filter((entry) => entry.id !== item.id);
  return writeRecentItems(key, [item, ...current]);
}
