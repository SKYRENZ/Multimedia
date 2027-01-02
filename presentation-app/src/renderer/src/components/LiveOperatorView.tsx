import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  BibleVerse,
  CountdownTimerRuntime,
  OutputMode,
  Slide,
  Song,
  SongSection
} from '@shared/types'
import { useSongStore } from '../store/songStore'
import { useBibleStore } from '../store/bibleStore'
import { useThemeStore } from '../store/themeStore'
import { createDefaultBackground } from '../store/slideStore'
import { generateBibleSlides } from '../utils/bibleSlides'
import {
  DEFAULT_SLIDE_TRANSITION,
  computeSlideScale,
  getIncomingAnimationStyle,
  getOutgoingAnimationStyle,
  hasSameSlideBackground
} from '../utils/slideTransitionUtils'
import { SlideRenderer } from './SlideRenderer'
import { StagePromptPanel } from './StagePromptPanel'

interface LiveOperatorViewProps {
  liveSlide: Slide | null
  liveSlideNumber: number | null
  previewSlide: Slide | null
  nextSlide: Slide | null
  nextSlideNumber: number | null
  totalSlides: number
  isLive: boolean
  outputMode: OutputMode
  canGoPrevious: boolean
  canGoNext: boolean
  canGoLive: boolean
  onPrevious: () => void
  onNext: () => void
  onGoLive: () => void
  onDirectGoLiveSlide: (slide: Slide) => void
  onSelectSlide: (slideId: string) => void
  onStopPresentation: () => void
  onToggleOutputMode: (mode: OutputMode) => void
  onSwitchToEditor: () => void
}

function getSlideContentTypeLabel(slide: Slide): string {
  if (slide.type === 'bible') return 'Bible'
  if (slide.type === 'blank') {
    if (slide.background.type === 'video') return 'Video'
    if (slide.background.type === 'image') return 'Image'
    return 'Blank'
  }
  if (slide.source) return 'Song'
  if (slide.background.type === 'video') return 'Text / Video'
  if (slide.background.type === 'image') return 'Text / Image'
  return 'Text'
}

function getSlideSnippet(slide: Slide): string {
  if (slide.type === 'bible') {
    return `${slide.referenceLabel} (${slide.translationAbbr})`
  }
  if (slide.type === 'text') {
    const firstLine = slide.text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean)
    return firstLine || 'Empty Text Slide'
  }
  if (slide.pptxSource) {
    return `PPTX Slide ${slide.pptxSource.slideNumber}`
  }
  return 'Blank Slide'
}

function buildQuickSongSectionSlide(
  song: Song,
  section: SongSection,
  fallbackBg: Slide['background']
): Slide {
  const style = song.style
  return {
    id: `quick-song-${song.id}-${section.id}`,
    type: 'text',
    text: section.lyrics.trim(),
    fontFamily: style?.fontFamily ?? 'Arial',
    fontSize: style?.fontSize ?? 64,
    fontWeight: style?.fontWeight ?? 'bold',
    textColor: style?.textColor ?? '#ffffff',
    horizontalAlign: style?.horizontalAlign ?? 'center',
    verticalAlign: style?.verticalAlign ?? 'center',
    lineHeight: style?.lineHeight ?? 1.25,
    textShadow: style?.textShadow ?? true,
    marginX: style?.marginX ?? 8,
    marginY: style?.marginY ?? 10,
    maxWidthPercent: style?.maxWidthPercent ?? 84,
    background: style?.background
      ? { ...style.background, overlay: { ...style.background.overlay } }
      : { ...fallbackBg, overlay: { ...fallbackBg.overlay } },
    transition: { effect: 'fade', durationMs: 400, direction: 'left' },
    source: {
      songId: song.id,
      sectionId: section.id
    }
  }
}

