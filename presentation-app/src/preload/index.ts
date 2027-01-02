import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { IPC_CHANNELS, type PresentationApi } from '../shared/ipc'
import type {
  AppSettings,
  BibleDownloadProgress,
  CountdownTimerAction,
  DeckTransferProgress,
  DiagnosticCategory,
  DiagnosticProgress,
  DiagnosticStatus,
  DisplayInfo,
  LibraryImportMode,
  LibraryTransferProgress,
  ModuleWindowAction,
  ModuleWindowId,
  ModuleWindowsState,
  OptionalDependenciesSnapshot,
  OptionalDependencyId,
  MediaAssetPatch,
  OutputMode,
  PptxImportProgress,
  PresentationState,
  PresentationTroubleshootingConfig,
  SavePresentationInput,
  SetStagePromptPayload,
  Slide,
  SlideStyle,
  Song,
  StageDisplayState,
  StageDisplaySyncPayload,
  StartPresentationPayload,
  UpdatePresentationMetaPatch,
  UpdateStateSnapshot
} from '../shared/types'

const api: PresentationApi = {
  getDisplays: () => ipcRenderer.invoke(IPC_CHANNELS.DISPLAYS_GET),

  onDisplaysChanged: (callback: (displays: DisplayInfo[]) => void) => {
    const listener = (_event: IpcRendererEvent, displays: DisplayInfo[]): void => {
      callback(displays)
    }
    ipcRenderer.on(IPC_CHANNELS.DISPLAYS_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.DISPLAYS_CHANGED, listener)
    }
  },

  startPresentation: (payload: StartPresentationPayload) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRESENTATION_START, payload),

  stopPresentation: () => ipcRenderer.invoke(IPC_CHANNELS.PRESENTATION_STOP),

  updateLiveSlide: (slide: Slide | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRESENTATION_UPDATE_SLIDE, slide),

  setOutputMode: (mode: OutputMode) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRESENTATION_SET_OUTPUT_MODE, mode),

  controlPresentationTimer: (action: CountdownTimerAction) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRESENTATION_TIMER_CONTROL, action),

  getPresentationState: () => ipcRenderer.invoke(IPC_CHANNELS.PRESENTATION_GET_STATE),

  onPresentationStateChanged: (callback: (state: PresentationState) => void) => {
    const listener = (_event: IpcRendererEvent, state: PresentationState): void => {
      callback(state)
    }
    ipcRenderer.on(IPC_CHANNELS.PRESENTATION_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.PRESENTATION_STATE_CHANGED, listener)
    }
  },

  openStageDisplay: () => ipcRenderer.invoke(IPC_CHANNELS.STAGE_DISPLAY_OPEN),

  closeStageDisplay: () => ipcRenderer.invoke(IPC_CHANNELS.STAGE_DISPLAY_CLOSE),

  syncStageDisplay: (payload: StageDisplaySyncPayload) =>
    ipcRenderer.invoke(IPC_CHANNELS.STAGE_DISPLAY_SYNC, payload),

  setStagePrompt: (payload: SetStagePromptPayload) =>
    ipcRenderer.invoke(IPC_CHANNELS.STAGE_DISPLAY_SET_PROMPT, payload),

  clearStagePrompt: () => ipcRenderer.invoke(IPC_CHANNELS.STAGE_DISPLAY_CLEAR_PROMPT),

  getStageDisplayState: () => ipcRenderer.invoke(IPC_CHANNELS.STAGE_DISPLAY_GET_STATE),

  onStageDisplayStateChanged: (callback: (state: StageDisplayState) => void) => {
    const listener = (_event: IpcRendererEvent, state: StageDisplayState): void => {
      callback(state)
    }
    ipcRenderer.on(IPC_CHANNELS.STAGE_DISPLAY_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.STAGE_DISPLAY_STATE_CHANGED, listener)
    }
  },

  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),

  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),

  resetShortcuts: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_RESET_SHORTCUTS),

  importPptxPreview: () => ipcRenderer.invoke(IPC_CHANNELS.PPTX_PREVIEW_IMPORT),

  importPptxEditable: () => ipcRenderer.invoke(IPC_CHANNELS.PPTX_EXTRACT_EDITABLE),

  getPptxConverterStatus: () => ipcRenderer.invoke(IPC_CHANNELS.PPTX_CONVERTER_STATUS),

  cancelPptxImport: () => ipcRenderer.invoke(IPC_CHANNELS.PPTX_CANCEL_IMPORT),

  discardPptxPreview: (presentationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PPTX_DISCARD_PREVIEW, presentationId),

  removePptxCache: (presentationId: string, activePptxIds?: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.PPTX_REMOVE_CACHE, presentationId, activePptxIds ?? []),

  clearUnusedPptxCache: (activePptxIds?: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.PPTX_CLEAR_UNUSED_CACHE, activePptxIds ?? []),

  listImportedPresentations: () => ipcRenderer.invoke(IPC_CHANNELS.PPTX_LIST_IMPORTED),

  onPptxImportProgress: (callback: (progress: PptxImportProgress) => void) => {
    const listener = (_event: IpcRendererEvent, progress: PptxImportProgress): void => {
      callback(progress)
    }
    ipcRenderer.on(IPC_CHANNELS.PPTX_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.PPTX_PROGRESS, listener)
    }
  },

  loadActiveDeck: () => ipcRenderer.invoke(IPC_CHANNELS.DECK_LOAD),

  saveActiveDeck: (slides: Slide[]) => ipcRenderer.invoke(IPC_CHANNELS.DECK_SAVE, slides),

  getPresentationLibrarySnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_GET_SNAPSHOT),

  loadSavedPresentation: (presentationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_LOAD, presentationId),

  savePresentationToLibrary: (input: SavePresentationInput) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_SAVE, input),

  updateSavedPresentationMeta: (presentationId: string, patch: UpdatePresentationMetaPatch) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_UPDATE_META, presentationId, patch),

  duplicateSavedPresentation: (presentationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_DUPLICATE, presentationId),

  deleteSavedPresentation: (presentationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_DELETE, presentationId),

  createPresentationCategory: (name: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_CREATE_CATEGORY, name),

  getLibraryReferencedMediaIds: () =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_LIB_GET_REFERENCED_MEDIA),

  exportPresentationDeck: (presentationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_DECK_EXPORT, presentationId),

  inspectDeckArchive: (filePath?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_DECK_INSPECT, filePath),

  importDeckArchive: (filePath: string, targetName: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.PRES_DECK_IMPORT, filePath, targetName),

  cancelDeckTransfer: () => ipcRenderer.invoke(IPC_CHANNELS.PRES_DECK_TRANSFER_CANCEL),

  onDeckTransferProgress: (callback: (progress: DeckTransferProgress) => void) => {
    const listener = (_event: IpcRendererEvent, progress: DeckTransferProgress): void => {
      callback(progress)
    }
    ipcRenderer.on(IPC_CHANNELS.PRES_DECK_TRANSFER_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.PRES_DECK_TRANSFER_PROGRESS, listener)
    }
  },

  getThemeCatalog: () => ipcRenderer.invoke(IPC_CHANNELS.THEMES_GET),

  saveStylePreset: (name: string, style: SlideStyle) =>
    ipcRenderer.invoke(IPC_CHANNELS.THEMES_SAVE_PRESET, name, style),

  renameStylePreset: (presetId: string, name: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.THEMES_RENAME_PRESET, presetId, name),

  deleteStylePreset: (presetId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.THEMES_DELETE_PRESET, presetId),

  setDefaultStylePreset: (presetId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.THEMES_SET_DEFAULT_PRESET, presetId),

  setDefaultSlideStyle: (style: SlideStyle) =>
    ipcRenderer.invoke(IPC_CHANNELS.THEMES_SET_DEFAULT_STYLE, style),

  saveSlideTemplate: (params: {
    name: string
    category: 'lyrics' | 'scripture'
    description?: string
    style: SlideStyle
    showReference?: boolean
    showTranslation?: boolean
  }) => ipcRenderer.invoke(IPC_CHANNELS.THEMES_SAVE_TEMPLATE, params),

  deleteSlideTemplate: (templateId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.THEMES_DELETE_TEMPLATE, templateId),

  getMediaCatalog: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_GET_CATALOG),

  importMediaAssets: (collectionId?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_IMPORT, collectionId),

  importMediaPaths: (filePaths: string[], collectionId?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_IMPORT_PATHS, filePaths, collectionId),

  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  updateMediaAsset: (assetId: string, patch: MediaAssetPatch) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_UPDATE_ASSET, assetId, patch),

  deleteMediaAsset: (assetId: string, referencedIds: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_DELETE, assetId, referencedIds),

  createMediaCollection: (name: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_CREATE_COLLECTION, name),

  renameMediaCollection: (collectionId: string, name: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_RENAME_COLLECTION, collectionId, name),

  deleteMediaCollection: (collectionId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_DELETE_COLLECTION, collectionId),

  getLibraryExportSummary: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_EXPORT_SUMMARY),

  exportMediaLibrary: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_EXPORT_LIBRARY),

  inspectMediaArchive: (filePath?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_INSPECT_ARCHIVE, filePath),

  importMediaLibrary: (filePath: string, mode: LibraryImportMode) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_IMPORT_LIBRARY, filePath, mode),

  cancelMediaTransfer: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_TRANSFER_CANCEL),

  onMediaTransferProgress: (callback: (progress: LibraryTransferProgress) => void) => {
    const listener = (_event: IpcRendererEvent, progress: LibraryTransferProgress): void => {
      callback(progress)
    }
    ipcRenderer.on(IPC_CHANNELS.MEDIA_TRANSFER_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.MEDIA_TRANSFER_PROGRESS, listener)
    }
  },

  clearMediaCache: (activeAssetIds: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.MEDIA_CLEAR_CACHE, activeAssetIds),

  listSongs: () => ipcRenderer.invoke(IPC_CHANNELS.SONGS_LIST),

  saveSong: (song: Song) => ipcRenderer.invoke(IPC_CHANNELS.SONGS_SAVE, song),

  deleteSong: (songId: string) => ipcRenderer.invoke(IPC_CHANNELS.SONGS_DELETE, songId),

  getSongDiagnostics: () => ipcRenderer.invoke(IPC_CHANNELS.SONGS_DIAGNOSTICS),

  exportSongsArchive: (songIds?: string[]) =>
    ipcRenderer.invoke(IPC_CHANNELS.SONG_EXPORT_ARCHIVE, songIds),

  inspectSongsArchive: (filePath?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.SONG_INSPECT_ARCHIVE, filePath),

  importSongsArchive: (options) => ipcRenderer.invoke(IPC_CHANNELS.SONG_IMPORT_ARCHIVE, options),

  getBackupSummary: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_GET_SUMMARY),

  exportBackupArchive: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT_ARCHIVE),

  inspectBackupArchive: (filePath?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.BACKUP_INSPECT_ARCHIVE, filePath),

  restoreBackupArchive: (filePath: string, mode: 'merge' | 'replace', confirmReplace?: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE_ARCHIVE, filePath, mode, confirmReplace),

  listBibleTranslations: () => ipcRenderer.invoke(IPC_CHANNELS.BIBLE_TRANSLATIONS),

  getBibleBooks: (translationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_BOOKS, translationId),

  getBibleChapter: (translationId: string, bookId: string, chapter: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_CHAPTER, translationId, bookId, chapter),

  lookupBibleReference: (translationId: string, reference: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_LOOKUP_REFERENCE, translationId, reference),

  searchBibleKeywords: (translationId: string, query: string, limit?: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_SEARCH_KEYWORDS, translationId, query, limit),

  getBibleStorageInfo: () => ipcRenderer.invoke(IPC_CHANNELS.BIBLE_GET_STORAGE_INFO),

  importBiblePackage: () => ipcRenderer.invoke(IPC_CHANNELS.BIBLE_IMPORT_PACKAGE),

  downloadBibleTranslation: (translationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_DOWNLOAD_TRANSLATION, translationId),

  removeBiblePackage: (translationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_REMOVE_PACKAGE, translationId),

  cancelBibleDownload: (translationId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BIBLE_DOWNLOAD_CANCEL, translationId),

  onBibleDownloadProgress: (callback: (progress: BibleDownloadProgress) => void) => {
    const listener = (_event: IpcRendererEvent, progress: BibleDownloadProgress): void => {
      callback(progress)
    }
    ipcRenderer.on(IPC_CHANNELS.BIBLE_DOWNLOAD_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.BIBLE_DOWNLOAD_PROGRESS, listener)
    }
  },

  ...(process.env.NODE_ENV === 'development'
    ? {
        getDebugSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.DEBUG_GET_SNAPSHOT),
        clearDebugEvents: () => ipcRenderer.invoke(IPC_CHANNELS.DEBUG_CLEAR),
        getCompatibilitySnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.COMPAT_GET_SNAPSHOT),
        runLocalPreflight: () => ipcRenderer.invoke(IPC_CHANNELS.COMPAT_RUN_PREFLIGHT),
        validateDependencies: () => ipcRenderer.invoke(IPC_CHANNELS.COMPAT_VALIDATE_DEPS),
        repairDependencyLockfile: () => ipcRenderer.invoke(IPC_CHANNELS.COMPAT_REPAIR_LOCKFILE),
        openCiResults: () => ipcRenderer.invoke(IPC_CHANNELS.COMPAT_OPEN_CI_RESULTS),
        testPptxConversion: (params: { slideNumber: number; filePath?: string | null }) =>
          ipcRenderer.invoke(IPC_CHANNELS.PPTX_TEST_CONVERSION, params),
        getTroubleshootingConfig: () => ipcRenderer.invoke(IPC_CHANNELS.TROUBLESHOOTING_GET_CONFIG),
        setTroubleshootingConfig: (patch: Partial<PresentationTroubleshootingConfig>) =>
          ipcRenderer.invoke(IPC_CHANNELS.TROUBLESHOOTING_SET_CONFIG, patch),
        onTroubleshootingConfigChanged: (
          callback: (config: PresentationTroubleshootingConfig) => void
        ) => {
          const listener = (
            _event: IpcRendererEvent,
            config: PresentationTroubleshootingConfig
          ): void => {
            callback(config)
          }
          ipcRenderer.on(IPC_CHANNELS.TROUBLESHOOTING_CONFIG_CHANGED, listener)
          return () => {
            ipcRenderer.removeListener(IPC_CHANNELS.TROUBLESHOOTING_CONFIG_CHANGED, listener)
          }
        }
      }
    : {}),

  getMacOSPresentationDiagnostics: () =>
    ipcRenderer.invoke(IPC_CHANNELS.MACOS_PRESENTATION_DIAGNOSTICS_GET),

  getDiagnosticSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_GET_SNAPSHOT),

  runDiagnostics: (params: {
    scope: 'all-safe' | DiagnosticCategory | 'single'
    testId?: string
  }) => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_RUN, params),

  cancelDiagnostics: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_CANCEL),

  onDiagnosticProgress: (callback: (progress: DiagnosticProgress) => void) => {
    const listener = (_event: IpcRendererEvent, progress: DiagnosticProgress): void => {
      callback(progress)
    }
    ipcRenderer.on(IPC_CHANNELS.DIAGNOSTICS_PROGRESS, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.DIAGNOSTICS_PROGRESS, listener)
    }
  },

  recordManualDiagnosticResult: (params: {
    testId: string
    status: Extract<DiagnosticStatus, 'PASS' | 'FAIL' | 'NOT TESTED'>
    actualBehavior: string
    errorDetails?: string | null
  }) => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_RECORD_MANUAL, params),

  clearDiagnosticHistory: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_CLEAR_HISTORY),

  openExternalDisplayTest: (displayId: number) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_OPEN_DISPLAY_TEST, displayId),

  closeExternalDisplayTest: () => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTICS_CLOSE_DISPLAY_TEST),

  getUpdateState: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATES_GET_STATE),

  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATES_CHECK),

  downloadUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATES_DOWNLOAD),

  installUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATES_INSTALL),

  dismissUpdateNotification: (version: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATES_DISMISS, version),

  openUpdateReleasePage: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATES_OPEN_RELEASE_PAGE),

  onUpdateStateChanged: (callback: (state: UpdateStateSnapshot) => void) => {
    const listener = (_event: IpcRendererEvent, state: UpdateStateSnapshot): void => {
      callback(state)
    }
    ipcRenderer.on(IPC_CHANNELS.UPDATES_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.UPDATES_STATE_CHANGED, listener)
    }
  },

  openModuleWindow: (id: ModuleWindowId) => ipcRenderer.invoke(IPC_CHANNELS.MODULE_WINDOW_OPEN, id),

  closeModuleWindow: (id: ModuleWindowId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MODULE_WINDOW_CLOSE, id),

  getModuleWindowState: () => ipcRenderer.invoke(IPC_CHANNELS.MODULE_WINDOW_GET_STATE),

  onModuleWindowStateChanged: (callback: (state: ModuleWindowsState) => void) => {
    const listener = (_event: IpcRendererEvent, state: ModuleWindowsState): void => {
      callback(state)
    }
    ipcRenderer.on(IPC_CHANNELS.MODULE_WINDOW_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.MODULE_WINDOW_STATE_CHANGED, listener)
    }
  },

  sendModuleWindowAction: (action: ModuleWindowAction) =>
    ipcRenderer.invoke(IPC_CHANNELS.MODULE_WINDOW_ACTION, action),

  onModuleWindowAction: (callback: (action: ModuleWindowAction) => void) => {
    const listener = (_event: IpcRendererEvent, action: ModuleWindowAction): void => {
      callback(action)
    }
    ipcRenderer.on(IPC_CHANNELS.MODULE_WINDOW_ACTION_RECEIVED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.MODULE_WINDOW_ACTION_RECEIVED, listener)
    }
  },

  getOptionalDependenciesSnapshot: () => ipcRenderer.invoke(IPC_CHANNELS.DEPS_GET_SNAPSHOT),

  installOptionalDependency: (id: OptionalDependencyId, customUrl?: string | null) =>
    ipcRenderer.invoke(IPC_CHANNELS.DEPS_INSTALL, id, customUrl ?? null),

  cancelOptionalDependencyDownload: (id: OptionalDependencyId) =>
    ipcRenderer.invoke(IPC_CHANNELS.DEPS_CANCEL, id),

  validateOptionalDependencies: () => ipcRenderer.invoke(IPC_CHANNELS.DEPS_VALIDATE),

  onOptionalDependenciesChanged: (callback: (snapshot: OptionalDependenciesSnapshot) => void) => {
    const listener = (_event: IpcRendererEvent, snapshot: OptionalDependenciesSnapshot): void => {
      callback(snapshot)
    }
    ipcRenderer.on(IPC_CHANNELS.DEPS_STATE_CHANGED, listener)
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.DEPS_STATE_CHANGED, listener)
    }
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error('Failed to expose typed preload API:', error)
  }
} else {
  // @ts-ignore (defined in preload/index.d.ts)
  window.api = api
}
