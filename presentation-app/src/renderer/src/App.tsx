import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AppSettings,
  BibleSlide,
  DisplayInfo,
  LyricsSplitOptions,
  MediaAsset,
  OutputConnectionStatus,
  OutputMode,
  PresentationState,
  SavedPresentationRecord,
  SettingsTabId,
  ShortcutMap,
  Slide,
  SlideType,
  Song,
  UpdateStateSnapshot,
  WorkspacePreferences
} from '@shared/types'
import { useSlideStore } from './store/slideStore'
import { useSongStore } from './store/songStore'
import { useMediaStore } from './store/mediaStore'
import { useThemeStore } from './store/themeStore'
import { usePresentationLibraryStore } from './store/presentationLibraryStore'
import { useDebugStore } from './store/debugStore'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { generateSlidesFromSong } from './utils/songSlides'
import { TopToolbar, type AppView } from './components/TopToolbar'
import { SlideSidebar } from './components/SlideSidebar'
import { SlideSorterView } from './components/SlideSorterView'
import { CompactListView } from './components/CompactListView'
import { SlideWorkspace } from './components/SlideWorkspace'
import { SlidePropertiesPanel } from './components/SlidePropertiesPanel'
import { PresentationLibraryView } from './components/PresentationLibraryView'
import { SongLibraryView } from './components/SongLibraryView'
import { BibleView } from './components/BibleView'
import { MediaLibraryView } from './components/MediaLibraryView'
import { ShortcutSettingsModal } from './components/ShortcutSettingsModal'
import { ImportPresentationModal } from './components/ImportPresentationModal'
import { StyleEditorModal } from './components/StyleEditorModal'
import { ImportExportModal } from './components/ImportExportModal'
import { SavePresentationModal } from './components/SavePresentationModal'
import { UnsavedChangesModal } from './components/UnsavedChangesModal'
import { DebugPanel } from './components/DebugPanel'
import { StatusBar } from './components/StatusBar'
import { PresentationOutput } from './components/PresentationOutput'
import { StageDisplayView } from './components/StageDisplayView'
import { ExternalDisplayTestPattern } from './components/ExternalDisplayTestPattern'
import { LiveOperatorView } from './components/LiveOperatorView'
import { PopoutModuleWindow } from './components/PopoutModuleWindow'
import { DisplaysView } from './components/DisplaysView'
import type { DisplayCustomConfig, ModuleWindowsState } from '@shared/types'

const DEFAULT_SHORTCUTS: ShortcutMap = {
  nextSlide: 'ArrowRight',
  previousSlide: 'ArrowLeft',
  advanceSlide: 'Space',
  toggleBlack: 'KeyB',
  toggleClear: 'KeyC',
  toggleFreeze: 'KeyF',
  goLive: 'Enter',
  escapeMode: 'Escape'
}

function pickDefaultDisplayId(
  displays: DisplayInfo[],
  preferredId: number | null,
  preferredLabel: string | null
): number | null {
  if (displays.length === 0) return null
  if (preferredId !== null && displays.some((d) => d.id === preferredId)) {
    return preferredId
  }
  if (preferredLabel) {
    const byLabel = displays.find((d) => d.label === preferredLabel)
    if (byLabel) return byLabel.id
  }
  const secondary = displays.find((d) => !d.isPrimary)
  return secondary ? secondary.id : displays[0].id
}

function getSlideReference(slide: Slide | null): string | null {
  if (!slide) return null
  if (slide.type === 'bible') return `${slide.referenceLabel} (${slide.translationAbbr})`
  if (slide.type === 'text') return slide.source ? 'Song Lyrics' : 'Text Slide'
  return 'Blank Slide'
}

