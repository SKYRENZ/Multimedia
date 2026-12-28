import { useMemo, useState } from 'react'
import type { MediaAsset } from '@shared/types'
import { useMediaStore } from '../store/mediaStore'
import { BulkImageImportModal } from './BulkImageImportModal'

export const SELAH_MEDIA_DRAG_TYPE = 'application/x-selah-media-id'

interface InspectorMediaTabProps {
  onInsertImage: (asset: MediaAsset) => void
  onSetBackground: (asset: MediaAsset) => void
}

export function InspectorMediaTab({
  onInsertImage,
  onSetBackground
}: InspectorMediaTabProps): React.JSX.Element {
  const assets = useMediaStore((s) => s.assets)
  const collections = useMediaStore((s) => s.collections)
  const isImporting = useMediaStore((s) => s.isImporting)
  const notice = useMediaStore((s) => s.notice)
  const importMedia = useMediaStore((s) => s.importMedia)
  const clearNotice = useMediaStore((s) => s.clearNotice)

  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<'all' | 'image' | 'video'>('all')
  const [folderFilter, setFolderFilter] = useState<string>('all')
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null)
  const [multiMode, setMultiMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkModalState, setBulkModalState] = useState<{
    assets: MediaAsset[]
    warnings: string[]
    skippedCount: number
  } | null>(null)

  const collectionNameMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const c of collections) map.set(c.id, c.name)
    return map
  }, [collections])

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets
      .filter((asset) => {
        if (kindFilter !== 'all' && asset.kind !== kindFilter) return false
        if (folderFilter === 'unfiled' && asset.collectionIds.length > 0) return false
        if (
          folderFilter !== 'all' &&
          folderFilter !== 'unfiled' &&
          !asset.collectionIds.includes(folderFilter)
        ) {
          return false
        }
        if (!q) return true
        if (asset.displayName.toLowerCase().includes(q)) return true
        if (asset.originalFilename.toLowerCase().includes(q)) return true
        if (asset.format.toLowerCase().includes(q)) return true
        if (asset.tags.some((t) => t.toLowerCase().includes(q))) return true
        if (
          asset.collectionIds.some((id) =>
            (collectionNameMap.get(id) ?? '').toLowerCase().includes(q)
          )
        ) {
          return true
        }
        return false
      })
      .sort((a, b) => b.createdAt - a.createdAt)
  }, [assets, kindFilter, folderFilter, query, collectionNameMap])

  const previewAsset = useMemo(
    () => assets.find((a) => a.id === previewAssetId) ?? null,
    [assets, previewAssetId]
  )

  const activeCollectionId =
    folderFilter !== 'all' && folderFilter !== 'unfiled' ? folderFilter : null

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      {/* Search + Import */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search media..."
          className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="button"
          disabled={isImporting}
          onClick={async () => {
            const res = await importMedia(activeCollectionId)
            if (!res || res.canceled) return
            const candidates = [
              ...res.importedAssets,
              ...res.skippedAssets
                .map((s) => res.catalog.assets.find((a) => a.id === s.existingAssetId))
                .filter((a): a is MediaAsset => Boolean(a))
            ].filter((a) => a.kind === 'image')
            if (candidates.length > 1) {
              setBulkModalState({
                assets: candidates,
                warnings: res.errors,
                skippedCount: res.skippedAssets.length
              })
            }
          }}
          className="shrink-0 cursor-pointer rounded border border-sky-500/40 bg-sky-600/20 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-600/30 disabled:opacity-50"
        >
          {isImporting ? 'Importing...' : '+ Import'}
        </button>
      </div>

      {/* Multi-select shortcut for creating slides from existing library images */}
      <div className="flex items-center justify-between gap-1 text-[10px]">
        <button
          type="button"
          onClick={() => {
            setMultiMode((prev) => !prev)
            setSelectedIds([])
          }}
          className={`cursor-pointer rounded border px-1.5 py-0.5 ${
            multiMode
              ? 'border-sky-500 bg-sky-500/20 text-sky-200'
              : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {multiMode ? 'Cancel Select' : 'Select Multiple'}
        </button>
        {multiMode && selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const chosen = assets.filter((a) => a.kind === 'image' && selectedIds.includes(a.id))
              if (chosen.length > 0) {
                setBulkModalState({ assets: chosen, warnings: [], skippedCount: 0 })
              }
            }}
            className="cursor-pointer rounded bg-sky-600 px-2 py-0.5 font-semibold text-white hover:bg-sky-500"
          >
            Create Slides ({selectedIds.length})
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-1">
        {(['all', 'image', 'video'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKindFilter(k)}
            className={`cursor-pointer rounded px-2 py-0.5 text-[10px] font-medium ${
              kindFilter === k
                ? 'bg-sky-600 text-white'
                : 'border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {k === 'all' ? 'All' : k === 'image' ? 'Images' : 'Videos'}
          </button>
        ))}

        <select
          aria-label="Filter by folder"
          value={folderFilter}
          onChange={(e) => setFolderFilter(e.target.value)}
          className="ml-auto max-w-[140px] rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[10px] text-zinc-300 focus:border-sky-500 focus:outline-none"
        >
          <option value="all">All Folders</option>
          <option value="unfiled">Unfiled</option>
          {collections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-2 rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-[10px] text-zinc-300">
          <span>{notice}</span>
          <button
            type="button"
            onClick={clearNotice}
            className="cursor-pointer text-zinc-500 hover:text-zinc-200"
          >
            ×
          </button>
        </div>
      )}

      {/* Selected Media Preview & Actions */}
      {previewAsset && (
        <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-950/80 p-2">
          <div className="overflow-hidden rounded border border-zinc-800 bg-black">
            {previewAsset.kind === 'image' ? (
              <img
                src={`stage-media://asset/${previewAsset.id}`}
                alt={previewAsset.displayName}
                className="aspect-video w-full object-contain"
              />
            ) : (
              <video
                src={`stage-media://asset/${previewAsset.id}`}
                muted
                loop
                controls
                playsInline
                className="aspect-video w-full bg-black"
              />
            )}
          </div>
          <div className="truncate text-[11px] font-medium text-zinc-200">
            {previewAsset.displayName}
          </div>
          <div className="flex gap-1.5">
            {previewAsset.kind === 'image' && (
              <button
                type="button"
                onClick={() => onInsertImage(previewAsset)}
                className="flex-1 cursor-pointer rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
              >
                Insert as Image
              </button>
            )}
            <button
              type="button"
              onClick={() => onSetBackground(previewAsset)}
              className="flex-1 cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
            >
              Set as Background
            </button>
          </div>
        </div>
      )}

      {/* Compact Thumbnail Grid */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {filteredAssets.length === 0 ? (
          <div className="rounded border border-dashed border-zinc-800 px-3 py-6 text-center text-[11px] text-zinc-500">
            No media found. Click + Import or drag images onto the slide canvas.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {filteredAssets.map((asset) => {
              const isSelected = multiMode
                ? selectedIds.includes(asset.id)
                : asset.id === previewAssetId
              return (
                <button
                  key={asset.id}
                  type="button"
                  draggable={!multiMode && asset.kind === 'image'}
                  onDragStart={(e) => {
                    if (multiMode || asset.kind !== 'image') return
                    e.dataTransfer.setData(SELAH_MEDIA_DRAG_TYPE, asset.id)
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => {
                    if (multiMode) {
                      if (asset.kind !== 'image') return
                      setSelectedIds((prev) =>
                        prev.includes(asset.id)
                          ? prev.filter((id) => id !== asset.id)
                          : [...prev, asset.id]
                      )
                      return
                    }
                    setPreviewAssetId(asset.id)
                  }}
                  title={
                    multiMode
                      ? asset.kind === 'image'
                        ? 'Click to select for bulk slide creation'
                        : 'Only images can be turned into slides'
                      : asset.kind === 'image'
                        ? `${asset.displayName} — Click to preview, or drag onto canvas`
                        : `${asset.displayName} — Click to preview`
                  }
                  className={`group overflow-hidden rounded border bg-zinc-950 text-left transition-colors ${
                    multiMode && asset.kind !== 'image' ? 'opacity-40' : ''
                  } ${
                    isSelected
                      ? 'border-sky-500 ring-1 ring-sky-500'
                      : 'border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-black">
                    <img
                      src={`stage-media://thumb/${asset.id}`}
                      alt={asset.displayName}
                      loading="lazy"
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-0.5 left-0.5 rounded bg-zinc-950/85 px-1 py-0.25 text-[8px] font-semibold uppercase text-zinc-300">
                      {asset.format}
                    </span>
                  </div>
                  <div className="truncate px-1.5 py-1 text-[10px] text-zinc-300">
                    {asset.displayName}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {bulkModalState && (
        <BulkImageImportModal
          isOpen
          assets={bulkModalState.assets}
          warnings={bulkModalState.warnings}
          skippedCount={bulkModalState.skippedCount}
          onClose={() => {
            setBulkModalState(null)
            setMultiMode(false)
            setSelectedIds([])
          }}
        />
      )}
    </div>
  )
}
