import type { OutputMode, Slide } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'

interface LiveOperatorViewProps {
  liveSlide: Slide | null
  previewSlide: Slide | null
  nextSlide: Slide | null
  isLive: boolean
  outputMode: OutputMode
  canGoPrevious: boolean
  canGoNext: boolean
  canGoLive: boolean
  onPrevious: () => void
  onNext: () => void
  onGoLive: () => void
  onToggleOutputMode: (mode: OutputMode) => void
  onOpenSongs: () => void
  onOpenBible: () => void
  onSwitchToEditor: () => void
}

export function LiveOperatorView({
  liveSlide,
  previewSlide,
  nextSlide,
  isLive,
  outputMode,
  canGoPrevious,
  canGoNext,
  canGoLive,
  onPrevious,
  onNext,
  onGoLive,
  onToggleOutputMode,
  onOpenSongs,
  onOpenBible,
  onSwitchToEditor
}: LiveOperatorViewProps): React.JSX.Element {
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto bg-zinc-950 p-5">
      {/* Status & Quick Operator Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/80 px-4 py-3">
        <div className="flex items-center gap-3">
          <span
            className={`rounded px-2.5 py-1 text-xs font-semibold uppercase tracking-wider ${
              !isLive
                ? 'bg-zinc-800 text-zinc-400'
                : outputMode === 'black'
                  ? 'bg-zinc-100 text-zinc-950'
                  : outputMode === 'clear'
                    ? 'bg-amber-500 text-zinc-950'
                    : outputMode === 'frozen'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {!isLive
              ? 'OUTPUT OFFLINE'
              : outputMode === 'black'
                ? 'BLACK ACTIVE'
                : outputMode === 'clear'
                  ? 'CLEAR ACTIVE'
                  : outputMode === 'frozen'
                    ? 'FROZEN'
                    : 'LIVE'}
          </span>
          <span className="text-xs text-zinc-400">
            Live Operator Mode — editing tools hidden for distraction-free service control.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSongs}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Quick Songs
          </button>
          <button
            type="button"
            onClick={onOpenBible}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Quick Bible
          </button>
          <button
            type="button"
            onClick={onSwitchToEditor}
            className="cursor-pointer rounded border border-sky-500/40 bg-sky-600/20 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-600/30"
          >
            Open Editor Mode
          </button>
        </div>
      </div>

      {/* Main Preview & Live Monitors */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-lg border border-sky-500/40 bg-zinc-900/50 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-sky-400">PREVIEW (Selected)</span>
            <button
              type="button"
              disabled={!canGoLive}
              onClick={onGoLive}
              className="cursor-pointer rounded bg-sky-600 px-3 py-1 font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              Go Live
            </button>
          </div>
          <div className="overflow-hidden rounded border border-zinc-800 bg-black">
            <SlideRenderer slide={previewSlide} mode="preview" />
          </div>
        </div>

        <div className="flex flex-col rounded-lg border border-emerald-500/40 bg-zinc-900/50 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-400">LIVE OUTPUT</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!isLive}
                onClick={() => onToggleOutputMode('black')}
                className={`cursor-pointer rounded px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
                  isLive && outputMode === 'black'
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'border border-zinc-700 bg-zinc-800 text-zinc-200'
                }`}
              >
                Black
              </button>
              <button
                type="button"
                disabled={!isLive}
                onClick={() => onToggleOutputMode('clear')}
                className={`cursor-pointer rounded px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
                  isLive && outputMode === 'clear'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'border border-zinc-700 bg-zinc-800 text-zinc-200'
                }`}
              >
                Clear
              </button>
              <button
                type="button"
                disabled={!isLive}
                onClick={() => onToggleOutputMode('frozen')}
                className={`cursor-pointer rounded px-2.5 py-1 text-xs font-semibold disabled:opacity-40 ${
                  isLive && outputMode === 'frozen'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'border border-zinc-700 bg-zinc-800 text-zinc-200'
                }`}
              >
                Freeze
              </button>
            </div>
          </div>
          <div className="overflow-hidden rounded border border-zinc-800 bg-black">
            <SlideRenderer slide={liveSlide} mode="preview" />
          </div>
        </div>
      </div>

      {/* Navigation & Next Slide */}
      <div className="grid grid-cols-1 items-center gap-4 rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 md:grid-cols-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canGoPrevious}
            onClick={onPrevious}
            className="flex-1 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← Previous Slide
          </button>
          <button
            type="button"
            disabled={!canGoNext}
            onClick={onNext}
            className="flex-1 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next Slide →
          </button>
        </div>

        <div className="md:col-span-2 flex items-center gap-3">
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Next Slide:
          </span>
          {nextSlide ? (
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded border border-zinc-800 bg-zinc-950/80 p-2">
              <div className="w-28 shrink-0 overflow-hidden rounded border border-zinc-800">
                <SlideRenderer slide={nextSlide} mode="thumbnail" />
              </div>
              <div className="min-w-0 truncate text-xs text-zinc-300">
                {nextSlide.type === 'bible'
                  ? `${nextSlide.referenceLabel} (${nextSlide.translationAbbr})`
                  : nextSlide.type === 'text'
                    ? nextSlide.text || 'Text Slide'
                    : 'Blank Slide'}
              </div>
            </div>
          ) : (
            <span className="text-xs text-zinc-500">End of presentation</span>
          )}
        </div>
      </div>
    </section>
  )
}
