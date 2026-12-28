import { useEffect, useState } from 'react'
import type {
  BlankSlide,
  ImportedPresentationMeta,
  PptxConverterStatus,
  PptxEditableImportResult,
  PptxImportProgress,
  PptxTestConversionResult
} from '@shared/types'
import { createDefaultBackground, useSlideStore } from '../store/slideStore'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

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
  const [editablePreview, setEditablePreview] = useState<PptxEditableImportResult | null>(null)
  const [importStyleMode, setImportStyleMode] = useState<'original' | 'editable'>('original')
  const [error, setError] = useState<string | null>(null)
  const [dependencyMissing, setDependencyMissing] = useState<string | null>(null)
  const [importMode, setImportMode] = useState<PptxImportTarget>('new')
  const [savedPresentations, setSavedPresentations] = useState<ImportedPresentationMeta[]>([])
  const [selectedPreviewSlide, setSelectedPreviewSlide] = useState(1)
  const [failedThumbSlides, setFailedThumbSlides] = useState<number[]>([])
  const [previewDimensions, setPreviewDimensions] = useState<{ w: number; h: number } | null>(null)
  const [testSlideNumber, setTestSlideNumber] = useState(1)
  const [isTestingSlide, setIsTestingSlide] = useState(false)
  const [testResult, setTestResult] = useState<PptxTestConversionResult | null>(null)
  const [testCopied, setTestCopied] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [cacheNotice, setCacheNotice] = useState<string | null>(null)
  const [cacheBusy, setCacheBusy] = useState(false)
  const activeSlides = useSlideStore((s) => s.slides)
  const activePptxIds = activeSlides
    .filter((s): s is BlankSlide => s.type === 'blank' && Boolean(s.pptxSource?.presentationId))
    .map((s) => s.pptxSource!.presentationId)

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

  if (minimized) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed right-4 bottom-10 z-50 flex w-72 flex-col gap-2 rounded-lg border border-sky-500/40 bg-zinc-900/95 p-3 text-xs text-zinc-100 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-sky-300">
            {isConverting ? 'PPTX Converting...' : 'PPTX Import Ready'}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMinimized(false)}
              className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700"
            >
              Restore
            </button>
            {isConverting && (
              <button
                type="button"
                onClick={() => void window.api.cancelPptxImport()}
                className="cursor-pointer rounded border border-rose-500/40 bg-rose-950/60 px-2 py-0.5 text-[10px] text-rose-200 hover:bg-rose-900/70"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
        <div className="truncate text-[11px] text-zinc-400">
          {progress?.message ??
            (preview ? `${preview.filename} ready to import.` : 'Background job')}
        </div>
        {isConverting && (
          <div className="h-1 w-full overflow-hidden rounded bg-zinc-800">
            <div className="h-full w-2/3 animate-pulse rounded bg-sky-500" />
          </div>
        )}
      </div>
    )
  }

  const handleSelectFile = async (): Promise<void> => {
    setError(null)
    setDependencyMissing(null)
    setEditablePreview(null)
    setPreview(null)
    setIsConverting(true)
    setProgress({
      stage: 'validating',
      message: 'Waiting for file selection...',
      indeterminate: true
    })

    if (importStyleMode === 'editable') {
      try {
        const res = await window.api.importPptxEditable()
        if (res.canceled) {
          setIsConverting(false)
          setProgress(null)
          return
        }
        if (!res.success || res.slides.length === 0) {
          setError(res.error ?? 'Failed to extract editable slides from PowerPoint.')
          setIsConverting(false)
          setProgress(null)
          return
        }
        setEditablePreview(res)
        setIsConverting(false)
        setProgress(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unexpected error extracting editable PPTX.')
        setIsConverting(false)
        setProgress(null)
      }
      return
    }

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
    if (editablePreview) {
      setEditablePreview(null)
    }
    setError(null)
    setDependencyMissing(null)
    onClose()
  }

  const handleConfirm = (): void => {
    if (editablePreview) {
      onConfirmImport(editablePreview.slides, importMode)
      setEditablePreview(null)
      onClose()
      return
    }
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
          <div className="flex items-center gap-1.5">
            {isConverting && (
              <button
                type="button"
                onClick={() => setMinimized(true)}
                title="Minimize so you can keep editing while PPTX converts"
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
              >
                Minimize
              </button>
            )}
            <button
              type="button"
              onClick={handleCancelImport}
              className="cursor-pointer rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              ×
            </button>
          </div>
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

          {!preview && !editablePreview && !isConverting && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setImportStyleMode('original')}
                  className={`cursor-pointer rounded-md border p-3 text-left transition-colors ${
                    importStyleMode === 'original'
                      ? 'border-sky-500 bg-sky-500/15 text-sky-100'
                      : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">Original Appearance</div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">
                    Exact rendered 1920×1080 slides (best visual fidelity for complex layouts).
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setImportStyleMode('editable')}
                  className={`cursor-pointer rounded-md border p-3 text-left transition-colors ${
                    importStyleMode === 'editable'
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-100'
                      : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">Editable (New)</div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">
                    Extracts native editable text boxes &amp; background images directly from PPTX
                    XML (no duplicate flattened text).
                  </div>
                </button>
              </div>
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

              {/* Dev-only Fast Single-Slide Test Conversion Debugger */}
              {import.meta.env.DEV && window.api.testPptxConversion && (
                <div className="space-y-2.5 rounded-md border border-amber-500/30 bg-zinc-950/80 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold text-amber-300">
                        TEST CONVERSION (DEV ONLY)
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Converts one slide for fast debugging. Never saved to Library.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1 text-[11px] text-zinc-400">
                        <span>Slide #</span>
                        <input
                          type="number"
                          min={1}
                          value={testSlideNumber}
                          onChange={(e) =>
                            setTestSlideNumber(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-100"
                        />
                      </label>
                      {testResult?.totalSlides && testResult.totalSlides >= 2 && (
                        <div className="flex items-center gap-1 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setTestSlideNumber(1)}
                            className="cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800"
                          >
                            First
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setTestSlideNumber(Math.ceil(testResult.totalSlides! / 2))
                            }
                            className="cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800"
                          >
                            Mid
                          </button>
                          <button
                            type="button"
                            onClick={() => setTestSlideNumber(testResult.totalSlides!)}
                            className="cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-zinc-300 hover:bg-zinc-800"
                          >
                            Last
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={isTestingSlide}
                        onClick={async () => {
                          if (!window.api.testPptxConversion) return
                          setIsTestingSlide(true)
                          try {
                            const res = await window.api.testPptxConversion({
                              slideNumber: testSlideNumber,
                              filePath: null
                            })
                            if (!res.canceled) setTestResult(res)
                          } finally {
                            setIsTestingSlide(false)
                          }
                        }}
                        className="cursor-pointer rounded border border-amber-500/40 bg-amber-600/20 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-600/30 disabled:opacity-50"
                      >
                        {isTestingSlide ? 'Testing...' : 'Test Conversion'}
                      </button>
                      {testResult?.filePath && (
                        <button
                          type="button"
                          disabled={isTestingSlide}
                          onClick={async () => {
                            if (!window.api.testPptxConversion || !testResult.filePath) return
                            setIsTestingSlide(true)
                            try {
                              const res = await window.api.testPptxConversion({
                                slideNumber: testSlideNumber,
                                filePath: testResult.filePath
                              })
                              if (!res.canceled) setTestResult(res)
                            } finally {
                              setIsTestingSlide(false)
                            }
                          }}
                          className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                        >
                          Retry Slide
                        </button>
                      )}
                    </div>
                  </div>

                  {testResult && (
                    <div className="space-y-2 border-t border-zinc-800 pt-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-300">
                        <span>
                          {testResult.filename ?? 'Unknown'} · Slide {testResult.slideNumber}
                          {testResult.totalSlides ? ` / ${testResult.totalSlides}` : ''} · Renderer:{' '}
                          <span className="font-semibold">{testResult.renderer}</span> · Total:{' '}
                          {testResult.totalMs}ms
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const report = [
                              'SELAH PPTX TEST CONVERSION REPORT',
                              `File: ${testResult.filename ?? 'N/A'}`,
                              `Slide: ${testResult.slideNumber}${testResult.totalSlides ? ` / ${testResult.totalSlides}` : ''}`,
                              `Status: ${testResult.ok ? 'OK' : 'FAILED'}`,
                              `Renderer: ${testResult.renderer}`,
                              `Cache: ${testResult.cacheStatus ?? 'UNKNOWN'}${testResult.cacheReason ? ` (${testResult.cacheReason})` : ''}`,
                              `Dimensions: ${testResult.width ?? 'n/a'}x${testResult.height ?? 'n/a'}`,
                              `File Bytes: ${testResult.fileBytes ?? 'n/a'}`,
                              `Likely Black: ${testResult.isLikelyBlack ? 'Yes' : 'No'}`,
                              `Total Duration: ${testResult.totalMs}ms`,
                              'Stage Timings:',
                              ...testResult.stageTimings.map(
                                (s) => `  - ${s.stage}: ${s.durationMs}ms`
                              ),
                              ...(testResult.blackWarning
                                ? [`Warning: ${testResult.blackWarning}`]
                                : []),
                              ...(testResult.error ? [`Error: ${testResult.error}`] : [])
                            ].join('\n')
                            await navigator.clipboard.writeText(report)
                            setTestCopied(true)
                            setTimeout(() => setTestCopied(false), 2000)
                          }}
                          className="cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-800"
                        >
                          {testCopied ? 'Copied!' : 'Copy Conversion Report'}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
                        {testResult.cacheStatus && (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-semibold ${
                              testResult.cacheStatus === 'HIT'
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                            }`}
                            title={testResult.cacheReason ?? undefined}
                          >
                            Cache: {testResult.cacheStatus}
                          </span>
                        )}
                        {testResult.stageTimings.map((st, idx) => (
                          <span
                            key={idx}
                            className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5"
                          >
                            {st.stage}: {st.durationMs}ms
                          </span>
                        ))}
                        {testResult.width && testResult.height && (
                          <span className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5">
                            {testResult.width}×{testResult.height} (
                            {Math.round((testResult.fileBytes ?? 0) / 1024)} KB)
                          </span>
                        )}
                      </div>

                      {testResult.error && (
                        <div className="rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-rose-200">
                          {testResult.error}
                        </div>
                      )}
                      {testResult.blackWarning && (
                        <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-200">
                          {testResult.blackWarning}
                        </div>
                      )}
                      {testResult.imageDataUrl && (
                        <div className="overflow-hidden rounded border border-zinc-800 bg-black">
                          <img
                            src={testResult.imageDataUrl}
                            alt={`Test conversion slide ${testResult.slideNumber}`}
                            className="max-h-56 w-full object-contain"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {savedPresentations.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Previously Imported Presentations ({savedPresentations.length})
                    </div>
                    <button
                      type="button"
                      disabled={cacheBusy}
                      onClick={async () => {
                        setCacheBusy(true)
                        setCacheNotice(null)
                        try {
                          const res = await window.api.clearUnusedPptxCache(activePptxIds)
                          setSavedPresentations(res.presentations)
                          setCacheNotice(
                            res.removedCount > 0
                              ? `Cleared ${res.removedCount} unused cached import(s) (${formatBytes(res.freedBytes)} freed).${res.skippedCount > 0 ? ` ${res.skippedCount} in-use entry(s) preserved.` : ''}`
                              : `No unused PPTX cache entries to remove.${res.skippedCount > 0 ? ` ${res.skippedCount} in-use entry(s) preserved.` : ''}`
                          )
                        } finally {
                          setCacheBusy(false)
                        }
                      }}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700 disabled:opacity-50"
                    >
                      Clear Unused PPTX Cache
                    </button>
                  </div>

                  {cacheNotice && (
                    <div className="rounded border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
                      {cacheNotice}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {savedPresentations.map((item) => {
                      const protectedEntry = Boolean(item.inUse) || activePptxIds.includes(item.id)
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-medium text-zinc-200">
                                {item.filename}
                              </span>
                              {protectedEntry && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-300">
                                  In Use
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {item.slideCount} slides · {item.aspectRatio} ·{' '}
                              {new Date(item.importedAt).toLocaleDateString()}
                              {typeof item.estimatedCacheBytes === 'number'
                                ? ` · ${formatBytes(item.estimatedCacheBytes)}`
                                : ''}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPreview(item)
                                setSelectedPreviewSlide(1)
                              }}
                              className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                            >
                              Preview &amp; Load
                            </button>
                            <button
                              type="button"
                              disabled={cacheBusy || protectedEntry}
                              title={
                                protectedEntry
                                  ? 'Protected: referenced by saved or active slides'
                                  : 'Remove cached slides for this presentation'
                              }
                              onClick={async () => {
                                setCacheBusy(true)
                                setCacheNotice(null)
                                try {
                                  const res = await window.api.removePptxCache(
                                    item.id,
                                    activePptxIds
                                  )
                                  setSavedPresentations(res.presentations)
                                  setCacheNotice(
                                    res.ok
                                      ? `Removed cache for "${item.filename}" (${formatBytes(res.freedBytes)} freed).`
                                      : (res.error ?? 'Unable to remove cache.')
                                  )
                                } finally {
                                  setCacheBusy(false)
                                }
                              }}
                              className="cursor-pointer rounded border border-rose-500/35 bg-rose-950/40 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-900/60 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Remove Cache
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {editablePreview && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-zinc-950 px-3 py-2.5 text-xs">
                <div>
                  <span className="font-semibold text-zinc-100">{editablePreview.filename}</span>
                  <span className="ml-2 text-zinc-400">
                    {editablePreview.slides.length} editable slide(s) ·{' '}
                    {editablePreview.extractedTextCount} text box(es) ·{' '}
                    {editablePreview.extractedBackgroundCount} background(s) · Aspect Ratio:{' '}
                    {editablePreview.aspectRatio ?? '16:9'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="radio"
                      name="pptx-editable-dest"
                      checked={importMode === 'new'}
                      onChange={() => setImportMode('new')}
                      className="accent-sky-500"
                    />
                    <span>Create New Presentation</span>
                  </label>
                  <label
                    className={`flex items-center gap-1.5 ${
                      hasExistingSlides ? 'cursor-pointer' : 'cursor-not-allowed opacity-40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="pptx-editable-dest"
                      disabled={!hasExistingSlides}
                      checked={importMode === 'append'}
                      onChange={() => setImportMode('append')}
                      className="accent-sky-500"
                    />
                    <span>Add to Current Deck</span>
                  </label>
                </div>
              </div>

              {editablePreview.warnings.length > 0 && (
                <div className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                  {editablePreview.warnings.map((w, idx) => (
                    <div key={idx}>• {w}</div>
                  ))}
                </div>
              )}

              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {editablePreview.slides.map((s, idx) => {
                  const previewText =
                    s.elements
                      ?.filter((el) => el.type === 'text')
                      .map((el) => el.text)
                      .join(' · ') || '(No text boxes on this slide)'
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 rounded border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                    >
                      <span className="shrink-0 font-semibold text-zinc-400">Slide {idx + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-zinc-200">{previewText}</span>
                      <span className="shrink-0 text-[10px] text-zinc-500">
                        {s.elements?.length ?? 0} text
                        {s.background.type === 'image' ? ' · img bg' : ''}
                      </span>
                    </div>
                  )
                })}
              </div>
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
                    <span>Create New Presentation</span>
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
                    <span>Add to Current Deck</span>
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
                <div className="space-y-1">
                  <div className="overflow-hidden rounded-md border border-zinc-800 bg-black">
                    <img
                      src={activePreviewThumb.imageUrl}
                      alt={`Slide ${activePreviewThumb.slideNumber}`}
                      onLoad={(e) =>
                        setPreviewDimensions({
                          w: e.currentTarget.naturalWidth,
                          h: e.currentTarget.naturalHeight
                        })
                      }
                      className="max-h-72 w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-500">
                    <span>
                      Slide {activePreviewThumb.slideNumber} of {preview.slideCount} · Source AR:{' '}
                      {preview.aspectRatio}
                    </span>
                    {previewDimensions && (
                      <span>
                        Output: {previewDimensions.w}×{previewDimensions.h}px
                      </span>
                    )}
                  </div>
                </div>
              )}

              {failedThumbSlides.length > 0 && (
                <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                  Failed to load thumbnail(s) for slide(s): {failedThumbSlides.join(', ')}
                </div>
              )}

              <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-6">
                {preview.slides.map((s) => {
                  const thumbFailed = failedThumbSlides.includes(s.slideNumber)
                  return (
                    <button
                      key={s.slideNumber}
                      type="button"
                      onClick={() => {
                        setSelectedPreviewSlide(s.slideNumber)
                        setPreviewDimensions(null)
                      }}
                      className={`cursor-pointer overflow-hidden rounded border bg-black p-0.5 ${
                        s.slideNumber === selectedPreviewSlide
                          ? 'border-sky-500 ring-1 ring-sky-500'
                          : thumbFailed
                            ? 'border-rose-500/60'
                            : 'border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      {thumbFailed ? (
                        <div className="flex aspect-video w-full items-center justify-center bg-rose-950/40 text-[9px] font-semibold text-rose-300">
                          Load Error
                        </div>
                      ) : (
                        <img
                          src={s.thumbUrl}
                          alt={`Slide ${s.slideNumber}`}
                          loading="lazy"
                          onError={() =>
                            setFailedThumbSlides((prev) =>
                              prev.includes(s.slideNumber) ? prev : [...prev, s.slideNumber]
                            )
                          }
                          className="aspect-video w-full bg-zinc-950 object-contain"
                        />
                      )}
                      <div className="py-0.5 text-center text-[10px] text-zinc-400">
                        {s.slideNumber}
                      </div>
                    </button>
                  )
                })}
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
          {(preview || editablePreview) && (
            <button
              type="button"
              disabled={
                editablePreview
                  ? editablePreview.slides.length === 0
                  : (preview?.slides.length ?? 0) === 0
              }
              onClick={handleConfirm}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Confirm Import (
              {editablePreview ? editablePreview.slides.length : (preview?.slides.length ?? 0)}{' '}
              slides)
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
