import type {
  AppSettings,
  BackupArchivePreview,
  BackupExportResult,
  BackupExportSummary,
  BackupRestoreMode,
  BackupRestoreResult,
  BibleBookSummary,
  BibleChapterData,
  BibleDownloadProgress,
  BiblePackageActionResult,
  BiblePassageResult,
  BibleSearchHit,
  BibleStorageInfo,
  BibleTranslationMeta,
  CountdownTimerAction,
  DeckArchivePreview,
  DeckExportResult,
  DeckImportResult,
  DeckTransferProgress,
  DeleteSongResult,
  DevCompatibilitySnapshot,
  DiagnosticCategory,
  DiagnosticProgress,
  DiagnosticSnapshot,
  DiagnosticStatus,
  DisplayInfo,
  ExternalDisplayPatternResult,
  ImportMediaResult,
  ImportedPresentationMeta,
  LibraryArchivePreview,
  LibraryExportResult,
  LibraryExportSummary,
  LibraryImportMode,
  LibraryImportResult,
  LibraryTransferProgress,
  LoadSavedPresentationResult,
  MacOSPresentationDiagnostics,
  MainDebugSnapshot,
  MediaAssetPatch,
  MediaCatalogResult,
  MediaCatalogSnapshot,
  ModuleWindowAction,
  ModuleWindowId,
  ModuleWindowsState,
  OptionalDependenciesSnapshot,
  OptionalDependencyActionResult,
  OptionalDependencyId,
  OutputMode,
  PptxCacheActionResult,
  PptxConverterStatus,
  PptxEditableImportResult,
  PptxImportPreviewResult,
  PptxImportProgress,
  PptxTestConversionResult,
  PresentationActionResult,
  PresentationLibraryActionResult,
  PresentationLibrarySnapshot,
  PresentationState,
  PresentationTroubleshootingConfig,
  SavePresentationInput,
  SaveSongResult,
  SetStagePromptPayload,
  Slide,
  SlideStyle,
  Song,
  SongArchivePreview,
  SongExportResult,
  SongImportOptions,
  SongImportResult,
  SongLibraryLoadResult,
  SongPersistenceDiagnostics,
  StageDisplayState,
  StageDisplaySyncPayload,
  StartPresentationPayload,
  ThemeCatalogSnapshot,
  UpdateActionResult,
  UpdatePresentationMetaPatch,
  UpdateStateSnapshot
} from './types'

