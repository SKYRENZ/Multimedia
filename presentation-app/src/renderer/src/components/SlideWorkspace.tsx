import type { Slide, SlideType } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'

interface SlideWorkspaceProps {
  selectedSlide: Slide | null
  selectedSlideNumber: number | null
  isSelectedSlideLive: boolean
  isSingleMonitor: boolean
  errorMessage: string | null
  onDismissError: () => void
  onNewSlide: (type: SlideType) => void
  onOverflowChange: (isOverflowing: boolean) => void
  onImageErrorChange: (hasError: boolean) => void
}

export function SlideWorkspace({
  selectedSlide,
  selectedSlideNumber,
  isSelectedSlideLive,
  isSingleMonitor,
  errorMessage,
  onDismissError,
  onNewSlide,
  onOverflowChange,
  onImageErrorChange
}: SlideWorkspaceProps): React.JSX.Element {
  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-zinc-950">
      {isSingleMonitor && (
        <div className="flex items-center justify-between border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          <span>
            Single monitor detected. Presenting will open fullscreen on your primary display and
            cover this window. Use <kbd className="rounded bg-zinc-800 px-1.5 py-0.5">Alt+F4</kbd>{' '}
            or <kbd className="rounded bg-zinc-800 px-1.5 py-0.5">Alt+Tab</kbd> to return and stop.
          </span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="cursor-pointer font-medium text-rose-300 hover:text-rose-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 items-center justify-center p-6 lg:p-8">
        {selectedSlide ? (
          <div className="w-full max-w-4xl">
            <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sky-400">
                  Preview: Slide {selectedSlideNumber}
                </span>
                {isSelectedSlideLive && (
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                    Currently Live
                  </span>
                )}
              </div>
              <span className="text-zinc-500">
                16:9 ·{' '}
                {selectedSlide.type === 'bible'
                  ? `${selectedSlide.referenceLabel} (${selectedSlide.translationAbbr})`
                  : selectedSlide.type === 'text'
                    ? 'Text'
                    : 'Blank'}
              </span>
            </div>
            <div className="overflow-hidden rounded-md border border-sky-500/50 shadow-2xl">
              <SlideRenderer
                slide={selectedSlide}
                mode="preview"
                onOverflowChange={onOverflowChange}
                onImageErrorChange={onImageErrorChange}
              />
            </div>
          </div>
        ) : (
          <div className="flex w-full max-w-2xl flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-900/30 p-12 text-center">
            <p className="text-sm font-medium text-zinc-300">No Slide Selected</p>
            <p className="mt-1 text-xs text-zinc-500">
              Create a blank or text slide to preview it here and present it to an output monitor.
            </p>
            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNewSlide('blank')}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
              >
                + Blank Slide
              </button>
              <button
                type="button"
                onClick={() => onNewSlide('text')}
                className="cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/90 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                + Text Slide
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
