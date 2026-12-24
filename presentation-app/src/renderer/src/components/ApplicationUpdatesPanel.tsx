import { useState } from 'react'
import type { UpdatePreferences, UpdateStateSnapshot } from '@shared/types'

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}

function formatStatusLabel(status: UpdateStateSnapshot['status']): string {
  switch (status) {
    case 'checking':
      return 'Checking'
    case 'available':
      return 'Available'
    case 'downloading':
      return 'Downloading'
    case 'downloaded':
      return 'Downloaded'
    case 'ready-to-install':
      return 'Ready to Install'
    case 'installing':
      return 'Installing'
    case 'up-to-date':
      return 'Up to Date'
    case 'failed':
      return 'Failed'
    case 'unsupported-portable':
      return 'Portable Update Available'
    case 'dev-mode':
      return 'Development Mode'
    default:
      return 'Idle'
  }
}

interface ApplicationUpdatesPanelProps {
  updateState: UpdateStateSnapshot
  preferences: UpdatePreferences
  isLive: boolean
  onCheckForUpdates: () => Promise<void>
  onDownloadUpdate: () => Promise<void>
  onInstallUpdate: () => Promise<{ ok: boolean; error?: string }>
  onOpenReleasePage: () => Promise<void>
  onUpdatePreferences: (patch: Partial<UpdatePreferences>) => Promise<void>
}

