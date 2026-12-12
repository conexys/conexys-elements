/**
 * @fileoverview Selector de medios reutilizable (B8).
 *
 * Un plugin o vista puede elegir uno o varios medios de la biblioteca sin
 * duplicar lógica de subida, búsqueda, carpetas o etiquetas.
 * @module components/media/MediaPicker
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Pagination from '@mui/material/Pagination';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DescriptionIcon from '@mui/icons-material/Description';
import ImageIcon from '@mui/icons-material/Image';
import SearchIcon from '@mui/icons-material/Search';
import { useConexysConfig } from '../../config/ConexysConfig';
import {
  pickerListFolders,
  pickerListMedia,
  pickerListTags,
  pickerUpload,
} from './mediaPickerApi';
import type {
  MediaPickerFolder,
  MediaPickerItem,
  MediaPickerTag,
} from './mediaPicker.types';

export interface MediaPickerProps {
  open: boolean;
  fpHash: string;
  onClose: () => void;
  onSelect: (selection: MediaPickerItem | MediaPickerItem[]) => void;
  multiple?: boolean;
  accept?: 'all' | 'image' | 'document';
  title?: string;
  configLogs?: ReturnType<typeof useConexysConfig>;
}

const PER_PAGE = 60;

function isImage(mime: string): boolean {
  return String(mime || '').startsWith('image/');
}

function folderPath(
  folder: MediaPickerFolder,
  byId: Map<number, MediaPickerFolder>,
): string {
  const parts: string[] = [folder.name];
  let current = folder.parent_id;
  let guard = 0;
  while (current && byId.has(current) && guard < 50) {
    const parent = byId.get(current)!;
    parts.unshift(parent.name);
    current = parent.parent_id;
    guard += 1;
  }
  return parts.join(' / ');
}

const MediaPicker: React.FC<MediaPickerProps> = ({
  open,
  fpHash,
  onClose,
  onSelect,
  multiple = false,
  accept = 'all',
  title,
  configLogs: injectedConfig,
}) => {
  const [t] = useTranslation('global');
  const contextConfig = useConexysConfig();
  const configLogs = injectedConfig ?? contextConfig;

  const [items, setItems] = useState<MediaPickerItem[]>([]);
  const [folders, setFolders] = useState<MediaPickerFolder[]>([]);
  const [tags, setTags] = useState<MediaPickerTag[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [type, setType] = useState<'all' | 'image' | 'document'>(accept);
  const [folderId, setFolderId] = useState('');
  const [tagId, setTagId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<MediaPickerItem[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const uploadInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setDebouncedQuery('');
    setType(accept);
    setFolderId('');
    setTagId('');
    setPage(1);
    setSelected([]);
  }, [open, accept]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    pickerListFolders(fpHash, configLogs)
      .then((rows) => {
        if (!cancelled) setFolders(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setFolders([]);
      });
    pickerListTags(fpHash, configLogs)
      .then((rows) => {
        if (!cancelled) setTags(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setTags([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, fpHash, configLogs]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(false);

    pickerListMedia(
      fpHash,
      {
        q: debouncedQuery,
        type,
        folder_id: folderId ? Number(folderId) : null,
        tag_id: tagId ? Number(tagId) : null,
        page,
        per_page: PER_PAGE,
      },
      configLogs,
    )
      .then((data) => {
        if (cancelled) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        setTotalPages(data.total_pages ?? 0);
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          setTotalPages(0);
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    fpHash,
    configLogs,
    debouncedQuery,
    type,
    folderId,
    tagId,
    page,
    refreshKey,
  ]);

  const folderOptions = useMemo(() => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    return folders
      .map((folder) => ({ ...folder, path: folderPath(folder, byId) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [folders]);

  const toggle = (item: MediaPickerItem): void => {
    if (!multiple) {
      setSelected([item]);
      return;
    }
    setSelected((current) => {
      const exists = current.some((entry) => entry.id === item.id);
      return exists
        ? current.filter((entry) => entry.id !== item.id)
        : [...current, item];
    });
  };

  const confirm = (): void => {
    if (selected.length === 0) return;
    onSelect(multiple ? selected : selected[0]);
    onClose();
  };

  const upload = async (file: File): Promise<void> => {
    setUploading(true);
    setError(false);
    try {
      const created = await pickerUpload(fpHash, file, configLogs);
      if (created) {
        setSelected(multiple ? [...selected, created] : [created]);
        setPage(1);
        setDebouncedQuery('');
        setQuery('');
      }
    } catch {
      setError(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      aria-labelledby="media-picker-title"
    >
      <DialogTitle id="media-picker-title" sx={{ pr: 6 }}>
        {title || t('Media.picker_title')}
        <IconButton
          aria-label={t('Media.close')}
          onClick={onClose}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1,
            alignItems: 'center',
            mb: 2,
          }}
        >
          <TextField
            size="small"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Media.search')}
            sx={{ minWidth: 220, flex: '1 1 220px' }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            size="small"
            label={t('Media.type')}
            value={type}
            onChange={(event) => {
              setType(event.target.value as 'all' | 'image' | 'document');
              setPage(1);
            }}
            sx={{ minWidth: 140 }}
            disabled={accept !== 'all'}
          >
            <MenuItem value="all">{t('Media.all_types')}</MenuItem>
            <MenuItem value="image">{t('Media.image')}</MenuItem>
            <MenuItem value="document">{t('Media.document')}</MenuItem>
          </TextField>
          {folderOptions.length > 0 && (
            <TextField
              select
              size="small"
              label={t('Media.folder')}
              value={folderId}
              onChange={(event) => {
                setFolderId(event.target.value);
                setPage(1);
              }}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="">{t('Media.all_folders')}</MenuItem>
              {folderOptions.map((folder) => (
                <MenuItem key={folder.id} value={String(folder.id)}>
                  {folder.path}
                </MenuItem>
              ))}
            </TextField>
          )}
          {tags.length > 0 && (
            <TextField
              select
              size="small"
              label={t('Media.filter_tag')}
              value={tagId}
              onChange={(event) => {
                setTagId(event.target.value);
                setPage(1);
              }}
              sx={{ minWidth: 160 }}
            >
              <MenuItem value="">{t('Media.all_tags')}</MenuItem>
              {tags.map((tag) => (
                <MenuItem key={tag.id} value={String(tag.id)}>
                  {tag.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          <Button
            variant="outlined"
            size="small"
            startIcon={<CloudUploadIcon />}
            onClick={() => uploadInput.current?.click()}
            disabled={uploading}
          >
            {uploading ? t('Media.uploading') : t('Media.picker_upload')}
          </Button>
          <input
            ref={uploadInput}
            type="file"
            hidden
            accept={
              accept === 'image'
                ? 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml'
                : accept === 'document'
                  ? 'application/pdf'
                  : 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,application/pdf'
            }
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
        </Box>

        {error ? (
          <Alert severity="error">
            {t('Media.picker_error')}
            <Button
              size="small"
              sx={{ ml: 1 }}
              onClick={() => {
                setPage(1);
                setRefreshKey((key) => key + 1);
              }}
            >
              {t('Media.retry')}
            </Button>
          </Alert>
        ) : loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
            <CircularProgress />
          </Box>
        ) : items.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
            <ImageIcon sx={{ fontSize: 48, mb: 1 }} />
            <Typography>{t('Media.picker_empty')}</Typography>
          </Box>
        ) : (
          <Box
            role="listbox"
            aria-multiselectable={multiple}
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
              gap: 1.5,
            }}
          >
            {items.map((item) => {
              const isSelected = selected.some((entry) => entry.id === item.id);
              return (
                <Box
                  key={item.id}
                  role="option"
                  aria-selected={isSelected}
                  component="button"
                  type="button"
                  onClick={() => toggle(item)}
                  sx={{
                    p: 0,
                    border: '2px solid',
                    borderColor: isSelected ? 'primary.main' : 'divider',
                    borderRadius: 1,
                    bgcolor: 'background.paper',
                    cursor: 'pointer',
                    overflow: 'hidden',
                    textAlign: 'left',
                    position: 'relative',
                  }}
                >
                  {multiple && (
                    <Checkbox
                      size="small"
                      checked={isSelected}
                      tabIndex={-1}
                      sx={{
                        position: 'absolute',
                        top: 2,
                        left: 2,
                        p: 0.25,
                        bgcolor: 'background.paper',
                        borderRadius: 1,
                      }}
                    />
                  )}
                  {isSelected && !multiple && (
                    <CheckCircleIcon
                      color="primary"
                      sx={{ position: 'absolute', top: 6, right: 6 }}
                    />
                  )}
                  <Box
                    sx={{
                      height: 100,
                      bgcolor: 'action.hover',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {isImage(item.mime_type) ? (
                      <Box
                        component="img"
                        src={item.thumb_url || item.url}
                        alt={item.alt_text || item.title || item.original_name}
                        loading="lazy"
                        sx={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                        }}
                      />
                    ) : (
                      <DescriptionIcon
                        sx={{ fontSize: 40, color: 'text.secondary' }}
                      />
                    )}
                  </Box>
                  <Box sx={{ p: 0.75 }}>
                    <Typography
                      variant="caption"
                      noWrap
                      sx={{ display: 'block' }}
                    >
                      {item.title || item.original_name}
                    </Typography>
                    {item.tags?.length > 0 && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        noWrap
                        sx={{ display: 'block' }}
                      >
                        {item.tags.map((tag) => tag.name).join(' · ')}
                      </Typography>
                    )}
                  </Box>
                </Box>
              );
            })}
          </Box>
        )}

        {totalPages > 1 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
            <Pagination
              color="primary"
              count={totalPages}
              page={page}
              onChange={(_event, value) => setPage(value)}
            />
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2, py: 1.5 }}>
        {multiple && (
          <FormControlLabel
            sx={{ mr: 'auto' }}
            control={<Checkbox checked disabled />}
            label={t('Media.picker_selected', { count: selected.length })}
          />
        )}
        <Button onClick={onClose}>{t('Media.cancel')}</Button>
        <Button
          variant="contained"
          onClick={confirm}
          disabled={selected.length === 0}
        >
          {multiple ? t('Media.picker_select') : t('Media.picker_choose')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default MediaPicker;
