/**
 * Contrato del command palette (D3).
 *
 * El componente es agnóstico del backend: el host le pasa un `fetcher` y un
 * `actionsFetcher`. Así el mismo palette sirve al admin y a futuros frontends
 * sin acoplarse a `/restapi/search`.
 */

export interface CommandPaletteItem {
  id: string;
  type: string;
  module?: string;
  title: string;
  subtitle?: string | null;
  url?: string | null;
  icon?: string | null;
  score?: number;
  meta?: Record<string, any>;
}

export interface CommandPaletteProviderSummary {
  key: string;
  module?: string;
  count?: number;
  tookMs?: number;
  error?: boolean;
}

export interface CommandPaletteResponse {
  results: CommandPaletteItem[];
  total?: number;
  providers?: CommandPaletteProviderSummary[];
}

export interface CommandPaletteFetchParams {
  term: string;
  page: number;
  limit: number;
}

export type CommandPaletteFetcher = (
  params: CommandPaletteFetchParams,
) => Promise<CommandPaletteResponse>;

export type CommandPaletteActionsFetcher = () => Promise<
  CommandPaletteItem[] | CommandPaletteResponse
>;

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelect: (item: CommandPaletteItem) => void;
  fetcher: CommandPaletteFetcher;
  actionsFetcher?: CommandPaletteActionsFetcher;
  onViewAll?: (term: string) => void;
  recentStorageKey?: string;
  debounceMs?: number;
  minTermLength?: number;
  placeholder?: string;
}
