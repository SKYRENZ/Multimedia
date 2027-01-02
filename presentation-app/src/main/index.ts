import { app, dialog, shell, BrowserWindow, ipcMain, nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { release as osRelease } from 'os'
import { basename, join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { DisplayManager } from './DisplayManager'
import { PresentationManager } from './PresentationManager'
import { MediaManager } from './MediaManager'
import { MediaTransferManager } from './MediaTransferManager'
import { SongTransferManager } from './SongTransferManager'
import { BackupTransferManager } from './BackupTransferManager'
import { SongManager } from './SongManager'
import { BibleManager } from './BibleManager'
import { BiblePackageManager } from './bible/BiblePackageManager'
import { SettingsManager } from './SettingsManager'
import { PptxImportManager } from './PptxImportManager'
import { extractEditablePptxSlides } from './pptxEditableExtractor'
import { ThemeManager } from './ThemeManager'
import { PresentationLibraryManager } from './PresentationLibraryManager'
import { PresentationDeckTransferManager } from './PresentationDeckTransferManager'
import { DiagnosticsManager } from './DiagnosticsManager'
import { UpdateManager } from './UpdateManager'
import { CompatibilityManager } from './CompatibilityManager'
import { ModuleWindowManager } from './ModuleWindowManager'
import { OptionalDependencyManager } from './OptionalDependencyManager'
import { debugManager } from './DebugManager'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  AppSettings,
  CountdownTimerAction,
  LibraryImportMode,
  MacOSPresentationDiagnostics,
  MediaAssetPatch,
  ModuleWindowAction,
  ModuleWindowId,
  OptionalDependencyId,
  OutputMode,
  PresentationTroubleshootingConfig,
  SavePresentationInput,
  SetStagePromptPayload,
  Slide,
  SlideStyle,
  Song,
  StageDisplaySyncPayload,
  StartPresentationPayload,
  UpdatePresentationMetaPatch
} from '../shared/types'

MediaManager.registerScheme()

// Configure a dedicated writable Chromium sessionData directory before app ready
// so Cache/GPUCache files never collide with SELAH's app data or locked folders.
// userData itself is never moved or modified.
function configureSessionDataPath(): void {
  const candidates = [
    join(app.getPath('userData'), 'chromium-session'),
    join(app.getPath('temp'), `selah-session-${process.pid}`)
  ]
  for (const dir of candidates) {
    try {
      mkdirSync(dir, { recursive: true })
      const probe = join(dir, `.write-probe-${process.pid}`)
      writeFileSync(probe, 'ok', 'utf-8')
      unlinkSync(probe)
      app.setPath('sessionData', dir)
      return
    } catch {
      // Try next writable directory
    }
  }
}

configureSessionDataPath()

const DEFAULT_TROUBLESHOOTING_CONFIG: PresentationTroubleshootingConfig = {
  softwareRendering: false,
  fullscreenStrategy: 'borderless',
  transitionsEnabled: true,
  videoBackgroundsEnabled: true
}

function getDevTroubleshootingPath(): string {
  return join(app.getPath('userData'), 'dev-troubleshooting.json')
}

function loadDevTroubleshootingConfig(): PresentationTroubleshootingConfig {
  if (app.isPackaged) {
    return { ...DEFAULT_TROUBLESHOOTING_CONFIG }
  }
  const envSoftware = process.env['SELAH_FORCE_SOFTWARE_RENDERING'] === '1'
  try {
    const filePath = getDevTroubleshootingPath()
    if (existsSync(filePath)) {
      const parsed = JSON.parse(
        readFileSync(filePath, 'utf-8')
      ) as Partial<PresentationTroubleshootingConfig>
      return {
        softwareRendering: envSoftware || parsed.softwareRendering === true,
        fullscreenStrategy: parsed.fullscreenStrategy === 'native' ? 'native' : 'borderless',
        transitionsEnabled: parsed.transitionsEnabled !== false,
        videoBackgroundsEnabled: parsed.videoBackgroundsEnabled !== false
      }
    }
  } catch {
    // Ignore malformed dev troubleshooting file
  }
  return {
    ...DEFAULT_TROUBLESHOOTING_CONFIG,
    softwareRendering: envSoftware
  }
}

function saveDevTroubleshootingConfig(config: PresentationTroubleshootingConfig): void {
  if (app.isPackaged) return
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(getDevTroubleshootingPath(), JSON.stringify(config, null, 2), 'utf-8')
  } catch {
    // Non-fatal in dev mode
  }
}

// Startup-only GPU fallback: only active in development builds when explicitly enabled.
// Never permanently disables hardware acceleration in production.
let troubleshootingConfig: PresentationTroubleshootingConfig = loadDevTroubleshootingConfig()
const softwareRenderingRequested = !app.isPackaged && troubleshootingConfig.softwareRendering
if (softwareRenderingRequested) {
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('disable-gpu-compositing')
}

