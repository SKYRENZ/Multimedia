import { memo, useMemo, useState } from 'react'
import type { BackgroundFit, BackgroundType, MediaAsset, SlideBackground } from '@shared/types'
import { useMediaStore } from '../store/mediaStore'
import { useSlideStore, type BackgroundPatch } from '../store/slideStore'
import { ColorControl } from './ColorControl'

interface PickerMediaCardProps {
  asset: MediaAsset
  isSelected: boolean
  onApply: () => void
  onDelete: () => void
}

const PickerMediaCard = memo(function PickerMediaCard({
  asset,
  isSelected,
  onApply,
  onDelete
}: PickerMediaCardProps): React.JSX.Element {
  const [thumbFailed, setThumbFailed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`group relative overflow-hidden rounded-md border bg-zinc-950 ${
        isSelected ? 'border-sky-500 ring-1 ring-sky-500' : 'border-zinc-800 hover:border-zinc-700'
      }`}
    >
      <button
        type="button"
        onClick={onApply}
        title={`Apply ${asset.displayName}`}
        className="block w-full cursor-pointer text-left"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
          {asset.kind === 'video' && isHovered ? (
            <video
              src={`stage-media://asset/${asset.id}`}
              autoPlay
              loop
              muted
              playsInline
              className="h-full w-full object-cover"
            />
          ) : !thumbFailed ? (
            <img
              src={`stage-media://thumb/${asset.id}`}
              alt={asset.displayName}
              loading="lazy"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : asset.kind === 'video' ? (
            <video
              src={`stage-media://asset/${asset.id}#t=0.5`}
              muted
              preload="metadata"
              playsInline
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-zinc-950 text-zinc-400">
              <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-sky-300">
                {asset.format}
              </span>
            </div>
          )}

          {asset.kind === 'video' && (
            <span className="absolute bottom-1 left-1 rounded bg-zinc-950/80 px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wider text-sky-300">
              {asset.format}
            </span>
          )}
        </div>
        <div className="truncate px-1.5 py-1 text-[10px] text-zinc-300">{asset.displayName}</div>
      </button>

      <button
        type="button"
        onClick={onDelete}
        title={`Delete ${asset.displayName}`}
        aria-label={`Delete ${asset.displayName}`}
        className="absolute top-1 right-1 cursor-pointer rounded bg-zinc-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-600 hover:text-white"
      >
        ×
      </button>
    </div>
  )
})

interface BackgroundPanelProps {
  background: SlideBackground
  isImageError: boolean
  onUpdateBackground: (patch: BackgroundPatch) => void
}

type PickerFilter = 'all' | 'image' | 'video' | 'favorites'

