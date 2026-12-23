import { useEffect, useState } from 'react'
import type { OptionalDependenciesSnapshot, OptionalDependencyId } from '@shared/types'

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return 'Unknown'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function OptionalDependenciesPanel(): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<OptionalDependenciesSnapshot | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [validating, setValidating] = useState(false)

  useEffect(() => {
    let active = true
    void window.api.getOptionalDependenciesSnapshot().then((next) => {
      if (active) setSnapshot(next)
    })
    const unsubscribe = window.api.onOptionalDependenciesChanged((next) => {
      if (active) setSnapshot(next)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const handleInstall = async (id: OptionalDependencyId): Promise<void> => {
    setActionError(null)
    const res = await window.api.installOptionalDependency(id)
    setSnapshot(res.snapshot)
    if (!res.ok && !res.canceled && res.error) {
      setActionError(res.error)
    }
  }

  const handleCancel = async (id: OptionalDependencyId): Promise<void> => {
    await window.api.cancelOptionalDependencyDownload(id)
  }

  const handleValidate = async (): Promise<void> => {
    setValidating(true)
    setActionError(null)
    try {
      const next = await window.api.validateOptionalDependencies()
      setSnapshot(next)
    } finally {
      setValidating(false)
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Optional Dependencies (PowerPoint Import)
          </h4>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            Stored separately in your user data folder so app updates stay small and never delete or
            redownload installed converters.
          </p>
        </div>
        <button
          type="button"
          disabled={validating}
          onClick={() => void handleValidate()}
          className="shrink-0 cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
        >
          {validating ? 'Checking...' : 'Validate'}
        </button>
      </div>

      {actionError && (
        <div className="rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
          {actionError}
        </div>
      )}

      <div className="space-y-2.5">
        {(snapshot?.dependencies ?? []).map((dep) => {
          const isBusy = dep.status === 'downloading' || dep.status === 'installing'
          const sourceBadge =
            dep.source === 'managed'
              ? 'User-managed'
              : dep.source === 'bundled'
                ? 'Bundled'
                : dep.source === 'system'
                  ? 'System'
                  : null

          return (
            <div
              key={dep.id}
              className="rounded-md border border-zinc-800 bg-zinc-900/70 p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-zinc-100">{dep.name}</span>
                    {dep.status === 'installed' ? (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
                        Installed
                      </span>
                    ) : dep.status === 'downloading' ? (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                        Downloading {dep.progressPercent}%
                      </span>
                    ) : dep.status === 'installing' ? (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                        Installing...
                      </span>
                    ) : dep.status === 'failed' ? (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                        Failed
                      </span>
                    ) : (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium uppercase text-zinc-400">
                        Not Installed
                      </span>
                    )}
                    {sourceBadge && (
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                        {sourceBadge}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">{dep.description}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-zinc-500">
                    <span>Target: v{dep.targetVersion}</span>
                    {dep.installedVersion && <span>Installed: v{dep.installedVersion}</span>}
                    {dep.downloadSizeBytes && (
                      <span>Download: ~{formatBytes(dep.downloadSizeBytes)}</span>
                    )}
                    {dep.lastValidatedAt && (
                      <span>Validated: {new Date(dep.lastValidatedAt).toLocaleString()}</span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isBusy ? (
                    <button
                      type="button"
                      onClick={() => void handleCancel(dep.id)}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                    >
                      Cancel
                    </button>
                  ) : dep.status === 'installed' ? (
                    dep.updateAvailable ? (
                      <button
                        type="button"
                        onClick={() => void handleInstall(dep.id)}
                        className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                      >
                        Update
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleInstall(dep.id)}
                        className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700"
                      >
                        Reinstall
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleInstall(dep.id)}
                      className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                    >
                      {dep.status === 'failed' ? 'Retry' : 'Install'}
                    </button>
                  )}
                </div>
              </div>

              {isBusy && (
                <div className="mt-2.5 space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full bg-sky-500 transition-all"
                      style={{
                        width: `${dep.status === 'installing' ? 100 : dep.progressPercent}%`
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-zinc-400">
                    <span>
                      {dep.status === 'installing'
                        ? 'Verifying SHA-256 & extracting...'
                        : `${formatBytes(dep.downloadedBytes)} / ${formatBytes(dep.downloadSizeBytes)}`}
                    </span>
                    <span>{dep.progressPercent}%</span>
                  </div>
                </div>
              )}

              {dep.lastError && !isBusy && (
                <p className="mt-2 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200">
                  {dep.lastError}
                </p>
              )}
            </div>
          )
        })}
      </div>

      {snapshot && (
        <p className="text-[10px] text-zinc-500">
          Managed storage: <span className="font-mono text-zinc-400">{snapshot.storageRoot}</span>
        </p>
      )}
    </div>
  )
}