function OperatorApp(): React.JSX.Element {
  const slides = useSlideStore((s) => s.slides)
  const selectedSlideId = useSlideStore((s) => s.selectedSlideId)
  const selectedSlideIds = useSlideStore((s) => s.selectedSlideIds)
  const selectedElementIds = useSlideStore((s) => s.selectedElementIds)
  const liveSlideId = useSlideStore((s) => s.liveSlideId)
  const presentationStatus = useSlideStore((s) => s.presentationStatus)
  const addSlide = useSlideStore((s) => s.addSlide)
  const addSlides = useSlideStore((s) => s.addSlides)
  const insertSlidesAfterSelected = useSlideStore((s) => s.insertSlidesAfterSelected)
  const replaceSlides = useSlideStore((s) => s.replaceSlides)
  const refreshSongSlides = useSlideStore((s) => s.refreshSongSlides)
  const regenerateSongSlides = useSlideStore((s) => s.regenerateSongSlides)
  const updateTextSlide = useSlideStore((s) => s.updateTextSlide)
  const updateBibleSlide = useSlideStore((s) => s.updateBibleSlide)
  const updateSlideBackground = useSlideStore((s) => s.updateSlideBackground)
  const updateSlideTransition = useSlideStore((s) => s.updateSlideTransition)
  const duplicateSlide = useSlideStore((s) => s.duplicateSlide)
  const duplicateSlides = useSlideStore((s) => s.duplicateSlides)
  const deleteSlide = useSlideStore((s) => s.deleteSlide)
  const deleteSlides = useSlideStore((s) => s.deleteSlides)
  const reorderSlides = useSlideStore((s) => s.reorderSlides)
  const reorderSlidesGroup = useSlideStore((s) => s.reorderSlidesGroup)
  const updateSlideLabel = useSlideStore((s) => s.updateSlideLabel)
  const selectSlide = useSlideStore((s) => s.selectSlide)
  const selectSlideWithMode = useSlideStore((s) => s.selectSlideWithMode)
  const selectAllSlides = useSlideStore((s) => s.selectAllSlides)
  const clearSlideSelection = useSlideStore((s) => s.clearSlideSelection)
  const setLiveSlide = useSlideStore((s) => s.setLiveSlide)
  const setPresentationStatus = useSlideStore((s) => s.setPresentationStatus)
  const nextSlide = useSlideStore((s) => s.nextSlide)
  const previousSlide = useSlideStore((s) => s.previousSlide)

  const loadSongs = useSongStore((s) => s.loadSongs)
  const songs = useSongStore((s) => s.songs)
  const flushPendingSaves = useSongStore((s) => s.flushPendingSaves)
  const loadMediaCatalog = useMediaStore((s) => s.loadCatalog)
  const loadThemes = useThemeStore((s) => s.loadThemes)
  const defaultStyle = useThemeStore((s) => s.defaultStyle)
  const presentationStyle = useSlideStore((s) => s.presentationStyle)
  const resetSlideStyle = useSlideStore((s) => s.resetSlideStyle)

  const loadLibrary = usePresentationLibraryStore((s) => s.loadLibrary)
  const libraryCategories = usePresentationLibraryStore((s) => s.categories)
  const activePresentationMeta = usePresentationLibraryStore((s) => s.activePresentationMeta)
  const isLibraryDirty = usePresentationLibraryStore((s) => s.isDirty)
  const librarySaveStatus = usePresentationLibraryStore((s) => s.saveStatus)
  const markLibraryDirty = usePresentationLibraryStore((s) => s.markDirty)
  const setActivePresentation = usePresentationLibraryStore((s) => s.setActivePresentation)
  const saveNewPresentation = usePresentationLibraryStore((s) => s.saveNewPresentation)
  const saveCurrentPresentation = usePresentationLibraryStore((s) => s.saveCurrentPresentation)
  const saveAsPresentation = usePresentationLibraryStore((s) => s.saveAsPresentation)
  const createPresentationCategory = usePresentationLibraryStore((s) => s.createCategory)
  const scheduleLibraryAutosave = usePresentationLibraryStore((s) => s.scheduleAutosave)
  const flushLibraryPendingSave = usePresentationLibraryStore((s) => s.flushPendingSave)

  const [activeView, setActiveView] = useState<AppView>('presentation')
  const [moduleWindows, setModuleWindows] = useState<ModuleWindowsState>({
    songs: false,
    bible: false
  })
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const [selectedDisplayId, setSelectedDisplayId] = useState<number | null>(null)
  const [liveSlideSnapshot, setLiveSlideSnapshot] = useState<Slide | null>(null)
  const [outputMode, setOutputMode] = useState<OutputMode>('normal')
  const [connectionStatus, setConnectionStatus] = useState<OutputConnectionStatus>('offline')
  const [settings, setSettings] = useState<AppSettings>({
    shortcuts: DEFAULT_SHORTCUTS,
    preferredDisplayId: null,
    preferredDisplayLabel: null,
    clearBackgroundColor: '#000000',
    updates: { autoCheck: true, autoDownload: false, autoInstall: false },
    workspace: {
      presentationMode: 'editor',
      leftSidebarCollapsed: false,
      rightSidebarCollapsed: false,
      leftSidebarWidth: 240,
      rightSidebarWidth: 300,
      lastSettingsTab: 'general',
      editorZoom: 'fit'
    }
  })
  const [updateState, setUpdateState] = useState<UpdateStateSnapshot>({
    status: 'idle',
    runtimeTarget: 'development',
    currentVersion: '1.0.0',
    updateChannel: 'latest',
    installPath: null,
    previousInstallPath: null,
    installPathChanged: false,
    installPathVerified: true,
    duplicateInstallPaths: [],
    availableUpdate: null,
    progress: null,
    lastCheckedAt: null,
    error: null,
    lastFailedAttempt: null,
    providerLabel: 'GitHub Releases (SKYRENZ/Multimedia)',
    differentialSupported: false,
    dismissedVersion: null
  })
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('general')
  const [helpOpen, setHelpOpen] = useState(false)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [themeModalOpen, setThemeModalOpen] = useState(false)
  const [importExportModal, setImportExportModal] = useState<{
    open: boolean
    tab: 'import' | 'export'
    category: 'songs' | 'media' | 'presentations' | 'backup'
  }>({ open: false, tab: 'export', category: 'songs' })
  const [saveModalMode, setSaveModalMode] = useState<'save' | 'save-as' | null>(null)
  const [pendingSwitchAction, setPendingSwitchAction] = useState<
    { type: 'open'; record: SavedPresentationRecord } | { type: 'new' } | null
  >(null)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)
  const [deckLoaded, setDeckLoaded] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPreviewOverflowing, setIsPreviewOverflowing] = useState(false)
  const [isPreviewImageError, setIsPreviewImageError] = useState(false)
  const lastRevisionRef = useRef(0)
  const pendingLiveUpdatesRef = useRef(0)
  const settingsRef = useRef(settings)
  const skipNextDirtyRef = useRef(true)
  const latestDeckRef = useRef({ slides, presentationStyle })

  useEffect(() => {
    latestDeckRef.current = { slides, presentationStyle }
  }, [slides, presentationStyle])

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const isLive = presentationStatus === 'live'

  const applyMainState = useCallback(
    (state: PresentationState) => {
      if (state.revision < lastRevisionRef.current) return
      lastRevisionRef.current = state.revision
      setLiveSlideSnapshot(state.activeSlide)
      setOutputMode(state.outputMode)
      setConnectionStatus(state.connectionStatus)
      if (state.disconnectedWarning) {
        setErrorMessage(state.disconnectedWarning)
      }
      if (pendingLiveUpdatesRef.current > 0 && state.isLive) {
        setPresentationStatus('live')
        return
      }
      setPresentationStatus(state.isLive ? 'live' : 'offline', state.activeSlide?.id ?? null)
    },
    [setPresentationStatus]
  )

  useEffect(() => {
    let active = true

    const syncDisplays = (nextDisplays: DisplayInfo[]): void => {
      if (!active) return
      setDisplays(nextDisplays)
      setSelectedDisplayId((currentId) => {
        if (currentId !== null && nextDisplays.some((d) => d.id === currentId)) {
          return currentId
        }
        return pickDefaultDisplayId(
          nextDisplays,
          settingsRef.current.preferredDisplayId,
          settingsRef.current.preferredDisplayLabel
        )
      })
    }

    window.api.getSettings().then((loadedSettings) => {
      if (!active) return
      setSettings(loadedSettings)
      if (loadedSettings.workspace) {
        setSettingsTab(loadedSettings.workspace.lastSettingsTab)
        useSlideStore.getState().setCanvasZoom(loadedSettings.workspace.editorZoom)
      }
      window.api.getDisplays().then(syncDisplays)
    })

    window.api.getPresentationState().then((initialState) => {
      if (active) {
        applyMainState(initialState)
      }
    })
    if (import.meta.env.DEV) {
      useDebugStore.getState().attachGlobalListeners()
    }
    void loadMediaCatalog()
    void loadSongs()
    void loadThemes()
    void loadLibrary()
    window.api.loadActiveDeck().then((savedDeck) => {
      if (active) {
        if (Array.isArray(savedDeck) && savedDeck.length > 0) {
          skipNextDirtyRef.current = true
          replaceSlides(savedDeck)
        }
        setDeckLoaded(true)
      }
    })

    const unsubscribeDisplays = window.api.onDisplaysChanged(syncDisplays)
    const unsubscribePresentation = window.api.onPresentationStateChanged((nextState) => {
      if (active) {
        applyMainState(nextState)
      }
    })
    void window.api.getUpdateState().then((st) => {
      if (active) setUpdateState(st)
    })
    const unsubscribeUpdates = window.api.onUpdateStateChanged((nextUpdate) => {
      if (active) setUpdateState(nextUpdate)
    })

    const handleBeforeUnload = (e: BeforeUnloadEvent): void => {
      void window.api.saveActiveDeck(latestDeckRef.current.slides)
      void flushPendingSaves()
      void flushLibraryPendingSave(
        latestDeckRef.current.slides,
        latestDeckRef.current.presentationStyle ?? undefined
      )
      const libState = usePresentationLibraryStore.getState()
      if (libState.isDirty && latestDeckRef.current.slides.length > 0) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      active = false
      window.removeEventListener('beforeunload', handleBeforeUnload)
      unsubscribeDisplays()
      unsubscribePresentation()
      unsubscribeUpdates()
    }
  }, [
    applyMainState,
    flushLibraryPendingSave,
    flushPendingSaves,
    loadLibrary,
    loadMediaCatalog,
    loadSongs,
    loadThemes,
    replaceSlides
  ])

  // Persist active deck & trigger debounced autosave for opened saved presentations
  useEffect(() => {
    if (!deckLoaded) return
    const timer = setTimeout(() => {
      void window.api.saveActiveDeck(slides)
    }, 400)

    if (skipNextDirtyRef.current) {
      skipNextDirtyRef.current = false
    } else {
      markLibraryDirty()
      scheduleLibraryAutosave(slides, presentationStyle ?? undefined)
    }

    return () => clearTimeout(timer)
  }, [slides, presentationStyle, deckLoaded, markLibraryDirty, scheduleLibraryAutosave])

  const selectedIndex = useMemo(
    () => slides.findIndex((slide) => slide.id === selectedSlideId),
    [slides, selectedSlideId]
  )

  const liveIndex = useMemo(
    () => slides.findIndex((slide) => slide.id === liveSlideId),
    [slides, liveSlideId]
  )

  const selectedSlide = selectedIndex >= 0 ? slides[selectedIndex] : null

  const selectedDisplay = useMemo(
    () => displays.find((display) => display.id === selectedDisplayId) ?? null,
    [displays, selectedDisplayId]
  )

  // Keep Stage Display synchronized with next slide and reference
  useEffect(() => {
    const nextInSequence =
      liveIndex >= 0 && liveIndex + 1 < slides.length ? slides[liveIndex + 1] : null
    void window.api.syncStageDisplay({
      nextSlide: nextInSequence,
      currentReference: getSlideReference(liveSlideSnapshot)
    })
  }, [slides, liveIndex, liveSlideSnapshot])

  const pushLiveSlide = useCallback((slide: Slide | null) => {
    pendingLiveUpdatesRef.current += 1
    window.api
      .updateLiveSlide(slide)
      .then((state) => {
        lastRevisionRef.current = Math.max(lastRevisionRef.current, state.revision)
        setLiveSlideSnapshot(state.activeSlide)
      })
      .finally(() => {
        pendingLiveUpdatesRef.current = Math.max(0, pendingLiveUpdatesRef.current - 1)
      })
  }, [])

  const handleNewSlide = (type: SlideType): void => {
    setErrorMessage(null)
    addSlide(type, presentationStyle ?? defaultStyle)
  }

  const handleUpdateDisplayConfig = useCallback(
    (
      key: string,
      display: DisplayInfo | null,
      patch: Partial<Pick<DisplayCustomConfig, 'customLabel' | 'role' | 'enabled'>>
    ): void => {
      const currentConfigs = settingsRef.current.displayConfigs ?? {}
      const existing = currentConfigs[key]
      const nextConfig: DisplayCustomConfig = {
        key,
        customLabel: patch.customLabel ?? existing?.customLabel ?? '',
        role: patch.role ?? existing?.role ?? 'unassigned',
        enabled: patch.enabled ?? existing?.enabled ?? true,
        lastDisplayId: display?.id ?? existing?.lastDisplayId,
        lastLabel: display?.label ?? existing?.lastLabel,
        lastResolution: display
          ? `${display.bounds.width}×${display.bounds.height}`
          : existing?.lastResolution,
        lastSeenAt: Date.now()
      }
      const nextDisplayConfigs = { ...currentConfigs, [key]: nextConfig }
      setSettings((prev) => ({ ...prev, displayConfigs: nextDisplayConfigs }))
      void window.api.updateSettings({ displayConfigs: nextDisplayConfigs }).then((updated) => {
        setSettings(updated)
      })
    },
    []
  )

  const handleRescanDisplays = useCallback(async (): Promise<void> => {
    const nextDisplays = await window.api.getDisplays()
    setDisplays(nextDisplays)
  }, [])

  const handleStartLiveOnDisplay = useCallback(
    async (displayId: number): Promise<void> => {
      const slideToPresent = selectedSlide ?? liveSlideSnapshot
      if (!slideToPresent) {
        setErrorMessage('Select a slide before starting presentation output.')
        return
      }
      setErrorMessage(null)
      setSelectedDisplayId(displayId)
      const result = await window.api.startPresentation({ displayId, slide: slideToPresent })
      applyMainState(result.state)
      if (!result.ok) {
        setErrorMessage(result.error)
      } else {
        setLiveSlide(slideToPresent.id)
      }
    },
    [selectedSlide, liveSlideSnapshot, applyMainState, setLiveSlide]
  )

  const handleSelectDisplay = (id: number): void => {
    setErrorMessage(null)
    setSelectedDisplayId(id)
    const display = displays.find((d) => d.id === id)
    if (display) {
      void window.api
        .updateSettings({
          preferredDisplayId: display.id,
          preferredDisplayLabel: display.label
        })
        .then(setSettings)
    }
  }

  const handlePresent = async (): Promise<void> => {
    const slideToPresent = selectedSlide ?? liveSlideSnapshot
    if (!slideToPresent) {
      setErrorMessage('Select a slide before starting presentation output.')
      return
    }
    if (selectedDisplayId === null) {
      setErrorMessage('Select an output monitor before starting presentation output.')
      return
    }

    setErrorMessage(null)
    const result = await window.api.startPresentation({
      displayId: selectedDisplayId,
      slide: slideToPresent
    })

    applyMainState(result.state)
    if (!result.ok) {
      setErrorMessage(result.error)
    }
  }

  const handleStop = useCallback(async (): Promise<void> => {
    setErrorMessage(null)
    const nextState = await window.api.stopPresentation()
    applyMainState(nextState)
  }, [applyMainState])

  const handleGoLive = useCallback((): void => {
    if (!isLive || !selectedSlide) return
    setErrorMessage(null)
    const updated = setLiveSlide(selectedSlide.id)
    if (updated) {
      pushLiveSlide(updated)
    }
  }, [isLive, selectedSlide, setLiveSlide, pushLiveSlide])

  const handleToggleOutputMode = useCallback(
    (mode: OutputMode): void => {
      if (!isLive) return
      void window.api.setOutputMode(mode).then(applyMainState)
    },
    [isLive, applyMainState]
  )

  const handleEscapeMode = useCallback((): void => {
    if (!isLive) return
    if (outputMode !== 'normal') {
      void window.api.setOutputMode('normal').then(applyMainState)
    } else {
      void handleStop()
    }
  }, [isLive, outputMode, applyMainState, handleStop])

  const handleNext = useCallback((): void => {
    const next = nextSlide()
    if (next) {
      pushLiveSlide(next)
    }
  }, [nextSlide, pushLiveSlide])

  const handlePrevious = useCallback((): void => {
    const prev = previousSlide()
    if (prev) {
      pushLiveSlide(prev)
    }
  }, [previousSlide, pushLiveSlide])

  const handleDeleteSlide = (id: string): void => {
    const { liveSlideChanged, nextLiveSlide } = deleteSlide(id)
    if (liveSlideChanged && isLive) {
      pushLiveSlide(nextLiveSlide)
    }
  }

  const handleDeleteSlides = (ids: string[]): void => {
    const { liveSlideChanged, nextLiveSlide } = deleteSlides(ids)
    if (liveSlideChanged && isLive) {
      pushLiveSlide(nextLiveSlide)
    }
  }

  const handleAddSongToPresentation = useCallback(
    (song: Song, splitOptions?: LyricsSplitOptions): void => {
      const generated = generateSlidesFromSong(
        song,
        presentationStyle ?? defaultStyle,
        splitOptions
      )
      if (generated.length === 0) return
      addSlides(generated)
      setActiveView('presentation')
    },
    [presentationStyle, defaultStyle, addSlides]
  )

  const handleRegenerateSongSlides = useCallback(
    (song: Song, splitOptions: LyricsSplitOptions, sectionId?: string): number => {
      const generated = generateSlidesFromSong(
        song,
        presentationStyle ?? defaultStyle,
        splitOptions
      )
      return regenerateSongSlides({ song, generatedSlides: generated, sectionId })
    },
    [presentationStyle, defaultStyle, regenerateSongSlides]
  )

  const handleAddBibleToPresentation = useCallback(
    (bibleSlides: BibleSlide[]): void => {
      if (bibleSlides.length === 0) return
      addSlides(bibleSlides)
      setActiveView('presentation')
    },
    [addSlides]
  )

  const handleQuickGoLiveBible = useCallback(
    async (bibleSlide: BibleSlide): Promise<void> => {
      if (isLive) {
        pushLiveSlide(bibleSlide)
        return
      }
      if (selectedDisplayId === null) {
        setErrorMessage('Select an output monitor before going live.')
        return
      }
      setErrorMessage(null)
      const result = await window.api.startPresentation({
        displayId: selectedDisplayId,
        slide: bibleSlide
      })
      applyMainState(result.state)
      if (!result.ok) {
        setErrorMessage(result.error)
      }
    },
    [isLive, pushLiveSlide, selectedDisplayId, applyMainState]
  )

  const handleApplyMediaToSelectedSlide = (asset: MediaAsset): void => {
    if (!selectedSlide) return
    updateSlideBackground(selectedSlide.id, {
      type: asset.kind === 'video' ? 'video' : 'image',
      imageAssetId: asset.id
    })
  }

  const handleRemoveBackgroundFromSelectedSlide = (): void => {
    if (!selectedSlide) return
    updateSlideBackground(selectedSlide.id, {
      type: 'solid',
      imageAssetId: null
    })
  }

  const hasGeneratedSlidesForSong = useCallback(
    (songId: string): boolean =>
      slides.some((slide) => slide.type === 'text' && slide.source?.songId === songId),
    [slides]
  )

  const handleSaveShortcut = useCallback(
    async (saveAs: boolean): Promise<void> => {
      if (saveAs || !activePresentationMeta) {
        setSaveModalMode(saveAs ? 'save-as' : 'save')
        return
      }
      const res = await saveCurrentPresentation(slides, presentationStyle ?? undefined)
      if (res.ok) {
        setSaveNotice(`Saved "${activePresentationMeta.name}"`)
        setTimeout(() => setSaveNotice(null), 2500)
      } else if (res.error) {
        setErrorMessage(res.error)
      }
    },
    [activePresentationMeta, saveCurrentPresentation, slides, presentationStyle]
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void handleSaveShortcut(e.shiftKey)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSaveShortcut])

  useKeyboardShortcuts({
    enabled: !shortcutsModalOpen && activeView === 'presentation',
    isLive,
    shortcuts: settings.shortcuts,
    onNextSlide: handleNext,
    onPreviousSlide: handlePrevious,
    onAdvanceSlide: handleNext,
    onToggleBlack: () => handleToggleOutputMode('black'),
    onToggleClear: () => handleToggleOutputMode('clear'),
    onToggleFreeze: () => handleToggleOutputMode('frozen'),
    onGoLive: handleGoLive,
    onEscapeMode: handleEscapeMode
  })

  useEffect(() => {
    let active = true
    void window.api.getModuleWindowState().then((state) => {
      if (active) setModuleWindows(state)
    })
    const unsubscribeState = window.api.onModuleWindowStateChanged((state) => {
      if (active) setModuleWindows(state)
    })
    const unsubscribeAction = window.api.onModuleWindowAction((action) => {
      if (!active) return
      switch (action.type) {
        case 'song:add-to-presentation':
          handleAddSongToPresentation(action.song, action.splitOptions)
          break
        case 'song:refresh-slides':
          refreshSongSlides(action.song, presentationStyle ?? defaultStyle)
          break
        case 'song:regenerate-slides':
          handleRegenerateSongSlides(action.song, action.splitOptions, action.sectionId)
          break
        case 'song:updated':
          void useSongStore.getState().loadSongs()
          break
        case 'bible:add-to-presentation':
          handleAddBibleToPresentation(action.slides)
          break
        case 'bible:quick-go-live':
          void handleQuickGoLiveBible(action.slide)
          break
      }
    })
    return () => {
      active = false
      unsubscribeState()
      unsubscribeAction()
    }
  }, [
    handleAddSongToPresentation,
    handleRegenerateSongSlides,
    handleAddBibleToPresentation,
    handleQuickGoLiveBible,
    refreshSongSlides,
    presentationStyle,
    defaultStyle
  ])

  const canGoPrevious = isLive ? liveIndex > 0 : selectedIndex > 0
  const canGoNext = isLive
    ? liveIndex >= 0 && liveIndex < slides.length - 1
    : selectedIndex >= 0 && selectedIndex < slides.length - 1

  const handleSafeInstallUpdate = useCallback(async (): Promise<{
    ok: boolean
    error?: string
  }> => {
    if (isLive) {
      return {
        ok: false,
        error: 'A presentation is currently Live. Install the update after the service.'
      }
    }
    try {
      await flushPendingSaves()
      if (useSongStore.getState().saveStatus === 'save-failed') {
        return {
          ok: false,
          error:
            useSongStore.getState().storageError ??
            'Pending song changes failed to save. Resolve before restarting.'
        }
      }
      await flushLibraryPendingSave(slides, presentationStyle ?? undefined)
      if (usePresentationLibraryStore.getState().saveStatus === 'failed') {
        return {
          ok: false,
          error:
            usePresentationLibraryStore.getState().saveError ??
            'Unsaved presentation changes failed to save. Resolve before restarting.'
        }
      }
      await window.api.saveActiveDeck(slides)
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to flush pending changes.'
      }
    }
    const res = await window.api.installUpdate()
    setUpdateState(res.state)
    return { ok: res.ok, error: res.error }
  }, [isLive, flushPendingSaves, flushLibraryPendingSave, slides, presentationStyle])

  const showUpdateBanner =
    updateState.availableUpdate !== null &&
    updateState.dismissedVersion !== updateState.availableUpdate.version &&
    (updateState.status === 'available' ||
      updateState.status === 'ready-to-install' ||
      updateState.status === 'downloaded' ||
      updateState.status === 'unsupported-portable')

  const updateWorkspacePrefs = useCallback(
    async (patch: Partial<WorkspacePreferences>): Promise<void> => {
      const current = settingsRef.current.workspace ?? {
        presentationMode: 'editor',
        leftSidebarCollapsed: false,
        rightSidebarCollapsed: false,
        leftSidebarWidth: 240,
        rightSidebarWidth: 300,
        lastSettingsTab: 'general',
        editorZoom: 'fit'
      }
      const updated = await window.api.updateSettings({
        workspace: { ...current, ...patch }
      })
      setSettings(updated)
    },
    []
  )

  const startSidebarResize = useCallback(
    (side: 'left' | 'right', e: React.MouseEvent): void => {
      e.preventDefault()
      const startX = e.clientX
      const ws = settingsRef.current.workspace
      const startWidth =
        side === 'left' ? (ws?.leftSidebarWidth ?? 240) : (ws?.rightSidebarWidth ?? 300)

      const onMove = (moveEvent: MouseEvent): void => {
        const delta = moveEvent.clientX - startX
        const nextWidth =
          side === 'left'
            ? Math.min(360, Math.max(180, startWidth + delta))
            : Math.min(420, Math.max(260, startWidth - delta))
        setSettings((prev) => ({
          ...prev,
          workspace: {
            ...(prev.workspace ?? {
              presentationMode: 'editor',
              leftSidebarCollapsed: false,
              rightSidebarCollapsed: false,
              leftSidebarWidth: 240,
              rightSidebarWidth: 300,
              lastSettingsTab: 'general',
              editorZoom: 'fit'
            }),
            ...(side === 'left'
              ? { leftSidebarWidth: nextWidth }
              : { rightSidebarWidth: nextWidth })
          }
        }))
      }

      const onUp = (upEvent: MouseEvent): void => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        const delta = upEvent.clientX - startX
        const nextWidth =
          side === 'left'
            ? Math.min(360, Math.max(180, startWidth + delta))
            : Math.min(420, Math.max(260, startWidth - delta))
        void updateWorkspacePrefs(
          side === 'left' ? { leftSidebarWidth: nextWidth } : { rightSidebarWidth: nextWidth }
        )
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [updateWorkspacePrefs]
  )

  const workspacePrefs: WorkspacePreferences = settings.workspace ?? {
    presentationMode: 'editor',
    leftSidebarCollapsed: false,
    rightSidebarCollapsed: false,
    leftSidebarWidth: 240,
    rightSidebarWidth: 300,
    lastSettingsTab: 'general',
    editorZoom: 'fit'
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <TopToolbar
        activeView={activeView}
        onChangeView={setActiveView}
        presentationMode={workspacePrefs.presentationMode}
        onChangePresentationMode={(mode) => void updateWorkspacePrefs({ presentationMode: mode })}
        activePresentationName={activePresentationMeta?.name ?? null}
        saveStatus={librarySaveStatus}
        onSavePresentation={async () => {
          if (activePresentationMeta) {
            const res = await saveCurrentPresentation(slides, presentationStyle ?? undefined)
            if (res.ok) {
              setSaveNotice(`Saved "${activePresentationMeta.name}"`)
              setTimeout(() => setSaveNotice(null), 2500)
            } else if (res.error) {
              setErrorMessage(res.error)
            }
          } else {
            setSaveModalMode('save')
          }
        }}
        onSaveAsPresentation={() => setSaveModalMode('save-as')}
        onRetrySavePresentation={() => {
          void saveCurrentPresentation(slides, presentationStyle ?? undefined)
        }}
        displays={displays}
        selectedDisplayId={selectedDisplayId}
        hasSelectedSlide={selectedSlide !== null || liveSlideSnapshot !== null}
        isLive={isLive}
        outputMode={outputMode}
        shortcuts={settings.shortcuts}
        canGoPrevious={canGoPrevious}
        canGoNext={canGoNext}
        canGoLive={isLive && selectedSlide !== null}
        onSelectDisplay={handleSelectDisplay}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onGoLive={handleGoLive}
        onToggleOutputMode={handleToggleOutputMode}
        onOpenStageDisplay={() => void window.api.openStageDisplay()}
        onOpenSettingsTab={(tab) => {
          setSettingsTab(tab)
          void updateWorkspacePrefs({ lastSettingsTab: tab })
          setShortcutsModalOpen(true)
        }}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenThemeEditor={() => setThemeModalOpen(true)}
        onOpenImportExport={() =>
          setImportExportModal({ open: true, tab: 'export', category: 'songs' })
        }
        onPresent={handlePresent}
        onStop={handleStop}
      />

      {activeView === 'presentation' ? (
        workspacePrefs.slideViewMode === 'sorter' ? (
          <main className="flex min-h-0 flex-1 overflow-hidden">
            <SlideSorterView
              slides={slides}
              selectedSlideId={selectedSlideId}
              selectedSlideIds={selectedSlideIds}
              liveSlideId={isLive ? liveSlideId : null}
              nextSlideId={
                isLive && liveIndex >= 0 && liveIndex + 1 < slides.length
                  ? slides[liveIndex + 1].id
                  : null
              }
              thumbnailSize={workspacePrefs.sorterThumbnailSize ?? 'medium'}
              onChangeThumbnailSize={(size) =>
                void updateWorkspacePrefs({ sorterThumbnailSize: size })
              }
              onSelectSlide={selectSlide}
              onSelectSlideWithMode={selectSlideWithMode}
              onSelectAllSlides={selectAllSlides}
              onClearSlideSelection={clearSlideSelection}
              onOpenInEditor={(id) => {
                selectSlide(id)
                void updateWorkspacePrefs({ slideViewMode: 'editor' })
              }}
              onNewSlide={handleNewSlide}
              onDuplicateSlide={duplicateSlide}
              onDuplicateSlides={duplicateSlides}
              onDeleteSlide={handleDeleteSlide}
              onDeleteSlides={handleDeleteSlides}
              onReorderSlides={reorderSlides}
              onReorderSlidesGroup={reorderSlidesGroup}
              onUpdateSlideLabel={updateSlideLabel}
            />
          </main>
        ) : workspacePrefs.slideViewMode === 'list' ? (
          <main className="flex min-h-0 flex-1 overflow-hidden">
            <CompactListView
              slides={slides}
              selectedSlideId={selectedSlideId}
              selectedSlideIds={selectedSlideIds}
              liveSlideId={isLive ? liveSlideId : null}
              nextSlideId={
                isLive && liveIndex >= 0 && liveIndex + 1 < slides.length
                  ? slides[liveIndex + 1].id
                  : null
              }
              onSelectSlideWithMode={selectSlideWithMode}
              onSelectAllSlides={selectAllSlides}
              onClearSlideSelection={clearSlideSelection}
              onOpenInEditor={(id) => {
                selectSlide(id)
                void updateWorkspacePrefs({ slideViewMode: 'editor' })
              }}
              onNewSlide={handleNewSlide}
              onDuplicateSlide={duplicateSlide}
              onDuplicateSlides={duplicateSlides}
              onDeleteSlide={handleDeleteSlide}
              onDeleteSlides={handleDeleteSlides}
              onUpdateSlideLabel={updateSlideLabel}
            />
          </main>
        ) : workspacePrefs.presentationMode === 'live' ? (
          <main className="flex min-h-0 flex-1 overflow-hidden">
            <SlideSidebar
              slides={slides}
              selectedSlideId={selectedSlideId}
              selectedSlideIds={selectedSlideIds}
              hasSelectedCanvasElements={selectedElementIds.length > 0}
              liveSlideId={isLive ? liveSlideId : null}
              nextSlideId={
                isLive && liveIndex >= 0 && liveIndex + 1 < slides.length
                  ? slides[liveIndex + 1].id
                  : null
              }
              collapsed={workspacePrefs.leftSidebarCollapsed}
              width={workspacePrefs.leftSidebarWidth}
              onToggleCollapse={() =>
                void updateWorkspacePrefs({
                  leftSidebarCollapsed: !workspacePrefs.leftSidebarCollapsed
                })
              }
              onNewSlide={handleNewSlide}
              onSelectSlide={selectSlide}
              onSelectSlideWithMode={selectSlideWithMode}
              onSelectAllSlides={selectAllSlides}
              onClearSlideSelection={clearSlideSelection}
              onDuplicateSlide={duplicateSlide}
              onDuplicateSlides={duplicateSlides}
              onDeleteSlide={handleDeleteSlide}
              onDeleteSlides={handleDeleteSlides}
              onReorderSlides={reorderSlides}
            />
            <LiveOperatorView
              liveSlide={liveSlideSnapshot}
              liveSlideNumber={isLive && liveIndex >= 0 ? liveIndex + 1 : null}
              previewSlide={selectedSlide}
              nextSlide={
                liveIndex >= 0 && liveIndex + 1 < slides.length
                  ? slides[liveIndex + 1]
                  : selectedIndex >= 0 && selectedIndex + 1 < slides.length
                    ? slides[selectedIndex + 1]
                    : null
              }
              nextSlideNumber={
                liveIndex >= 0 && liveIndex + 1 < slides.length
                  ? liveIndex + 2
                  : selectedIndex >= 0 && selectedIndex + 1 < slides.length
                    ? selectedIndex + 2
                    : null
              }
              totalSlides={slides.length}
              isLive={isLive}
              outputMode={outputMode}
              canGoPrevious={canGoPrevious}
              canGoNext={canGoNext}
              canGoLive={isLive && selectedSlide !== null}
              onPrevious={handlePrevious}
              onNext={handleNext}
              onGoLive={handleGoLive}
              onDirectGoLiveSlide={(slide) => {
                if (isLive) pushLiveSlide(slide)
              }}
              onSelectSlide={selectSlide}
              onStopPresentation={() => void handleStop()}
              onToggleOutputMode={handleToggleOutputMode}
              onSwitchToEditor={() => void updateWorkspacePrefs({ presentationMode: 'editor' })}
            />
          </main>
        ) : (
          <main className="flex min-h-0 flex-1 overflow-hidden">
            <SlideSidebar
              slides={slides}
              selectedSlideId={selectedSlideId}
              selectedSlideIds={selectedSlideIds}
              hasSelectedCanvasElements={selectedElementIds.length > 0}
              liveSlideId={isLive ? liveSlideId : null}
              collapsed={workspacePrefs.leftSidebarCollapsed}
              width={workspacePrefs.leftSidebarWidth}
              onToggleCollapse={() =>
                void updateWorkspacePrefs({
                  leftSidebarCollapsed: !workspacePrefs.leftSidebarCollapsed
                })
              }
              onNewSlide={handleNewSlide}
              onSelectSlide={selectSlide}
              onSelectSlideWithMode={selectSlideWithMode}
              onSelectAllSlides={selectAllSlides}
              onClearSlideSelection={clearSlideSelection}
              onDuplicateSlide={duplicateSlide}
              onDuplicateSlides={duplicateSlides}
              onDeleteSlide={handleDeleteSlide}
              onDeleteSlides={handleDeleteSlides}
              onReorderSlides={reorderSlides}
            />

            {!workspacePrefs.leftSidebarCollapsed && (
              <div
                onMouseDown={(e) => startSidebarResize('left', e)}
                title="Drag to resize Slides sidebar"
                className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-sky-500/40"
              />
            )}

            <SlideWorkspace
              selectedSlide={selectedSlide}
              selectedSlideNumber={selectedIndex >= 0 ? selectedIndex + 1 : null}
              isSelectedSlideLive={
                isLive && selectedSlide !== null && selectedSlide.id === liveSlideId
              }
              isSingleMonitor={displays.length === 1}
              errorMessage={errorMessage}
              onDismissError={() => setErrorMessage(null)}
              onNewSlide={handleNewSlide}
              onOverflowChange={setIsPreviewOverflowing}
              onImageErrorChange={setIsPreviewImageError}
              onZoomPersisted={(z) => void updateWorkspacePrefs({ editorZoom: z })}
            />

            {selectedSlide && (
              <>
                {!workspacePrefs.rightSidebarCollapsed && (
                  <div
                    onMouseDown={(e) => startSidebarResize('right', e)}
                    title="Drag to resize Inspector sidebar"
                    className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-sky-500/40"
                  />
                )}
                <SlidePropertiesPanel
                  slide={selectedSlide}
                  isOverflowing={isPreviewOverflowing}
                  isImageError={isPreviewImageError}
                  collapsed={workspacePrefs.rightSidebarCollapsed}
                  width={workspacePrefs.rightSidebarWidth}
                  onToggleCollapse={() =>
                    void updateWorkspacePrefs({
                      rightSidebarCollapsed: !workspacePrefs.rightSidebarCollapsed
                    })
                  }
                  hasSongStyle={Boolean(
                    selectedSlide.type === 'text' &&
                    selectedSlide.source &&
                    songs.find((s) => s.id === selectedSlide.source?.songId)?.style
                  )}
                  hasPresentationStyle={presentationStyle !== null}
                  onUpdateText={(patch) => updateTextSlide(selectedSlide.id, patch)}
                  onUpdateBible={(patch) => updateBibleSlide(selectedSlide.id, patch)}
                  onUpdateBackground={(patch) => updateSlideBackground(selectedSlide.id, patch)}
                  onUpdateTransition={(patch) => updateSlideTransition(selectedSlide.id, patch)}
                  onResetToSongStyle={() => {
                    if (selectedSlide.type === 'text' && selectedSlide.source) {
                      const sourceSong = songs.find((s) => s.id === selectedSlide.source?.songId)
                      if (sourceSong?.style) {
                        resetSlideStyle(selectedSlide.id, sourceSong.style)
                      }
                    }
                  }}
                  onResetToPresentationStyle={() => {
                    if (presentationStyle) {
                      resetSlideStyle(selectedSlide.id, presentationStyle)
                    }
                  }}
                  onResetToDefaultStyle={() => resetSlideStyle(selectedSlide.id, defaultStyle)}
                />
              </>
            )}
          </main>
        )
      ) : activeView === 'library' ? (
        <PresentationLibraryView
          onOpenImportPptx={() => setImportModalOpen(true)}
          onOpenPresentation={(record) => {
            if (isLibraryDirty && slides.length > 0 && activePresentationMeta?.id !== record.id) {
              setPendingSwitchAction({ type: 'open', record })
              return
            }
            skipNextDirtyRef.current = true
            replaceSlides(record.slides, record.presentationStyle ?? null)
            setActivePresentation(record)
            setActiveView('presentation')
          }}
          onCreateNewPresentation={() => {
            if (isLibraryDirty && slides.length > 0) {
              setPendingSwitchAction({ type: 'new' })
              return
            }
            skipNextDirtyRef.current = true
            replaceSlides([], null)
            setActivePresentation(null)
            setActiveView('presentation')
          }}
          onSaveCurrentPresentation={() => {
            if (activePresentationMeta) {
              void saveCurrentPresentation(slides, presentationStyle ?? undefined).then((res) => {
                if (res.ok) {
                  setSaveNotice(`Saved "${activePresentationMeta.name}"`)
                  setTimeout(() => setSaveNotice(null), 2500)
                } else if (res.error) {
                  setErrorMessage(res.error)
                }
              })
            } else {
              setSaveModalMode('save')
            }
          }}
        />
      ) : activeView === 'songs' ? (
        moduleWindows.songs ? (
          <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 bg-zinc-950 p-6 text-center">
            <div className="max-w-md space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/80 p-6">
              <h2 className="text-base font-semibold text-zinc-100">
                Songs is open in a separate window
              </h2>
              <p className="text-xs text-zinc-400">
                You can keep using Songs independently alongside Presentation or Live Mode without
                interrupting your live output.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void window.api.openModuleWindow('songs').then(setModuleWindows)}
                  className="cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  Focus Songs Window
                </button>
                <button
                  type="button"
                  onClick={() => void window.api.closeModuleWindow('songs').then(setModuleWindows)}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  Open in Main Window
                </button>
              </div>
            </div>
          </section>
        ) : (
          <SongLibraryView
            hasGeneratedSlidesForSong={hasGeneratedSlidesForSong}
            onAddToPresentation={handleAddSongToPresentation}
            onRefreshSongSlides={(song) =>
              refreshSongSlides(song, presentationStyle ?? defaultStyle)
            }
            onRegenerateSongSlides={handleRegenerateSongSlides}
            onPopOut={() => void window.api.openModuleWindow('songs').then(setModuleWindows)}
          />
        )
      ) : activeView === 'bible' ? (
        moduleWindows.bible ? (
          <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 bg-zinc-950 p-6 text-center">
            <div className="max-w-md space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/80 p-6">
              <h2 className="text-base font-semibold text-zinc-100">
                Bible is open in a separate window
              </h2>
              <p className="text-xs text-zinc-400">
                You can browse Scripture and send verses to Live Output independently without
                interrupting your presentation.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void window.api.openModuleWindow('bible').then(setModuleWindows)}
                  className="cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  Focus Bible Window
                </button>
                <button
                  type="button"
                  onClick={() => void window.api.closeModuleWindow('bible').then(setModuleWindows)}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  Open in Main Window
                </button>
              </div>
            </div>
          </section>
        ) : (
          <BibleView
            onAddToPresentation={handleAddBibleToPresentation}
            onQuickGoLive={handleQuickGoLiveBible}
            onPopOut={() => void window.api.openModuleWindow('bible').then(setModuleWindows)}
          />
        )
      ) : activeView === 'displays' ? (
        <DisplaysView
          displays={displays}
          displayConfigs={settings.displayConfigs ?? {}}
          selectedDisplayId={selectedDisplayId}
          isLive={isLive}
          liveSlide={liveSlideSnapshot}
          nextSlide={
            liveIndex >= 0 && liveIndex + 1 < slides.length
              ? slides[liveIndex + 1]
              : selectedIndex >= 0 && selectedIndex + 1 < slides.length
                ? slides[selectedIndex + 1]
                : null
          }
          outputMode={outputMode}
          connectionStatus={connectionStatus}
          clearBackgroundColor={settings.clearBackgroundColor}
          onSelectOutputDisplay={handleSelectDisplay}
          onUpdateDisplayConfig={handleUpdateDisplayConfig}
          onRescanDisplays={handleRescanDisplays}
          onOpenStageDisplay={() => void window.api.openStageDisplay()}
          onStartLiveOnDisplay={(displayId) => void handleStartLiveOnDisplay(displayId)}
          onStopLive={() => void handleStop()}
        />
      ) : (
        <MediaLibraryView
          hasSelectedSlide={selectedSlide !== null}
          liveSlide={liveSlideSnapshot}
          onApplyToSelectedSlide={handleApplyMediaToSelectedSlide}
          onRemoveBackgroundFromSelectedSlide={handleRemoveBackgroundFromSelectedSlide}
          onOpenTransferManager={() =>
            setImportExportModal({ open: true, tab: 'export', category: 'media' })
          }
        />
      )}

      <ImportExportModal
        key={
          importExportModal.open
            ? `open-${importExportModal.tab}-${importExportModal.category}`
            : 'closed'
        }
        isOpen={importExportModal.open}
        initialTab={importExportModal.tab}
        initialCategory={importExportModal.category}
        onClose={() => setImportExportModal((prev) => ({ ...prev, open: false }))}
      />

      <StyleEditorModal
        isOpen={themeModalOpen}
        initialScope="presentation"
        onClose={() => setThemeModalOpen(false)}
      />

      {saveModalMode && (
        <SavePresentationModal
          mode={saveModalMode}
          categories={libraryCategories}
          initialName={activePresentationMeta?.name ?? ''}
          initialDescription={activePresentationMeta?.description ?? ''}
          initialCategory={activePresentationMeta?.category ?? 'Worship'}
          initialTags={activePresentationMeta?.tags ?? []}
          onCreateCategory={createPresentationCategory}
          onSubmit={async (data) => {
            const res =
              saveModalMode === 'save-as'
                ? await saveAsPresentation({
                    ...data,
                    slides,
                    presentationStyle: presentationStyle ?? undefined
                  })
                : await saveNewPresentation({
                    ...data,
                    slides,
                    presentationStyle: presentationStyle ?? undefined
                  })
            if (!res.ok) {
              throw new Error(res.error ?? 'Failed to save presentation.')
            }
            setSaveModalMode(null)
            if (res.presentation) {
              setSaveNotice(`Saved "${res.presentation.name}" to Library`)
              setTimeout(() => setSaveNotice(null), 2500)
            }
          }}
          onClose={() => setSaveModalMode(null)}
        />
      )}

      {pendingSwitchAction && (
        <UnsavedChangesModal
          presentationName={activePresentationMeta?.name ?? 'Untitled Presentation'}
          onCancel={() => setPendingSwitchAction(null)}
          onDiscardAndContinue={() => {
            const action = pendingSwitchAction
            setPendingSwitchAction(null)
            skipNextDirtyRef.current = true
            if (action.type === 'open') {
              replaceSlides(action.record.slides, action.record.presentationStyle ?? null)
              setActivePresentation(action.record)
            } else {
              replaceSlides([], null)
              setActivePresentation(null)
            }
            setActiveView('presentation')
          }}
          onSaveAndContinue={async () => {
            const action = pendingSwitchAction
            if (activePresentationMeta) {
              const res = await saveCurrentPresentation(slides, presentationStyle ?? undefined)
              if (!res.ok) {
                setErrorMessage(res.error ?? 'Failed to save presentation.')
                return
              }
              setPendingSwitchAction(null)
              skipNextDirtyRef.current = true
              if (action.type === 'open') {
                replaceSlides(action.record.slides, action.record.presentationStyle ?? null)
                setActivePresentation(action.record)
              } else {
                replaceSlides([], null)
                setActivePresentation(null)
              }
              setActiveView('presentation')
            } else {
              setPendingSwitchAction(null)
              setSaveModalMode('save')
            }
          }}
        />
      )}

      {saveNotice && (
        <div className="fixed right-4 bottom-10 z-50 rounded-md border border-emerald-500/40 bg-emerald-950/90 px-3 py-2 text-xs font-medium text-emerald-200 shadow-lg">
          {saveNotice}
        </div>
      )}

      <ImportPresentationModal
        isOpen={importModalOpen}
        hasExistingSlides={slides.length > 0}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={(importedSlides, mode) => {
          if (mode === 'new') {
            replaceSlides(importedSlides)
            setActivePresentation(null)
          } else {
            insertSlidesAfterSelected(importedSlides)
            usePresentationLibraryStore.getState().markDirty()
          }
          setActiveView('presentation')
        }}
      />

      <ShortcutSettingsModal
        isOpen={shortcutsModalOpen}
        activeTab={settingsTab}
        onChangeTab={(tab) => {
          setSettingsTab(tab)
          void updateWorkspacePrefs({ lastSettingsTab: tab })
        }}
        shortcuts={settings.shortcuts}
        clearBackgroundColor={settings.clearBackgroundColor}
        displays={displays}
        selectedDisplayId={selectedDisplayId}
        isLive={isLive}
        updateState={updateState}
        updatePreferences={
          settings.updates ?? { autoCheck: true, autoDownload: false, autoInstall: false }
        }
        workspacePreferences={workspacePrefs}
        onClose={() => setShortcutsModalOpen(false)}
        onUpdateShortcuts={async (nextShortcuts) => {
          const updated = await window.api.updateSettings({ shortcuts: nextShortcuts })
          setSettings(updated)
        }}
        onResetShortcuts={async () => {
          const updated = await window.api.resetShortcuts()
          setSettings(updated)
        }}
        onUpdateClearColor={async (hex) => {
          const updated = await window.api.updateSettings({ clearBackgroundColor: hex })
          setSettings(updated)
        }}
        onSelectDisplay={handleSelectDisplay}
        onResetWorkspaceLayout={async () => {
          useSlideStore.getState().setCanvasZoom('fit')
          await updateWorkspacePrefs({
            presentationMode: 'editor',
            leftSidebarCollapsed: false,
            rightSidebarCollapsed: false,
            leftSidebarWidth: 240,
            rightSidebarWidth: 300,
            editorZoom: 'fit'
          })
        }}
        onUpdateWorkspace={updateWorkspacePrefs}
        onCheckForUpdates={async () => {
          const res = await window.api.checkForUpdates()
          setUpdateState(res.state)
        }}
        onDownloadUpdate={async () => {
          const res = await window.api.downloadUpdate()
          setUpdateState(res.state)
        }}
        onInstallUpdate={handleSafeInstallUpdate}
        onOpenReleasePage={async () => {
          await window.api.openUpdateReleasePage()
        }}
        onUpdatePreferences={async (patch) => {
          const updated = await window.api.updateSettings({
            updates: {
              ...(settings.updates ?? { autoCheck: true, autoDownload: false, autoInstall: false }),
              ...patch
            }
          })
          setSettings(updated)
        }}
      />

      {helpOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="SELAH Quick Guide"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-lg rounded-lg border border-zinc-800 bg-zinc-900 p-5 text-xs text-zinc-200 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-zinc-800 pb-2">
              <h2 className="text-sm font-semibold">SELAH Quick Guide</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="cursor-pointer rounded px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                ×
              </button>
            </div>
            <div className="space-y-2.5 leading-relaxed text-zinc-300">
              <p>
                <strong>1. Build Slides (Editor Mode):</strong> Use <em>+ Add</em> above the canvas
                to insert Text, Images, or Shapes. Double-click text to edit inline, and use the{' '}
                <em>Properties</em> / <em>Layers</em> tabs on the right.
              </p>
              <p>
                <strong>2. Songs, Bible &amp; Media:</strong> Switch workspaces in the top bar to
                add lyrics, Scripture passages, or backgrounds without interrupting Live output.
              </p>
              <p>
                <strong>3. Present (Live Mode):</strong> Select your projector monitor, click{' '}
                <em>Present</em>, and switch to <em>Live Mode</em> for distraction-free service
                controls (Prev/Next, Go Live, Black, Clear, Freeze).
              </p>
            </div>
          </div>
        </div>
      )}

      {showUpdateBanner && updateState.availableUpdate && (
        <div className="fixed right-4 bottom-9 z-40 flex max-w-md items-center gap-3 rounded-lg border border-sky-500/40 bg-zinc-900/95 px-3.5 py-2.5 text-xs text-zinc-100 shadow-2xl">
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-sky-300">
              {updateState.status === 'ready-to-install' || updateState.status === 'downloaded'
                ? `Update Ready to Install (v${updateState.availableUpdate.version})`
                : `StagePresenter Update Available (v${updateState.availableUpdate.version})`}
            </div>
            <div className="text-[11px] text-zinc-400">
              Current v{updateState.currentVersion} → v{updateState.availableUpdate.version}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShortcutsModalOpen(true)}
              className="cursor-pointer rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              View What&apos;s New
            </button>
            {updateState.status === 'ready-to-install' || updateState.status === 'downloaded' ? (
              <button
                type="button"
                disabled={isLive}
                onClick={() => void handleSafeInstallUpdate()}
                className="cursor-pointer rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                Restart &amp; Update
              </button>
            ) : updateState.runtimeTarget === 'portable' ? (
              <button
                type="button"
                onClick={() => void window.api.openUpdateReleasePage()}
                className="cursor-pointer rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                Download
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void window.api.downloadUpdate()}
                className="cursor-pointer rounded bg-emerald-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                Download Update
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                void window.api
                  .dismissUpdateNotification(updateState.availableUpdate!.version)
                  .then(setUpdateState)
              }
              className="cursor-pointer rounded px-1.5 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              Later
            </button>
          </div>
        </div>
      )}

      {import.meta.env.DEV && (
        <DebugPanel
          isLive={isLive}
          connectedDisplaysCount={displays.length}
          slideCount={slides.length}
        />
      )}

      <StatusBar
        displays={displays}
        selectedDisplay={selectedDisplay}
        isLive={isLive}
        outputMode={outputMode}
        connectionStatus={connectionStatus}
        liveSlideNumber={liveIndex >= 0 ? liveIndex + 1 : null}
        totalSlides={slides.length}
        showViewSwitcher={activeView === 'presentation'}
        slideViewMode={workspacePrefs.slideViewMode ?? 'editor'}
        onChangeSlideViewMode={(mode) => void updateWorkspacePrefs({ slideViewMode: mode })}
      />
    </div>
  )
}

function App(): React.JSX.Element {
  const mode = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('mode')
  }, [])

  if (mode === 'presentation') return <PresentationOutput />
  if (mode === 'stage-display') return <StageDisplayView />
  if (mode === 'display-test') return <ExternalDisplayTestPattern />
  if (mode === 'songs') return <PopoutModuleWindow moduleId="songs" />
  if (mode === 'bible') return <PopoutModuleWindow moduleId="bible" />
  return <OperatorApp />
}

export default App