let mainWindow: BrowserWindow | null = null
const displayManager = new DisplayManager()
const presentationManager = new PresentationManager(displayManager, () => mainWindow)
presentationManager.setFullscreenStrategy(troubleshootingConfig.fullscreenStrategy)
const mediaManager = new MediaManager()
const mediaTransferManager = new MediaTransferManager(mediaManager)
const songManager = new SongManager()
const songTransferManager = new SongTransferManager(songManager)
const bibleManager = new BibleManager()
const biblePackageManager = new BiblePackageManager(
  () => mainWindow,
  () => bibleManager.getBundledIds(),
  () => bibleManager.reloadUserPackages(),
  () => bibleManager.getProviderById('helloao-online')
)
const settingsManager = new SettingsManager()
const pptxImportManager = new PptxImportManager()
const themeManager = new ThemeManager()
const presentationLibraryManager = new PresentationLibraryManager()
const deckTransferManager = new PresentationDeckTransferManager(
  presentationLibraryManager,
  mediaManager,
  pptxImportManager
)
const backupTransferManager = new BackupTransferManager(
  songManager,
  mediaManager,
  presentationLibraryManager,
  settingsManager
)
const updateManager = new UpdateManager(settingsManager, presentationManager, () => mainWindow)
const compatibilityManager = new CompatibilityManager()
const moduleWindowManager = new ModuleWindowManager(() => mainWindow, settingsManager, icon)
const optionalDependencyManager = new OptionalDependencyManager(() => mainWindow)
pptxImportManager.setDependencyManager(optionalDependencyManager)
const diagnosticsManager = new DiagnosticsManager({
  songManager,
  presentationLibraryManager,
  mediaManager,
  themeManager,
  settingsManager,
  pptxImportManager,
  displayManager,
  presentationManager,
  bibleManager,
  updateManager,
  optionalDependencyManager
})

