import { useCallback, useEffect, useState } from 'react'
import type { DeckArchivePreview, DeckImportResult, DeckTransferProgress } from '@shared/types'

interface DeckTransferModalProps {
  initialFilePath?: string | null
  onImported: () => void
  onClose: () => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function DeckTransferModal({
  initialFilePath = null,
  onImported,
  onClose
}: DeckTransferModalProps): React.JSX.Element {
  const [preview, setPreview] = useState<DeckArchivePreview | null>(null)
  const [targetName, setTargetName] = useState('')
  const [progress, setProgress] = useState<DeckTransferProgress | null>(null)
  const [result, setResult] = useState<DeckImportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleInspect = useCallback(async (filePath?: string | null): Promise<void> => {
    setError(null)
    setResult(null)
    const res = await window.api.inspectDeckArchive(filePath)
    if (res.canceled) return
    if (!res.ok) {
      setPreview(null)
      setError(res.error ?? 'Invalid .selahdeck file.')
      return
    }
    setPreview(res)
    setTargetName(res.suggestedName ?? res.name ?? 'Imported Presentation')
  }, [])

  useEffect(() => {
    const unsub = window.api.onDeckTransferProgress(setProgress)
    let cancelled = false
    if (initialFilePath) {
      void window.api.inspectDeckArchive(initialFilePath).then((res) => {
        if (cancelled || res.canceled) return
        if (!res.ok) {
          setPreview(null)
          setError(res.error ?? 'Invalid .selahdeck file.')
          return
        }
        setPreview(res)
        setTargetName(res.suggestedName ?? res.name ?? 'Imported Presentation')
      })
    }
    return () => {
      cancelled = true
      unsub()
    }
  }, [initialFilePath])

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined
    if (file?.path) {
      void handleInspect(file.path)
    } else {
      setError('Please drop a valid .selahdeck file.')
    }
  }

  const handleImport = async (): Promise<void> => {
    if (!preview?.filePath) return
    if (!targetName.trim()) {
      setError('Please enter a presentation title.')
      return
    }
    setBusy(true)
    setError(null)
    setProgress(null)
    const res = await window.api.importDeckArchive(preview.filePath, targetName.trim())
    setBusy(false)
    if (res.canceled) return
    if (!res.ok) {
      setError(res.error ?? 'Failed to import presentation.')
      return
    }
    setResult(res)
    onImported()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Import Presentation (.selahdeck)
            </h2>
            <p className="text-[11px] text-zinc-400">
              Imports slides, formatting, transitions, and referenced media into your Library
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
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => void window.api.cancelDeckTransfer()}
                className="cursor-pointer text-[11px] text-rose-400 hover:text-rose-300"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`mb-4 flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
            dragOver
              ? 'border-sky-500 bg-sky-950/20'
              : 'border-zinc-700 bg-zinc-950/70 hover:border-zinc-600'
          }`}
        >
          <p className="text-xs text-zinc-300">Drag & drop a .selahdeck file here</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleInspect(null)}
            className="mt-2.5 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
          >
            Choose .selahdeck File...
          </button>
        </div>

        {preview && (
          <div className="mb-4 space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-100">{preview.name}</span>
              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                {preview.category}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-1 text-zinc-300">
              <span>Slides:</span>
              <span className="text-right font-medium text-zinc-100">{preview.slideCount}</span>
              <span>Songs detected:</span>
              <span className="text-right font-medium text-zinc-100">{preview.songCount}</span>
              <span>Referenced media:</span>
              <span className="text-right font-medium text-zinc-100">
                {preview.imageCount} images, {preview.videoCount} videos
              </span>
              <span>Required storage:</span>
              <span className="text-right font-medium text-sky-300">
                {formatBytes(preview.estimatedBytes ?? 0)}
              </span>
            </div>

            {preview.nameConflict && (
              <div className="rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200">
                A presentation named &ldquo;{preview.name}&rdquo; already exists. Renamed below to
                avoid overwriting your existing presentation.
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Import As Title
              </label>
              <input
                type="text"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {preview.warnings && preview.warnings.length > 0 && (
              <div className="rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200">
                {preview.warnings.join(' ')}
              </div>
            )}
          </div>
        )}

        {result?.ok && result.presentation && (
          <div className="mb-4 rounded-md border border-emerald-500/40 bg-emerald-950/40 p-3 text-xs text-emerald-200">
            Imported &ldquo;{result.presentation.name}&rdquo; ({result.presentation.slideCount}{' '}
            slides). Restored {result.mediaAssetsImported} new media files and reused{' '}
            {result.mediaAssetsReused} existing assets.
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
            disabled={busy || !preview?.ok}
            onClick={() => void handleImport()}
            className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Importing...' : 'Import Presentation'}
          </button>
        </div>
      </div>
    </div>
  )
}