export function ApplicationUpdatesPanel({
  updateState,
  preferences,
  isLive,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenReleasePage,
  onUpdatePreferences
}: ApplicationUpdatesPanelProps): React.JSX.Element {
  const [actionError, setActionError] = useState<string | null>(null)
  const [showNotes, setShowNotes] = useState(true)

  const handleInstall = async (): Promise<void> => {
    setActionError(null)
    const res = await onInstallUpdate()
    if (!res.ok && res.error) {
      setActionError(res.error)
    }
  }

  const isChecking = updateState.status === 'checking'
  const isDownloading = updateState.status === 'downloading'
  const isReady = updateState.status === 'ready-to-install' || updateState.status === 'downloaded'

  return (
    <div className="space-y-4">
      {/* Version & Status Summary */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-zinc-100">
              SELAH v{updateState.currentVersion}
            </div>
            <div className="text-[11px] text-zinc-400">
              Target: {updateState.runtimeTarget} · Channel: {updateState.updateChannel} · Provider:{' '}
              {updateState.providerLabel} · Differential:{' '}
              {updateState.differentialSupported ? 'Supported (blockmap)' : 'Manual / Full'}
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">
              Install Verification:{' '}
              <span
                className={
                  updateState.installPathVerified ? 'text-emerald-400' : 'text-amber-300'
                }
              >
                {updateState.installPathVerified ? 'Verified' : 'Path Changed'}
              </span>
              {updateState.installPath ? ` · ${updateState.installPath}` : ' · Development mode'}
            </div>
            {updateState.duplicateInstallPaths.length > 0 && (
              <div className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                Additional SELAH installation(s) detected:{' '}
                {updateState.duplicateInstallPaths.join(', ')}. SELAH does not delete other
                installations automatically — please remove unused copies manually after checking
                your shortcuts.
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
              {formatStatusLabel(updateState.status)}
            </span>
            <button
              type="button"
              disabled={isChecking || isDownloading}
              onClick={() => {
                setActionError(null)
                void onCheckForUpdates()
              }}
              className="cursor-pointer rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isChecking ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>
        </div>
        {updateState.lastCheckedAt && (
          <div className="mt-1.5 text-[11px] text-zinc-500">
            Last checked: {new Date(updateState.lastCheckedAt).toLocaleString()}
          </div>
        )}
      </div>

      {/* Error Banner */}
      {(actionError || updateState.error) && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <span>{actionError ?? updateState.error}</span>
          {updateState.status === 'failed' && (
            <button
              type="button"
              onClick={() => {
                setActionError(null)
                if (updateState.availableUpdate) void onDownloadUpdate()
                else void onCheckForUpdates()
              }}
              className="cursor-pointer rounded border border-rose-400/40 px-2 py-0.5 text-[11px] hover:bg-rose-500/20"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Available / Downloading / Ready Update Card */}
      {updateState.availableUpdate && (
        <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-emerald-300">
                {isReady
                  ? `Update Ready to Install (v${updateState.availableUpdate.version})`
                  : `StagePresenter Update Available: v${updateState.availableUpdate.version}`}
              </div>
              <div className="text-[11px] text-zinc-400">
                Current: v{updateState.currentVersion} → New: v{updateState.availableUpdate.version}
                {updateState.availableUpdate.releaseDate
                  ? ` · Released ${new Date(updateState.availableUpdate.releaseDate).toLocaleDateString()}`
                  : ''}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNotes((v) => !v)}
                className="cursor-pointer rounded border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                {showNotes ? 'Hide Notes' : "View What's New"}
              </button>

              {updateState.runtimeTarget === 'portable' ? (
                <button
                  type="button"
                  onClick={() => void onOpenReleasePage()}
                  className="cursor-pointer rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  Download Portable Release
                </button>
              ) : updateState.runtimeTarget === 'mac' ? (
                <button
                  type="button"
                  onClick={() => void onOpenReleasePage()}
                  className="cursor-pointer rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500"
                >
                  Open Release Page
                </button>
              ) : isReady ? (
                <button
                  type="button"
                  disabled={isLive}
                  onClick={() => void handleInstall()}
                  className="cursor-pointer rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Restart &amp; Update
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={() => void onDownloadUpdate()}
                  className="cursor-pointer rounded bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDownloading ? 'Downloading...' : 'Download Update'}
                </button>
              )}
            </div>
          </div>

          {updateState.runtimeTarget === 'portable' && (
            <p className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
              Portable build detected: download the new portable executable from GitHub Releases,
              close StagePresenter, and replace the `.exe` manually. Your `userData` folder will
              remain intact.
            </p>
          )}

          {updateState.runtimeTarget === 'mac' && (
            <p className="rounded border border-sky-500/30 bg-sky-500/10 px-2.5 py-2 text-[11px] text-sky-200">
              macOS manual update: click <strong>Open Release Page</strong>, download the matching{' '}
              <code>.dmg</code> (Apple Silicon arm64 or Intel x64), and drag SELAH into
              Applications. Automatic in-app replacement requires an Apple Developer certificate.
            </p>
          )}

          {isLive && isReady && (
            <p className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
              A presentation is currently Live. Install the update after the service so output is
              not interrupted.
            </p>
          )}

          {isDownloading && updateState.progress && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded bg-zinc-800">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.round(updateState.progress.percent)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>
                  {formatBytes(updateState.progress.transferred)}
                  {updateState.progress.total > 0
                    ? ` / ${formatBytes(updateState.progress.total)}`
                    : ''}
                </span>
                <span>
                  {updateState.progress.percent.toFixed(1)}% ·{' '}
                  {formatBytes(updateState.progress.bytesPerSecond)}/s
                </span>
              </div>
            </div>
          )}

          {showNotes && (
            <div className="rounded border border-zinc-800 bg-zinc-900/70 p-2.5 text-xs whitespace-pre-wrap text-zinc-300">
              {updateState.availableUpdate.releaseNotes ??
                'No release notes were included with this GitHub release.'}
            </div>
          )}
        </div>
      )}

      {/* Preferences */}
      <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Update Preferences
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-200">
          <span>Automatically Check for Updates on startup</span>
          <input
            type="checkbox"
            checked={preferences.autoCheck}
            onChange={(e) => void onUpdatePreferences({ autoCheck: e.target.checked })}
            className="h-3.5 w-3.5 accent-sky-500"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-200">
          <span>Download Updates Automatically</span>
          <input
            type="checkbox"
            checked={preferences.autoDownload}
            onChange={(e) => void onUpdatePreferences({ autoDownload: e.target.checked })}
            className="h-3.5 w-3.5 accent-sky-500"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-200">
          <span>Install Updates on Restart (blocked while Live)</span>
          <input
            type="checkbox"
            checked={preferences.autoInstall}
            onChange={(e) => void onUpdatePreferences({ autoInstall: e.target.checked })}
            className="h-3.5 w-3.5 accent-sky-500"
          />
        </label>
      </div>
    </div>
  )
}