export function BackgroundPanel({
  background,
  isImageError,
  onUpdateBackground
}: BackgroundPanelProps): React.JSX.Element {
  const assets = useMediaStore((s) => s.assets)
  const isImporting = useMediaStore((s) => s.isImporting)
  const notice = useMediaStore((s) => s.notice)
  const importMedia = useMediaStore((s) => s.importMedia)
  const deleteAsset = useMediaStore((s) => s.deleteAsset)
  const clearNotice = useMediaStore((s) => s.clearNotice)
  const slides = useSlideStore((s) => s.slides)

  const [pickerSearch, setPickerSearch] = useState('')
  const [pickerFilter, setPickerFilter] = useState<PickerFilter>('all')

  const isMediaMode = background.type === 'image' || background.type === 'video'

  const filteredAssets = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase()
    return assets.filter((asset) => {
      if (pickerFilter === 'image' && asset.kind !== 'image') return false
      if (pickerFilter === 'video' && asset.kind !== 'video') return false
      if (pickerFilter === 'favorites' && !asset.isFavorite) return false
      if (!q) return true
      return (
        asset.displayName.toLowerCase().includes(q) ||
        asset.originalFilename.toLowerCase().includes(q) ||
        asset.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [assets, pickerSearch, pickerFilter])

  const handleDeleteAsset = (assetId: string): void => {
    const referencedIds = slides
      .filter(
        (s) =>
          (s.background.type === 'image' || s.background.type === 'video') &&
          s.background.imageAssetId !== null
      )
      .map((s) => s.background.imageAssetId as string)
    void deleteAsset(assetId, referencedIds)
  }

  return (
    <div className="space-y-4">
      {/* Background Type */}
      <div className="space-y-1">
        <span className="block text-[11px] font-medium text-zinc-400">Background Type</span>
        <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
          {(['solid', 'image', 'video'] as BackgroundType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => onUpdateBackground({ type })}
              className={`cursor-pointer rounded py-1 text-xs capitalize ${
                background.type === type
                  ? 'bg-sky-600 font-semibold text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {type === 'solid' ? 'Solid' : type === 'image' ? 'Image' : 'Video'}
            </button>
          ))}
        </div>
      </div>

      {/* Solid Color + Restore Black */}
      <div className="space-y-2">
        <ColorControl
          id="slide-bg-color-input"
          label={isMediaMode ? 'Base / Fallback Color' : 'Background Color'}
          value={background.color}
          onChange={(hex) => onUpdateBackground({ color: hex })}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateBackground({
                type: 'solid',
                color: '#000000',
                imageAssetId: null,
                overlay: { enabled: false, opacity: 0 }
              })
            }
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700"
          >
            Restore Default Black
          </button>
          {isMediaMode && background.imageAssetId && (
            <button
              type="button"
              onClick={() => onUpdateBackground({ type: 'solid', imageAssetId: null })}
              className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700"
            >
              Remove Media
            </button>
          )}
        </div>
      </div>

      {/* Missing / Corrupted Media Warning */}
      {isMediaMode && background.imageAssetId && isImageError && (
        <div
          role="alert"
          className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200"
        >
          Selected background media could not be loaded. Falling back to slide background color.
        </div>
      )}

      {/* Fitting & Opacity */}
      {isMediaMode && (
        <div className="space-y-3 border-t border-zinc-800 pt-3">
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-zinc-400">Media Fit Mode</span>
            <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
              {(['cover', 'contain', 'stretch'] as BackgroundFit[]).map((fit) => (
                <button
                  key={fit}
                  type="button"
                  onClick={() => onUpdateBackground({ fit })}
                  className={`cursor-pointer rounded py-1 text-xs capitalize ${
                    background.fit === fit
                      ? 'bg-sky-600 font-semibold text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {fit}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="image-opacity-slider" className="font-medium text-zinc-400">
                Media Opacity
              </label>
              <span className="font-mono text-zinc-300">{background.imageOpacity}%</span>
            </div>
            <input
              id="image-opacity-slider"
              type="range"
              min={0}
              max={100}
              value={background.imageOpacity}
              onChange={(e) => onUpdateBackground({ imageOpacity: Number(e.target.value) })}
              className="w-full cursor-pointer accent-sky-500"
            />
          </div>
        </div>
      )}

      {/* Color Overlay */}
      <div className="space-y-2.5 border-t border-zinc-800 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-400">Background Overlay</span>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={background.overlay.enabled}
              onChange={(e) =>
                onUpdateBackground({
                  overlay: {
                    enabled: e.target.checked,
                    opacity:
                      e.target.checked && background.overlay.opacity === 0
                        ? 40
                        : background.overlay.opacity
                  }
                })
              }
              className="cursor-pointer accent-sky-500"
            />
            Enable
          </label>
        </div>

        {background.overlay.enabled && (
          <div className="space-y-2.5">
            <ColorControl
              id="overlay-color-input"
              label="Overlay Color"
              value={background.overlay.color}
              onChange={(hex) => onUpdateBackground({ overlay: { color: hex } })}
            />
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="overlay-opacity-slider" className="font-medium text-zinc-400">
                  Overlay Opacity
                </label>
                <span className="font-mono text-zinc-300">{background.overlay.opacity}%</span>
              </div>
              <input
                id="overlay-opacity-slider"
                type="range"
                min={0}
                max={100}
                value={background.overlay.opacity}
                onChange={(e) =>
                  onUpdateBackground({ overlay: { opacity: Number(e.target.value) } })
                }
                className="w-full cursor-pointer accent-sky-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* Unified Media Picker */}
      <div className="space-y-2.5 border-t border-zinc-800 pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-400">
            Media Library ({assets.length})
          </span>
          <button
            type="button"
            onClick={() => void importMedia(null)}
            disabled={isImporting}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isImporting ? 'Importing...' : '+ Import'}
          </button>
        </div>

        <input
          type="search"
          value={pickerSearch}
          onChange={(e) => setPickerSearch(e.target.value)}
          placeholder="Filter media or tags..."
          className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
        />

        <div className="grid grid-cols-4 gap-1 rounded border border-zinc-800 bg-zinc-950 p-0.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'image', label: 'Img' },
              { id: 'video', label: 'Vid' },
              { id: 'favorites', label: '★' }
            ] as { id: PickerFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPickerFilter(f.id)}
              className={`cursor-pointer rounded py-0.5 text-[10px] ${
                pickerFilter === f.id
                  ? 'bg-zinc-800 font-semibold text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {notice && (
          <div className="flex items-start justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            <span>{notice}</span>
            <button
              type="button"
              onClick={clearNotice}
              className="shrink-0 cursor-pointer font-medium text-amber-300 hover:text-amber-100"
            >
              ×
            </button>
          </div>
        )}

        {filteredAssets.length === 0 ? (
          <div className="rounded-md border border-dashed border-zinc-800 p-3 text-center text-[11px] text-zinc-500">
            No matching media assets.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filteredAssets.map((asset) => {
              const isSelected = isMediaMode && background.imageAssetId === asset.id

              return (
                <PickerMediaCard
                  key={asset.id}
                  asset={asset}
                  isSelected={isSelected}
                  onApply={() =>
                    onUpdateBackground({
                      type: asset.kind === 'video' ? 'video' : 'image',
                      imageAssetId: asset.id
                    })
                  }
                  onDelete={() => handleDeleteAsset(asset.id)}
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
