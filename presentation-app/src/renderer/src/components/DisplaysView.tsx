import { useMemo, useState } from 'react'
import type {
  DisplayCustomConfig,
  DisplayInfo,
  DisplayOutputRole,
  OutputConnectionStatus,
  OutputMode,
  Slide
} from '@shared/types'
import { SlideRenderer } from './SlideRenderer'

const ROLE_OPTIONS: { value: DisplayOutputRole; label: string }[] = [
  { value: 'audience', label: 'Audience Output' },
  { value: 'stage', label: 'Stage Display' },
  { value: 'operator', label: 'Operator Screen' },
  { value: 'unassigned', label: 'Unassigned' }
]

const QUICK_LABEL_PRESETS = [
  'Congregation',
  'Projector',
  'LED Wall',
  'Singers',
  'Worship Team',
  'Pastor',
  'Confidence Monitor',
  'Operator'
]

interface DisplaysViewProps {
  displays: DisplayInfo[]
  displayConfigs: Record<string, DisplayCustomConfig>
  selectedDisplayId: number | null
  isLive: boolean
  liveSlide: Slide | null
  nextSlide: Slide | null
  outputMode: OutputMode
  connectionStatus: OutputConnectionStatus
  clearBackgroundColor: string
  onSelectOutputDisplay: (displayId: number) => void
  onUpdateDisplayConfig: (
    key: string,
    display: DisplayInfo | null,
    patch: Partial<Pick<DisplayCustomConfig, 'customLabel' | 'role' | 'enabled'>>
  ) => void
  onRescanDisplays: () => Promise<void>
  onOpenStageDisplay: () => void
  onStartLiveOnDisplay: (displayId: number) => void
  onStopLive: () => void
}