function createWindow(): void {
  const appIcon = nativeImage.createFromPath(icon)
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    icon: appIcon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  })

  if (process.platform === 'win32' && !appIcon.isEmpty()) {
    mainWindow.setIcon(appIcon)
  }

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
    moduleWindowManager.closeAll()
    presentationManager.stopPresentation()
    mediaManager.dispose()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.DISPLAYS_GET, () => {
    return displayManager.getDisplays()
  })

  ipcMain.handle(IPC_CHANNELS.PRESENTATION_START, (_event, payload: StartPresentationPayload) => {
    return presentationManager.startPresentation(payload.displayId, payload.slide)
  })

  ipcMain.handle(IPC_CHANNELS.PRESENTATION_STOP, () => {
    return presentationManager.stopPresentation()
  })

  ipcMain.handle(IPC_CHANNELS.PRESENTATION_UPDATE_SLIDE, (_event, slide: Slide | null) => {
    return presentationManager.updateLiveSlide(slide)
  })

  ipcMain.handle(IPC_CHANNELS.PRESENTATION_SET_OUTPUT_MODE, (_event, mode: OutputMode) => {
    return presentationManager.setOutputMode(mode)
  })

  ipcMain.handle(
    IPC_CHANNELS.PRESENTATION_TIMER_CONTROL,
    (_event, action: CountdownTimerAction) => {
      return presentationManager.controlTimer(action)
    }
  )

  ipcMain.handle(IPC_CHANNELS.PRESENTATION_GET_STATE, () => {
    return presentationManager.getState()
  })

  ipcMain.handle(IPC_CHANNELS.STAGE_DISPLAY_OPEN, () => {
    presentationManager.openStageDisplayWindow()
  })

  ipcMain.handle(IPC_CHANNELS.STAGE_DISPLAY_CLOSE, () => {
    presentationManager.closeStageDisplayWindow()
  })

  ipcMain.handle(IPC_CHANNELS.STAGE_DISPLAY_SYNC, (_event, payload: StageDisplaySyncPayload) => {
    presentationManager.syncStageDisplay(payload)
  })

  ipcMain.handle(
    IPC_CHANNELS.STAGE_DISPLAY_SET_PROMPT,
    (_event, payload: SetStagePromptPayload) => {
      return presentationManager.setStagePrompt(payload)
    }
  )

  ipcMain.handle(IPC_CHANNELS.STAGE_DISPLAY_CLEAR_PROMPT, () => {
    return presentationManager.clearStagePrompt()
  })

  ipcMain.handle(IPC_CHANNELS.STAGE_DISPLAY_GET_STATE, () => {
    return presentationManager.getStageDisplayState()
  })

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => {
    return settingsManager.getSettings()
  })

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_event, patch: Partial<AppSettings>) => {
    const updated = await settingsManager.updateSettings(patch)
    presentationManager.setClearBackgroundColor(updated.clearBackgroundColor)
    updateManager.syncAutoInstallPreference()
    return updated
  })

  ipcMain.handle(IPC_CHANNELS.SETTINGS_RESET_SHORTCUTS, async () => {
    return settingsManager.resetShortcuts()
  })

  ipcMain.handle(IPC_CHANNELS.PPTX_PREVIEW_IMPORT, () => {
    return pptxImportManager.importWithDialog(mainWindow, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.PPTX_PROGRESS, progress)
      }
    })
  })

  ipcMain.handle(IPC_CHANNELS.PPTX_EXTRACT_EDITABLE, async () => {
    const validWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
    const dialogOpts: Electron.OpenDialogOptions = {
      title: 'Import Editable PowerPoint Presentation (.pptx)',
      filters: [{ name: 'PowerPoint Presentation (*.pptx)', extensions: ['pptx'] }],
      properties: ['openFile']
    }
    const sel = validWindow
      ? await dialog.showOpenDialog(validWindow, dialogOpts)
      : await dialog.showOpenDialog(dialogOpts)
    if (sel.canceled || sel.filePaths.length === 0) {
      return {
        success: true,
        canceled: true,
        filename: null,
        aspectRatio: null,
        slides: [],
        warnings: [],
        extractedTextCount: 0,
        extractedBackgroundCount: 0,
        error: null
      }
    }
    const filePath = sel.filePaths[0]
    const filename = basename(filePath)
    const tempDir = join(app.getPath('temp'), `selah-pptx-editable-${Date.now()}`)
    try {
      const extracted = await extractEditablePptxSlides(filePath, tempDir, async (paths) => {
        const map = new Map<string, string>()
        for (const p of paths) {
          const res = await mediaManager.importFilePaths([p])
          const assetId = res.importedAssets[0]?.id ?? res.skippedAssets[0]?.existingAssetId ?? null
          if (assetId) map.set(p, assetId)
        }
        return map
      })
      return {
        success: true,
        canceled: false,
        filename,
        aspectRatio: extracted.aspectRatio,
        slides: extracted.slides,
        warnings: extracted.warnings,
        extractedTextCount: extracted.extractedTextCount,
        extractedBackgroundCount: extracted.extractedBackgroundCount,
        error: null
      }
    } catch (error) {
      return {
        success: false,
        canceled: false,
        filename,
        aspectRatio: null,
        slides: [],
        warnings: [],
        extractedTextCount: 0,
        extractedBackgroundCount: 0,
        error: error instanceof Error ? error.message : 'Failed to extract editable PPTX slides.'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.PPTX_CONVERTER_STATUS, () => {
    return pptxImportManager.getConverterStatus()
  })

  ipcMain.handle(IPC_CHANNELS.PPTX_CANCEL_IMPORT, () => {
    pptxImportManager.cancelActiveImport()
  })

  ipcMain.handle(IPC_CHANNELS.PPTX_DISCARD_PREVIEW, (_event, presentationId: string) => {
    return pptxImportManager.discardPreview(presentationId)
  })

  ipcMain.handle(
    IPC_CHANNELS.PPTX_REMOVE_CACHE,
    async (_event, presentationId: string, activePptxIds: string[] = []) => {
      const libRefs = await presentationLibraryManager.getAllReferencedPptxIds()
      const activeSlide = presentationManager.getState().activeSlide
      const liveRef =
        activeSlide?.type === 'blank' ? activeSlide.pptxSource?.presentationId : undefined
      const protectedIds = new Set([...libRefs, ...activePptxIds, ...(liveRef ? [liveRef] : [])])
      return pptxImportManager.removeCachedImport(presentationId, protectedIds)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.PPTX_CLEAR_UNUSED_CACHE,
    async (_event, activePptxIds: string[] = []) => {
      const libRefs = await presentationLibraryManager.getAllReferencedPptxIds()
      const activeSlide = presentationManager.getState().activeSlide
      const liveRef =
        activeSlide?.type === 'blank' ? activeSlide.pptxSource?.presentationId : undefined
      const protectedIds = new Set([...libRefs, ...activePptxIds, ...(liveRef ? [liveRef] : [])])
      return pptxImportManager.clearUnusedCache(protectedIds)
    }
  )

  ipcMain.handle(IPC_CHANNELS.PPTX_LIST_IMPORTED, async () => {
    const libRefs = await presentationLibraryManager.getAllReferencedPptxIds()
    const activeSlide = presentationManager.getState().activeSlide
    const liveRef =
      activeSlide?.type === 'blank' ? activeSlide.pptxSource?.presentationId : undefined
    const protectedIds = new Set([...libRefs, ...(liveRef ? [liveRef] : [])])
    return pptxImportManager.listImportedWithStats(protectedIds)
  })

  ipcMain.handle(IPC_CHANNELS.DECK_LOAD, () => {
    return pptxImportManager.loadActiveDeck()
  })

  ipcMain.handle(IPC_CHANNELS.DECK_SAVE, (_event, slides: Slide[]) => {
    return pptxImportManager.saveActiveDeck(slides)
  })

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_GET_SNAPSHOT, () => {
    return presentationLibraryManager.getSnapshot()
  })

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_LOAD, (_event, presentationId: string) => {
    return presentationLibraryManager.loadPresentation(presentationId)
  })

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_SAVE, (_event, input: SavePresentationInput) => {
    return presentationLibraryManager.savePresentation(input)
  })

  ipcMain.handle(
    IPC_CHANNELS.PRES_LIB_UPDATE_META,
    (_event, presentationId: string, patch: UpdatePresentationMetaPatch) => {
      return presentationLibraryManager.updateMeta(presentationId, patch)
    }
  )

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_DUPLICATE, (_event, presentationId: string) => {
    return presentationLibraryManager.duplicatePresentation(presentationId)
  })

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_DELETE, (_event, presentationId: string) => {
    return presentationLibraryManager.deletePresentation(presentationId)
  })

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_CREATE_CATEGORY, (_event, name: string) => {
    return presentationLibraryManager.createCategory(name)
  })

  ipcMain.handle(IPC_CHANNELS.PRES_LIB_GET_REFERENCED_MEDIA, () => {
    return presentationLibraryManager.getAllReferencedMediaIds()
  })

  ipcMain.handle(IPC_CHANNELS.PRES_DECK_EXPORT, (_event, presentationId: string) => {
    return deckTransferManager.exportDeckWithDialog(presentationId, mainWindow, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.PRES_DECK_TRANSFER_PROGRESS, progress)
      }
    })
  })

  ipcMain.handle(IPC_CHANNELS.PRES_DECK_INSPECT, (_event, filePath?: string | null) => {
    return deckTransferManager.inspectDeckArchive(mainWindow, filePath)
  })

  ipcMain.handle(IPC_CHANNELS.PRES_DECK_IMPORT, (_event, filePath: string, targetName: string) => {
    return deckTransferManager.importDeckArchive(filePath, targetName, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.PRES_DECK_TRANSFER_PROGRESS, progress)
      }
    })
  })

  ipcMain.handle(IPC_CHANNELS.PRES_DECK_TRANSFER_CANCEL, () => {
    deckTransferManager.cancelActiveTransfer()
  })

  ipcMain.handle(IPC_CHANNELS.THEMES_GET, () => {
    return themeManager.getCatalog()
  })

  ipcMain.handle(IPC_CHANNELS.THEMES_SAVE_PRESET, (_event, name: string, style: SlideStyle) => {
    return themeManager.savePreset(name, style)
  })

  ipcMain.handle(IPC_CHANNELS.THEMES_RENAME_PRESET, (_event, presetId: string, name: string) => {
    return themeManager.renamePreset(presetId, name)
  })

  ipcMain.handle(IPC_CHANNELS.THEMES_DELETE_PRESET, (_event, presetId: string) => {
    return themeManager.deletePreset(presetId)
  })

  ipcMain.handle(IPC_CHANNELS.THEMES_SET_DEFAULT_PRESET, (_event, presetId: string) => {
    return themeManager.setDefaultPreset(presetId)
  })

  ipcMain.handle(IPC_CHANNELS.THEMES_SET_DEFAULT_STYLE, (_event, style: SlideStyle) => {
    return themeManager.setDefaultStyle(style)
  })

  ipcMain.handle(
    IPC_CHANNELS.THEMES_SAVE_TEMPLATE,
    (
      _event,
      params: {
        name: string
        category: 'lyrics' | 'scripture'
        description?: string
        style: SlideStyle
        showReference?: boolean
        showTranslation?: boolean
      }
    ) => {
      return themeManager.saveTemplate(params)
    }
  )

  ipcMain.handle(IPC_CHANNELS.THEMES_DELETE_TEMPLATE, (_event, templateId: string) => {
    return themeManager.deleteTemplate(templateId)
  })

  ipcMain.handle(IPC_CHANNELS.MEDIA_GET_CATALOG, () => {
    return mediaManager.getCatalog()
  })

  ipcMain.handle(IPC_CHANNELS.MEDIA_IMPORT, (_event, collectionId?: string | null) => {
    return mediaManager.importWithDialog(mainWindow, collectionId)
  })

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_IMPORT_PATHS,
    (_event, filePaths: string[], collectionId?: string | null) => {
      const safePaths = Array.isArray(filePaths)
        ? filePaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        : []
      return mediaManager.importFilePaths(safePaths, collectionId)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_UPDATE_ASSET,
    (_event, assetId: string, patch: MediaAssetPatch) => {
      return mediaManager.updateAsset(assetId, patch)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_DELETE,
    async (_event, assetId: string, referencedIds: string[]) => {
      const libraryReferenced = await presentationLibraryManager.getAllReferencedMediaIds()
      const combinedRefs = Array.from(new Set([...referencedIds, ...libraryReferenced]))
      return mediaManager.deleteAsset(
        assetId,
        combinedRefs,
        presentationManager.getState().activeSlide
      )
    }
  )

  ipcMain.handle(IPC_CHANNELS.MEDIA_CREATE_COLLECTION, (_event, name: string) => {
    return mediaManager.createCollection(name)
  })

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_RENAME_COLLECTION,
    (_event, collectionId: string, name: string) => {
      return mediaManager.renameCollection(collectionId, name)
    }
  )

  ipcMain.handle(IPC_CHANNELS.MEDIA_DELETE_COLLECTION, (_event, collectionId: string) => {
    return mediaManager.deleteCollection(collectionId)
  })

  ipcMain.handle(IPC_CHANNELS.MEDIA_CLEAR_CACHE, (_event, activeAssetIds: string[]) => {
    return mediaManager.clearThumbnailCache(activeAssetIds)
  })

  ipcMain.handle(IPC_CHANNELS.MEDIA_EXPORT_SUMMARY, () => {
    return mediaTransferManager.getExportSummary()
  })

  ipcMain.handle(IPC_CHANNELS.MEDIA_EXPORT_LIBRARY, () => {
    return mediaTransferManager.exportWithDialog(mainWindow, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.MEDIA_TRANSFER_PROGRESS, progress)
      }
    })
  })

  ipcMain.handle(IPC_CHANNELS.MEDIA_INSPECT_ARCHIVE, (_event, filePath?: string | null) => {
    return mediaTransferManager.inspectArchive(mainWindow, filePath)
  })

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_IMPORT_LIBRARY,
    (_event, filePath: string, mode: LibraryImportMode) => {
      return mediaTransferManager.importArchive(filePath, mode, (progress) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.MEDIA_TRANSFER_PROGRESS, progress)
        }
      })
    }
  )

  ipcMain.handle(IPC_CHANNELS.MEDIA_TRANSFER_CANCEL, () => {
    mediaTransferManager.cancelActiveTransfer()
  })

  ipcMain.handle(IPC_CHANNELS.SONGS_LIST, () => {
    return songManager.getLoadResult()
  })

  ipcMain.handle(IPC_CHANNELS.SONGS_SAVE, async (event, song: Song) => {
    const result = await songManager.saveSong(song)
    if (
      result.ok &&
      mainWindow &&
      !mainWindow.isDestroyed() &&
      event.sender !== mainWindow.webContents
    ) {
      moduleWindowManager.forwardAction({ type: 'song:updated' })
    }
    return result
  })

  ipcMain.handle(IPC_CHANNELS.SONGS_DELETE, async (event, songId: string) => {
    const result = await songManager.deleteSong(songId)
    if (
      result.ok &&
      mainWindow &&
      !mainWindow.isDestroyed() &&
      event.sender !== mainWindow.webContents
    ) {
      moduleWindowManager.forwardAction({ type: 'song:updated' })
    }
    return result
  })

  ipcMain.handle(IPC_CHANNELS.MODULE_WINDOW_OPEN, (_event, id: ModuleWindowId) => {
    return moduleWindowManager.open(id)
  })

  ipcMain.handle(IPC_CHANNELS.MODULE_WINDOW_CLOSE, (_event, id: ModuleWindowId) => {
    return moduleWindowManager.close(id)
  })

  ipcMain.handle(IPC_CHANNELS.MODULE_WINDOW_GET_STATE, () => {
    return moduleWindowManager.getState()
  })

  ipcMain.handle(IPC_CHANNELS.MODULE_WINDOW_ACTION, (_event, action: ModuleWindowAction) => {
    moduleWindowManager.forwardAction(action)
  })

  ipcMain.handle(IPC_CHANNELS.DEPS_GET_SNAPSHOT, async () => {
    await optionalDependencyManager.initialize()
    return optionalDependencyManager.getSnapshot()
  })

  ipcMain.handle(
    IPC_CHANNELS.DEPS_INSTALL,
    async (_event, id: OptionalDependencyId, customUrl?: string | null) => {
      await optionalDependencyManager.initialize()
      return optionalDependencyManager.install(id, customUrl)
    }
  )

  ipcMain.handle(IPC_CHANNELS.DEPS_CANCEL, (_event, id: OptionalDependencyId) => {
    optionalDependencyManager.cancel(id)
  })

  ipcMain.handle(IPC_CHANNELS.DEPS_VALIDATE, async () => {
    await optionalDependencyManager.initialize()
    return optionalDependencyManager.validateAll()
  })

  ipcMain.handle(IPC_CHANNELS.SONGS_DIAGNOSTICS, () => {
    return songManager.getDiagnostics()
  })

  ipcMain.handle(IPC_CHANNELS.SONG_EXPORT_ARCHIVE, (_event, songIds?: string[]) => {
    return songTransferManager.exportSongs(songIds, mainWindow)
  })

  ipcMain.handle(IPC_CHANNELS.SONG_INSPECT_ARCHIVE, (_event, filePath?: string | null) => {
    return songTransferManager.inspectArchive(filePath, mainWindow)
  })

  ipcMain.handle(IPC_CHANNELS.SONG_IMPORT_ARCHIVE, (_event, options) => {
    return songTransferManager.importSongs(options)
  })

  ipcMain.handle(IPC_CHANNELS.BACKUP_GET_SUMMARY, () => {
    return backupTransferManager.getSummary()
  })

  ipcMain.handle(IPC_CHANNELS.BACKUP_EXPORT_ARCHIVE, () => {
    return backupTransferManager.exportBackup(mainWindow)
  })

  ipcMain.handle(IPC_CHANNELS.BACKUP_INSPECT_ARCHIVE, (_event, filePath?: string | null) => {
    return backupTransferManager.inspectBackup(filePath, mainWindow)
  })

  ipcMain.handle(
    IPC_CHANNELS.BACKUP_RESTORE_ARCHIVE,
    (_event, filePath: string, mode: 'merge' | 'replace', confirmReplace?: boolean) => {
      return backupTransferManager.restoreBackup(filePath, mode, confirmReplace)
    }
  )

  ipcMain.handle(IPC_CHANNELS.BIBLE_TRANSLATIONS, () => {
    return bibleManager.listAllTranslations()
  })

  ipcMain.handle(IPC_CHANNELS.BIBLE_BOOKS, (_event, translationId: string) => {
    return bibleManager.getBooksAsync(translationId)
  })

  ipcMain.handle(
    IPC_CHANNELS.BIBLE_CHAPTER,
    (_event, translationId: string, bookId: string, chapter: number) => {
      return bibleManager.getChapterAsync(translationId, bookId, chapter)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.BIBLE_LOOKUP_REFERENCE,
    (_event, translationId: string, reference: string) => {
      return bibleManager.lookupReferenceAsync(translationId, reference)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.BIBLE_SEARCH_KEYWORDS,
    (_event, translationId: string, query: string, limit?: number) => {
      return bibleManager.searchKeywordsAsync(translationId, query, limit)
    }
  )

  ipcMain.handle(IPC_CHANNELS.BIBLE_GET_STORAGE_INFO, () => {
    return biblePackageManager.getStorageInfo()
  })

  ipcMain.handle(IPC_CHANNELS.BIBLE_IMPORT_PACKAGE, () => {
    return biblePackageManager.importFromDialog(mainWindow)
  })

  ipcMain.handle(IPC_CHANNELS.BIBLE_DOWNLOAD_TRANSLATION, (_event, translationId: string) => {
    return biblePackageManager.downloadTranslation(translationId)
  })

  ipcMain.handle(IPC_CHANNELS.BIBLE_REMOVE_PACKAGE, async (_event, translationId: string) => {
    const res = await biblePackageManager.removeTranslation(translationId)
    return {
      ...res,
      storage: await biblePackageManager.getStorageInfo()
    }
  })

  ipcMain.handle(IPC_CHANNELS.BIBLE_DOWNLOAD_CANCEL, (_event, translationId: string) => {
    biblePackageManager.cancelDownload(translationId)
  })

  if (debugManager.isEnabled()) {
    ipcMain.handle(IPC_CHANNELS.DEBUG_GET_SNAPSHOT, () => {
      return debugManager.getSnapshot()
    })
    ipcMain.handle(IPC_CHANNELS.DEBUG_CLEAR, () => {
      debugManager.clear()
    })
    ipcMain.handle(IPC_CHANNELS.COMPAT_GET_SNAPSHOT, () => {
      return compatibilityManager.getSnapshot()
    })
    ipcMain.handle(IPC_CHANNELS.COMPAT_RUN_PREFLIGHT, () => {
      return compatibilityManager.runLocalPreflight()
    })
    ipcMain.handle(IPC_CHANNELS.COMPAT_VALIDATE_DEPS, () => {
      return compatibilityManager.validateDependencies()
    })
    ipcMain.handle(IPC_CHANNELS.COMPAT_REPAIR_LOCKFILE, () => {
      return compatibilityManager.repairLockfile()
    })
    ipcMain.handle(IPC_CHANNELS.COMPAT_OPEN_CI_RESULTS, () => {
      return compatibilityManager.openCiResults()
    })
    ipcMain.handle(
      IPC_CHANNELS.PPTX_TEST_CONVERSION,
      (_event, params: { slideNumber: number; filePath?: string | null }) => {
        return pptxImportManager.testConvertSingleSlide(
          mainWindow,
          params?.slideNumber ?? 1,
          params?.filePath ?? null
        )
      }
    )
    ipcMain.handle(IPC_CHANNELS.TROUBLESHOOTING_GET_CONFIG, () => {
      return { ...troubleshootingConfig }
    })
    ipcMain.handle(
      IPC_CHANNELS.TROUBLESHOOTING_SET_CONFIG,
      (_event, patch: Partial<PresentationTroubleshootingConfig>) => {
        troubleshootingConfig = {
          ...troubleshootingConfig,
          ...patch,
          fullscreenStrategy:
            patch.fullscreenStrategy === 'native'
              ? 'native'
              : patch.fullscreenStrategy === 'borderless'
                ? 'borderless'
                : troubleshootingConfig.fullscreenStrategy
        }
        saveDevTroubleshootingConfig(troubleshootingConfig)
        presentationManager.setFullscreenStrategy(troubleshootingConfig.fullscreenStrategy)
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send(IPC_CHANNELS.TROUBLESHOOTING_CONFIG_CHANGED, {
              ...troubleshootingConfig
            })
          }
        }
        return { ...troubleshootingConfig }
      }
    )
  }

  ipcMain.handle(
    IPC_CHANNELS.MACOS_PRESENTATION_DIAGNOSTICS_GET,
    async (): Promise<MacOSPresentationDiagnostics> => {
      const warnings: string[] = []
      let gpuFeatureStatus: Record<string, string> | null = null
      let gpuInfoSummary: string | null = null

      try {
        const status = app.getGPUFeatureStatus()
        gpuFeatureStatus = Object.fromEntries(
          Object.entries(status).map(([k, v]) => [k, String(v)])
        )
      } catch (err) {
        warnings.push(
          `GPU feature status unavailable: ${err instanceof Error ? err.message : String(err)}`
        )
      }

      try {
        const info = (await app.getGPUInfo('complete')) as {
          gpuDevice?: Array<{
            active?: boolean
            vendorId?: number
            deviceId?: number
            driverVendor?: string
            driverVersion?: string
          }>
          auxAttributes?: {
            glRenderer?: string
            glVendor?: string
            glVersion?: string
            hardwareAccelerated?: boolean
          }
        }
        const parts: string[] = []
        if (info.auxAttributes?.glVendor) parts.push(`Vendor: ${info.auxAttributes.glVendor}`)
        if (info.auxAttributes?.glRenderer) parts.push(`Renderer: ${info.auxAttributes.glRenderer}`)
        if (info.auxAttributes?.glVersion) parts.push(`GL: ${info.auxAttributes.glVersion}`)
        if (Array.isArray(info.gpuDevice) && info.gpuDevice.length > 0) {
          const active = info.gpuDevice.find((d) => d.active) ?? info.gpuDevice[0]
          if (active.driverVendor || active.driverVersion) {
            parts.push(
              `Driver: ${[active.driverVendor, active.driverVersion].filter(Boolean).join(' ')}`
            )
          }
        }
        gpuInfoSummary = parts.length > 0 ? parts.join(' | ') : null
        if (!gpuInfoSummary) {
          warnings.push('Detailed GPU renderer/driver strings were not reported by Chromium.')
        }
      } catch (err) {
        warnings.push(`GPU info unavailable: ${err instanceof Error ? err.message : String(err)}`)
      }

      const displays = displayManager.getDisplays()
      const presState = presentationManager.getState()
      const activeDisplay =
        presState.displayId !== null
          ? (displays.find((d) => d.id === presState.displayId) ?? null)
          : (displays.find((d) => !d.isPrimary) ?? displays[0] ?? null)
      const windowDiag = presentationManager.getWindowDiagnostics()
      const { rendererErrors, gpuErrors } = presentationManager.getProcessErrors()

      let macOSVersion: string | null = null
      if (process.platform === 'darwin') {
        try {
          macOSVersion = process.getSystemVersion()
        } catch {
          warnings.push('Unable to query macOS system version.')
        }
      }

      let isRosetta: boolean | null = null
      if (process.platform === 'darwin') {
        try {
          const translated = (app as unknown as { runningUnderARM64Translation?: boolean })
            .runningUnderARM64Translation
          isRosetta = typeof translated === 'boolean' ? translated : null
        } catch {
          isRosetta = null
        }
      }

      const hwDisabled =
        softwareRenderingRequested ||
        gpuFeatureStatus?.gpu_compositing === 'disabled_software' ||
        gpuFeatureStatus?.gpu_compositing === 'disabled_off'

      return {
        generatedAt: Date.now(),
        platform: process.platform,
        osRelease: osRelease(),
        macOSVersion,
        arch: process.arch,
        electronVersion: process.versions.electron,
        chromiumVersion: process.versions.chrome,
        isPackaged: app.isPackaged,
        isRosetta,
        hardwareAccelerationEnabled: !hwDisabled,
        softwareRenderingRequested,
        gpuFeatureStatus,
        gpuInfoSummary,
        displays,
        presentationWindow: windowDiag,
        activeTransition: presentationManager.getActiveTransitionSummary(),
        outputResolution: activeDisplay
          ? `${activeDisplay.bounds.width}x${activeDisplay.bounds.height}`
          : null,
        displayScaleFactor: activeDisplay?.scaleFactor ?? null,
        rendererErrors,
        gpuErrors,
        warnings
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_GET_SNAPSHOT, () => {
    return diagnosticsManager.getSnapshot()
  })

  ipcMain.handle(
    IPC_CHANNELS.DIAGNOSTICS_RUN,
    (
      _event,
      params: {
        scope: 'all-safe' | 'rc1' | 'rc2' | 'rc3' | 'rc4' | 'single'
        testId?: string
      }
    ) => {
      return diagnosticsManager.runDiagnostics(params, (progress) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.DIAGNOSTICS_PROGRESS, progress)
        }
      })
    }
  )

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_CANCEL, () => {
    diagnosticsManager.cancelRun()
  })

  ipcMain.handle(
    IPC_CHANNELS.DIAGNOSTICS_RECORD_MANUAL,
    (
      _event,
      params: {
        testId: string
        status: 'PASS' | 'FAIL' | 'NOT TESTED'
        actualBehavior: string
        errorDetails?: string | null
      }
    ) => {
      return diagnosticsManager.recordManualResult(params)
    }
  )

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_CLEAR_HISTORY, () => {
    return diagnosticsManager.clearHistory()
  })

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_OPEN_DISPLAY_TEST, (_event, displayId: number) => {
    return diagnosticsManager.openExternalDisplayTest(displayId)
  })

  ipcMain.handle(IPC_CHANNELS.DIAGNOSTICS_CLOSE_DISPLAY_TEST, () => {
    diagnosticsManager.closeExternalDisplayTest()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATES_GET_STATE, () => {
    return updateManager.getState()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATES_CHECK, () => {
    return updateManager.checkForUpdates()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATES_DOWNLOAD, () => {
    return updateManager.downloadUpdate()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATES_INSTALL, () => {
    return updateManager.installUpdate()
  })

  ipcMain.handle(IPC_CHANNELS.UPDATES_DISMISS, (_event, version: string) => {
    return updateManager.dismissNotification(version)
  })

  ipcMain.handle(IPC_CHANNELS.UPDATES_OPEN_RELEASE_PAGE, () => {
    return updateManager.openReleasePage()
  })

  displayManager.onDisplaysChanged((displays) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.DISPLAYS_CHANGED, displays)
    }
  })
}

