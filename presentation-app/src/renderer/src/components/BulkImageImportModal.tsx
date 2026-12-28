import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MediaAsset } from '@shared/types'
import { buildSlidesFromImageAssets, sortMediaAssetsNaturally } from '../utils/bulkSlideImport'
import { useSlideStore } from '../store/slideStore'

export type BulkImportMode = 'one-per-slide' | 'all-on-current' | 'media-only'

interface BulkImageImportModalProps {
  isOpen: boolean
  assets: MediaAsset[]
  warnings?: string[]
  skippedCount?: number
  onClose: () => void
  onCompleted?: (summary: string) => void
}

export function BulkImageImportModal({
  isOpen,
  assets,
  warnings = [],
  skippedCount = 0,
  onClose,
  onCompleted
}: BulkImageImportModalProps): React.JSX.Element | null {
  const selectedSlideId = useSlideStore((s) => s.selectedSlideId)
  const insertSlidesAfterSelected = useSlideStore((s) => s.insertSlidesAfterSelected)
  const addImageElementsBatch = useSlideStore((s) => s.addImageElementsBatch)

  const [orderedAssets, setOrderedAssets] = useState<MediaAsset[]>(() =>
    sortMediaAssetsNaturally(assets.filter((a) => a.kind === 'image'))
  )
  const [mode, setMode] = useState<BulkImportMode>('one-per-slide')
  const [fit, setFit] = useState<'contain' | 'cover'>('contain')
  const [backgroundColor, setBackgroundColor] = useState('#000000')
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const imageCount = orderedAssets.length
  const canPlaceOnCurrent = Boolean(selectedSlideId)

  const summaryText = useMemo(() => {
    if (mode === 'one-per-slide') {
      return `${imageCount} slide${imageCount === 1 ? '' : 's'} will be inserted after the selected slide (1 Undo step).`
    }
    if (mode === 'all-on-current') {
      return `${imageCount} editable image element${imageCount === 1 ? '' : 's'} will be placed on the current slide (1 Undo step).`
    }
    return `${imageCount} image${imageCount === 1 ? '' : 's'} kept in Media Library only. No slides created.`
  }, [mode, imageCount])

  if (!isOpen) return null

  const moveItem = (from: number, to: number): void => {
    if (from === to || to < 0 || to >= orderedAssets.length) return
    setOrderedAssets((prev) => {
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  const handleConfirm = (): void => {
    if (imageCount === 0) {
      onClose()
      return
    }

    if (mode === 'one-per-slide') {
      const newSlides = buildSlidesFromImageAssets(orderedAssets, { fit, backgroundColor })
      if (newSlides.length > 0) {
        insertSlidesAfterSelected(newSlides)
        onCompleted?.(`Inserted ${newSlides.length} slide(s) from images.`)
      }
    } else if (mode === 'all-on-current' && selectedSlideId) {
      addImageElementsBatch(selectedSlideId, orderedAssets)
      onCompleted?.(`Added ${orderedAssets.length} image(s) to the current slide.`)
    } else {
      onCompleted?.(`${orderedAssets.length} image(s) imported to Media Library.`)
    }

    onClose()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-image-import-title"
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 id="bulk-image-import-title" className="text-sm font-semibold text-zinc-100">
              Bulk Image Import ({imageCount} image{imageCount === 1 ? '' : 's'})
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Ideal for Keynote slides exported as PNG/JPG. Sorted naturally (slide1, slide2,
              slide10).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Import Mode */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(
              [
                {
                  id: 'one-per-slide',
                  title: 'One Image Per Slide',
                  desc: 'Full-slide background (default)'
                },
                {
                  id: 'all-on-current',
                  title: 'All Images on Current Slide',
                  desc: canPlaceOnCurrent ? 'As editable image elements' : 'Select a slide first'
                },
                {
                  id: 'media-only',
                  title: 'Media Library Only',
                  desc: 'Keep images without creating slides'
                }
              ] as const
            ).map((opt) => {
              const disabled = opt.id === 'all-on-current' && !canPlaceOnCurrent
              const active = mode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setMode(opt.id)}
                  className={`cursor-pointer rounded-md border p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    active
                      ? 'border-sky-500 bg-sky-500/15 text-sky-100'
                      : 'border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">{opt.desc}</div>
                </button>
              )
            })}
          </div>

          {/* Slide Fit & Background Color (One Image Per Slide) */}
          {mode === 'one-per-slide' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-zinc-400">Image Fit:</span>
                {(['contain', 'cover'] as const).map((fitOpt) => (
                  <button
                    key={fitOpt}
                    type="button"
                    onClick={() => setFit(fitOpt)}
                    className={`cursor-pointer rounded border px-2.5 py-1 text-[11px] font-medium ${
                      fit === fitOpt
                        ? 'border-sky-500 bg-sky-600/25 text-sky-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {fitOpt === 'contain' ? 'Contain (No Crop)' : 'Cover (Fill)'}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-zinc-400">
                <span>Gap Color:</span>
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(e) => setBackgroundColor(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-zinc-950"
                />
                <span className="font-mono text-[11px] text-zinc-300">{backgroundColor}</span>
              </label>
            </div>
          )}

          {/* Warnings / Duplicate notices */}
          {(skippedCount > 0 || warnings.length > 0) && (
            <div className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              {skippedCount > 0 && (
                <div>
                  Reused {skippedCount} existing duplicate image{skippedCount === 1 ? '' : 's'} from
                  the Media Library.
                </div>
              )}
              {warnings.slice(0, 4).map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          {/* Reorderable Thumbnail Preview List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Slide Order (drag to reorder)</span>
              <button
                type="button"
                onClick={() => setOrderedAssets(sortMediaAssetsNaturally(orderedAssets))}
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700"
              >
                Reset Natural Order
              </button>
            </div>

            <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {orderedAssets.map((asset, index) => (
                <div
                  key={asset.id}
                  draggable
                  onDragStart={(e) => {
                    setDragIndex(index)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragOver={(e) => {
                    if (dragIndex === null || dragIndex === index) return
                    e.preventDefault()
                    if (dropIndex !== index) setDropIndex(index)
                  }}
                  onDragLeave={() => {
                    if (dropIndex === index) setDropIndex(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragIndex !== null && dragIndex !== index) {
                      moveItem(dragIndex, index)
                    }
                    setDragIndex(null)
                    setDropIndex(null)
                  }}
                  onDragEnd={() => {
                    setDragIndex(null)
                    setDropIndex(null)
                  }}
                  className={`group rounded-md border bg-zinc-950 p-1.5 transition-colors ${
                    dropIndex === index
                      ? 'border-sky-400 ring-1 ring-sky-400'
                      : 'border-zinc-800 hover:border-zinc-700'
                  } ${dragIndex === index ? 'opacity-40' : ''}`}
                >
                  <div
                    className="relative aspect-video w-full overflow-hidden rounded border border-zinc-800"
                    style={{ backgroundColor }}
                  >
                    <img
                      src={`stage-media://thumb/${asset.id}`}
                      alt={asset.displayName}
                      draggable={false}
                      className={`h-full w-full ${
                        fit === 'contain' ? 'object-contain' : 'object-cover'
                      }`}
                    />
                    <span className="absolute top-1 left-1 rounded bg-zinc-950/85 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                      {index + 1}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
                    <span
                      className="truncate text-[10px] text-zinc-300"
                      title={asset.originalFilename || asset.displayName}
                    >
                      {asset.originalFilename || asset.displayName}
                    </span>
                    <div className="flex shrink-0 gap-0.5">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moveItem(index, index - 1)}
                        title="Move earlier"
                        className="cursor-pointer rounded px-1 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={index === orderedAssets.length - 1}
                        onClick={() => moveItem(index, index + 1)}
                        title="Move later"
                        className="cursor-pointer rounded px-1 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
                      >
                        ↓
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-950/60 px-5 py-3">
          <span className="text-[11px] text-zinc-400">{summaryText}</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              {mode === 'one-per-slide'
                ? `Create ${imageCount} Slide${imageCount === 1 ? '' : 's'}`
                : mode === 'all-on-current'
                  ? `Add ${imageCount} Image${imageCount === 1 ? '' : 's'}`
                  : 'Keep in Library'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
