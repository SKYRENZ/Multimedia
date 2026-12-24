import { useEffect, useMemo, useState } from 'react'
import type { BibleDownloadProgress, BibleStorageInfo, BibleTranslationMeta } from '@shared/types'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

interface BibleLibraryModalProps {
  isOpen: boolean
  translations: BibleTranslationMeta[]
  selectedTranslationId: string | null
  onSelectTranslation: (translationId: string) => void
  onLibraryChanged?: () => void
  onClose: () => void
}

function TranslationCard({
  translation,
  isSelected,
  removable,
  sizeBytes,
  canDownloadOffline,
  isAlreadyDownloadedOffline,
  downloadProgress,
  onSelect,
  onRemove,
  onDownload,
  onCancelDownload
}: {
  translation: BibleTranslationMeta
  isSelected: boolean
  removable?: boolean
  sizeBytes?: number
  canDownloadOffline?: boolean
  isAlreadyDownloadedOffline?: boolean
  downloadProgress?: BibleDownloadProgress | null
  onSelect: () => void
  onRemove?: () => void
  onDownload?: () => void
  onCancelDownload?: () => void
}): React.JSX.Element {
  const isDownloading =
    downloadProgress?.status === 'downloading' ||
    downloadProgress?.status === 'verifying' ||
    downloadProgress?.status === 'installing'
  return (
    <div
      className={`rounded-lg border p-3.5 transition-colors ${
        isSelected
          ? 'border-sky-500/60 bg-sky-500/10'
          : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-zinc-100">{translation.name}</span>
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200">
              {translation.abbreviation}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                translation.offlineAvailable !== false
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-sky-500/15 text-sky-300'
              }`}
            >
              {translation.offlineAvailable !== false ? 'Offline Ready' : 'Online'}
            </span>
            {isSelected && (
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-300">
                Active
              </span>
            )}
          </div>

          <p className="text-xs text-zinc-400">
            Language: <span className="text-zinc-200">{translation.language}</span>
            {translation.edition ? ` · ${translation.edition}` : ''}
            {translation.installedVersion ? ` · v${translation.installedVersion}` : ''}
          </p>

          {translation.description && (
            <p className="text-xs text-zinc-300">{translation.description}</p>
          )}

          <div className="space-y-0.5 pt-1 text-[11px] text-zinc-500">
            {translation.source && <div>Source: {translation.source}</div>}
            <div>License: {translation.license || 'Unspecified'}</div>
            {translation.attribution && <div>Attribution: {translation.attribution}</div>}
            {typeof sizeBytes === 'number' && sizeBytes > 0 && (
              <div>Storage: {formatBytes(sizeBytes)}</div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {removable && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="cursor-pointer rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              Remove
            </button>
          )}
          {canDownloadOffline &&
            !isAlreadyDownloadedOffline &&
            (isDownloading ? (
              <button
                type="button"
                onClick={onCancelDownload}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={onDownload}
                className="cursor-pointer rounded-md border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30"
              >
                Download
              </button>
            ))}
          <button
            type="button"
            disabled={isSelected}
            onClick={onSelect}
            className="shrink-0 cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-default disabled:bg-zinc-800 disabled:text-zinc-400"
          >
            {isSelected ? 'Selected' : 'Use'}
          </button>
        </div>
      </div>

      {isDownloading && downloadProgress && (
        <div className="mt-2.5 space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${downloadProgress.percent ?? 0}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-zinc-400">
            <span>
              {downloadProgress.status === 'verifying'
                ? 'Verifying & saving offline package...'
                : downloadProgress.totalBytes > 0
                  ? `Chapter ${downloadProgress.downloadedBytes} / ${downloadProgress.totalBytes}`
                  : 'Preparing download...'}
            </span>
            <span>{downloadProgress.percent !== null ? `${downloadProgress.percent}%` : ''}</span>
          </div>
        </div>
      )}
    </div>
  )
}

export function BibleLibraryModal({
  isOpen,
  translations,
  selectedTranslationId,
  onSelectTranslation,
  onLibraryChanged,
  onClose
}: BibleLibraryModalProps): React.JSX.Element | null {
  const [onlineFilter, setOnlineFilter] = useState('')
  const [storage, setStorage] = useState<BibleStorageInfo | null>(null)
  const [packageMessage, setPackageMessage] = useState<string | null>(null)
  const [packageError, setPackageError] = useState<string | null>(null)
  const [isWorking, setIsWorking] = useState(false)
  const [downloadProgressMap, setDownloadProgressMap] = useState<
    Record<string, BibleDownloadProgress>
  >({})

  useEffect(() => {
    if (!isOpen) return
    let active = true
    void window.api.getBibleStorageInfo().then((info) => {
      if (active) setStorage(info)
    })
    const unsubscribe = window.api.onBibleDownloadProgress((progress) => {
      if (!active) return
      setDownloadProgressMap((prev) => ({ ...prev, [progress.translationId]: progress }))
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [isOpen])

  const handleDownloadOnline = async (translationId: string, name: string): Promise<void> => {
    setPackageError(null)
    setPackageMessage(null)
    const res = await window.api.downloadBibleTranslation(translationId)
    if (res.storage) setStorage(res.storage)
    if (res.canceled) {
      setPackageMessage(`Download canceled for "${name}".`)
      return
    }
    if (!res.ok) {
      setPackageError(res.error ?? `Failed to download "${name}".`)
    } else {
      setPackageMessage(`Downloaded "${name}" for offline use.`)
      onLibraryChanged?.()
    }
  }

  const handleImportPackage = async (): Promise<void> => {
    setIsWorking(true)
    setPackageError(null)
    setPackageMessage(null)
    try {
      const res = await window.api.importBiblePackage()
      if (res.storage) setStorage(res.storage)
      if (res.canceled) return
      if (!res.ok) {
        setPackageError(res.error ?? 'Failed to import Bible package.')
      } else {
        setPackageMessage(`Installed offline package "${res.translationId}".`)
        onLibraryChanged?.()
      }
    } finally {
      setIsWorking(false)
    }
  }

  const handleRemovePackage = async (translationId: string, name: string): Promise<void> => {
    if (!window.confirm(`Remove offline Bible package "${name}"?`)) return
    setIsWorking(true)
    setPackageError(null)
    setPackageMessage(null)
    try {
      const res = await window.api.removeBiblePackage(translationId)
      if (res.storage) setStorage(res.storage)
      if (!res.ok) {
        setPackageError(res.error ?? 'Failed to remove Bible package.')
      } else {
        setPackageMessage(`Removed offline package "${name}".`)
        onLibraryChanged?.()
      }
    } finally {
      setIsWorking(false)
    }
  }

  const installed = useMemo(
    () => translations.filter((t) => t.offlineAvailable !== false),
    [translations]
  )
  const onlineAll = useMemo(
    () => translations.filter((t) => t.offlineAvailable === false && t.onlineAvailable),
    [translations]
  )
  const onlineFiltered = useMemo(() => {
    const q = onlineFilter.trim().toLowerCase()
    const list = q
      ? onlineAll.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.abbreviation.toLowerCase().includes(q) ||
            t.language.toLowerCase().includes(q)
        )
      : onlineAll
    return list.slice(0, 60)
  }, [onlineAll, onlineFilter])
  const downloadable = useMemo(
    () =>
      translations.filter(
        (t) =>
          t.offlineAvailable === false &&
          !t.onlineAvailable &&
          t.availabilityStatus === 'downloadable'
      ),
    [translations]
  )

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bible Translation Library"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Bible Translation Library</h2>
            <p className="text-xs text-zinc-400">
              Manage installed offline translations and inspect licensing metadata.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Bible Translation Library"
            className="cursor-pointer rounded px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            ×
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Storage & Offline Package Import */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-xs">
            <div className="space-y-0.5">
              <div className="font-medium text-zinc-200">
                User Offline Packages:{' '}
                {storage ? formatBytes(storage.totalInstalledBytes) : 'Checking...'}
              </div>
              {storage && storage.availableDiskBytes !== null && (
                <div className="text-[11px] text-zinc-500">
                  Disk free: {formatBytes(storage.availableDiskBytes)}
                  {storage.tempDownloadsBytes > 0
                    ? ` · Temp: ${formatBytes(storage.tempDownloadsBytes)}`
                    : ''}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={isWorking}
              onClick={() => void handleImportPackage()}
              className="cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {isWorking ? 'Working...' : 'Import Package (.json)'}
            </button>
          </div>

          {packageError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {packageError}
            </div>
          )}
          {packageMessage && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              {packageMessage}
            </div>
          )}

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              A. Installed Translations ({installed.length})
            </h3>
            {installed.length === 0 ? (
              <p className="rounded-lg border border-dashed border-zinc-800 p-4 text-xs text-zinc-500">
                No offline Bible translations are currently installed.
              </p>
            ) : (
              <div className="space-y-2">
                {installed.map((t) => {
                  const pkg = storage?.installedPackages.find((p) => p.translationId === t.id)
                  return (
                    <TranslationCard
                      key={t.id}
                      translation={t}
                      isSelected={t.id === selectedTranslationId}
                      removable={Boolean(pkg?.removable)}
                      sizeBytes={pkg?.sizeBytes}
                      onSelect={() => {
                        onSelectTranslation(t.id)
                        onClose()
                      }}
                      onRemove={() => void handleRemovePackage(t.id, t.name)}
                    />
                  )
                })}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                B. Available Online Translations ({onlineAll.length})
              </h3>
              {onlineAll.length > 0 && (
                <input
                  type="search"
                  value={onlineFilter}
                  onChange={(e) => setOnlineFilter(e.target.value)}
                  placeholder="Filter by name, code, or language..."
                  className="w-60 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
                />
              )}
            </div>
            {onlineAll.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-3.5 text-xs text-zinc-400">
                No online translations loaded. Check your internet connection and reopen the Bible
                tab to retry fetching from HelloAO Free Use Bible API.
              </div>
            ) : onlineFiltered.length === 0 ? (
              <p className="rounded-lg border border-dashed border-zinc-800 p-3 text-xs text-zinc-500">
                No online translations match &ldquo;{onlineFilter}&rdquo;.
              </p>
            ) : (
              <div className="space-y-2">
                {onlineFiltered.map((t) => {
                  const localOfflineId = `offline-${t.id.replace(/^helloao:/, '')}`
                  const alreadyDownloaded = installed.some((i) => i.id === localOfflineId)
                  return (
                    <TranslationCard
                      key={t.id}
                      translation={t}
                      isSelected={t.id === selectedTranslationId}
                      canDownloadOffline={t.id.startsWith('helloao:')}
                      isAlreadyDownloadedOffline={alreadyDownloaded}
                      downloadProgress={downloadProgressMap[t.id] ?? null}
                      onDownload={() => void handleDownloadOnline(t.id, t.name)}
                      onCancelDownload={() => void window.api.cancelBibleDownload(t.id)}
                      onSelect={() => {
                        onSelectTranslation(t.id)
                        onClose()
                      }}
                    />
                  )
                })}
                {onlineAll.length > onlineFiltered.length && !onlineFilter.trim() && (
                  <p className="text-center text-[11px] text-zinc-500">
                    Showing first {onlineFiltered.length} of {onlineAll.length} online translations.
                    Use the filter box above to search all translations.
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              C. Available for Offline Download ({downloadable.length})
            </h3>
            {downloadable.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 p-3.5 text-xs text-zinc-400">
                Offline translation downloading is planned for the next phase. You can currently add
                verified local JSON translations inside your{' '}
                <code className="text-sky-300">userData/bibles</code> folder.
              </div>
            ) : (
              <div className="space-y-2">
                {downloadable.map((t) => (
                  <TranslationCard
                    key={t.id}
                    translation={t}
                    isSelected={t.id === selectedTranslationId}
                    onSelect={() => onSelectTranslation(t.id)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="flex justify-end border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
