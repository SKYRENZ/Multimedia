import { useEffect, useState } from 'react'
import type {
  LibraryArchivePreview,
  LibraryExportResult,
  LibraryExportSummary,
  LibraryImportMode,
  LibraryImportResult,
  LibraryTransferProgress,
  MediaCatalogSnapshot
} from '@shared/types'

interface MediaTransferModalProps {
  initialTab: 'export' | 'import'
  onImportComplete: (catalog: MediaCatalogSnapshot) => void
  onClose: () => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function MediaTransferModal({
  initialTab,
  onImportComplete,
  onClose
}: MediaTransferModalProps): React.JSX.Element {
  const [tab, setTab] = useState<'export' | 'import'>(initialTab)
  const [exportSummary, setExportSummary] = useState<LibraryExportSummary | null>(null)
  const [exportResult, setExportResult] = useState<LibraryExportResult | null>(null)
  const [archivePreview, setArchivePreview] = useState<LibraryArchivePreview | null>(null)
  const [importMode, setImportMode] = useState<LibraryImportMode>('merge')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [importResult, setImportResult] = useState<LibraryImportResult | null>(null)
  const [progress, setProgress] = useState<LibraryTransferProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void window.api.getLibraryExportSummary().then(setExportSummary)
    const unsub = window.api.onMediaTransferProgress(setProgress)
    return () => unsub()
  }, [])

  const handleStartExport = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    setExportResult(null)
    setProgress(null)
    const res = await window.api.exportMediaLibrary()
    setBusy(false)
    if (res.canceled) return
    if (!res.ok) {
      setError(res.error ?? 'Failed to export media library.')
    } else {
      setExportResult(res)
    }
  }

  const handleInspectFile = async (filePath?: string | null): Promise<void> => {
    setError(null)
    setImportResult(null)
    setConfirmReplace(false)
    const preview = await window.api.inspectMediaArchive(filePath)
    if (preview.canceled) return
    if (!preview.ok) {
      setArchivePreview(null)
      setError(preview.error ?? 'Invalid .selah archive.')
      return
    }
    setArchivePreview(preview)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined
    if (file?.path) {
      void handleInspectFile(file.path)
    } else {
      setError('Please drop a valid .selah archive file.')
    }
  }

  const handleStartImport = async (): Promise<void> => {
    if (!archivePreview?.filePath) return
    if (importMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true)
      return
    }
    setBusy(true)
    setError(null)
    setProgress(null)
    const res = await window.api.importMediaLibrary(archivePreview.filePath, importMode)
    setBusy(false)
    if (res.canceled) return
    if (!res.ok) {
      setError(res.error ?? 'Failed to import media library.')
      return
    }
    setImportResult(res)
    if (res.catalog) {
      onImportComplete(res.catalog)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              SELAH Portable Media Library (.selah)
            </h2>
            <p className="text-[11px] text-zinc-400">
              Offline cross-platform media transfer between Windows & macOS
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="cursor-pointer rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <div className="mb-4 flex gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setTab('export')
              setError(null)
            }}
            className={`flex-1 cursor-pointer rounded py-1.5 text-xs font-medium ${
              tab === 'export' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Export Library
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setTab('import')
              setError(null)
            }}
            className={`flex-1 cursor-pointer rounded py-1.5 text-xs font-medium ${
              tab === 'import' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Import Library
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {busy && progress && (
          <div className="mb-4 rounded-md border border-zinc-800 bg-zinc-950 p-3">
            <div className="mb-1 flex items-center justify-between text-xs text-zinc-200">
              <span className="truncate font-medium">{progress.stage}</span>
              <span>{progress.percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-sky-500 transition-all"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
              <span>
                {progress.current} / {progress.total} files
              </span>
              <button
                type="button"
                onClick={() => void window.api.cancelMediaTransfer()}
                className="cursor-pointer text-rose-400 hover:text-rose-300"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {tab === 'export' ? (
          <div className="space-y-4">
            {exportSummary && (
              <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3.5 text-xs">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  SELAH Library Export Summary
                </div>
                <div className="grid grid-cols-2 gap-y-1.5 text-zinc-300">
                  <span>Images:</span>
                  <span className="text-right font-medium text-zinc-100">
                    {exportSummary.imageCount}
                  </span>
                  <span>Videos:</span>
                  <span className="text-right font-medium text-zinc-100">
                    {exportSummary.videoCount}
                  </span>
                  <span>Collections:</span>
                  <span className="text-right font-medium text-zinc-100">
                    {exportSummary.collectionCount}
                  </span>
                  <span>Favorites:</span>
                  <span className="text-right font-medium text-zinc-100">
                    {exportSummary.favoriteCount}
                  </span>
                  <span className="border-t border-zinc-800 pt-1.5">Total files:</span>
                  <span className="border-t border-zinc-800 pt-1.5 text-right font-semibold text-zinc-100">
                    {exportSummary.totalFiles}
                  </span>
                  <span>Estimated package size:</span>
                  <span className="text-right font-semibold text-sky-300">
                    {formatBytes(exportSummary.estimatedBytes)}
                  </span>
                </div>
              </div>
            )}

            {exportResult?.ok && (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                Exported {exportResult.exportedFiles} media files (
                {formatBytes(exportResult.totalBytes ?? 0)}) to{' '}
                <span className="font-mono break-all">{exportResult.filePath}</span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
              >
                Close
              </button>
              <button
                type="button"
                disabled={busy || (exportSummary?.totalFiles ?? 0) === 0}
                onClick={() => void handleStartExport()}
                className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? 'Exporting...' : 'Export Library'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
                dragOver
                  ? 'border-sky-500 bg-sky-950/20'
                  : 'border-zinc-700 bg-zinc-950/70 hover:border-zinc-600'
              }`}
            >
              <p className="text-xs text-zinc-300">Drag & drop a .selah library archive here</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleInspectFile(null)}
                className="mt-2.5 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
              >
                Choose .selah File...
              </button>
            </div>

            {archivePreview && (
              <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-100">Archive Verified</span>
                  <span className="text-[11px] text-zinc-400">
                    v{archivePreview.formatVersion} · App {archivePreview.appVersion}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-zinc-300">
                  <span>Images / Videos:</span>
                  <span className="text-right font-medium text-zinc-100">
                    {archivePreview.imageCount} images, {archivePreview.videoCount} videos
                  </span>
                  <span>Collections / Favorites:</span>
                  <span className="text-right font-medium text-zinc-100">
                    {archivePreview.collectionCount} collections, {archivePreview.favoriteCount}{' '}
                    favorites
                  </span>
                  <span>Required Storage:</span>
                  <span className="text-right font-medium text-sky-300">
                    {formatBytes(archivePreview.estimatedBytes ?? 0)}
                  </span>
                </div>

                {archivePreview.warnings && archivePreview.warnings.length > 0 && (
                  <div className="rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200">
                    {archivePreview.warnings.join(' ')}
                  </div>
                )}

                <div className="space-y-1.5 border-t border-zinc-800 pt-2.5">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'merge'}
                      onChange={() => {
                        setImportMode('merge')
                        setConfirmReplace(false)
                      }}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-medium text-zinc-100">Merge into Existing Library</div>
                      <div className="text-[11px] text-zinc-400">
                        Keeps existing media, deduplicates identical files via SHA-256, and merges
                        collections/tags.
                      </div>
                    </div>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="font-medium text-rose-300">Replace Existing Library</div>
                      <div className="text-[11px] text-zinc-400">
                        Creates a backup first, then replaces your current media library with this
                        archive.
                      </div>
                    </div>
                  </label>
                </div>

                {confirmReplace && (
                  <div className="rounded border border-rose-500/50 bg-rose-950/50 p-2.5 text-[11px] text-rose-200">
                    Confirm destructive replacement: your current library will be backed up and
                    replaced. Click &ldquo;Confirm Replace&rdquo; to proceed.
                  </div>
                )}
              </div>
            )}

            {importResult?.ok && (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                Imported {importResult.importedCount} new files, reused{' '}
                {importResult.reusedDuplicates} existing duplicates, added{' '}
                {importResult.collectionsAdded} collections.
                {(importResult.skippedCount ?? 0) > 0 && ` Skipped ${importResult.skippedCount}.`}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
              >
                Close
              </button>
              <button
                type="button"
                disabled={busy || !archivePreview?.ok}
                onClick={() => void handleStartImport()}
                className={`cursor-pointer rounded-md px-4 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                  importMode === 'replace' && confirmReplace
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-sky-600 hover:bg-sky-500'
                }`}
              >
                {busy
                  ? 'Importing...'
                  : importMode === 'replace' && confirmReplace
                    ? 'Confirm Replace'
                    : 'Import Library'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
