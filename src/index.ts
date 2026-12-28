/**
 * Conexys Components - React UI Library
 * @module conexys-elements
 */

// Export main components
export {
  AppDataSettings,
  AppDataSettingsHTML,
  AppError,
  AppFormFields,
  AppFormFieldsFromConfig,
  AppFormFieldsNoUser,
  AppFormFieldsTable,
  AppHeaderPage,
  AppHeaderPage404,
  AppSetHeaderTitle,
  ErrorBoundary,
  NotFound,
  Uservalidationerror,
  AppDialogModal,
  LanguageSet,
} from './components';

// Export BackendStatus components
export {
  BackendStatusProvider,
  useBackendStatus,
  BackendOfflinePage,
} from './components/BackendStatus';

// Export theme components
export {
  Card,
  CardDashboard,
  CardUser,
  Loading,
  Mailbox,
  MailTemplateWidget,
  MessagesBlock,
  Timeline,
  UserWidget,
} from './components/theme';

// Export ActionButtons
export { ActionButtons } from './shared/crudtable/ActionButtons';
export { Table } from './shared/crudtable/Table';
export { useTableData } from './shared/crudtable/useTableData';
export { useTableDataInstall } from './shared/crudtable/useTableDataInstall';

export { ThemeContextProvider } from './ThemeContext';
export { AuthContext, useAuth } from './Auth';

// Export shared services
export { initializeSharedServices } from './shared/sharedServicesAPI';
export { initializeSharedComponents } from './shared/sharedComponentsAPI';

// Export form components
export { default as RenderForm } from './components/form/RenderForm';
export {
  Button,
  Checkbox,
  Heading,
  Image,
  Info,
  InputFile,
  InputDate,
  InputPassword,
  InputText,
  InputWYSIWYG,
  Radiobutton,
  Select,
  Switch,
  Text,
} from './components/form/components';

// Export API services
export {
  servicePostBasic,
  serviceData,
  servicePost,
  servicePost2,
  servicePostData,
  serviceLockscreen,
  serviceLogout,
  serviceFavorites,
  serviceGetFavorites,
} from './services/postServiceExtended';

export { servicePatch2 } from './services/patchServiceExtended';

export { patchservice } from './services/patchService';

export { default as patchFormService } from './services/patchFormService';

export { serviceDelete2 } from './services/deleteServiceExtended';

export { deleteservice } from './services/deleteService';

export { default as deleteFormService } from './services/deleteFormService';

export { postservice } from './services/postService';

export { getservice } from './services/getService';

export {
  getServiceBasic,
  getservice2,
  getServiceData,
  getServerPage,
} from './services/getServiceExtended';

// Export postFormService
export { default as postFormService } from './services/postFormService';

// Export utilities
export { getOrSetFingerprint } from './shared/baseFingerprintService';
export { Url } from './constants/global';
export { authStorage } from './utilities/authStorage';
export { checkAuth } from './utilities/checkAuth';
export {
  logConsole,
  shouldEnableLogs,
  isRuntimeLoggingEnabled,
} from './utilities/logConsole';
export { sanitizeHtml } from './utilities/sanitizeHtml';
export { createSafeSwal, sanitizeSwalOptions } from './utilities/safeSwal';
export { extractApiMessage } from './utilities/apiErrorMessage';
export {
  extractPluginConcurrencyToken,
  buildPluginConcurrencyFields,
  extractPluginConflict,
  isPluginValidationError,
  extractPluginErrorMessage,
  type PluginConcurrencyToken,
  type PluginConflictToken,
  type PluginConflictPayload,
} from './utilities/pluginEtag';
export {
  createPluginClient,
  PluginApiError,
  PluginPermissionError,
  PluginConflictError,
  PluginValidationError,
  type PluginClient,
  type PluginClientOptions,
  type PluginListQuery,
  type PluginListResult,
  type PluginRecordResult,
  type PluginWriteResult,
  type PluginSearchParams,
  type PluginSearchResult,
  type PluginCreateResponse,
  type PluginMutationResponse,
  type PluginValidationIssue,
} from './plugin-sdk/client';
export {
  pluginPermissionAllows,
  pluginPermissionScope,
  createPluginTableController,
  createPluginCrudController,
  type PluginPermissionScope,
  type PluginPermissionAction,
  type PluginPermissionSummary,
  type PluginTableOptions,
  type PluginTableState,
  type PluginTableActions,
  type PluginTableController,
  type PluginCrudOptions,
  type PluginCrudState,
  type PluginCrudActions,
  type PluginCrudController,
} from './plugin-sdk/controllers';
export {
  fetchPluginPermissions,
  type PluginPermissionsRequest,
} from './plugin-sdk/permissions';
export {
  usePluginCRUD,
  usePluginTable,
  usePluginPermission,
  type UsePluginCRUDOptions,
  type UsePluginCRUDReturn,
  type UsePluginTableOptions,
  type UsePluginTableReturn,
  type UsePluginPermissionOptions,
  type UsePluginPermissionReturn,
} from './plugin-sdk/hooks';
export {
  createPluginAuditService,
  buildAuditQueryParams,
  buildAuditDiff,
  auditExportFilename,
  pluginAuditPermissions,
  type PluginAuditFilters,
  type PluginAuditEventListItem,
  type PluginAuditEventDetail,
  type PluginAuditEventPage,
  type PluginAuditExportResult,
  type PluginAuditDiffRow,
  type PluginAuditService,
  type PluginAuditServiceOptions,
  type PluginAuditPermissions,
  type PluginAuditPermissionInput,
} from './plugin-sdk/audit';
export {
  PluginAuditView,
  type PluginAuditViewProps,
} from './plugin-sdk/components/PluginAuditView';
export {
  createPluginRevisionService,
  pluginRevisionPermissions,
  buildRevisionDiff,
  type PluginRevision,
  type PluginRevisionPage,
  type PluginRevisionRestoreResult,
  type PluginRevisionDiffRow,
  type PluginRevisionPermissions,
  type PluginRevisionService,
  type PluginRevisionServiceOptions,
} from './plugin-sdk/revisions';
export {
  buildPluginConflictDiff,
  pluginConflictChangedRows,
  type PluginConflictDiffRow,
} from './plugin-sdk/conflict';
export {
  ConflictDialog,
  type ConflictDialogProps,
  type ConflictDialogRetryPayload,
} from './plugin-sdk/components/ConflictDialog';
export {
  PluginRevisionHistory,
  type PluginRevisionHistoryProps,
} from './plugin-sdk/components/PluginRevisionHistory';
export {
  uploadPluginFile,
  validatePluginUpload,
  parsePluginUploadResponse,
  PLUGIN_UPLOAD_DEFAULT_MAX_BYTES,
  type PluginUploadResult,
  type PluginUploadFileOptions,
  type PluginUploadValidationInput,
  type PluginUploadValidationError,
} from './plugin-sdk/uploads';
export {
  PluginUploadField,
  type PluginUploadFieldProps,
} from './plugin-sdk/components/PluginUploadField';
export {
  PluginTablePage,
  type PluginTablePageProps,
  type PluginTableColumn,
} from './plugin-sdk/components/PluginTablePage';
export {
  PLUGIN_SDK_NAMESPACES,
  PLUGIN_SDK_TRANSLATIONS,
  mergePluginSdkTranslations,
  type PluginSdkTranslationResources,
} from './plugin-sdk/sdk-translations';
export { sanitizeI18nResources } from './utilities/sanitizeI18nResources';
export { default as GenerateRandomPassword } from './utilities/GenerateRandomPassword';
export {
  I18N_CACHE_KEY,
  I18N_CACHE_TIMESTAMP_KEY,
  I18N_CACHE_SIGNATURE_KEY,
  I18N_CACHE_TTL_MS,
  getI18nCacheKeys,
  buildI18nCacheSignature,
  readI18nCache,
  isI18nCacheUsable,
  writeI18nCache,
  clearI18nCache,
  type I18nCacheEntry,
  type I18nCacheKeys,
  type I18nLanguageVersion,
} from './utilities/i18nCache';
export {
  USER_LANGUAGE_KEY,
  LEGACY_APP_LANGUAGE_KEY,
  FALLBACK_LANGUAGE,
  normalizeLanguageCode,
  readStoredUserLanguage,
  writeUserLanguage,
  matchSupportedLanguage,
  resolveInitialLanguage,
  getBrowserLanguageCode,
  readAccountLanguage,
  type LanguageOption,
  type ResolveLanguageOptions,
} from './utilities/language';

