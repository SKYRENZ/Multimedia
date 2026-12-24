import { useMemo, useState } from 'react'
import type { DebugEventEntry } from '@shared/types'
import { useDebugStore } from '../store/debugStore'
import { useMediaStore } from '../store/mediaStore'
import { formatTransitionDiagnosticsReport } from '../utils/slideTransitionUtils'

interface DebugPanelProps {
  isLive: boolean
  connectedDisplaysCount: number
  slideCount: number
}

function formatTime(ts: number): string {
  return new Date(ts).toISOString().split('T')[1].slice(0, 12)
}

export function DebugPanel({
  isLive,
  connectedDisplaysCount,
  slideCount
}: DebugPanelProps): React.JSX.Element | null {
  const isOpen = useDebugStore((s) => s.isOpen)
  const rendererEvents = useDebugStore((s) => s.events)
  const currentOperation = useDebugStore((s) => s.currentOperation)
  const lastIpc = useDebugStore((s) => s.lastIpc)
  const mainSnapshot = useDebugStore((s) => s.mainSnapshot)
  const setOpen = useDebugStore((s) => s.setOpen)
  const refreshMainSnapshot = useDebugStore((s) => s.refreshMainSnapshot)
  const clearAll = useDebugStore((s) => s.clearAll)
  const triggerTestError = useDebugStore((s) => s.triggerTestError)

  const mediaAssetsCount = useMediaStore((s) => s.assets.length)
  const [copied, setCopied] = useState(false)

  const mergedEvents = useMemo<DebugEventEntry[]>(() => {
    const combined = [...rendererEvents, ...(mainSnapshot?.events ?? [])]
    combined.sort((a, b) => a.timestamp - b.timestamp)
    return combined.slice(-100)
  }, [rendererEvents, mainSnapshot])

  if (!import.meta.env.DEV || !isOpen) {
    return null
  }

  const errors = mergedEvents.filter((e) => e.level === 'error')
  const warnings = mergedEvents.filter((e) => e.level === 'warning')
  const latestError = errors[errors.length - 1] ?? null

  const activeOp =
    mainSnapshot &&
    mainSnapshot.currentOperation.startedAt &&
    (!currentOperation.startedAt ||
      mainSnapshot.currentOperation.startedAt > currentOperation.startedAt)
      ? mainSnapshot.currentOperation
      : currentOperation

  const buildReport = (): string => {
    const lines: string[] = [
      'SELAH DEBUG REPORT',
      '',
      `Generated: ${new Date().toISOString()}`,
      `Application Version: ${mainSnapshot?.appVersion ?? 'Unknown'}`,
      'Environment: Development',
      `Platform: ${mainSnapshot?.platform ?? 'Unknown'}`,
      `Electron Version: ${mainSnapshot?.electronVersion ?? 'Unknown'}`,
      '',
      '=== SYSTEM STATUS ===',
      '',
      `Application: Running (${slideCount} slide(s))`,
      `Presentation: ${isLive ? 'Live' : 'Offline'}`,
      `Connected Displays: ${connectedDisplaysCount}`,
      `Media Assets: ${mediaAssetsCount}`,
      '',
      '=== CURRENT OPERATION ===',
      '',
      `Operation: ${activeOp.operation}`,
      `Status: ${activeOp.status}`,
      `Started: ${activeOp.startedAt ? new Date(activeOp.startedAt).toISOString() : 'None'}`,
      `Failed Stage: ${activeOp.failedStage ?? 'None'}`,
      '',
      '=== ERROR DETAILS ===',
      '',
      `Error Message: ${latestError?.message ?? 'None'}`,
      `Error Type: ${latestError?.errorType ?? 'None'}`,
      `Source File: ${latestError?.source ?? 'None'}`,
      `Function: ${latestError?.functionName ?? 'None'}`,
      `Stack Trace: ${latestError?.stack ?? 'None'}`,
      '',
      '=== IPC DIAGNOSTICS ===',
      '',
      `Channel: ${lastIpc.channel}`,
      `Request Status: ${lastIpc.requestStatus}`,
      `Response Status: ${lastIpc.responseStatus}`,
      `Response Structure: ${lastIpc.responseStructure}`,
      '',
      '=== TRANSITION DIAGNOSTICS ===',
      '',
      formatTransitionDiagnosticsReport(),
      '',
      '=== RECENT EVENTS ===',
      ''
    ]

    for (const ev of mergedEvents.slice(-30)) {
      lines.push(
        `[${formatTime(ev.timestamp)}] [${ev.level.toUpperCase()}] [${ev.source}:${ev.stage}] ${ev.message}`
      )
    }

    lines.push(
      '',
      '=== DIAGNOSTIC SUMMARY ===',
      '',
      `Likely Failure Stage: ${activeOp.failedStage ?? (latestError ? latestError.stage : 'Unknown')}`,
      `Relevant Details: ${latestError?.message ?? activeOp.detail ?? 'No errors recorded'}`,
      '',
      'END OF REPORT'
    )

    return lines.join('\n')
  }

  const handleCopyReport = (): void => {
    const report = buildReport()
    void navigator.clipboard.writeText(report).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    })
  }

  return (
    <section
      aria-label="Developer Debug Panel"
      className="flex h-64 shrink-0 flex-col border-t border-amber-500/30 bg-zinc-900 text-xs text-zinc-200"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950 px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            Dev Diagnostics
          </span>
          <span className="text-zinc-400">
            Errors: <strong className="text-rose-400">{errors.length}</strong> · Warnings:{' '}
            <strong className="text-amber-300">{warnings.length}</strong> · Events:{' '}
            <strong className="text-zinc-200">{mergedEvents.length}</strong>/100
          </span>
        </div>

        <div className="flex items-center gap-2">
          {copied && <span className="font-medium text-emerald-400">Bug report copied!</span>}
          <button
            type="button"
            onClick={handleCopyReport}
            className="cursor-pointer rounded bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Copy Bug Report
          </button>
          <button
            type="button"
            onClick={triggerTestError}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
          >
            Trigger Test Error
          </button>
          <button
            type="button"
            onClick={() => void refreshMainSnapshot()}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void clearAll()}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="cursor-pointer rounded px-2 py-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            ×
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-800 overflow-hidden lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {/* Status & Operation */}
        <div className="space-y-2 overflow-y-auto p-3 text-[11px]">
          <div className="font-semibold uppercase tracking-wider text-zinc-400">
            Operation & IPC
          </div>
          <div className="space-y-1 rounded border border-zinc-800 bg-zinc-950 p-2">
            <div>
              Operation: <span className="text-zinc-100">{activeOp.operation}</span> (
              <span className="text-sky-400">{activeOp.status}</span>)
            </div>
            <div>
              Failed Stage: <span className="text-rose-300">{activeOp.failedStage ?? 'None'}</span>
            </div>
            <div>
              IPC Channel: <span className="font-mono text-zinc-300">{lastIpc.channel}</span>
            </div>
            <div>
              IPC Status: <span className="text-zinc-300">{lastIpc.requestStatus}</span> →{' '}
              <span className="text-zinc-300">{lastIpc.responseStatus}</span>
            </div>
            <div className="truncate">
              Structure:{' '}
              <span className="font-mono text-zinc-400">{lastIpc.responseStructure}</span>
            </div>
          </div>
        </div>

        {/* Recent Events & Errors */}
        <div className="col-span-2 overflow-y-auto p-3 font-mono text-[11px]">
          {mergedEvents.length === 0 ? (
            <div className="text-zinc-500">No diagnostic events recorded yet.</div>
          ) : (
            <div className="space-y-1">
              {[...mergedEvents].reverse().map((ev) => (
                <div
                  key={ev.id}
                  className={`rounded px-2 py-1 ${
                    ev.level === 'error'
                      ? 'bg-rose-500/10 text-rose-300'
                      : ev.level === 'warning'
                        ? 'bg-amber-500/10 text-amber-200'
                        : 'text-zinc-400'
                  }`}
                >
                  <span className="text-zinc-500">[{formatTime(ev.timestamp)}]</span>{' '}
                  <span className="text-sky-400">
                    [{ev.source}:{ev.stage}]
                  </span>{' '}
                  {ev.message}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
