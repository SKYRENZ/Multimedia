import { memo, useMemo, useRef, useState } from 'react'
import type { MediaAsset, MediaCollection, Slide } from '@shared/types'
import { useMediaStore } from '../store/mediaStore'
import { useSlideStore } from '../store/slideStore'
import { MediaTransferModal } from './MediaTransferModal'

type LibraryFilter = 'all' | 'image' | 'video' | 'favorites' | 'unused' | `col:${string}`
type SortBy = 'date' | 'name' | 'size' | 'type'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

interface MediaCardProps {
  asset: MediaAsset
  isSelected: boolean
  usageCount: number
  onSelect: (id: string) => void
  onToggleFavorite: (asset: MediaAsset) => void
}

const MediaCard = memo(function MediaCard({
  asset,
  isSelected,
  usageCount,
  onSelect,
  onToggleFavorite
}: MediaCardProps): React.JSX.Element {
  const [thumbFailed, setThumbFailed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`group relative overflow-hidden rounded-md border bg-zinc-900/60 transition-colors ${
        isSelected ? 'border-sky-500 ring-1 ring-sky-500' : 'border-zinc-800 hover:border-zinc-700'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(asset.id)}
        className="block w-full cursor-pointer text-left"
      >
        <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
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
            <div className="flex h-full w-full flex-col items-center justify-center bg-zinc-950 text-zinc-400">
              <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                {asset.format} Image
              </span>
            </div>
          )}

          <span className="absolute bottom-1 left-1 rounded bg-zinc-950/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-300">
            {asset.format}
          </span>

          {usageCount > 0 && (
            <span className="absolute right-1 bottom-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
              {usageCount} slide{usageCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="p-2">
          <div className="truncate text-xs font-medium text-zinc-200">{asset.displayName}</div>
          <div className="mt-0.5 flex items-center justify-between text-[10px] text-zinc-500">
            <span>{formatBytes(asset.byteSize)}</span>
            {asset.width && asset.height ? (
              <span>
                {asset.width}×{asset.height}
              </span>
            ) : null}
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onToggleFavorite(asset)}
        title={asset.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        aria-label={asset.isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        className={`absolute top-1.5 right-1.5 cursor-pointer rounded px-1.5 py-0.5 text-xs transition-opacity ${
          asset.isFavorite
            ? 'bg-zinc-950/85 text-amber-400 opacity-100'
            : 'bg-zinc-950/75 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-amber-300'
        }`}
      >
        {asset.isFavorite ? '★' : '☆'}
      </button>
    </div>
  )
})

interface MediaLibraryViewProps {
  hasSelectedSlide: boolean
  liveSlide: Slide | null
  onApplyToSelectedSlide: (asset: MediaAsset) => void
  onRemoveBackgroundFromSelectedSlide: () => void
  onOpenTransferManager?: () => void
}

export function MediaLibraryView({
  hasSelectedSlide,
  liveSlide,
  onApplyToSelectedSlide,
  onRemoveBackgroundFromSelectedSlide,
  onOpenTransferManager
}: MediaLibraryViewProps): React.JSX.Element {
  const assets = useMediaStore((s) => s.assets)
  const collections = useMediaStore((s) => s.collections)
  const storage = useMediaStore((s) => s.storage)
  const isImporting = useMediaStore((s) => s.isImporting)
  const notice = useMediaStore((s) => s.notice)
  const importMedia = useMediaStore((s) => s.importMedia)
  const updateAsset = useMediaStore((s) => s.updateAsset)
  const deleteAsset = useMediaStore((s) => s.deleteAsset)
  const createCollection = useMediaStore((s) => s.createCollection)
  const renameCollection = useMediaStore((s) => s.renameCollection)
  const deleteCollection = useMediaStore((s) => s.deleteCollection)
  const clearCache = useMediaStore((s) => s.clearCache)
  const loadCatalog = useMediaStore((s) => s.loadCatalog)
  const clearNotice = useMediaStore((s) => s.clearNotice)

  const slides = useSlideStore((s) => s.slides)

  const [transferModalTab, setTransferModalTab] = useState<'export' | 'import' | null>(null)

  const [filter, setFilter] = useState<LibraryFilter>('all')
  const [sortBy, setSortBy] = useState<SortBy>('date')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null)
  const [newCollectionName, setNewCollectionName] = useState('')
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [tagInput, setTagInput] = useState('')
  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null)

  // Authoritative usage map derived from active slides + live snapshot
  const usageMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const slide of slides) {
      if (
        (slide.background.type === 'image' || slide.background.type === 'video') &&
        slide.background.imageAssetId
      ) {
        const id = slide.background.imageAssetId
        map.set(id, (map.get(id) ?? 0) + 1)
      }
      if (Array.isArray(slide.elements)) {
        for (const el of slide.elements) {
          if (el.type === 'image' && el.imageAssetId) {
            map.set(el.imageAssetId, (map.get(el.imageAssetId) ?? 0) + 1)
          }
        }
      }
    }
    return map
  }, [slides])

  const liveAssetId =
    liveSlide && (liveSlide.background.type === 'image' || liveSlide.background.type === 'video')
      ? liveSlide.background.imageAssetId
      : null

  const storageStats = useMemo(() => {
    let imageCount = 0
    let videoCount = 0
    let totalBytes = 0
    for (const asset of assets) {
      if (asset.kind === 'image') imageCount += 1
      else videoCount += 1
      totalBytes += asset.byteSize
    }
    return { total: assets.length, imageCount, videoCount, totalBytes }
  }, [assets])

  const collectionNameMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of collections) m.set(c.id, c.name)
    return m
  }, [collections])

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    const list = assets.filter((asset) => {
      if (filter === 'image' && asset.kind !== 'image') return false
      if (filter === 'video' && asset.kind !== 'video') return false
      if (filter === 'favorites' && !asset.isFavorite) return false
      if (filter === 'unused' && ((usageMap.get(asset.id) ?? 0) > 0 || liveAssetId === asset.id)) {
        return false
      }
      if (filter.startsWith('col:')) {
        const colId = filter.slice(4)
        if (!asset.collectionIds.includes(colId)) return false
      }

      if (!q) return true
      if (asset.displayName.toLowerCase().includes(q)) return true
      if (asset.originalFilename.toLowerCase().includes(q)) return true
      if (asset.kind.toLowerCase().includes(q) || asset.format.toLowerCase().includes(q))
        return true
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

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.displayName.localeCompare(b.displayName)
        case 'size':
          return b.byteSize - a.byteSize
        case 'type':
          return a.kind.localeCompare(b.kind) || a.displayName.localeCompare(b.displayName)
        case 'date':
        default:
          return b.createdAt - a.createdAt
      }
    })
  }, [assets, filter, sortBy, searchQuery, usageMap, liveAssetId, collectionNameMap])

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? null,
    [assets, selectedAssetId]
  )

  const handleSelectAsset = (id: string): void => {
    if (videoPreviewRef.current) {
      videoPreviewRef.current.pause()
    }
    setSelectedAssetId(id)
    setDisplayNameDraft(null)
    setConfirmDeleteId(null)
    setPreviewError(null)
  }

  const activeCollectionId = filter.startsWith('col:') ? filter.slice(4) : null

  const handleCreateCollection = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!newCollectionName.trim()) return
    await createCollection(newCollectionName)
    setNewCollectionName('')
  }

  const handleRenameSubmit = async (col: MediaCollection): Promise<void> => {
    if (renameDraft.trim() && renameDraft.trim() !== col.name) {
      await renameCollection(col.id, renameDraft)
    }
    setRenamingCollectionId(null)
  }

  const handleAddTag = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!selectedAsset) return
    const nextTag = tagInput.trim()
    if (!nextTag) return
    if (!selectedAsset.tags.includes(nextTag)) {
      void updateAsset(selectedAsset.id, { tags: [...selectedAsset.tags, nextTag] })
    }
    setTagInput('')
  }

  const handleConfirmDelete = async (): Promise<void> => {
    if (!selectedAsset) return
    const referencedIds = Array.from(usageMap.keys())
    const deleted = await deleteAsset(selectedAsset.id, referencedIds)
    setConfirmDeleteId(null)
    if (deleted) {
      setSelectedAssetId(null)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-zinc-950 text-zinc-100">
      {/* LEFT SIDEBAR: Filters, Collections, Storage */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/70">
        <div className="flex-1 space-y-5 overflow-y-auto p-3">
          <div className="space-y-1">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Library
            </div>
            {(
              [
                { id: 'all', label: 'All Media', count: storageStats.total },
                { id: 'image', label: 'Images', count: storageStats.imageCount },
                { id: 'video', label: 'Videos', count: storageStats.videoCount },
                {
                  id: 'favorites',
                  label: 'Favorites',
                  count: assets.filter((a) => a.isFavorite).length
                },
                {
                  id: 'unused',
                  label: 'Unused Media',
                  count: assets.filter(
                    (a) => (usageMap.get(a.id) ?? 0) === 0 && liveAssetId !== a.id
                  ).length
                }
              ] as { id: LibraryFilter; label: string; count: number }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs ${
                  filter === item.id
                    ? 'bg-sky-600 font-semibold text-white'
                    : 'text-zinc-300 hover:bg-zinc-800'
                }`}
              >
                <span>{item.label}</span>
                <span className="text-[11px] opacity-75">{item.count}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2 border-t border-zinc-800 pt-3">
            <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Collections
            </div>

            <form onSubmit={(e) => void handleCreateCollection(e)} className="flex gap-1">
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New collection..."
                className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
              >
                +
              </button>
            </form>

            <div className="space-y-1">
              {collections.map((col) => {
                const colFilter: LibraryFilter = `col:${col.id}`
                const count = assets.filter((a) => a.collectionIds.includes(col.id)).length
                const isActive = filter === colFilter

                if (renamingCollectionId === col.id) {
                  return (
                    <form
                      key={col.id}
                      onSubmit={(e) => {
                        e.preventDefault()
                        void handleRenameSubmit(col)
                      }}
                      className="flex gap-1 px-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void handleRenameSubmit(col)}
                        className="min-w-0 flex-1 rounded border border-sky-500 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:outline-none"
                      />
                    </form>
                  )
                }

                return (
                  <div
                    key={col.id}
                    className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs ${
                      isActive
                        ? 'bg-sky-600 font-semibold text-white'
                        : 'text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setFilter(colFilter)}
                      className="min-w-0 flex-1 cursor-pointer truncate text-left"
                    >
                      {col.name}
                    </button>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] opacity-75">{count}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingCollectionId(col.id)
                          setRenameDraft(col.name)
                        }}
                        title="Rename collection"
                        className="cursor-pointer rounded px-1 text-[10px] opacity-0 group-hover:opacity-100 hover:bg-zinc-700"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isActive) setFilter('all')
                          void deleteCollection(col.id)
                        }}
                        title="Delete collection (keeps media files)"
                        className="cursor-pointer rounded px-1 text-[11px] opacity-0 group-hover:opacity-100 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Storage Summary: Permanent Media vs Temporary Cache */}
        <div className="space-y-2 border-t border-zinc-800 bg-zinc-900 p-3 text-[11px] text-zinc-400">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Media Storage
          </div>
          <div className="flex justify-between">
            <span>Total ({storage.imageCount + storage.videoCount})</span>
            <span className="font-medium text-zinc-200">
              {formatBytes(storage.totalMediaBytes)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Images ({storage.imageCount})</span>
            <span className="text-zinc-300">{formatBytes(storage.imageBytes)}</span>
          </div>
          <div className="flex justify-between">
            <span>Videos ({storage.videoCount})</span>
            <span className="text-zinc-300">{formatBytes(storage.videoBytes)}</span>
          </div>

          <div className="border-t border-zinc-800 pt-2">
            <div className="flex items-center justify-between">
              <span>Temporary Cache</span>
              <span className="text-zinc-300">{formatBytes(storage.cacheBytes)}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                const activeIds = liveAssetId ? [liveAssetId] : []
                void clearCache(activeIds)
              }}
              disabled={storage.cacheBytes === 0}
              className="mt-1.5 w-full cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear Thumbnail Cache
            </button>
          </div>

          <div className="space-y-1.5 border-t border-zinc-800 pt-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Library Transfer (.selah)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTransferModalTab('export')}
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Export
              </button>
              <button
                type="button"
                onClick={() => setTransferModalTab('import')}
                className="cursor-pointer rounded border border-sky-500/40 bg-sky-600/20 px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-600/30"
              >
                Import
              </button>
            </div>
            {onOpenTransferManager && (
              <button
                type="button"
                onClick={onOpenTransferManager}
                className="w-full cursor-pointer rounded border border-zinc-700/80 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
              >
                Import &amp; Export Manager
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* MAIN AREA: Search, Sort, Grid */}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden border-r border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-800 bg-zinc-900/40 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, filename, tags, or collection..."
              className="w-full max-w-sm rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
            <select
              aria-label="Sort media by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
            >
              <option value="date">Date Imported</option>
              <option value="name">Name</option>
              <option value="size">File Size</option>
              <option value="type">Media Type</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => void importMedia(activeCollectionId)}
            disabled={isImporting}
            className="cursor-pointer rounded-md bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isImporting
              ? 'Importing...'
              : activeCollectionId
                ? '+ Import to Collection'
                : '+ Import Media'}
          </button>
        </div>

        {notice && (
          <div className="flex items-center justify-between border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            <span>{notice}</span>
            <button
              type="button"
              onClick={clearNotice}
              className="cursor-pointer font-medium text-amber-300 hover:text-amber-100"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {filteredAssets.length === 0 ? (
            <div className="flex h-full min-h-48 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 p-8 text-center">
              <p className="text-sm font-medium text-zinc-300">No Media Found</p>
              <p className="mt-1 text-xs text-zinc-500">
                Import PNG, JPG, WebP, GIF, BMP, AVIF, MP4, WebM, or decodable MOV files to build
                your library.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {filteredAssets.map((asset) => (
                <MediaCard
                  key={asset.id}
                  asset={asset}
                  isSelected={asset.id === selectedAssetId}
                  usageCount={usageMap.get(asset.id) ?? 0}
                  onSelect={handleSelectAsset}
                  onToggleFavorite={(a) => void updateAsset(a.id, { isFavorite: !a.isFavorite })}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT PANEL: Preview, Metadata, Collections, Tags, Actions */}
      <aside className="flex w-80 shrink-0 flex-col bg-zinc-900/70 lg:w-96">
        <div className="border-b border-zinc-800 px-3.5 py-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Media Details
          </span>
        </div>

        {selectedAsset ? (
          <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
            {/* Preview */}
            <div className="overflow-hidden rounded-md border border-zinc-800 bg-black">
              {selectedAsset.kind === 'image' ? (
                <img
                  key={selectedAsset.id}
                  src={`stage-media://asset/${selectedAsset.id}`}
                  alt={selectedAsset.displayName}
                  onError={() => setPreviewError('Image file could not be loaded.')}
                  className="aspect-video w-full object-contain"
                />
              ) : (
                <video
                  key={selectedAsset.id}
                  ref={videoPreviewRef}
                  src={`stage-media://asset/${selectedAsset.id}`}
                  controls
                  muted
                  playsInline
                  onLoadedMetadata={(e) => {
                    const el = e.currentTarget
                    if (
                      selectedAsset.duration === null ||
                      selectedAsset.width === null ||
                      selectedAsset.height === null
                    ) {
                      void updateAsset(selectedAsset.id, {
                        duration: Number.isFinite(el.duration) ? el.duration : null,
                        width: el.videoWidth || null,
                        height: el.videoHeight || null
                      })
                    }
                  }}
                  onError={() => setPreviewError('Video codec or file could not be played.')}
                  className="aspect-video w-full bg-black"
                />
              )}
            </div>

            {previewError && (
              <div className="rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                {previewError}
              </div>
            )}

            {/* Quick Apply Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!hasSelectedSlide}
                onClick={() => onApplyToSelectedSlide(selectedAsset)}
                title={
                  hasSelectedSlide
                    ? 'Apply to selected slide preview (does not change Live)'
                    : 'Select a slide in Presentation view first'
                }
                className="cursor-pointer rounded-md bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                Apply as Background
              </button>
              <button
                type="button"
                disabled={!hasSelectedSlide}
                onClick={onRemoveBackgroundFromSelectedSlide}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Remove Background
              </button>
            </div>

            {/* Display Name */}
            <div className="space-y-1">
              <label htmlFor="media-display-name" className="block text-[11px] text-zinc-400">
                Display Name
              </label>
              <input
                id="media-display-name"
                type="text"
                value={displayNameDraft ?? selectedAsset.displayName}
                onChange={(e) => setDisplayNameDraft(e.target.value)}
                onBlur={() => {
                  if (displayNameDraft !== null && displayNameDraft.trim()) {
                    void updateAsset(selectedAsset.id, { displayName: displayNameDraft.trim() })
                  }
                  setDisplayNameDraft(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && displayNameDraft !== null && displayNameDraft.trim()) {
                    void updateAsset(selectedAsset.id, { displayName: displayNameDraft.trim() })
                    setDisplayNameDraft(null)
                    e.currentTarget.blur()
                  }
                }}
                className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {/* Metadata */}
            <div className="space-y-1.5 rounded-md border border-zinc-800 bg-zinc-950/60 p-2.5 text-[11px] text-zinc-400">
              <div className="flex justify-between gap-2">
                <span>Original File</span>
                <span className="truncate text-zinc-200">{selectedAsset.originalFilename}</span>
              </div>
              <div className="flex justify-between">
                <span>Format / Type</span>
                <span className="text-zinc-200">
                  {selectedAsset.format} ({selectedAsset.kind})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Size</span>
                <span className="text-zinc-200">{formatBytes(selectedAsset.byteSize)}</span>
              </div>
              <div className="flex justify-between">
                <span>Resolution</span>
                <span className="text-zinc-200">
                  {selectedAsset.width && selectedAsset.height
                    ? `${selectedAsset.width}×${selectedAsset.height}`
                    : '—'}
                </span>
              </div>
              {selectedAsset.kind === 'video' && (
                <div className="flex justify-between">
                  <span>Duration</span>
                  <span className="text-zinc-200">{formatDuration(selectedAsset.duration)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Usage</span>
                <span className="text-zinc-200">
                  {(usageMap.get(selectedAsset.id) ?? 0) > 0
                    ? `Used by ${usageMap.get(selectedAsset.id)} slide(s)`
                    : liveAssetId === selectedAsset.id
                      ? 'Currently Live'
                      : 'Not currently referenced'}
                </span>
              </div>
            </div>

            {/* Collections Membership */}
            {collections.length > 0 && (
              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-zinc-400">Collections</span>
                <div className="flex flex-wrap gap-1.5">
                  {collections.map((col) => {
                    const included = selectedAsset.collectionIds.includes(col.id)
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => {
                          const nextIds = included
                            ? selectedAsset.collectionIds.filter((id) => id !== col.id)
                            : [...selectedAsset.collectionIds, col.id]
                          void updateAsset(selectedAsset.id, { collectionIds: nextIds })
                        }}
                        className={`cursor-pointer rounded border px-2 py-0.5 text-[11px] ${
                          included
                            ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                            : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {included ? '✓ ' : '+ '}
                        {col.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Tags */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-zinc-400">Tags</span>
              <form onSubmit={handleAddTag} className="flex gap-1.5">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder="Add tag (e.g. Worship, Nature)..."
                  className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  Add
                </button>
              </form>
              {selectedAsset.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedAsset.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() =>
                          void updateAsset(selectedAsset.id, {
                            tags: selectedAsset.tags.filter((t) => t !== tag)
                          })
                        }
                        className="cursor-pointer text-zinc-400 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Safe Deletion */}
            <div className="border-t border-zinc-800 pt-3">
              {confirmDeleteId === selectedAsset.id ? (
                <div className="space-y-2 rounded border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                  <p>Permanently delete &quot;{selectedAsset.displayName}&quot; from disk?</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConfirmDelete()}
                      className="cursor-pointer rounded bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedAsset.id)}
                  className="w-full cursor-pointer rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  Delete Asset
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-zinc-500">
            Select a media asset to preview it, edit metadata, or apply it to a slide.
          </div>
        )}
      </aside>

      {transferModalTab && (
        <MediaTransferModal
          initialTab={transferModalTab}
          onImportComplete={() => {
            void loadCatalog()
          }}
          onClose={() => setTransferModalTab(null)}
        />
      )}
    </div>
  )
}
