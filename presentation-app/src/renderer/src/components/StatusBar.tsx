import type { DisplayInfo, OutputConnectionStatus, OutputMode, SlideViewMode } from '@shared/types'
import { useDebugStore } from '../store/debugStore'

interface StatusBarProps {
  displays: DisplayInfo[]
  selectedDisplay: DisplayInfo | null
  isLive: boolean
  outputMode: OutputMode
  connectionStatus: OutputConnectionStatus
  liveSlideNumber: number | null
  totalSlides: number
  presentationResolution?: string
  showViewSwitcher?: boolean
  slideViewMode?: SlideViewMode
  onChangeSlideViewMode?: (mode: SlideViewMode) => void
}

function formatOutputMode(mode: OutputMode): string {
  switch (mode) {
    case 'black':
      return 'BLACK'
    case 'clear':
      return 'CLEAR'
    case 'frozen':
      return 'FROZEN'
    case 'normal':
    default:
      return 'Normal'
  }
}

export function StatusBar({
  displays,
  selectedDisplay,
  isLive,
  outputMode,
  connectionStatus,
  liveSlideNumber,
  totalSlides,
  presentationResolution = '1920×1080',
  showViewSwitcher = false,
  slideViewMode = 'editor',
  onChangeSlideViewMode
}: StatusBarProps): React.JSX.Element {
  const debugOpen = useDebugStore((s) => s.isOpen)
  const setDebugOpen = useDebugStore((s) => s.setOpen)
  const debugErrorCount = useDebugStore((s) => s.events.filter((e) => e.level === 'error').length)

  return (
    <footer className="flex h-8 shrink-0 items-center justify-between border-t border-zinc-800 bg-zinc-900 px-4 text-xs text-zinc-400">
      <div className="flex items-center gap-3">
        <span>
          Displays: <strong className="font-medium text-zinc-200">{displays.length}</strong>
        </span>

        <span className="hidden text-zinc-700 sm:inline">|</span>

        <span className="hidden sm:inline">
          Canvas: <strong className="font-medium text-zinc-300">{presentationResolution}</strong>
        </span>

        <span className="text-zinc-700">|</span>

        <span>
          Output:{' '}
          {selectedDisplay ? (
            <strong className="font-medium text-zinc-200">
              {selectedDisplay.label} ({selectedDisplay.bounds.width}×
              {selectedDisplay.bounds.height})
            </strong>
          ) : (
            <span className="text-zinc-500">None</span>
          )}
          {connectionStatus === 'disconnected' ? (
            <span className="ml-1.5 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
              DISCONNECTED
            </span>
          ) : connectionStatus === 'connected' ? (
            <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              CONNECTED
            </span>
          ) : null}
        </span>
      </div>

      <div className="flex items-center gap-3">
        {isLive && (
          <>
            <span>
              Mode:{' '}
              <strong
                className={`font-semibold ${
                  outputMode === 'black'
                    ? 'text-zinc-100'
                    : outputMode === 'clear'
                      ? 'text-amber-300'
                      : outputMode === 'frozen'
                        ? 'text-sky-400'
                        : 'text-emerald-400'
                }`}
              >
                {formatOutputMode(outputMode)}
              </strong>
            </span>
            <span className="text-zinc-700">|</span>
          </>
        )}

        <span className="font-medium text-zinc-200">
          Slide: {isLive && liveSlideNumber !== null ? liveSlideNumber : '—'} / {totalSlides}
        </span>
        <span className="text-zinc-700">|</span>

        {showViewSwitcher && onChangeSlideViewMode && (
          <>
            <div
              role="group"
              aria-label="Slide view mode"
              className="flex items-center rounded border border-zinc-700 bg-zinc-950 p-0.5"
            >
              {(
                [
                  ['editor', 'Editor', 'Standard Editor View'],
                  ['sorter', 'Sorter', 'Slide Sorter Grid View'],
                  ['list', 'List', 'Compact List View']
                ] as [SlideViewMode, string, string][]
              ).map(([mode, label, title]) => (
                <button
                  key={mode}
                  type="button"
                  title={title}
                  onClick={() => onChangeSlideViewMode(mode)}
                  className={`cursor-pointer rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    slideViewMode === mode
                      ? 'bg-sky-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-zinc-700">|</span>
          </>
        )}

        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${isLive ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
          <span
            className={`font-semibold uppercase tracking-wider ${
              isLive ? 'text-emerald-400' : 'text-zinc-500'
            }`}
          >
            {isLive ? 'LIVE' : 'Offline'}
          </span>
        </div>

        {import.meta.env.DEV && (
          <>
            <span className="text-zinc-700">|</span>
            <button
              type="button"
              onClick={() => setDebugOpen(!debugOpen)}
              className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                debugOpen
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              Debug{debugErrorCount > 0 ? ` (${debugErrorCount})` : ''}
            </button>
          </>
        )}
      </div>
    </footer>
  )
}
