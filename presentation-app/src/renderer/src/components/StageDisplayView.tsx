import { useEffect, useState } from 'react'
import type { OutputMode, Slide, StageDisplayState } from '@shared/types'

function extractSlidePreviewText(slide: Slide | null): string {
  if (!slide) return 'No slide'
  if (slide.type === 'blank') return '(Blank Slide)'
  return slide.text.trim() || '(Empty Slide)'
}

function getStatusBadge(
  isLive: boolean,
  outputMode: OutputMode
): { label: string; className: string } {
  if (!isLive) {
    return { label: 'OFFLINE', className: 'bg-zinc-800 text-zinc-400 border-zinc-700' }
  }
  switch (outputMode) {
    case 'black':
      return { label: 'BLACK', className: 'bg-zinc-950 text-zinc-200 border-zinc-600' }
    case 'clear':
      return { label: 'CLEAR', className: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
    case 'frozen':
      return { label: 'FROZEN', className: 'bg-sky-500/20 text-sky-300 border-sky-500/40' }
    case 'normal':
    default:
      return {
        label: 'LIVE',
        className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      }
  }
}

/**
 * Operator / worship-team Stage Display (?mode=stage-display).
 * Shows actual Live content, Next slide, Reference, and Output Mode status
 * in large high-contrast typography without diagnostic clutter.
 */
export function StageDisplayView(): React.JSX.Element {
  const [stageState, setStageState] = useState<StageDisplayState>({
    presentation: {
      isLive: false,
      displayId: null,
      activeSlide: null,
      frozenSlide: null,
      outputMode: 'normal',
      lastOutputMode: 'normal',
      connectionStatus: 'offline',
      disconnectedWarning: null,
      clearBackgroundColor: '#000000',
      revision: 0
    },
    nextSlide: null,
    currentReference: null,
    clearBackgroundColor: '#000000',
    prompt: null
  })

  useEffect(() => {
    let active = true

    window.api.getStageDisplayState().then((initial) => {
      if (active) setStageState(initial)
    })

    const unsubscribe = window.api.onStageDisplayStateChanged((next) => {
      if (active) setStageState(next)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const { presentation, nextSlide, currentReference, prompt } = stageState
  const badge = getStatusBadge(presentation.isLive, presentation.outputMode)
  const currentSlide =
    presentation.outputMode === 'frozen'
      ? (presentation.frozenSlide ?? presentation.activeSlide)
      : presentation.activeSlide

  return (
    <main className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 p-6 text-zinc-100">
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-800 pb-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
            Current Reference
          </div>
          <div className="mt-1 text-xl font-bold text-sky-400">
            {currentReference ?? 'Stage Display'}
          </div>
        </div>

        <div
          className={`rounded-md border px-4 py-1.5 text-sm font-bold tracking-widest ${badge.className}`}
        >
          {badge.label}
        </div>
      </header>

      {prompt && (
        <section
          role="status"
          aria-live="assertive"
          className="mt-4 shrink-0 rounded-xl border-2 border-amber-400 bg-amber-500/20 px-6 py-4 text-center shadow-lg"
        >
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
            Stage Prompt
          </div>
          <p className="mt-1 break-words whitespace-pre-wrap text-2xl font-extrabold leading-tight text-white sm:text-3xl lg:text-4xl">
            {prompt.message}
          </p>
        </section>
      )}

      <div className="mt-6 grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-3">
        {/* CURRENT LIVE SLIDE */}
        <section className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/60 p-6 lg:col-span-2">
          <div className="mb-3 text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Current Slide {presentation.outputMode === 'frozen' ? '(Frozen on Output)' : ''}
          </div>
          <div className="flex flex-1 items-center justify-center overflow-y-auto text-center">
            <p className="whitespace-pre-wrap text-3xl font-semibold leading-snug text-white lg:text-4xl">
              {presentation.isLive ? extractSlidePreviewText(currentSlide) : 'Presentation Offline'}
            </p>
          </div>
        </section>

        {/* NEXT SLIDE */}
        <section className="flex flex-col rounded-lg border border-zinc-800 bg-zinc-900/40 p-6">
          <div className="mb-3 text-xs font-semibold uppercase tracking-widest text-zinc-400">
            Next Slide
          </div>
          <div className="flex flex-1 items-center justify-center overflow-y-auto text-center">
            <p className="whitespace-pre-wrap text-xl leading-relaxed text-zinc-300 lg:text-2xl">
              {extractSlidePreviewText(nextSlide)}
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