app.on('child-process-gone', (_event, details) => {
  if (details.type === 'GPU') {
    presentationManager.recordProcessError({
      source: 'gpu',
      reason: details.reason,
      exitCode: details.exitCode,
      windowRole: details.type
    })
    debugManager.record({
      level: 'error',
      source: 'Main',
      functionName: 'child-process-gone',
      operation: 'GPU Process',
      stage: details.reason,
      message: `GPU process gone (${details.reason}, code ${details.exitCode})`
    })
  }
})

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.selah.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  await mediaManager.initialize()
  await pptxImportManager.initialize()
  await presentationLibraryManager.initialize()
  mediaManager.setPptxResolver((kind, id, slideNum) =>
    pptxImportManager.resolveSlideFilePath(kind, id, slideNum)
  )
  mediaManager.setLibraryThumbResolver((id) => presentationLibraryManager.resolveThumbnailPath(id))
  await songManager.initialize()
  await bibleManager.initialize()
  await settingsManager.initialize()
  await themeManager.initialize()
  await diagnosticsManager.initialize()
  updateManager.initialize()
  presentationManager.setClearBackgroundColor(settingsManager.getSettings().clearBackgroundColor)
  displayManager.initialize()
  registerIpcHandlers()
  createWindow()
  updateManager.scheduleStartupCheck()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('will-quit', () => {
  optionalDependencyManager.dispose()
  moduleWindowManager.closeAll()
  updateManager.dispose()
  diagnosticsManager.dispose()
  presentationManager.dispose()
  mediaManager.dispose()
  displayManager.dispose()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