export { default as CommandPalette } from './components/command/CommandPalette';
export type {
  CommandPaletteItem,
  CommandPaletteResponse,
  CommandPaletteProviderSummary,
  CommandPaletteFetchParams,
  CommandPaletteFetcher,
  CommandPaletteActionsFetcher,
  CommandPaletteProps,
} from './components/command/commandPalette.types';
export { default as MediaPicker } from './components/media/MediaPicker';
export type {
  MediaPickerItem,
  MediaPickerFolder,
  MediaPickerTag,
  MediaPickerUsageInput,
  MediaPickerUsageRecord,
  MediaPickerUsageExtra,
} from './components/media/mediaPicker.types';
export {
  pickerListMedia,
  pickerListFolders,
  pickerListTags,
  pickerUpload,
  pickerRegisterUsage,
  pickerGetMedia,
  pickerListRecordUsages,
  pickerRemoveUsage,
  pickerSyncRecordUsages,
  pickerRemoveRecordUsages,
} from './components/media/mediaPickerApi';

// Export configuration
export {
  ConexysConfigProvider,
  useConexysConfig,
  isDevelopmentMode,
  type ConexysConfig,
} from './config/ConexysConfig';

// Export hooks
export { default as useCustomFormNormal } from './hooks/FormHooksNormal';
export { default as useCustomFormGetPost } from './hooks/FormHooksNormalGetPost';
export { default as useCustomFormMulti } from './hooks/FormHooksNormalMulti';
export { default as useCustomFormUpload } from './hooks/FormHooksUpload';
export { default as useCustomFormUploadPatch } from './hooks/FormHooksUploadPatch';
export { default as useCustomFormNormalNoUser } from './hooks/FormHooksNormalNoUser';
export { useFingerprintJS } from './hooks/useFingerprintJS';
export { useLanguageSync } from './hooks/useLanguageSync';
export { useZoomPrevention } from './hooks/useZoomPrevention';
export { useSocket } from './hooks/useSocket';
export type { SocketState } from './hooks/useSocket';
export { default as MRT_Localization } from './hooks/MRT_Localization';

// ── Permission System (Fase 2) ────────────────────────────────
export { usePermission } from './hooks/usePermission';
export { useServerTable } from './hooks/useServerTable';
export type {
  ServerPageParams,
  ServerPageResult,
  ServerTableBinding,
  UseServerTableOptions,
  UseServerTableReturn,
} from './hooks/useServerTable';
export { PermissionGate } from './components/PermissionGate';
export {
  PermissionProvider,
  usePermissionContext,
} from './context/PermissionContext';

// Permission types
export type {
  PermissionLevel,
  PermissionValue,
  ModulePermission,
  ModulePermissions,
  PermissionRequired,
  PermissionResult,
  UsePermissionOptions,
} from './types/permission.types';