export function LiveOperatorView({
  liveSlide,
  liveSlideNumber,
  previewSlide,
  nextSlide,
  nextSlideNumber,
  totalSlides,
  isLive,
  outputMode,
  canGoPrevious,
  canGoNext,
  canGoLive,
  onPrevious,
  onNext,
  onGoLive,
  onDirectGoLiveSlide,
  onSelectSlide,
  onStopPresentation,
  onToggleOutputMode,
  onSwitchToEditor
}: LiveOperatorViewProps): React.JSX.Element {
  const songs = useSongStore((s) => s.songs)
  const [liveTimerRuntime, setLiveTimerRuntime] = useState<CountdownTimerRuntime | null>(null)

  useEffect(() => {
    let active = true
    const sync = (st: { timerRuntime?: CountdownTimerRuntime | null }): void => {
      if (active) setLiveTimerRuntime(st.timerRuntime ?? null)
    }
    void window.api.getPresentationState().then(sync)
    const unsub = window.api.onPresentationStateChanged(sync)
    return () => {
      active = false
      unsub()
    }
  }, [])
  const defaultStyle = useThemeStore((s) => s.defaultStyle)

  const translations = useBibleStore((s) => s.translations)
  const selectedTranslationId = useBibleStore((s) => s.selectedTranslationId)
  const currentChapter = useBibleStore((s) => s.currentChapter)
  const searchHits = useBibleStore((s) => s.searchHits)
  const bibleError = useBibleStore((s) => s.errorMessage)
  const bibleLoading = useBibleStore((s) => s.isLoading)
  const bibleFormatting = useBibleStore((s) => s.formatting)
  const initializeBible = useBibleStore((s) => s.initialize)
  const lookupReference = useBibleStore((s) => s.lookupReference)
  const searchKeywords = useBibleStore((s) => s.searchKeywords)
  const openSearchHit = useBibleStore((s) => s.openSearchHit)

  // Dynamic workspace layout state
  const [splitPercent, setSplitPercent] = useState(50)
  const [maximizedPanel, setMaximizedPanel] = useState<'none' | 'preview' | 'live'>('none')
  const [focusMode, setFocusMode] = useState(false)
  const [quickPanelOpen, setQuickPanelOpen] = useState(true)
  const [quickTab, setQuickTab] = useState<'songs' | 'bible' | 'prompt'>('songs')

  // Quick Songs / Quick Bible state
  const [songQuery, setSongQuery] = useState('')
  const [selectedQuickSongId, setSelectedQuickSongId] = useState<string | null>(null)
  const [bibleInput, setBibleInput] = useState('')
  const [stagedPreviewSlide, setStagedPreviewSlide] = useState<Slide | null>(null)
  const [stagedPreviewLabel, setStagedPreviewLabel] = useState<string | null>(null)

  // Safeguard & inline action feedback
  const [confirmStop, setConfirmStop] = useState(false)
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null)
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const splitContainerRef = useRef<HTMLDivElement | null>(null)
  const isResizingRef = useRef(false)

  // Dynamic Phase 8 transition mirror on the Live Output monitor
  // Pure state-based transition tracking with keyed CSS keyframes and pre-measured
  // scale so incoming/outgoing layers render at exact scale on frame 1 with zero remount.
  const liveMonitorRef = useRef<HTMLDivElement | null>(null)
  const [liveMonitorScale, setLiveMonitorScale] = useState<number | null>(null)
  const [animState, setAnimState] = useState<{
    key: number
    incomingKey: number
    trackedSlide: Slide | null
    outgoingSlide: Slide | null
    sameBackground: boolean
  }>({
    key: 0,
    incomingKey: 0,
    trackedSlide: liveSlide,
    outgoingSlide: null,
    sameBackground: false
  })
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useLayoutEffect(() => {
    const el = liveMonitorRef.current
    if (!el) return
    const updateScale = (): void => {
      const nextScale = computeSlideScale(el.clientWidth, el.clientHeight)
      setLiveMonitorScale((prev) => {
        if (prev === null || nextScale === null) return nextScale
        return Math.abs(prev - nextScale) < 0.0001 ? prev : nextScale
      })
    }
    updateScale()
    const observer = new ResizeObserver(updateScale)
    observer.observe(el)
    return () => observer.disconnect()
  }, [maximizedPanel, focusMode, splitPercent])

  const liveTransition = liveSlide?.transition ?? DEFAULT_SLIDE_TRANSITION
  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (animState.trackedSlide?.id !== liveSlide?.id) {
    const prev = animState.trackedSlide
    const next = liveSlide
    const shouldAnimate =
      prev !== null &&
      next !== null &&
      outputMode === 'normal' &&
      isLive &&
      !reducedMotion &&
      liveTransition.effect !== 'none' &&
      liveTransition.durationMs > 0

    setAnimState({
      key: shouldAnimate ? animState.key + 1 : animState.key,
      incomingKey: animState.incomingKey + 1,
      trackedSlide: next,
      outgoingSlide: shouldAnimate ? prev : null,
      sameBackground: hasSameSlideBackground(prev, next)
    })
  }

  useEffect(() => {
    if (!animState.outgoingSlide) return
    const activeKey = animState.key
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
    transitionTimerRef.current = setTimeout(() => {
      setAnimState((cur) => (cur.key === activeKey ? { ...cur, outgoingSlide: null } : cur))
    }, liveTransition.durationMs + 40)
    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current)
        transitionTimerRef.current = null
      }
    }
  }, [animState.key, animState.outgoingSlide, liveTransition.durationMs])

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!confirmStop) return
    const t = setTimeout(() => setConfirmStop(false), 3500)
    return () => clearTimeout(t)
  }, [confirmStop])

  // Pointer drag resizing for Preview / Live monitors
  const handleDividerPointerDown = (e: React.PointerEvent): void => {
    e.preventDefault()
    isResizingRef.current = true
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const handleMove = (ev: PointerEvent): void => {
      if (!isResizingRef.current || !splitContainerRef.current) return
      const rect = splitContainerRef.current.getBoundingClientRect()
      if (rect.width <= 0) return
      const raw = ((ev.clientX - rect.left) / rect.width) * 100
      setSplitPercent(Math.max(28, Math.min(72, Math.round(raw))))
    }

    const handleUp = (): void => {
      isResizingRef.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  const filteredSongs = useMemo(() => {
    const q = songQuery.trim().toLowerCase()
    if (!q) return songs
    return songs.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.artist ?? '').toLowerCase().includes(q) ||
        s.sections.some((sec) => sec.lyrics.toLowerCase().includes(q))
    )
  }, [songs, songQuery])

  const selectedQuickSong = useMemo(
    () =>
      filteredSongs.find((s) => s.id === selectedQuickSongId) ??
      songs.find((s) => s.id === selectedQuickSongId) ??
      null,
    [filteredSongs, songs, selectedQuickSongId]
  )

  const currentTranslation = useMemo(
    () => translations.find((t) => t.id === selectedTranslationId) ?? null,
    [translations, selectedTranslationId]
  )

  const effectivePreviewSlide = stagedPreviewSlide ?? previewSlide

  const handleGoLiveAction = (): void => {
    if (stagedPreviewSlide) {
      if (!isLive) {
        showFeedback('Start Present to send live output')
        return
      }
      onDirectGoLiveSlide(stagedPreviewSlide)
      showFeedback(`Sent "${stagedPreviewLabel ?? 'item'}" to Live`)
      return
    }
    if (!canGoLive) return
    onGoLive()
    showFeedback('Preview sent to Live')
  }

  const handleToggleModeWithFeedback = (mode: OutputMode, label: string): void => {
    const nextState = outputMode === mode ? 'Normal' : label
    onToggleOutputMode(mode)
    showFeedback(`${nextState} mode active`)
  }

  const handleQuickBibleSubmit = async (): Promise<void> => {
    const q = bibleInput.trim()
    if (!q) return
    if (/\d/.test(q)) {
      await lookupReference(q)
    } else {
      await searchKeywords(q)
    }
  }

  const buildBibleVerseSlide = (verse: BibleVerse): Slide | null => {
    if (!currentChapter || !currentTranslation) return null
    const generated = generateBibleSlides({
      translation: currentTranslation,
      chapterData: currentChapter,
      startVerse: verse.number,
      endVerse: verse.number,
      splitMode: 'single',
      formatting: bibleFormatting
    })
    return generated[0] ?? null
  }

  const showFeedback = useCallback((msg: string) => {
    setFeedbackMessage(msg)
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackMessage(null)
    }, 2200)
  }, [])

  useEffect(() => {
    if (quickPanelOpen && quickTab === 'bible' && translations.length === 0) {
      void initializeBible()
    }
  }, [quickPanelOpen, quickTab, translations.length, initializeBible])

  const effectiveOutgoingSlide = animState.outgoingSlide
  const isAnimating = effectiveOutgoingSlide !== null
  const activeAnimKey = animState.key
  const activeIncomingKey = animState.incomingKey
  const incomingAnimStyle = isAnimating ? getIncomingAnimationStyle(liveTransition) : undefined
  const outgoingAnimStyle = isAnimating ? getOutgoingAnimationStyle(liveTransition) : undefined
  const sameBackground = animState.sameBackground
  const monitorScale = liveMonitorScale ?? undefined

  const statusBadgeClass = !isLive
    ? 'bg-zinc-800 text-zinc-400'
    : outputMode === 'black'
      ? 'bg-zinc-100 text-zinc-950'
      : outputMode === 'clear'
        ? 'bg-amber-500 text-zinc-950'
        : outputMode === 'frozen'
          ? 'bg-sky-500/25 text-sky-300'
          : 'bg-emerald-500/20 text-emerald-300'

  const statusLabel = !isLive
    ? 'OUTPUT OFFLINE'
    : outputMode === 'black'
      ? 'BLACK ACTIVE'
      : outputMode === 'clear'
        ? 'CLEAR ACTIVE'
        : outputMode === 'frozen'
          ? 'FROZEN'
          : 'LIVE'

  const showQuickDock = quickPanelOpen && !focusMode

  return (
    <section className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-zinc-950">
      {/* Main Control Room Area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3 lg:p-4">
        {/* Top Operator Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900/80 px-3 py-2">
          <div className="flex items-center gap-2.5">
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${statusBadgeClass}`}
            >
              {statusLabel}
            </span>
            {isLive && (
              <span className="text-xs font-medium text-zinc-300">
                Slide {liveSlideNumber ?? '—'} / {totalSlides}
              </span>
            )}
            {feedbackMessage && (
              <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                {feedbackMessage}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFocusMode((prev) => !prev)
                if (maximizedPanel !== 'none') setMaximizedPanel('none')
              }}
              title="Toggle distraction-free Live Focus Mode"
              className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                focusMode
                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
              }`}
            >
              {focusMode ? 'Exit Focus' : 'Focus Mode'}
            </button>
            {!focusMode && (
              <button
                type="button"
                onClick={() => setQuickPanelOpen((prev) => !prev)}
                title="Toggle Quick Songs & Bible panel"
                className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                  quickPanelOpen
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                }`}
              >
                {quickPanelOpen ? 'Hide Quick Access' : 'Quick Access'}
              </button>
            )}
            <button
              type="button"
              onClick={onSwitchToEditor}
              title="Switch back to Editor Mode without stopping Live Output"
              className="cursor-pointer rounded border border-sky-500/40 bg-sky-600/20 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-600/30"
            >
              Editor Mode
            </button>
          </div>
        </div>

        {/* Dynamic Resizable Preview & Live Monitors */}
        <div
          ref={splitContainerRef}
          className="flex min-h-[220px] flex-1 flex-col gap-3 lg:flex-row lg:gap-0"
        >
          {/* PREVIEW MONITOR */}
          {maximizedPanel !== 'live' && (
            <div
              style={
                maximizedPanel === 'preview' ? { width: '100%' } : { flexBasis: `${splitPercent}%` }
              }
              className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-sky-500/40 bg-zinc-900/50 p-2.5 lg:flex-none"
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-semibold text-sky-400">
                    {stagedPreviewSlide ? 'PREVIEW (Quick)' : 'PREVIEW (Selected)'}
                  </span>
                  {stagedPreviewLabel && (
                    <span className="truncate rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">
                      {stagedPreviewLabel}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {stagedPreviewSlide && (
                    <button
                      type="button"
                      onClick={() => {
                        setStagedPreviewSlide(null)
                        setStagedPreviewLabel(null)
                      }}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMaximizedPanel((p) => (p === 'preview' ? 'none' : 'preview'))}
                    title={maximizedPanel === 'preview' ? 'Restore split view' : 'Maximize Preview'}
                    className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                  >
                    {maximizedPanel === 'preview' ? 'Restore' : 'Expand'}
                  </button>
                  <button
                    type="button"
                    disabled={stagedPreviewSlide ? !isLive : !canGoLive}
                    onClick={handleGoLiveAction}
                    title="Send previewed slide to Live Output (Enter)"
                    className="cursor-pointer rounded bg-sky-600 px-2.5 py-0.5 font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                  >
                    Go Live
                  </button>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 items-center justify-center rounded border border-zinc-800 bg-black p-1">
                <div className="aspect-video max-h-full w-full overflow-hidden rounded-sm">
                  <SlideRenderer slide={effectivePreviewSlide} mode="preview" />
                </div>
              </div>
            </div>
          )}

          {/* Draggable Split Divider */}
          {maximizedPanel === 'none' && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize Preview and Live panels"
              onPointerDown={handleDividerPointerDown}
              onDoubleClick={() => setSplitPercent(50)}
              title="Drag to resize Preview & Live panels (double-click to reset)"
              className="hidden w-3 shrink-0 cursor-col-resize items-center justify-center lg:flex"
            >
              <div className="h-12 w-1 rounded-full bg-zinc-800 transition-colors hover:bg-sky-500" />
            </div>
          )}

          {/* LIVE OUTPUT MONITOR */}
          {maximizedPanel !== 'preview' && (
            <div
              style={
                maximizedPanel === 'live'
                  ? { width: '100%' }
                  : { flexBasis: `${100 - splitPercent}%` }
              }
              className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-emerald-500/40 bg-zinc-900/50 p-2.5 lg:flex-none"
            >
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-emerald-400">LIVE OUTPUT</span>
                  {liveSlide && isLive && (
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                      {getSlideContentTypeLabel(liveSlide)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!isLive}
                    onClick={() => handleToggleModeWithFeedback('black', 'Black')}
                    title="Toggle Black Screen (B)"
                    className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-40 ${
                      isLive && outputMode === 'black'
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    Black
                  </button>
                  <button
                    type="button"
                    disabled={!isLive}
                    onClick={() => handleToggleModeWithFeedback('clear', 'Clear')}
                    title="Toggle Clear Output (C)"
                    className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-40 ${
                      isLive && outputMode === 'clear'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={!isLive}
                    onClick={() => handleToggleModeWithFeedback('frozen', 'Freeze')}
                    title="Toggle Freeze Output (F)"
                    className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-40 ${
                      isLive && outputMode === 'frozen'
                        ? 'bg-sky-500 text-zinc-950'
                        : 'border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    Freeze
                  </button>
                  <button
                    type="button"
                    onClick={() => setMaximizedPanel((p) => (p === 'live' ? 'none' : 'live'))}
                    title={
                      maximizedPanel === 'live' ? 'Restore split view' : 'Maximize Live Output'
                    }
                    className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                  >
                    {maximizedPanel === 'live' ? 'Restore' : 'Expand'}
                  </button>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 items-center justify-center rounded border border-zinc-800 bg-black p-1">
                <div
                  ref={liveMonitorRef}
                  className="relative aspect-video max-h-full w-full overflow-hidden rounded-sm bg-black"
                >
                  {outputMode === 'black' && isLive ? (
                    <div className="flex h-full w-full items-center justify-center bg-black text-xs font-semibold uppercase tracking-widest text-zinc-500">
                      Black Screen
                    </div>
                  ) : outputMode === 'clear' && isLive ? (
                    <div className="flex h-full w-full items-center justify-center bg-black text-xs font-semibold uppercase tracking-widest text-amber-400/80">
                      Clear Output
                    </div>
                  ) : !sameBackground ? (
                    <>
                      {isAnimating && effectiveOutgoingSlide && (
                        <div
                          key={`live-out-${activeAnimKey}`}
                          className="selah-transition-layer"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 1,
                            ...outgoingAnimStyle
                          }}
                        >
                          <SlideRenderer
                            slide={effectiveOutgoingSlide}
                            mode="preview"
                            paused
                            scale={monitorScale}
                          />
                        </div>
                      )}
                      {liveSlide && (
                        <div
                          key={`live-in-${activeIncomingKey}`}
                          className={isAnimating ? 'selah-transition-layer' : undefined}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 2,
                            ...incomingAnimStyle
                          }}
                        >
                          <SlideRenderer
                            slide={liveSlide}
                            mode="preview"
                            paused={outputMode === 'frozen'}
                            scale={monitorScale}
                            timerRuntime={isLive ? liveTimerRuntime : null}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
                        <SlideRenderer
                          key="live-steady-bg"
                          slide={liveSlide}
                          mode="preview"
                          layers="background"
                          paused={outputMode === 'frozen'}
                          scale={monitorScale}
                        />
                      </div>
                      {isAnimating && effectiveOutgoingSlide && (
                        <div
                          key={`live-out-fg-${activeAnimKey}`}
                          className="selah-transition-layer"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 1,
                            ...outgoingAnimStyle
                          }}
                        >
                          <SlideRenderer
                            slide={effectiveOutgoingSlide}
                            mode="preview"
                            layers="foreground"
                            scale={monitorScale}
                          />
                        </div>
                      )}
                      {liveSlide && (
                        <div
                          key={`live-in-fg-${activeIncomingKey}`}
                          className={isAnimating ? 'selah-transition-layer' : undefined}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 2,
                            ...incomingAnimStyle
                          }}
                        >
                          <SlideRenderer
                            slide={liveSlide}
                            mode="preview"
                            layers="foreground"
                            scale={monitorScale}
                            timerRuntime={isLive ? liveTimerRuntime : null}
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live Presentation Controls & Next Slide Preview */}
        <div className="grid shrink-0 grid-cols-1 items-stretch gap-3 rounded-lg border border-zinc-800 bg-zinc-900/75 p-2.5 xl:grid-cols-12">
          <div className="flex flex-wrap items-center gap-2 xl:col-span-6">
            <button
              type="button"
              disabled={!canGoPrevious}
              onClick={() => {
                onPrevious()
                showFeedback('Previous slide')
              }}
              title="Previous Slide (Left Arrow)"
              className="flex-1 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ← Previous
            </button>
            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => {
                onNext()
                showFeedback('Next slide')
              }}
              title="Next Slide (Right Arrow / Space)"
              className="flex-1 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next →
            </button>
            <button
              type="button"
              disabled={stagedPreviewSlide ? !isLive : !canGoLive}
              onClick={handleGoLiveAction}
              title="Go Live with Previewed Slide (Enter)"
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              Go Live
            </button>
            {isLive && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmStop) {
                    setConfirmStop(true)
                    return
                  }
                  setConfirmStop(false)
                  onStopPresentation()
                  showFeedback('Presentation stopped')
                }}
                title="Stop Presentation (click twice to confirm)"
                className={`cursor-pointer rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                  confirmStop
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'border border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                {confirmStop ? 'Confirm Stop' : 'Stop'}
              </button>
            )}
          </div>

          {/* Dedicated Next Slide Preview */}
          <div className="flex items-center gap-2.5 xl:col-span-6">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
              Next
            </span>
            {nextSlide ? (
              <button
                type="button"
                onClick={() => {
                  setStagedPreviewSlide(null)
                  setStagedPreviewLabel(null)
                  onSelectSlide(nextSlide.id)
                  showFeedback(`Previewing Slide ${nextSlideNumber ?? ''}`.trim())
                }}
                title="Click to load upcoming slide into Preview"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md border border-zinc-800 bg-zinc-950/80 p-1.5 text-left transition-colors hover:border-amber-500/50"
              >
                <div className="w-24 shrink-0 overflow-hidden rounded border border-zinc-800">
                  <SlideRenderer slide={nextSlide} mode="thumbnail" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-zinc-200">
                      Slide {nextSlideNumber ?? '—'}
                    </span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                      {getSlideContentTypeLabel(nextSlide)}
                    </span>
                    {nextSlide.transition && nextSlide.transition.effect !== 'none' && (
                      <span className="rounded bg-zinc-800/70 px-1.5 py-0.5 text-[10px] capitalize text-zinc-500">
                        {nextSlide.transition.effect}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-zinc-400">
                    {getSlideSnippet(nextSlide)}
                  </p>
                </div>
              </button>
            ) : (
              <div className="flex flex-1 items-center rounded-md border border-dashed border-zinc-800 px-3 py-2 text-xs text-zinc-500">
                End of presentation
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Dynamic Quick Access Panel */}
      {showQuickDock && (
        <aside className="flex w-72 shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/70 xl:w-80">
          <div className="flex items-center justify-between border-b border-zinc-800 px-2.5 py-2">
            <div className="grid flex-1 grid-cols-3 gap-1 rounded-md bg-zinc-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setQuickTab('songs')}
                className={`cursor-pointer rounded py-1 font-medium transition-colors ${
                  quickTab === 'songs'
                    ? 'bg-sky-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Songs
              </button>
              <button
                type="button"
                onClick={() => setQuickTab('bible')}
                className={`cursor-pointer rounded py-1 font-medium transition-colors ${
                  quickTab === 'bible'
                    ? 'bg-sky-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Bible
              </button>
              <button
                type="button"
                onClick={() => setQuickTab('prompt')}
                className={`cursor-pointer rounded py-1 font-medium transition-colors ${
                  quickTab === 'prompt'
                    ? 'bg-amber-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Prompt
              </button>
            </div>
            <button
              type="button"
              onClick={() => setQuickPanelOpen(false)}
              title="Collapse Quick Access"
              className="ml-2 cursor-pointer rounded px-1.5 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              ×
            </button>
          </div>

          {quickTab === 'prompt' ? (
            <StagePromptPanel />
          ) : quickTab === 'songs' ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="border-b border-zinc-800 p-2.5">
                <input
                  type="text"
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  placeholder="Search songs or lyrics..."
                  className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                />
              </div>

              <div className="flex-1 overflow-y-auto p-2.5">
                {selectedQuickSong ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedQuickSongId(null)}
                        className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                      >
                        ← All Songs
                      </button>
                      <span className="truncate text-xs font-semibold text-zinc-100">
                        {selectedQuickSong.title}
                      </span>
                    </div>

                    {selectedQuickSong.sections.length === 0 ? (
                      <p className="py-4 text-center text-xs text-zinc-500">
                        No lyrics sections found.
                      </p>
                    ) : (
                      selectedQuickSong.sections.map((section) => {
                        const fallbackBg = defaultStyle?.background ?? createDefaultBackground()
                        return (
                          <div
                            key={section.id}
                            className="rounded-md border border-zinc-800 bg-zinc-950/70 p-2"
                          >
                            <div className="mb-1 flex items-center justify-between gap-1">
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-400">
                                {section.label}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const s = buildQuickSongSectionSlide(
                                      selectedQuickSong,
                                      section,
                                      fallbackBg
                                    )
                                    setStagedPreviewSlide(s)
                                    setStagedPreviewLabel(
                                      `${selectedQuickSong.title} · ${section.label}`
                                    )
                                    showFeedback(`Previewing ${section.label}`)
                                  }}
                                  className="cursor-pointer rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25"
                                >
                                  Preview
                                </button>
                                <button
                                  type="button"
                                  disabled={!isLive}
                                  onClick={() => {
                                    const s = buildQuickSongSectionSlide(
                                      selectedQuickSong,
                                      section,
                                      fallbackBg
                                    )
                                    onDirectGoLiveSlide(s)
                                    showFeedback(`Live: ${section.label}`)
                                  }}
                                  className="cursor-pointer rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                                >
                                  Live
                                </button>
                              </div>
                            </div>
                            <p className="whitespace-pre-line text-[11px] leading-relaxed text-zinc-300">
                              {section.lyrics}
                            </p>
                          </div>
                        )
                      })
                    )}
                  </div>
                ) : filteredSongs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">No matching songs.</p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredSongs.map((song) => (
                      <button
                        key={song.id}
                        type="button"
                        onClick={() => setSelectedQuickSongId(song.id)}
                        className="flex w-full cursor-pointer items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/60 px-2.5 py-2 text-left transition-colors hover:border-sky-500/40 hover:bg-zinc-900"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-zinc-100">
                            {song.title}
                          </div>
                          {song.artist && (
                            <div className="truncate text-[10px] text-zinc-500">{song.artist}</div>
                          )}
                        </div>
                        <span className="ml-2 shrink-0 text-[10px] text-zinc-500">
                          {song.sections.length} sec
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleQuickBibleSubmit()
                }}
                className="flex gap-1.5 border-b border-zinc-800 p-2.5"
              >
                <input
                  type="text"
                  value={bibleInput}
                  onChange={(e) => setBibleInput(e.target.value)}
                  placeholder="John 3:16 or keyword..."
                  className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  disabled={bibleLoading || !bibleInput.trim()}
                  className="cursor-pointer rounded bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-40"
                >
                  Go
                </button>
              </form>

              <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
                {bibleError && (
                  <p className="rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-300">
                    {bibleError}
                  </p>
                )}

                {searchHits.length > 0 && !currentChapter && (
                  <div className="space-y-1.5">
                    {searchHits.slice(0, 20).map((hit, idx) => (
                      <button
                        key={`${hit.bookId}-${hit.chapter}-${hit.verse}-${idx}`}
                        type="button"
                        onClick={() => void openSearchHit(hit)}
                        className="w-full cursor-pointer rounded border border-zinc-800 bg-zinc-950/60 p-2 text-left hover:border-sky-500/40"
                      >
                        <div className="text-[11px] font-semibold text-sky-400">
                          {hit.bookName} {hit.chapter}:{hit.verse}
                        </div>
                        <div className="line-clamp-2 text-[11px] text-zinc-300">{hit.text}</div>
                      </button>
                    ))}
                  </div>
                )}

                {currentChapter ? (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-zinc-300">
                      {currentChapter.bookName} {currentChapter.chapter}{' '}
                      <span className="text-zinc-500">
                        ({currentTranslation?.abbreviation ?? ''})
                      </span>
                    </div>
                    {currentChapter.verses.map((verse) => (
                      <div
                        key={verse.number}
                        className="rounded-md border border-zinc-800 bg-zinc-950/70 p-2"
                      >
                        <div className="mb-1 flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold text-sky-400">
                            v{verse.number}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const s = buildBibleVerseSlide(verse)
                                if (!s) return
                                setStagedPreviewSlide(s)
                                setStagedPreviewLabel(
                                  `${currentChapter.bookName} ${currentChapter.chapter}:${verse.number}`
                                )
                                showFeedback(`Previewing v${verse.number}`)
                              }}
                              className="cursor-pointer rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25"
                            >
                              Preview
                            </button>
                            <button
                              type="button"
                              disabled={!isLive}
                              onClick={() => {
                                const s = buildBibleVerseSlide(verse)
                                if (!s) return
                                onDirectGoLiveSlide(s)
                                showFeedback(
                                  `Live: ${currentChapter.bookName} ${currentChapter.chapter}:${verse.number}`
                                )
                              }}
                              className="cursor-pointer rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                            >
                              Live
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] leading-relaxed text-zinc-300">{verse.text}</p>
                      </div>
                    ))}
                  </div>
                ) : searchHits.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    Search a reference (e.g. John 3:16) or keyword without leaving Live Mode.
                  </p>
                ) : null}
              </div>
            </div>
          )}

          <div className="border-t border-zinc-800 px-2.5 py-1.5 text-[10px] text-zinc-500">
            Quick Preview/Live never alters your active presentation deck.
          </div>
        </aside>
      )}
    </section>
  )
}
