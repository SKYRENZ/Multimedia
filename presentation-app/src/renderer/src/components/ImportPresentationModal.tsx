import { useEffect, useState } from 'react'
import type {
  BlankSlide,
  ImportedPresentationMeta,
  PptxConverterStatus,
  PptxImportProgress
} from '@shared/types'
import { createDefaultBackground } from '../store/slideStore'

export type PptxImportTarget = 'new' | 'append'

interface ImportPresentationModalProps {
  isOpen: boolean
  hasExistingSlides: boolean
  onClose: () => void
  onConfirmImport: (slides: BlankSlide[], mode: PptxImportTarget) => void
}

function buildSlidesFromPptx(meta: ImportedPresentationMeta): BlankSlide[] {
  return meta.slides.map((s) => ({
    id: crypto.randomUUID(),
    type: 'blank',
    background: {
      ...createDefaultBackground(),
      type: 'image',
      fit: 'contain'
    },
    pptxSource: {
      presentationId: meta.id,
      slideNumber: s.slideNumber,
      aspectRatio: meta.aspectRatio
    }
  }))
}

export function ImportPresentationModal({
  isOpen,
  hasExistingSlides,
  onClose,
  onConfirmImport
}: ImportPresentationModalProps): React.JSX.Element | null {
  const [isConverting, setIsConverting] = useState(false)
  const [progress, setProgress] = useState<PptxImportProgress | null>(null)
  const [converterStatus, setConverterStatus] = useState<PptxConverterStatus | null>(null)
  const [preview, setPreview] = useState<ImportedPresentationMeta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dependencyMissing, setDependencyMissing] = useState<string | null>(null)
  const [importMode, setImportMode] = useState<PptxImportTarget>('new')
  const [savedPresentations, setSavedPresentations] = useState<ImportedPresentationMeta[]>([])
  const [selectedPreviewSlide, setSelectedPreviewSlide] = useState(1)

  useEffect(() => {
    if (!isOpen) return
    void window.api.getPptxConverterStatus().then(setConverterStatus)
    void window.api.listImportedPresentations().then(setSavedPresentations)
    const unsubscribe = window.api.onPptxImportProgress(setProgress)
    return () => {
      unsubscribe()
    }
  }, [isOpen])

  if (!isOpen) return null

  const handleSelectFile = async (): Promise<void> => {
    setError(null)
    setDependencyMissing(null)
    setIsConverting(true)
    setProgress({
      stage: 'validating',
      message: 'Waiting for file selection...',
      indeterminate: true
    })

    try {
      const result = await window.api.importPptxPreview()
      if (result.canceled) {
        setIsConverting(false)
        setProgress(null)
        return
      }
      if (result.dependencyMissing) {
        setDependencyMissing(result.missingDependencyMessage)
        setError(result.error)
        setIsConverting(false)
        setProgress(null)
        return
      }
      if (!result.success || !result.preview) {
        setError(result.error ?? 'Failed to import PowerPoint presentation.')
        setIsConverting(false)
        setProgress(null)
        return
      }

      setPreview(result.preview)
      setSelectedPreviewSlide(1)
      setIsConverting(false)
      setProgress(null)
      void window.api.listImportedPresentations().then(setSavedPresentations)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error during import.')
      setIsConverting(false)
      setProgress(null)
    }
  }

  const handleCancelImport = (): void => {
    if (isConverting) {
      void window.api.cancelPptxImport()
      return
    }
    if (preview) {
      setPreview(null)
    }
    setError(null)
    setDependencyMissing(null)
    onClose()
  }

  const handleConfirm = (): void => {
    if (!preview) return
    const slides = buildSlidesFromPptx(preview)
    onConfirmImport(slides, importMode)
    setPreview(null)
    onClose()
  }

  const activePreviewThumb =
    preview?.slides.find((s) => s.slideNumber === selectedPreviewSlide) ??
    preview?.slides[0] ??
    null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import PowerPoint Presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Import PowerPoint Presentation (.pptx)</h2>
            <p className="text-[11px] text-zinc-400">
              Offline conversion to static high-resolution slides (no cloud upload)
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancelImport}
            className="cursor-pointer rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            ×
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {converterStatus && converterStatus.available && !dependencyMissing && (
            <div className="flex items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <span>{converterStatus.message}</span>
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase">
                {converterStatus.source === 'bundled' ? 'Bundled' : 'System'}
              </span>
            </div>
          )}

          {(dependencyMissing || (converterStatus && !converterStatus.available)) && (
            <div className="space-y-2 rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
              <div className="font-semibold text-amber-100">Offline Converter Unavailable</div>
              <p>{dependencyMissing ?? converterStatus?.message}</p>
              <button
                type="button"
                onClick={() => {
                  void window.api.getPptxConverterStatus().then(setConverterStatus)
                  void handleSelectFile()
                }}
                className="cursor-pointer rounded border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
              >
                Retry Converter Detection
              </button>
            </div>
          )}

          {error && !dependencyMissing && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {isConverting && progress && (
            <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-950 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">{progress.message}</span>
                <span className="font-mono text-[11px] uppercase text-sky-400">
                  {progress.stage.replace(/-/g, ' ')}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full bg-sky-500 ${
                    progress.indeterminate ? 'w-1/2 animate-pulse' : 'w-full'
                  }`}
                />
              </div>
            </div>
          )}

          {!preview && !isConverting && (
            <div className="space-y-4">
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-zinc-950/60 p-8 text-center">
                <p className="text-sm font-medium text-zinc-200">
                  Select a PowerPoint (.pptx) file to import
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Preserves backgrounds, text, shapes, images, and original aspect ratio (4:3 or
                  16:9).
                </p>
                <button
                  type="button"
                  onClick={() => void handleSelectFile()}
                  className="mt-4 cursor-pointer rounded-md bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  Choose .pptx File
                </button>
              </div>

              {savedPresentations.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Previously Imported Presentations ({savedPresentations.length})
                  </div>
                  <div className="space-y-1.5">
                    {savedPresentations.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-zinc-200">{item.filename}</div>
                          <div className="text-[11px] text-zinc-500">
                            {item.slideCount} slides · {item.aspectRatio}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPreview(item)
                            setSelectedPreviewSlide(1)
                          }}
                          className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                        >
                          Preview & Load
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {preview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-zinc-100">{preview.filename}</span>
                  <span className="ml-2 text-zinc-400">
                    {preview.slideCount} slides · Aspect Ratio: {preview.aspectRatio}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="pptx-import-mode"
                      checked={importMode === 'new'}
                      onChange={() => setImportMode('new')}
                      className="accent-sky-500"
                    />
                    <span>New Presentation</span>
                  </label>
                  <label
                    className={`flex items-center gap-1.5 ${
                      hasExistingSlides ? 'cursor-pointer' : 'cursor-not-allowed opacity-40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pptx-import-mode"
                      disabled={!hasExistingSlides}
                      checked={importMode === 'append'}
                      onChange={() => setImportMode('append')}
                      className="accent-sky-500"
                    />
                    <span>Add to Current</span>
                  </label>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                  {preview.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}

              {activePreviewThumb && (
                <div className="overflow-hidden rounded-md border border-zinc-800 bg-black">
                  <img
                    src={activePreviewThumb.imageUrl}
                    alt={`Slide ${activePreviewThumb.slideNumber}`}
                    className="aspect-video w-full object-contain"
                  />
                </div>
              )}

              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {preview.slides.map((s) => (
                  <button
                    key={s.slideNumber}
                    type="button"
                    onClick={() => setSelectedPreviewSlide(s.slideNumber)}
                    className={`cursor-pointer overflow-hidden rounded border bg-black p-0.5 ${
                      s.slideNumber === selectedPreviewSlide
                        ? 'border-sky-500 ring-1 ring-sky-500'
                        : 'border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <img
                      src={s.thumbUrl}
                      alt={`Slide ${s.slideNumber}`}
                      loading="lazy"
                      className="aspect-video w-full object-contain"
                    />
                    <div className="py-0.5 text-center text-[10px] text-zinc-400">
                      {s.slideNumber}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-4 py-3">
          <button
            type="button"
            onClick={handleCancelImport}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            {isConverting ? 'Cancel Conversion' : 'Cancel'}
          </button>
          {preview && (
            <button
              type="button"
              onClick={handleConfirm}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Confirm Import ({preview.slideCount} slides)
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
