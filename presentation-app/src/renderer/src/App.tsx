import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AppSettings,
  BibleSlide,
  DisplayInfo,
  MediaAsset,
  OutputConnectionStatus,
  OutputMode,
  PresentationState,
  ShortcutMap,
  Slide,
  SlideType,
  Song
} from '@shared/types'
import { useSlideStore } from './store/slideStore'
import { useSongStore } from './store/songStore'
import { useMediaStore } from './store/mediaStore'
import { useThemeStore } from './store/themeStore'
import { useDebugStore } from './store/debugStore'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { generateSlidesFromSong } from './utils/songSlides'
import { TopToolbar, type AppView } from './components/TopToolbar'
import { SlideSidebar } from './components/SlideSidebar'
import { SlideWorkspace } from './components/SlideWorkspace'
import { SlidePropertiesPanel } from './components/SlidePropertiesPanel'
import { SongLibraryView } from './components/SongLibraryView'
import { BibleView } from './components/BibleView'
import { MediaLibraryView } from './components/MediaLibraryView'
import { ShortcutSettingsModal } from './components/ShortcutSettingsModal'
import { ImportPresentationModal } from './components/ImportPresentationModal'
import { StyleEditorModal } from './components/StyleEditorModal'
import { DebugPanel } from './components/DebugPanel'
import { StatusBar } from './components/StatusBar'
import { PresentationOutput } from './components/PresentationOutput'
import { StageDisplayView } from './components/StageDisplayView'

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
  const liveSlideId = useSlideStore((s) => s.liveSlideId)
  const presentationStatus = useSlideStore((s) => s.presentationStatus)
  const addSlide = useSlideStore((s) => s.addSlide)
  const addSlides = useSlideStore((s) => s.addSlides)
  const replaceSlides = useSlideStore((s) => s.replaceSlides)
  const refreshSongSlides = useSlideStore((s) => s.refreshSongSlides)
  const updateTextSlide = useSlideStore((s) => s.updateTextSlide)
  const updateBibleSlide = useSlideStore((s) => s.updateBibleSlide)
  const updateSlideBackground = useSlideStore((s) => s.updateSlideBackground)
  const updateSlideTransition = useSlideStore((s) => s.updateSlideTransition)
  const duplicateSlide = useSlideStore((s) => s.duplicateSlide)
  const deleteSlide = useSlideStore((s) => s.deleteSlide)
  const reorderSlides = useSlideStore((s) => s.reorderSlides)
  const selectSlide = useSlideStore((s) => s.selectSlide)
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

  const [activeView, setActiveView] = useState<AppView>('presentation')
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const [selectedDisplayId, setSelectedDisplayId] = useState<number | null>(null)
  const [liveSlideSnapshot, setLiveSlideSnapshot] = useState<Slide | null>(null)
  const [outputMode, setOutputMode] = useState<OutputMode>('normal')
  const [connectionStatus, setConnectionStatus] = useState<OutputConnectionStatus>('offline')
  const [settings, setSettings] = useState<AppSettings>({
    shortcuts: DEFAULT_SHORTCUTS,
    preferredDisplayId: null,
    preferredDisplayLabel: null,
    clearBackgroundColor: '#000000'
  })
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [themeModalOpen, setThemeModalOpen] = useState(false)
  const [deckLoaded, setDeckLoaded] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPreviewOverflowing, setIsPreviewOverflowing] = useState(false)
  const [isPreviewImageError, setIsPreviewImageError] = useState(false)
  const lastRevisionRef = useRef(0)
  const pendingLiveUpdatesRef = useRef(0)
  const settingsRef = useRef(settings)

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
    window.api.loadActiveDeck().then((savedDeck) => {
      if (active) {
        if (Array.isArray(savedDeck) && savedDeck.length > 0) {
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

    const handleBeforeUnload = (): void => {
      void flushPendingSaves()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      active = false
      window.removeEventListener('beforeunload', handleBeforeUnload)
      unsubscribeDisplays()
      unsubscribePresentation()
    }
  }, [applyMainState, flushPendingSaves, loadMediaCatalog, loadSongs, loadThemes, replaceSlides])

  // Persist active deck (including imported PPTX slides) across restarts
  useEffect(() => {
    if (!deckLoaded) return
    const timer = setTimeout(() => {
      void window.api.saveActiveDeck(slides)
    }, 400)
    return () => clearTimeout(timer)
  }, [slides, deckLoaded])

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

  const handleAddSongToPresentation = (song: Song): void => {
    const generated = generateSlidesFromSong(song, presentationStyle ?? defaultStyle)
    if (generated.length === 0) return
    addSlides(generated)
    setActiveView('presentation')
  }

  const handleAddBibleToPresentation = (bibleSlides: BibleSlide[]): void => {
    if (bibleSlides.length === 0) return
    addSlides(bibleSlides)
    setActiveView('presentation')
  }

  const handleQuickGoLiveBible = async (bibleSlide: BibleSlide): Promise<void> => {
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
  }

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

  const canGoPrevious = isLive ? liveIndex > 0 : selectedIndex > 0
  const canGoNext = isLive
    ? liveIndex >= 0 && liveIndex < slides.length - 1
    : selectedIndex >= 0 && selectedIndex < slides.length - 1

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <TopToolbar
        activeView={activeView}
        onChangeView={setActiveView}
        displays={displays}
        selectedDisplayId={selectedDisplayId}
        hasSelectedSlide={selectedSlide !== null || liveSlideSnapshot !== null}
        isLive={isLive}
        outputMode={outputMode}
        shortcuts={settings.shortcuts}
        canGoPrevious={canGoPrevious}
        canGoNext={canGoNext}
        canGoLive={isLive && selectedSlide !== null}
        onNewSlide={handleNewSlide}
        onOpenImportPresentation={() => setImportModalOpen(true)}
        onSelectDisplay={handleSelectDisplay}
        onPrevious={handlePrevious}
        onNext={handleNext}
        onGoLive={handleGoLive}
        onToggleOutputMode={handleToggleOutputMode}
        onOpenStageDisplay={() => void window.api.openStageDisplay()}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        onOpenThemeEditor={() => setThemeModalOpen(true)}
        onPresent={handlePresent}
        onStop={handleStop}
      />

      {activeView === 'presentation' ? (
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <SlideSidebar
            slides={slides}
            selectedSlideId={selectedSlideId}
            liveSlideId={isLive ? liveSlideId : null}
            onSelectSlide={selectSlide}
            onDuplicateSlide={duplicateSlide}
            onDeleteSlide={handleDeleteSlide}
            onReorderSlides={reorderSlides}
          />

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
          />

          {selectedSlide && (
            <SlidePropertiesPanel
              slide={selectedSlide}
              isOverflowing={isPreviewOverflowing}
              isImageError={isPreviewImageError}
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
          )}
        </main>
      ) : activeView === 'songs' ? (
        <SongLibraryView
          hasGeneratedSlidesForSong={hasGeneratedSlidesForSong}
          onAddToPresentation={handleAddSongToPresentation}
          onRefreshSongSlides={(song) => refreshSongSlides(song, presentationStyle ?? defaultStyle)}
        />
      ) : activeView === 'bible' ? (
        <BibleView
          onAddToPresentation={handleAddBibleToPresentation}
          onQuickGoLive={handleQuickGoLiveBible}
        />
      ) : (
        <MediaLibraryView
          hasSelectedSlide={selectedSlide !== null}
          liveSlide={liveSlideSnapshot}
          onApplyToSelectedSlide={handleApplyMediaToSelectedSlide}
          onRemoveBackgroundFromSelectedSlide={handleRemoveBackgroundFromSelectedSlide}
        />
      )}

      <StyleEditorModal
        isOpen={themeModalOpen}
        initialScope="presentation"
        onClose={() => setThemeModalOpen(false)}
      />

      <ImportPresentationModal
        isOpen={importModalOpen}
        hasExistingSlides={slides.length > 0}
        onClose={() => setImportModalOpen(false)}
        onConfirmImport={(importedSlides, mode) => {
          if (mode === 'new') {
            replaceSlides(importedSlides)
          } else {
            addSlides(importedSlides)
          }
          setActiveView('presentation')
        }}
      />

      <ShortcutSettingsModal
        isOpen={shortcutsModalOpen}
        shortcuts={settings.shortcuts}
        clearBackgroundColor={settings.clearBackgroundColor}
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
      />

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
  return <OperatorApp />
}

export default App