export function DisplaysView({
  displays,
  displayConfigs,
  selectedDisplayId,
  isLive,
  liveSlide,
  nextSlide,
  outputMode,
  connectionStatus,
  clearBackgroundColor,
  onSelectOutputDisplay,
  onUpdateDisplayConfig,
  onRescanDisplays,
  onOpenStageDisplay,
  onStartLiveOnDisplay,
  onStopLive
}: DisplaysViewProps): React.JSX.Element {
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [draftLabel, setDraftLabel] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)

  const connectedKeys = useMemo(() => new Set(displays.map((d) => d.key)), [displays])

  const disconnectedConfigs = useMemo(() => {
    return Object.values(displayConfigs)
      .filter((cfg) => !connectedKeys.has(cfg.key))
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
  }, [displayConfigs, connectedKeys])

  const handleRescan = async (): Promise<void> => {
    setIsRefreshing(true)
    try {
      await onRescanDisplays()
    } finally {
      setIsRefreshing(false)
    }
  }

  const startEditing = (key: string, currentLabel: string): void => {
    setEditingKey(key)
    setDraftLabel(currentLabel)
  }

  const commitLabel = (key: string, display: DisplayInfo | null): void => {
    const trimmed = draftLabel.trim()
    onUpdateDisplayConfig(key, display, { customLabel: trimmed })
    setEditingKey(null)
  }

  const getEffectiveRole = (display: DisplayInfo): DisplayOutputRole => {
    const saved = displayConfigs[display.key]?.role
    if (saved) return saved
    if (display.id === selectedDisplayId) return 'audience'
    if (display.isPrimary) return 'operator'
    return 'unassigned'
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-zinc-950 p-5 text-zinc-100">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-zinc-100">Display Management</h1>
          <p className="text-xs text-zinc-400">
            Monitor connected displays, assign custom labels and output roles, and inspect live
            rendered content.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300">
            Connected: <strong className="text-zinc-100">{displays.length}</strong>
          </span>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRescan()}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
          >
            {isRefreshing ? 'Scanning...' : '↻ Rescan Displays'}
          </button>
        </div>
      </div>

      {/* Connected Displays Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {displays.map((display) => {
          const cfg = displayConfigs[display.key]
          const customLabel = cfg?.customLabel?.trim() || ''
          const displayName = customLabel || display.label
          const enabled = cfg?.enabled ?? true
          const role = getEffectiveRole(display)
          const isAssignedOutput = display.id === selectedDisplayId
          const isLiveHere = isLive && isAssignedOutput && connectionStatus !== 'disconnected'
          const isEditing = editingKey === display.key

          return (
            <article
              key={display.key}
              className={`flex flex-col overflow-hidden rounded-xl border bg-zinc-900/70 transition-colors ${
                isLiveHere
                  ? 'border-emerald-500/60 shadow-lg shadow-emerald-950/20'
                  : isAssignedOutput
                    ? 'border-sky-500/50'
                    : 'border-zinc-800'
              }`}
            >
              {/* Actual Live Content Preview */}
              <div className="relative border-b border-zinc-800 bg-black p-2">
                <div className="aspect-video w-full overflow-hidden rounded-md border border-zinc-800/80 bg-zinc-950">
                  {!enabled ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-zinc-500">
                      <span className="text-xs font-semibold uppercase tracking-wider">
                        Output Disabled
                      </span>
                      <span className="text-[11px]">Enable this display to assign output</span>
                    </div>
                  ) : isLiveHere ? (
                    outputMode === 'black' ? (
                      <div className="flex h-full w-full items-center justify-center bg-black text-xs font-semibold uppercase tracking-widest text-zinc-400">
                        Black Screen Active
                      </div>
                    ) : outputMode === 'clear' ? (
                      <div
                        className="flex h-full w-full items-center justify-center text-xs font-semibold uppercase tracking-widest text-zinc-300"
                        style={{ backgroundColor: clearBackgroundColor || '#000000' }}
                      >
                        Clear Output Active
                      </div>
                    ) : (
                      <SlideRenderer slide={liveSlide} mode="preview" />
                    )
                  ) : role === 'stage' ? (
                    <div className="flex h-full w-full flex-col gap-1 bg-zinc-950 p-2">
                      <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-amber-300">
                        <span>Stage Display Preview</span>
                        <span>{isLive ? 'Synced' : 'Standby'}</span>
                      </div>
                      <div className="grid min-h-0 flex-1 grid-cols-3 gap-1.5">
                        <div className="col-span-2 overflow-hidden rounded border border-zinc-800 bg-black">
                          <SlideRenderer slide={liveSlide} mode="thumbnail" />
                        </div>
                        <div className="overflow-hidden rounded border border-dashed border-zinc-800 bg-black opacity-80">
                          <SlideRenderer slide={nextSlide} mode="thumbnail" />
                        </div>
                      </div>
                    </div>
                  ) : role === 'operator' ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-zinc-950 text-center">
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                        Operator Display
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Hosts main SELAH operator controls
                      </span>
                    </div>
                  ) : isAssignedOutput ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-zinc-950 text-center">
                      <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                        Assigned Output (Standby)
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        Start Present to send live output here
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-zinc-950 text-zinc-500">
                      <span className="text-xs font-medium">No Output Assigned</span>
                      <span className="text-[10px]">Ready for presentation or stage output</span>
                    </div>
                  )}
                </div>

                {/* Status overlay pills */}
                <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-emerald-950/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 ring-1 ring-emerald-500/40">
                    Connected
                  </span>
                  {display.isPrimary && (
                    <span className="rounded bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-200 ring-1 ring-zinc-600">
                      Primary
                    </span>
                  )}
                  {isLiveHere && (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                      Live
                    </span>
                  )}
                  {!isLiveHere && isAssignedOutput && (
                    <span className="rounded bg-sky-600/90 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                      Selected
                    </span>
                  )}
                  {!isAssignedOutput && role === 'unassigned' && (
                    <span className="rounded bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
                      Not Assigned
                    </span>
                  )}
                </div>
              </div>

              {/* Metadata & Custom Label */}
              <div className="flex flex-1 flex-col gap-3 p-3.5">
                <div className="space-y-1">
                  {isEditing ? (
                    <div className="space-y-1.5">
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={draftLabel}
                          autoFocus
                          onChange={(e) => setDraftLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitLabel(display.key, display)
                            if (e.key === 'Escape') setEditingKey(null)
                          }}
                          placeholder={display.label}
                          className="min-w-0 flex-1 rounded border border-sky-500 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitLabel(display.key, display)}
                          className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKey(null)}
                          className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {QUICK_LABEL_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDraftLabel(preset)}
                            className="cursor-pointer rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-700"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-zinc-100">
                          {displayName}
                        </h2>
                        {customLabel && (
                          <p className="truncate text-[11px] text-zinc-500">OS: {display.label}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => startEditing(display.key, customLabel)}
                        className="shrink-0 cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                      >
                        Rename
                      </button>
                    </div>
                  )}
                </div>

                {/* Specs Grid */}
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-[11px]">
                  <div>
                    <span className="text-zinc-500">Resolution: </span>
                    <span className="font-medium text-zinc-200">
                      {display.bounds.width}×{display.bounds.height}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Scale: </span>
                    <span className="font-medium text-zinc-200">
                      {Math.round(display.scaleFactor * 100)}%
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Refresh: </span>
                    <span className="font-medium text-zinc-200">
                      {display.displayFrequency ? `${display.displayFrequency} Hz` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Type: </span>
                    <span className="font-medium text-zinc-200">
                      {display.isPrimary ? 'Primary' : 'Extended'}
                    </span>
                  </div>
                </div>

                {/* Role & Enable Controls */}
                <div className="flex items-center gap-2">
                  <select
                    value={role}
                    onChange={(e) => {
                      const nextRole = e.target.value as DisplayOutputRole
                      onUpdateDisplayConfig(display.key, display, { role: nextRole })
                    }}
                    className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        onUpdateDisplayConfig(display.key, display, { enabled: e.target.checked })
                      }
                      className="accent-sky-500"
                    />
                    Enabled
                  </label>
                </div>

                {/* Actions */}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  {role === 'stage' ? (
                    <button
                      type="button"
                      disabled={!enabled}
                      onClick={onOpenStageDisplay}
                      className="flex-1 cursor-pointer rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-40"
                    >
                      Open Stage Display
                    </button>
                  ) : isLiveHere ? (
                    <button
                      type="button"
                      onClick={onStopLive}
                      className="flex-1 cursor-pointer rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Stop Live Output
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!enabled || isAssignedOutput}
                        onClick={() => onSelectOutputDisplay(display.id)}
                        className="flex-1 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {isAssignedOutput ? 'Selected Output' : 'Assign Output'}
                      </button>
                      <button
                        type="button"
                        disabled={!enabled}
                        onClick={() => onStartLiveOnDisplay(display.id)}
                        className="cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        Go Live Here
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {/* Saved / Disconnected Displays */}
      {disconnectedConfigs.length > 0 && (
        <div className="mt-6 space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Previously Connected Displays ({disconnectedConfigs.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {disconnectedConfigs.map((cfg) => (
              <div
                key={cfg.key}
                className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-semibold text-zinc-200">
                      {cfg.customLabel || cfg.lastLabel || 'Saved Display'}
                    </span>
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                      Disconnected
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                    {cfg.lastResolution ?? 'Unknown resolution'} · Role: {cfg.role}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
