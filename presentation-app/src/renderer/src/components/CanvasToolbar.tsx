import { useState } from 'react'
import type { MediaAsset, ShapeType } from '@shared/types'
import type { CanvasZoomMode } from '../store/slideStore'

interface CanvasToolbarProps {
  hasSelectedSlide: boolean
  hasSelectedElements: boolean
  canUndo: boolean
  canRedo: boolean
  snapEnabled: boolean
  showSafeGuides?: boolean
  zoom: CanvasZoomMode
  imageAssets: MediaAsset[]
  onAddText: () => void
  onAddImage: (asset: MediaAsset) => void
  onAddShape: (shapeType: ShapeType) => void
  onAddTimer: () => void
  onDuplicate: () => void
  onDelete: () => void
  onUndo: () => void
  onRedo: () => void
  onToggleSnap: () => void
  onToggleSafeGuides?: () => void
  onChangeZoom: (zoom: CanvasZoomMode) => void
}

export function CanvasToolbar({
  hasSelectedSlide,
  hasSelectedElements,
  canUndo,
  canRedo,
  snapEnabled,
  showSafeGuides = true,
  zoom,
  imageAssets,
  onAddText,
  onAddImage,
  onAddShape,
  onAddTimer,
  onDuplicate,
  onDelete,
  onUndo,
  onRedo,
  onToggleSnap,
  onToggleSafeGuides,
  onChangeZoom
}: CanvasToolbarProps): React.JSX.Element {
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [subPicker, setSubPicker] = useState<'none' | 'image' | 'shape'>('none')

  const zoomSteps = [0.25, 0.5, 0.75, 1, 1.25, 1.5]
  const currentNumericZoom = typeof zoom === 'number' ? zoom : 0.75

  return (
    <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative">
          <button
            type="button"
            disabled={!hasSelectedSlide}
            onClick={() => {
              setAddMenuOpen((v) => !v)
              setSubPicker('none')
            }}
            aria-expanded={addMenuOpen}
            aria-haspopup="menu"
            className="cursor-pointer rounded border border-sky-500/40 bg-sky-600/90 px-2.5 py-1 font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            + Add ▾
          </button>

          {addMenuOpen && (
            <div className="absolute top-full left-0 z-50 mt-1 w-64 rounded-md border border-zinc-700 bg-zinc-900 p-1.5 shadow-2xl">
              {subPicker === 'none' && (
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onAddText()
                      setAddMenuOpen(false)
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-zinc-100 hover:bg-zinc-800"
                  >
                    <span>Text Box</span>
                    <span className="text-[10px] text-zinc-500">T</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubPicker('image')}
                    className="flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-zinc-100 hover:bg-zinc-800"
                  >
                    <span>Image</span>
                    <span className="text-[10px] text-zinc-500">▸</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubPicker('shape')}
                    className="flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-zinc-100 hover:bg-zinc-800"
                  >
                    <span>Shape</span>
                    <span className="text-[10px] text-zinc-500">▸</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onAddTimer()
                      setAddMenuOpen(false)
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-zinc-100 hover:bg-zinc-800"
                  >
                    <span>Countdown Timer</span>
                    <span className="text-[10px] text-zinc-500">05:00</span>
                  </button>
                </div>
              )}

              {subPicker === 'image' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-semibold text-zinc-300">
                    <button
                      type="button"
                      onClick={() => setSubPicker('none')}
                      className="cursor-pointer text-sky-400 hover:underline"
                    >
                      ← Back
                    </button>
                    <span>Choose Image</span>
                  </div>
                  {imageAssets.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-zinc-500">
                      Import images in the Media workspace first.
                    </p>
                  ) : (
                    <div className="grid max-h-52 grid-cols-3 gap-1.5 overflow-y-auto">
                      {imageAssets.map((asset) => (
                        <button
                          key={asset.id}
                          type="button"
                          onClick={() => {
                            onAddImage(asset)
                            setAddMenuOpen(false)
                            setSubPicker('none')
                          }}
                          title={asset.displayName}
                          className="cursor-pointer overflow-hidden rounded border border-zinc-800 bg-zinc-950 hover:border-sky-500"
                        >
                          <img
                            src={`stage-media://thumb/${asset.id}`}
                            alt={asset.displayName}
                            className="h-12 w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {subPicker === 'shape' && (
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setSubPicker('none')}
                    className="mb-1 cursor-pointer px-2 py-1 text-[11px] text-sky-400 hover:underline"
                  >
                    ← Back
                  </button>
                  {(
                    [
                      { type: 'rectangle', label: 'Rectangle' },
                      { type: 'rounded-rectangle', label: 'Rounded Rectangle' },
                      { type: 'ellipse', label: 'Circle / Ellipse' },
                      { type: 'line', label: 'Line' }
                    ] as { type: ShapeType; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => {
                        onAddShape(item.type)
                        setAddMenuOpen(false)
                        setSubPicker('none')
                      }}
                      className="block w-full cursor-pointer rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          className="cursor-pointer rounded border border-zinc-800 px-2 py-1 text-zinc-300 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Y)"
          className="cursor-pointer rounded border border-zinc-800 px-2 py-1 text-zinc-300 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Redo
        </button>

        {hasSelectedElements && (
          <>
            <div className="mx-1 h-4 w-px bg-zinc-800" />
            <button
              type="button"
              onClick={onDuplicate}
              title="Duplicate Selected Element(s)"
              className="cursor-pointer rounded border border-zinc-700 px-2 py-1 text-zinc-200 hover:bg-zinc-800"
            >
              Duplicate
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Delete Selected Element(s)"
              className="cursor-pointer rounded border border-zinc-700 px-2 py-1 text-rose-300 hover:bg-rose-500/15"
            >
              Delete
            </button>
          </>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleSnap}
          title="Toggle Snap & Alignment Guides"
          className={`cursor-pointer rounded border px-2 py-1 text-[11px] font-medium ${
            snapEnabled
              ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400'
          }`}
        >
          Snap {snapEnabled ? 'On' : 'Off'}
        </button>

        {onToggleSafeGuides && (
          <button
            type="button"
            onClick={onToggleSafeGuides}
            title="Toggle Safe-Area Margin Guides"
            className={`cursor-pointer rounded border px-2 py-1 text-[11px] font-medium ${
              showSafeGuides
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-zinc-700 bg-zinc-900 text-zinc-400'
            }`}
          >
            Guides {showSafeGuides ? 'On' : 'Off'}
          </button>
        )}

        <div className="flex items-center rounded border border-zinc-800 bg-zinc-950">
          <button
            type="button"
            title="Zoom Out"
            onClick={() => {
              const idx = zoomSteps.findIndex((z) => z >= currentNumericZoom)
              const prev = idx > 0 ? zoomSteps[idx - 1] : zoomSteps[0]
              onChangeZoom(prev)
            }}
            className="cursor-pointer px-2 py-1 text-zinc-300 hover:bg-zinc-800"
          >
            -
          </button>
          <button
            type="button"
            title="Fit to Workspace"
            onClick={() => onChangeZoom('fit')}
            className="cursor-pointer border-x border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            {zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
          <button
            type="button"
            title="Zoom In"
            onClick={() => {
              const next =
                zoomSteps.find((z) => z > currentNumericZoom) ?? zoomSteps[zoomSteps.length - 1]
              onChangeZoom(next)
            }}
            className="cursor-pointer px-2 py-1 text-zinc-300 hover:bg-zinc-800"
          >
            +
          </button>
          <button
            type="button"
            title="100% Zoom"
            onClick={() => onChangeZoom(1)}
            className="cursor-pointer border-l border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            100%
          </button>
        </div>
      </div>
    </div>
  )
}