export const IPC_CHANNELS = {
  DISPLAYS_GET: 'displays:get',
  DISPLAYS_CHANGED: 'displays:changed',
  PRESENTATION_START: 'presentation:start',
  PRESENTATION_STOP: 'presentation:stop',
  PRESENTATION_UPDATE_SLIDE: 'presentation:update-slide',
  PRESENTATION_SET_OUTPUT_MODE: 'presentation:set-output-mode',
  PRESENTATION_TIMER_CONTROL: 'presentation:timer-control',
  PRESENTATION_GET_STATE: 'presentation:get-state',
  PRESENTATION_STATE_CHANGED: 'presentation:state-changed',
  STAGE_DISPLAY_OPEN: 'stage-display:open',
  STAGE_DISPLAY_CLOSE: 'stage-display:close',
  STAGE_DISPLAY_SYNC: 'stage-display:sync',
  STAGE_DISPLAY_SET_PROMPT: 'stage-display:set-prompt',
  STAGE_DISPLAY_CLEAR_PROMPT: 'stage-display:clear-prompt',
  STAGE_DISPLAY_GET_STATE: 'stage-display:get-state',
  STAGE_DISPLAY_STATE_CHANGED: 'stage-display:state-changed',
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
  SETTINGS_RESET_SHORTCUTS: 'settings:reset-shortcuts',
  MODULE_WINDOW_OPEN: 'module-window:open',
  MODULE_WINDOW_CLOSE: 'module-window:close',
  MODULE_WINDOW_GET_STATE: 'module-window:get-state',
  MODULE_WINDOW_STATE_CHANGED: 'module-window:state-changed',
  MODULE_WINDOW_ACTION: 'module-window:action',
  MODULE_WINDOW_ACTION_RECEIVED: 'module-window:action-received',
  DEPS_GET_SNAPSHOT: 'deps:get-snapshot',
  DEPS_INSTALL: 'deps:install',
  DEPS_CANCEL: 'deps:cancel',
  DEPS_VALIDATE: 'deps:validate',
  DEPS_STATE_CHANGED: 'deps:state-changed',
  PPTX_PREVIEW_IMPORT: 'pptx:preview-import',
  PPTX_EXTRACT_EDITABLE: 'pptx:extract-editable',
  PPTX_TEST_CONVERSION: 'pptx:test-conversion',
  PPTX_CONVERTER_STATUS: 'pptx:converter-status',
  PPTX_CANCEL_IMPORT: 'pptx:cancel-import',
  PPTX_DISCARD_PREVIEW: 'pptx:discard-preview',
  PPTX_REMOVE_CACHE: 'pptx:remove-cache',
  PPTX_CLEAR_UNUSED_CACHE: 'pptx:clear-unused-cache',
  PPTX_LIST_IMPORTED: 'pptx:list-imported',
  PPTX_PROGRESS: 'pptx:progress',
  DECK_LOAD: 'deck:load',
  DECK_SAVE: 'deck:save',
  PRES_LIB_GET_SNAPSHOT: 'pres-lib:get-snapshot',
  PRES_LIB_LOAD: 'pres-lib:load',
  PRES_LIB_SAVE: 'pres-lib:save',
  PRES_LIB_UPDATE_META: 'pres-lib:update-meta',
  PRES_LIB_DUPLICATE: 'pres-lib:duplicate',
  PRES_LIB_DELETE: 'pres-lib:delete',
  PRES_LIB_CREATE_CATEGORY: 'pres-lib:create-category',
  PRES_LIB_GET_REFERENCED_MEDIA: 'pres-lib:get-referenced-media',
  PRES_DECK_EXPORT: 'pres-deck:export',
  PRES_DECK_INSPECT: 'pres-deck:inspect',
  PRES_DECK_IMPORT: 'pres-deck:import',
  PRES_DECK_TRANSFER_CANCEL: 'pres-deck:transfer-cancel',
  PRES_DECK_TRANSFER_PROGRESS: 'pres-deck:transfer-progress',
  THEMES_GET: 'themes:get',
  THEMES_SAVE_PRESET: 'themes:save-preset',
  THEMES_RENAME_PRESET: 'themes:rename-preset',
  THEMES_DELETE_PRESET: 'themes:delete-preset',
  THEMES_SET_DEFAULT_PRESET: 'themes:set-default-preset',
  THEMES_SET_DEFAULT_STYLE: 'themes:set-default-style',
  THEMES_SAVE_TEMPLATE: 'themes:save-template',
  THEMES_DELETE_TEMPLATE: 'themes:delete-template',
  MEDIA_GET_CATALOG: 'media:get-catalog',
  MEDIA_IMPORT: 'media:import',
  MEDIA_IMPORT_PATHS: 'media:import-paths',
  MEDIA_UPDATE_ASSET: 'media:update-asset',
  MEDIA_DELETE: 'media:delete',
  MEDIA_CREATE_COLLECTION: 'media:create-collection',
  MEDIA_RENAME_COLLECTION: 'media:rename-collection',
  MEDIA_DELETE_COLLECTION: 'media:delete-collection',
  MEDIA_CLEAR_CACHE: 'media:clear-cache',
  MEDIA_EXPORT_SUMMARY: 'media:export-summary',
  MEDIA_EXPORT_LIBRARY: 'media:export-library',
  MEDIA_INSPECT_ARCHIVE: 'media:inspect-archive',
  MEDIA_IMPORT_LIBRARY: 'media:import-library',
  MEDIA_TRANSFER_CANCEL: 'media:transfer-cancel',
  MEDIA_TRANSFER_PROGRESS: 'media:transfer-progress',
  SONGS_LIST: 'songs:list',
  SONGS_SAVE: 'songs:save',
  SONGS_DELETE: 'songs:delete',
  SONGS_DIAGNOSTICS: 'songs:diagnostics',
  SONG_EXPORT_ARCHIVE: 'song-transfer:export',
  SONG_INSPECT_ARCHIVE: 'song-transfer:inspect',
  SONG_IMPORT_ARCHIVE: 'song-transfer:import',
  BACKUP_GET_SUMMARY: 'backup-transfer:summary',
  BACKUP_EXPORT_ARCHIVE: 'backup-transfer:export',
  BACKUP_INSPECT_ARCHIVE: 'backup-transfer:inspect',
  BACKUP_RESTORE_ARCHIVE: 'backup-transfer:restore',
  BIBLE_TRANSLATIONS: 'bible:translations',
  BIBLE_BOOKS: 'bible:books',
  BIBLE_CHAPTER: 'bible:chapter',
  BIBLE_LOOKUP_REFERENCE: 'bible:lookup-reference',
  BIBLE_SEARCH_KEYWORDS: 'bible:search-keywords',
  BIBLE_GET_STORAGE_INFO: 'bible:get-storage-info',
  BIBLE_IMPORT_PACKAGE: 'bible:import-package',
  BIBLE_DOWNLOAD_TRANSLATION: 'bible:download-translation',
  BIBLE_REMOVE_PACKAGE: 'bible:remove-package',
  BIBLE_DOWNLOAD_CANCEL: 'bible:download-cancel',
  BIBLE_DOWNLOAD_PROGRESS: 'bible:download-progress',
  DEBUG_GET_SNAPSHOT: 'debug:get-snapshot',
  DEBUG_CLEAR: 'debug:clear',
  DIAGNOSTICS_GET_SNAPSHOT: 'diagnostics:get-snapshot',
  DIAGNOSTICS_RUN: 'diagnostics:run',
  DIAGNOSTICS_CANCEL: 'diagnostics:cancel',
  DIAGNOSTICS_PROGRESS: 'diagnostics:progress',
  DIAGNOSTICS_RECORD_MANUAL: 'diagnostics:record-manual',
  DIAGNOSTICS_CLEAR_HISTORY: 'diagnostics:clear-history',
  DIAGNOSTICS_OPEN_DISPLAY_TEST: 'diagnostics:open-display-test',
  DIAGNOSTICS_CLOSE_DISPLAY_TEST: 'diagnostics:close-display-test',
  UPDATES_GET_STATE: 'updates:get-state',
  UPDATES_CHECK: 'updates:check',
  UPDATES_DOWNLOAD: 'updates:download',
  UPDATES_INSTALL: 'updates:install',
  UPDATES_DISMISS: 'updates:dismiss',
  UPDATES_OPEN_RELEASE_PAGE: 'updates:open-release-page',
  UPDATES_STATE_CHANGED: 'updates:state-changed',
  COMPAT_GET_SNAPSHOT: 'compat:get-snapshot',
  COMPAT_RUN_PREFLIGHT: 'compat:run-preflight',
  COMPAT_VALIDATE_DEPS: 'compat:validate-deps',
  COMPAT_REPAIR_LOCKFILE: 'compat:repair-lockfile',
  COMPAT_OPEN_CI_RESULTS: 'compat:open-ci-results',
  MACOS_PRESENTATION_DIAGNOSTICS_GET: 'macos-pres-diag:get',
  TROUBLESHOOTING_GET_CONFIG: 'troubleshooting:get-config',
  TROUBLESHOOTING_SET_CONFIG: 'troubleshooting:set-config',
  TROUBLESHOOTING_CONFIG_CHANGED: 'troubleshooting:config-changed'
} as const

