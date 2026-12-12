/**
 * Command palette reutilizable (D3/D4).
 *
 * - Ctrl/Cmd+K lo abre desde el host (`AppHeader`).
 * - Búsqueda con debounce; el host decide cómo consultar (`fetcher`).
 * - Acciones rápidas y recientes se mezclan con los resultados.
 * - Navegación completa por teclado y estado vacío/error.
 *
 * No conoce `/restapi/search` ni los permisos: el backend ya filtró los
 * resultados y las acciones que recibe.
 * @module components/command/CommandPalette
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import ArticleIcon from '@mui/icons-material/Article';
import BoltIcon from '@mui/icons-material/Bolt';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DashboardIcon from '@mui/icons-material/Dashboard';
import ExtensionIcon from '@mui/icons-material/Extension';
import GroupIcon from '@mui/icons-material/Group';
import HistoryIcon from '@mui/icons-material/History';
import MailIcon from '@mui/icons-material/Mail';
import MenuIcon from '@mui/icons-material/Menu';
import OutboxIcon from '@mui/icons-material/Outbox';
import PermMediaIcon from '@mui/icons-material/PermMedia';
import PersonIcon from '@mui/icons-material/Person';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import SearchIcon from '@mui/icons-material/Search';
import SettingsIcon from '@mui/icons-material/Settings';
import TuneIcon from '@mui/icons-material/Tune';
import type { SvgIconComponent } from '@mui/icons-material';
import type {
  CommandPaletteActionsFetcher,
  CommandPaletteFetcher,
  CommandPaletteItem,
  CommandPaletteProps,
  CommandPaletteResponse,
} from './commandPalette.types';
import {
  DEFAULT_RECENT_STORAGE_KEY,
  fuzzyScore,
  pushRecentItem,
  readRecentItems,
  writeRecentItems,
} from './commandPalette.utils';

type EntryKind = 'action' | 'result' | 'recent';

interface Entry {
  kind: EntryKind;
  item: CommandPaletteItem;
}

const ICONS: Record<string, SvgIconComponent> = {
  user: PersonIcon,
  plugin: ExtensionIcon,
  setting: TuneIcon,
  page: ArticleIcon,
  action: BoltIcon,
  person: PersonIcon,
  person_add: PersonAddIcon,
  group: GroupIcon,
  settings: SettingsIcon,
  extension: ExtensionIcon,
  perm_media: PermMediaIcon,
  mail: MailIcon,
  outbox: OutboxIcon,
  receipt_long: ReceiptLongIcon,
  account_circle: AccountCircleIcon,
  dashboard: DashboardIcon,
  menu: MenuIcon,
};

function normalizeItems(
  response: CommandPaletteItem[] | CommandPaletteResponse,
): CommandPaletteItem[] {
  if (Array.isArray(response)) return response;
  if (response && Array.isArray(response.results)) return response.results;
  if (response && Array.isArray((response as any).items))
    return (response as any).items;
  return [];
}

function iconFor(item: CommandPaletteItem): SvgIconComponent {
  return ICONS[item.icon ?? ''] ?? ICONS[item.type] ?? ChevronRightIcon;
}

export default function CommandPalette({
  open,
  onClose,
  onSelect,
  fetcher,
  actionsFetcher,
  onViewAll,
  recentStorageKey = DEFAULT_RECENT_STORAGE_KEY,
  debounceMs = 250,
  minTermLength = 2,
  placeholder,
}: CommandPaletteProps): React.JSX.Element {
  const { t } = useTranslation('global');

  const [query, setQuery] = useState<string>('');
  const [actions, setActions] = useState<CommandPaletteItem[]>([]);
  const [results, setResults] = useState<CommandPaletteItem[]>([]);
  const [recent, setRecent] = useState<CommandPaletteItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const fetcherRef = useRef<CommandPaletteFetcher>(fetcher);
  const actionsFetcherRef = useRef<CommandPaletteActionsFetcher | undefined>(
    actionsFetcher,
  );
  const requestRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    actionsFetcherRef.current = actionsFetcher;
  }, [actionsFetcher]);

  // Al abrir: limpiar consulta, cargar recientes y acciones permitidas.
  useEffect(() => {
    if (!open) {
      requestRef.current += 1;
      return;
    }

    setQuery('');
    setResults([]);
    setError(false);
    setLoading(false);
    setActiveIndex(0);
    setRecent(readRecentItems(recentStorageKey));

    let cancelled = false;
    const load = actionsFetcherRef.current;
    if (load) {
      load()
        .then((response) => {
          if (!cancelled) setActions(normalizeItems(response));
        })
        .catch(() => {
          if (!cancelled) setActions([]);
        });
    } else {
      setActions([]);
    }

    return () => {
      cancelled = true;
    };
  }, [open, recentStorageKey]);

  // Búsqueda con debounce; ignora respuestas de consultas anteriores.
  useEffect(() => {
    if (!open) return;

    if (timerRef.current) clearTimeout(timerRef.current);
    const term = query.trim();
    // Cualquier cambio de consulta invalida las respuestas en vuelo, incluso
    // cuando el término pasa a ser demasiado corto.
    const requestId = ++requestRef.current;

    if (term.length < minTermLength) {
      setResults([]);
      setLoading(false);
      setError(false);
      return;
    }

    setLoading(true);

    timerRef.current = setTimeout(async () => {
      try {
        const response = await fetcherRef.current({ term, page: 1, limit: 20 });
        if (requestId !== requestRef.current) return;
        setResults(
          normalizeItems(response).filter((item) => item.type !== 'action'),
        );
        setError(false);
      } catch {
        if (requestId !== requestRef.current) return;
        setResults([]);
        setError(true);
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    }, debounceMs);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [open, query, minTermLength, debounceMs]);

  const term = query.trim();

  const visibleActions = useMemo(() => {
    if (!term) return actions;
    return actions
      .map((item) => ({
        item,
        score: Math.max(
          fuzzyScore(item.title, term),
          fuzzyScore(String(item.meta?.action ?? ''), term),
        ),
      }))
      .filter((entry) => entry.score >= 0.4)
      .sort(
        (a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title),
      )
      .map((entry) => entry.item);
  }, [actions, term]);

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [];

    if (term) {
      visibleActions.forEach((item) => list.push({ kind: 'action', item }));
      results.forEach((item) => list.push({ kind: 'result', item }));
      return list;
    }

    actions.forEach((item) => list.push({ kind: 'action', item }));
    const actionIds = new Set(actions.map((item) => item.id));
    recent
      .filter((item) => !actionIds.has(item.id))
      .forEach((item) => list.push({ kind: 'recent', item }));
    return list;
  }, [term, visibleActions, results, actions, recent]);

  useEffect(() => {
    setActiveIndex((current) => {
      if (entries.length === 0) return 0;
      return Math.min(current, entries.length - 1);
    });
  }, [entries.length]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const selectItem = useCallback(
    (item: CommandPaletteItem): void => {
      setRecent(pushRecentItem(recentStorageKey, item));
      onSelect(item);
      onClose();
    },
    [onClose, onSelect, recentStorageKey],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>): void => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((current) =>
          entries.length === 0 ? 0 : (current + 1) % entries.length,
        );
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((current) =>
          entries.length === 0
            ? 0
            : (current - 1 + entries.length) % entries.length,
        );
        return;
      }
      if (event.key === 'Enter') {
        const entry = entries[activeIndex];
        if (!entry) return;
        event.preventDefault();
        selectItem(entry.item);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    },
    [activeIndex, entries, onClose, selectItem],
  );

  const sectionLabel = (kind: EntryKind): string => {
    if (kind === 'action') return t('Search.actions');
    if (kind === 'result') return t('Search.results');
    return t('Search.recent');
  };

  const typeLabel = (type: string): string => t(`Search.type_${type}`);

  const showEmpty =
    term.length >= minTermLength && !loading && !error && entries.length === 0;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-label={placeholder ?? t('Search.placeholder')}
      slotProps={{
        paper: {
          sx: {
            alignSelf: 'flex-start',
            mt: { xs: 2, sm: 8 },
            borderRadius: 2,
            overflow: 'hidden',
          },
        },
      }}
    >
      <Box sx={{ p: 1.5, pb: 0 }}>
        <TextField
          fullWidth
          autoFocus
          size="small"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder ?? t('Search.placeholder')}
          slotProps={{
            htmlInput: {
              'aria-label': placeholder ?? t('Search.placeholder'),
              'aria-autocomplete': 'list',
              'aria-controls': 'command-palette-listbox',
              'aria-activedescendant':
                entries.length > 0
                  ? `command-palette-option-${activeIndex}`
                  : undefined,
            },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <Chip size="small" label={t('Search.shortcut')} />
                </InputAdornment>
              ),
            },
          }}
        />
      </Box>

      {loading && (
        <Box sx={{ px: 1.5, pt: 1 }}>
          <CircularProgress size={18} />
        </Box>
      )}
      {error && (
        <Box sx={{ px: 1.5, pt: 1.5 }}>
          <Alert severity="error">{t('Search.error')}</Alert>
        </Box>
      )}

      <List
        id="command-palette-listbox"
        role="listbox"
        aria-label={placeholder ?? t('Search.placeholder')}
        sx={{ maxHeight: 420, overflowY: 'auto', py: 1 }}
      >
        {entries.map((entry, index) => {
          const Icon = iconFor(entry.item);
          const previous = index > 0 ? entries[index - 1].kind : null;
          return (
            <React.Fragment key={`${entry.kind}-${entry.item.id}`}>
              {entry.kind !== previous && (
                <Typography
                  variant="overline"
                  sx={{
                    display: 'block',
                    px: 2,
                    pt: 1,
                    color: 'text.secondary',
                  }}
                >
                  {sectionLabel(entry.kind)}
                </Typography>
              )}
              <ListItemButton
                id={`command-palette-option-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                selected={index === activeIndex}
                ref={(node) => {
                  itemRefs.current[index] = node;
                }}
                onClick={() => selectItem(entry.item)}
                onMouseEnter={() => setActiveIndex(index)}
                sx={{ mx: 1, borderRadius: 1 }}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>
                  {entry.kind === 'recent' ? (
                    <HistoryIcon fontSize="small" />
                  ) : (
                    <Icon fontSize="small" />
                  )}
                </ListItemIcon>
                <ListItemText
                  primary={entry.item.title}
                  secondary={entry.item.subtitle || typeLabel(entry.item.type)}
                  slotProps={{
                    primary: { noWrap: true },
                    secondary: { noWrap: true },
                  }}
                />
              </ListItemButton>
            </React.Fragment>
          );
        })}

        {showEmpty && (
          <Box sx={{ px: 2, py: 3, textAlign: 'center' }}>
            <Typography variant="body2" gutterBottom>
              {t('Search.no_results', { term })}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t('Search.no_results_hint')}
            </Typography>
          </Box>
        )}
      </List>

      <Divider />
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 1.5,
          py: 1,
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {t('Search.hint_navigate')} · {t('Search.hint_select')} ·{' '}
          {t('Search.hint_close')}
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          {!term && recent.length > 0 && (
            <Button
              size="small"
              onClick={() => setRecent(writeRecentItems(recentStorageKey, []))}
            >
              {t('Search.clear_recent')}
            </Button>
          )}
          {term.length >= minTermLength && onViewAll && (
            <Button
              size="small"
              onClick={() => {
                onViewAll(term);
                onClose();
              }}
            >
              {t('Search.view_all')}
            </Button>
          )}
        </Box>
      </Box>
    </Dialog>
  );
}