export interface PresentationApi {
  getDisplays: () => Promise<DisplayInfo[]>
  onDisplaysChanged: (callback: (displays: DisplayInfo[]) => void) => () => void
  startPresentation: (payload: StartPresentationPayload) => Promise<PresentationActionResult>
  stopPresentation: () => Promise<PresentationState>
  updateLiveSlide: (slide: Slide | null) => Promise<PresentationState>
  setOutputMode: (mode: OutputMode) => Promise<PresentationState>
  controlPresentationTimer: (action: CountdownTimerAction) => Promise<PresentationState>
  getPresentationState: () => Promise<PresentationState>
  onPresentationStateChanged: (callback: (state: PresentationState) => void) => () => void
  openStageDisplay: () => Promise<void>
  closeStageDisplay: () => Promise<void>
  syncStageDisplay: (payload: StageDisplaySyncPayload) => Promise<void>
  setStagePrompt: (payload: SetStagePromptPayload) => Promise<StageDisplayState>
  clearStagePrompt: () => Promise<StageDisplayState>
  getStageDisplayState: () => Promise<StageDisplayState>
  onStageDisplayStateChanged: (callback: (state: StageDisplayState) => void) => () => void
  getSettings: () => Promise<AppSettings>
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  resetShortcuts: () => Promise<AppSettings>
  importPptxPreview: () => Promise<PptxImportPreviewResult>
  importPptxEditable: () => Promise<PptxEditableImportResult>
  testPptxConversion?: (params: {
    slideNumber: number
    filePath?: string | null
  }) => Promise<PptxTestConversionResult>
  getPptxConverterStatus: () => Promise<PptxConverterStatus>
  cancelPptxImport: () => Promise<void>
  discardPptxPreview: (presentationId: string) => Promise<void>
  removePptxCache: (
    presentationId: string,
    activePptxIds?: string[]
  ) => Promise<PptxCacheActionResult>
  clearUnusedPptxCache: (activePptxIds?: string[]) => Promise<PptxCacheActionResult>
  listImportedPresentations: () => Promise<ImportedPresentationMeta[]>
  onPptxImportProgress: (callback: (progress: PptxImportProgress) => void) => () => void
  loadActiveDeck: () => Promise<Slide[]>
  saveActiveDeck: (slides: Slide[]) => Promise<void>
  getPresentationLibrarySnapshot: () => Promise<PresentationLibrarySnapshot>
  loadSavedPresentation: (presentationId: string) => Promise<LoadSavedPresentationResult>
  savePresentationToLibrary: (
    input: SavePresentationInput
  ) => Promise<PresentationLibraryActionResult>
  updateSavedPresentationMeta: (
    presentationId: string,
    patch: UpdatePresentationMetaPatch
  ) => Promise<PresentationLibraryActionResult>
  duplicateSavedPresentation: (presentationId: string) => Promise<PresentationLibraryActionResult>
  deleteSavedPresentation: (presentationId: string) => Promise<PresentationLibraryActionResult>
  createPresentationCategory: (name: string) => Promise<PresentationLibraryActionResult>
  getLibraryReferencedMediaIds: () => Promise<string[]>
  exportPresentationDeck: (presentationId: string) => Promise<DeckExportResult>
  inspectDeckArchive: (filePath?: string | null) => Promise<DeckArchivePreview>
  importDeckArchive: (filePath: string, targetName: string) => Promise<DeckImportResult>
  cancelDeckTransfer: () => Promise<void>
  onDeckTransferProgress: (callback: (progress: DeckTransferProgress) => void) => () => void
  getThemeCatalog: () => Promise<ThemeCatalogSnapshot>
  saveStylePreset: (name: string, style: SlideStyle) => Promise<ThemeCatalogSnapshot>
  renameStylePreset: (presetId: string, name: string) => Promise<ThemeCatalogSnapshot>
  deleteStylePreset: (presetId: string) => Promise<ThemeCatalogSnapshot>
  setDefaultStylePreset: (presetId: string) => Promise<ThemeCatalogSnapshot>
  setDefaultSlideStyle: (style: SlideStyle) => Promise<ThemeCatalogSnapshot>
  saveSlideTemplate: (params: {
    name: string
    category: 'lyrics' | 'scripture'
    description?: string
    style: SlideStyle
    showReference?: boolean
    showTranslation?: boolean
  }) => Promise<ThemeCatalogSnapshot>
  deleteSlideTemplate: (templateId: string) => Promise<ThemeCatalogSnapshot>
  getMediaCatalog: () => Promise<MediaCatalogSnapshot>
  importMediaAssets: (collectionId?: string | null) => Promise<ImportMediaResult>
  importMediaPaths: (
    filePaths: string[],
    collectionId?: string | null
  ) => Promise<ImportMediaResult>
  getPathForFile: (file: File) => string
  updateMediaAsset: (assetId: string, patch: MediaAssetPatch) => Promise<MediaCatalogResult>
  deleteMediaAsset: (assetId: string, referencedIds: string[]) => Promise<MediaCatalogResult>
  createMediaCollection: (name: string) => Promise<MediaCatalogResult>
  renameMediaCollection: (collectionId: string, name: string) => Promise<MediaCatalogResult>
  deleteMediaCollection: (collectionId: string) => Promise<MediaCatalogResult>
  clearMediaCache: (activeAssetIds: string[]) => Promise<MediaCatalogResult>
  getLibraryExportSummary: () => Promise<LibraryExportSummary>
  exportMediaLibrary: () => Promise<LibraryExportResult>
  inspectMediaArchive: (filePath?: string | null) => Promise<LibraryArchivePreview>
  importMediaLibrary: (filePath: string, mode: LibraryImportMode) => Promise<LibraryImportResult>
  cancelMediaTransfer: () => Promise<void>
  onMediaTransferProgress: (callback: (progress: LibraryTransferProgress) => void) => () => void
  listSongs: () => Promise<SongLibraryLoadResult>
  saveSong: (song: Song) => Promise<SaveSongResult>
  deleteSong: (songId: string) => Promise<DeleteSongResult>
  getSongDiagnostics: () => Promise<SongPersistenceDiagnostics>
  exportSongsArchive: (songIds?: string[]) => Promise<SongExportResult>
  inspectSongsArchive: (filePath?: string | null) => Promise<SongArchivePreview>
  importSongsArchive: (options: SongImportOptions) => Promise<SongImportResult>
  getBackupSummary: () => Promise<BackupExportSummary>
  exportBackupArchive: () => Promise<BackupExportResult>
  inspectBackupArchive: (filePath?: string | null) => Promise<BackupArchivePreview>
  restoreBackupArchive: (
    filePath: string,
    mode: BackupRestoreMode,
    confirmReplace?: boolean
  ) => Promise<BackupRestoreResult>
  listBibleTranslations: () => Promise<BibleTranslationMeta[]>
  getBibleBooks: (translationId: string) => Promise<BibleBookSummary[]>
  getBibleChapter: (
    translationId: string,
    bookId: string,
    chapter: number
  ) => Promise<BibleChapterData | null>
  lookupBibleReference: (translationId: string, reference: string) => Promise<BiblePassageResult>
  searchBibleKeywords: (
    translationId: string,
    query: string,
    limit?: number
  ) => Promise<BibleSearchHit[]>
  getBibleStorageInfo: () => Promise<BibleStorageInfo>
  importBiblePackage: () => Promise<BiblePackageActionResult>
  downloadBibleTranslation: (translationId: string) => Promise<BiblePackageActionResult>
  removeBiblePackage: (translationId: string) => Promise<BiblePackageActionResult>
  cancelBibleDownload: (translationId: string) => Promise<void>
  onBibleDownloadProgress: (callback: (progress: BibleDownloadProgress) => void) => () => void
  getDebugSnapshot?: () => Promise<MainDebugSnapshot>
  clearDebugEvents?: () => Promise<void>
  getDiagnosticSnapshot: () => Promise<DiagnosticSnapshot>
  runDiagnostics: (params: {
    scope: 'all-safe' | DiagnosticCategory | 'single'
    testId?: string
  }) => Promise<DiagnosticSnapshot>
  cancelDiagnostics: () => Promise<void>
  onDiagnosticProgress: (callback: (progress: DiagnosticProgress) => void) => () => void
  recordManualDiagnosticResult: (params: {
    testId: string
    status: Extract<DiagnosticStatus, 'PASS' | 'FAIL' | 'NOT TESTED'>
    actualBehavior: string
    errorDetails?: string | null
  }) => Promise<DiagnosticSnapshot>
  clearDiagnosticHistory: () => Promise<DiagnosticSnapshot>
  openExternalDisplayTest: (displayId: number) => Promise<ExternalDisplayPatternResult>
  closeExternalDisplayTest: () => Promise<void>
  getUpdateState: () => Promise<UpdateStateSnapshot>
  checkForUpdates: () => Promise<UpdateActionResult>
  downloadUpdate: () => Promise<UpdateActionResult>
  installUpdate: () => Promise<UpdateActionResult>
  dismissUpdateNotification: (version: string) => Promise<UpdateStateSnapshot>
  openUpdateReleasePage: () => Promise<void>
  onUpdateStateChanged: (callback: (state: UpdateStateSnapshot) => void) => () => void
  openModuleWindow: (id: ModuleWindowId) => Promise<ModuleWindowsState>
  closeModuleWindow: (id: ModuleWindowId) => Promise<ModuleWindowsState>
  getModuleWindowState: () => Promise<ModuleWindowsState>
  onModuleWindowStateChanged: (callback: (state: ModuleWindowsState) => void) => () => void
  sendModuleWindowAction: (action: ModuleWindowAction) => Promise<void>
  onModuleWindowAction: (callback: (action: ModuleWindowAction) => void) => () => void
  getOptionalDependenciesSnapshot: () => Promise<OptionalDependenciesSnapshot>
  installOptionalDependency: (
    id: OptionalDependencyId,
    customUrl?: string | null
  ) => Promise<OptionalDependencyActionResult>
  cancelOptionalDependencyDownload: (id: OptionalDependencyId) => Promise<void>
  validateOptionalDependencies: () => Promise<OptionalDependenciesSnapshot>
  onOptionalDependenciesChanged: (
    callback: (snapshot: OptionalDependenciesSnapshot) => void
  ) => () => void
  getCompatibilitySnapshot?: () => Promise<DevCompatibilitySnapshot>
  runLocalPreflight?: () => Promise<DevCompatibilitySnapshot>
  validateDependencies?: () => Promise<DevCompatibilitySnapshot>
  repairDependencyLockfile?: () => Promise<DevCompatibilitySnapshot>
  openCiResults?: () => Promise<void>
  getMacOSPresentationDiagnostics: () => Promise<MacOSPresentationDiagnostics>
  getTroubleshootingConfig?: () => Promise<PresentationTroubleshootingConfig>
  setTroubleshootingConfig?: (
    patch: Partial<PresentationTroubleshootingConfig>
  ) => Promise<PresentationTroubleshootingConfig>
  onTroubleshootingConfigChanged?: (
    callback: (config: PresentationTroubleshootingConfig) => void
  ) => () => void
}
