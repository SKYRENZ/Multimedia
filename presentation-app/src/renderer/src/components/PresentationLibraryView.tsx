import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  DeckTransferProgress,
  SavedPresentationMeta,
  SavedPresentationRecord,
  Slide
} from '@shared/types'
import { usePresentationLibraryStore } from '../store/presentationLibraryStore'
import { useMediaStore } from '../store/mediaStore'
import { SlideRenderer } from './SlideRenderer'
import { SavePresentationModal } from './SavePresentationModal'
import { DeckTransferModal } from './DeckTransferModal'

type FilterKind = 'all' | 'favorites' | `cat:${string}`
type SortKey = 'updated' | 'name' | 'slides'

interface PresentationLibraryViewProps {
  onOpenPresentation: (record: SavedPresentationRecord) => void
  onCreateNewPresentation: () => void
  onSaveCurrentPresentation: () => void
  onOpenImportPptx?: () => void
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}

export function PresentationLibraryView({
  onOpenPresentation,
  onCreateNewPresentation,
  onSaveCurrentPresentation,
  onOpenImportPptx
}: PresentationLibraryViewProps): React.JSX.Element {
  const status = usePresentationLibraryStore((s) => s.status)
  const presentations = usePresentationLibraryStore((s) => s.presentations)
  const categories = usePresentationLibraryStore((s) => s.categories)
  const error = usePresentationLibraryStore((s) => s.error)
  const activePresentationId = usePresentationLibraryStore((s) => s.activePresentationId)
  const loadLibrary = usePresentationLibraryStore((s) => s.loadLibrary)
  const loadSavedPresentationRecord = usePresentationLibraryStore(
    (s) => s.loadSavedPresentationRecord
  )
  const updatePresentationMeta = usePresentationLibraryStore((s) => s.updatePresentationMeta)
  const duplicatePresentation = usePresentationLibraryStore((s) => s.duplicatePresentation)
  const deletePresentation = usePresentationLibraryStore((s) => s.deletePresentation)
  const createCategory = usePresentationLibraryStore((s) => s.createCategory)
  const loadMediaCatalog = useMediaStore((s) => s.loadCatalog)

  const [filter, setFilter] = useState<FilterKind>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortKey>('updated')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [inspectedRecord, setInspectedRecord] = useState<SavedPresentationRecord | null>(null)
  const [coverSlides, setCoverSlides] = useState<Record<string, Slide | null>>({})
  const requestedCoversRef = useRef<Set<string>>(new Set())
  const [contextMenu, setContextMenu] = useState<{
    id: string
    x: number
    y: number
  } | null>(null)
  const [editingMetaTarget, setEditingMetaTarget] = useState<SavedPresentationMeta | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SavedPresentationMeta | null>(null)
  const [newCategoryInput, setNewCategoryInput] = useState('')
  const [showCategoryInput, setShowCategoryInput] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [exportProgress, setExportProgress] = useState<DeckTransferProgress | null>(null)
  const [importModalPath, setImportModalPath] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    const unsub = window.api.onDeckTransferProgress((p) => {
      if (p.operation === 'export') {
        setExportProgress(p)
      }
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    void loadLibrary()
  }, [loadLibrary])

  useEffect(() => {
    if (!contextMenu) return
    const close = (): void => setContextMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [contextMenu])

  const selectedMeta = useMemo(
    () => presentations.find((p) => p.id === selectedId) ?? null,
    [presentations, selectedId]
  )

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    loadSavedPresentationRecord(selectedId).then((res) => {
      if (cancelled) return
      if (res.ok && res.record) {
        setInspectedRecord(res.record)
        const firstSlide = res.record.slides[0] ?? null
        setCoverSlides((prev) =>
          prev[selectedId] === firstSlide ? prev : { ...prev, [selectedId]: firstSlide }
        )
      } else {
        setInspectedRecord(null)
        if (res.error) setActionError(res.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [selectedId, loadSavedPresentationRecord])

  const inspectLoading = Boolean(selectedId && inspectedRecord?.id !== selectedId)

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const p of presentations) {
      map.set(p.category, (map.get(p.category) ?? 0) + 1)
    }
    return map
  }, [presentations])

  const favoriteCount = useMemo(
    () => presentations.filter((p) => p.favorite).length,
    [presentations]
  )

  const filteredPresentations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = presentations.filter((p) => {
      if (filter === 'favorites' && !p.favorite) return false
      if (filter.startsWith('cat:') && p.category !== filter.slice(4)) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      )
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'slides') return b.slideCount - a.slideCount
      return b.updatedAt - a.updatedAt
    })
  }, [presentations, filter, searchQuery, sortBy])

  // Load the real first slide for each visible card so Library covers always
  // reflect current media/backgrounds via SlideRenderer (instead of stale saved PNGs).
  useEffect(() => {
    let cancelled = false
    const pending = filteredPresentations.filter((item) => {
      const key = `${item.id}:${item.updatedAt}`
      return item.slideCount > 0 && !requestedCoversRef.current.has(key)
    })
    if (pending.length === 0) return

    const loadCovers = async (): Promise<void> => {
      for (const item of pending) {
        if (cancelled) return
        const key = `${item.id}:${item.updatedAt}`
        if (requestedCoversRef.current.has(key)) continue
        const res = await loadSavedPresentationRecord(item.id)
        if (cancelled) return
        if (res.ok && res.record) {
          requestedCoversRef.current.add(key)
          const firstSlide = res.record.slides[0] ?? null
          setCoverSlides((prev) => ({ ...prev, [item.id]: firstSlide }))
        }
      }
    }
    void loadCovers()

    return () => {
      cancelled = true
    }
  }, [filteredPresentations, loadSavedPresentationRecord])

  const handleOpenById = async (id: string): Promise<void> => {
    setActionError(null)
    if (inspectedRecord && inspectedRecord.id === id) {
      onOpenPresentation(inspectedRecord)
      return
    }
    const res = await loadSavedPresentationRecord(id)
    if (res.ok && res.record) {
      onOpenPresentation(res.record)
    } else {
      setActionError(res.error ?? 'Failed to open presentation.')
    }
  }

  const handleAddCategory = async (): Promise<void> => {
    const trimmed = newCategoryInput.trim()
    if (!trimmed) return
    const res = await createCategory(trimmed)
    if (res.ok) {
      setNewCategoryInput('')
      setShowCategoryInput(false)
      setFilter(`cat:${trimmed}`)
    } else if (res.error) {
      setActionError(res.error)
    }
  }

  const contextMeta = contextMenu
    ? (presentations.find((p) => p.id === contextMenu.id) ?? null)
    : null

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Left Sidebar: Filters & Categories */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/50 p-3">
        <div className="mb-3 space-y-1.5">
          <button
            type="button"
            onClick={onCreateNewPresentation}
            className="w-full cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            + New Presentation
          </button>
          <button
            type="button"
            onClick={onSaveCurrentPresentation}
            className="w-full cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Save Active Deck
          </button>
          <button
            type="button"
            onClick={() => setImportModalPath(null)}
            className="w-full cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-600/25"
          >
            Import (.selahdeck)
          </button>
          {onOpenImportPptx && (
            <button
              type="button"
              onClick={onOpenImportPptx}
              className="w-full cursor-pointer rounded-md border border-amber-500/40 bg-amber-600/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-600/25"
            >
              + Import PPTX
            </button>
          )}
        </div>

        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-xs ${
              filter === 'all'
                ? 'bg-zinc-800 font-semibold text-zinc-100'
                : 'text-zinc-400 hover:bg-zinc-800/50'
            }`}
          >
            <span>All Presentations</span>
            <span className="text-[11px] text-zinc-500">{presentations.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setFilter('favorites')}
            className={`flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-xs ${
              filter === 'favorites'
                ? 'bg-zinc-800 font-semibold text-zinc-100'
                : 'text-zinc-400 hover:bg-zinc-800/50'
            }`}
          >
            <span>Favorites</span>
            <span className="text-[11px] text-zinc-500">{favoriteCount}</span>
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between px-1">
          <span className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
            Categories
          </span>
          <button
            type="button"
            onClick={() => setShowCategoryInput((prev) => !prev)}
            className="cursor-pointer text-[11px] text-sky-400 hover:text-sky-300"
            title="Create Category"
          >
            +
          </button>
        </div>

        {showCategoryInput && (
          <div className="mt-1.5 flex gap-1">
            <input
              type="text"
              value={newCategoryInput}
              onChange={(e) => setNewCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddCategory()
              }}
              placeholder="Category..."
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleAddCategory()}
              className="cursor-pointer rounded bg-sky-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-500"
            >
              Add
            </button>
          </div>
        )}

        <div className="mt-1.5 flex-1 space-y-0.5 overflow-y-auto">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(`cat:${cat}`)}
              className={`flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                filter === `cat:${cat}`
                  ? 'bg-zinc-800 font-semibold text-zinc-100'
                  : 'text-zinc-400 hover:bg-zinc-800/50'
              }`}
            >
              <span className="truncate">{cat}</span>
              <span className="text-[11px] text-zinc-500">{categoryCounts.get(cat) ?? 0}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Center: Search, Sort & Presentation Cards */}
      <section
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined
          if (file?.path && file.path.toLowerCase().endsWith('.selahdeck')) {
            e.preventDefault()
            setImportModalPath(file.path)
          }
        }}
        className="flex min-w-0 flex-1 flex-col overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search presentations by title, category, description, or tag..."
            className="min-w-[220px] flex-1 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="updated">Sort: Recently Modified</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="slides">Sort: Slide Count</option>
          </select>
        </div>

        {(error || actionError) && (
          <div className="mx-4 mt-3 rounded border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            {actionError ?? error}
          </div>
        )}

        {actionNotice && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
            <span className="truncate">{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="ml-2 cursor-pointer text-emerald-300 hover:text-white"
            >
              ×
            </button>
          </div>
        )}

        {exportProgress && exportProgress.percent < 100 && (
          <div className="mx-4 mt-3 rounded border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-200">
            <div className="mb-1 flex justify-between">
              <span>{exportProgress.stage}</span>
              <span>{exportProgress.percent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-sky-500 transition-all"
                style={{ width: `${exportProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {status === 'loading' ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Loading presentation library...
            </div>
          ) : filteredPresentations.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <p className="text-sm font-medium text-zinc-300">No saved presentations found</p>
              <p className="max-w-sm text-xs text-zinc-500">
                Save your active slide deck from the toolbar or click &ldquo;Save Active Deck&rdquo;
                to build your reusable library.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredPresentations.map((item) => {
                const isSelected = selectedId === item.id
                const isActive = activePresentationId === item.id
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    onDoubleClick={() => void handleOpenById(item.id)}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setSelectedId(item.id)
                      setContextMenu({ id: item.id, x: e.clientX, y: e.clientY })
                    }}
                    className={`group cursor-pointer overflow-hidden rounded-lg border bg-zinc-900/70 transition-colors ${
                      isSelected
                        ? 'border-sky-500 ring-1 ring-sky-500'
                        : 'border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
                      {coverSlides[item.id] ? (
                        <SlideRenderer
                          slide={coverSlides[item.id]}
                          mode="thumbnail"
                          className="h-full w-full"
                        />
                      ) : item.hasThumbnail ? (
                        <img
                          src={`stage-media://library-thumb/${item.id}?t=${item.updatedAt}`}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-zinc-600">
                          {item.slideCount} {item.slideCount === 1 ? 'Slide' : 'Slides'}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void updatePresentationMeta(item.id, { favorite: !item.favorite })
                        }}
                        title={item.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
                        className={`absolute top-1.5 right-1.5 cursor-pointer rounded bg-zinc-950/80 px-1.5 py-0.5 text-xs ${
                          item.favorite ? 'text-amber-400' : 'text-zinc-400 hover:text-amber-300'
                        }`}
                      >
                        {item.favorite ? '★' : '☆'}
                      </button>

                      {isActive && (
                        <span className="absolute top-1.5 left-1.5 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Open
                        </span>
                      )}

                      <span className="absolute right-1.5 bottom-1.5 rounded bg-zinc-950/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200">
                        {item.slideCount} {item.slideCount === 1 ? 'slide' : 'slides'}
                      </span>
                    </div>

                    <div className="p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-xs font-semibold text-zinc-100">
                          {item.name}
                        </h3>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(item.id)
                            setContextMenu({ id: item.id, x: e.clientX, y: e.clientY })
                          }}
                          className="cursor-pointer rounded px-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          title="More actions"
                        >
                          ⋯
                        </button>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                          {item.category}
                        </span>
                        <span>{formatDate(item.updatedAt)}</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right Panel: Selected Presentation Preview & Slide Inspector */}
      <aside className="flex w-76 shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/40 p-3">
        {selectedMeta ? (
          <>
            <div className="mb-3">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm font-semibold text-zinc-100">{selectedMeta.name}</h2>
                <button
                  type="button"
                  onClick={() =>
                    void updatePresentationMeta(selectedMeta.id, {
                      favorite: !selectedMeta.favorite
                    })
                  }
                  className={`cursor-pointer text-sm ${
                    selectedMeta.favorite ? 'text-amber-400' : 'text-zinc-500 hover:text-amber-300'
                  }`}
                >
                  {selectedMeta.favorite ? '★' : '☆'}
                </button>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {selectedMeta.category} · {selectedMeta.slideCount}{' '}
                {selectedMeta.slideCount === 1 ? 'slide' : 'slides'}
              </p>
              {selectedMeta.description && (
                <p className="mt-1.5 text-xs text-zinc-300">{selectedMeta.description}</p>
              )}
              {selectedMeta.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {selectedMeta.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mb-3 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => void handleOpenById(selectedMeta.id)}
                className="col-span-2 cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                Open in Workspace
              </button>
              <button
                type="button"
                onClick={() => setEditingMetaTarget(selectedMeta)}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
              >
                Rename / Edit
              </button>
              <button
                type="button"
                onClick={() => void duplicatePresentation(selectedMeta.id)}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
              >
                Duplicate
              </button>
              <button
                type="button"
                onClick={async () => {
                  setActionError(null)
                  setActionNotice(null)
                  const res = await window.api.exportPresentationDeck(selectedMeta.id)
                  setExportProgress(null)
                  if (res.canceled) return
                  if (!res.ok) {
                    setActionError(res.error ?? 'Failed to export presentation.')
                  } else {
                    setActionNotice(`Exported "${selectedMeta.name}" to ${res.filePath}`)
                  }
                }}
                className="col-span-2 cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/15 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-600/25"
              >
                Export (.selahdeck)
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(selectedMeta)}
                className="col-span-2 cursor-pointer rounded-md border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-900/50"
              >
                Delete Presentation
              </button>
            </div>

            <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Slide Preview ({selectedMeta.slideCount})
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {inspectLoading ? (
                <div className="py-6 text-center text-xs text-zinc-500">Loading slides...</div>
              ) : inspectedRecord ? (
                inspectedRecord.slides.map((slide, idx) => (
                  <div
                    key={slide.id}
                    className="overflow-hidden rounded border border-zinc-800 bg-zinc-950"
                  >
                    <SlideRenderer slide={slide} mode="thumbnail" />
                    <div className="flex items-center justify-between px-2 py-1 text-[10px] text-zinc-400">
                      <span>Slide {idx + 1}</span>
                      <span className="uppercase">{slide.type}</span>
                    </div>
                  </div>
                ))
              ) : null}
            </div>
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-center text-xs text-zinc-500">
            Select a presentation to inspect its slides, edit details, or open it in the workspace.
          </div>
        )}
      </aside>

      {/* Context Menu */}
      {contextMenu && contextMeta && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-44 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
        >
          <button
            type="button"
            onClick={() => void handleOpenById(contextMeta.id)}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
          >
            Open Presentation
          </button>
          <button
            type="button"
            onClick={() => setEditingMetaTarget(contextMeta)}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
          >
            Rename / Edit Details
          </button>
          <button
            type="button"
            onClick={() => void duplicatePresentation(contextMeta.id)}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={async () => {
              setActionError(null)
              setActionNotice(null)
              const res = await window.api.exportPresentationDeck(contextMeta.id)
              setExportProgress(null)
              if (res.canceled) return
              if (!res.ok) {
                setActionError(res.error ?? 'Failed to export presentation.')
              } else {
                setActionNotice(`Exported "${contextMeta.name}" to ${res.filePath}`)
              }
            }}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-sky-300 hover:bg-zinc-800"
          >
            Export (.selahdeck)
          </button>
          <button
            type="button"
            onClick={() =>
              void updatePresentationMeta(contextMeta.id, { favorite: !contextMeta.favorite })
            }
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
          >
            {contextMeta.favorite ? 'Remove Favorite' : 'Mark Favorite'}
          </button>
          <div className="my-1 border-t border-zinc-800" />
          <button
            type="button"
            onClick={() => setDeleteTarget(contextMeta)}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs text-rose-400 hover:bg-zinc-800"
          >
            Delete
          </button>
        </div>
      )}

      {editingMetaTarget && (
        <SavePresentationModal
          mode="edit-meta"
          categories={categories}
          initialName={editingMetaTarget.name}
          initialDescription={editingMetaTarget.description}
          initialCategory={editingMetaTarget.category}
          initialTags={editingMetaTarget.tags}
          onCreateCategory={createCategory}
          onSubmit={async (data) => {
            const res = await updatePresentationMeta(editingMetaTarget.id, data)
            if (!res.ok) throw new Error(res.error ?? 'Failed to update presentation.')
            setEditingMetaTarget(null)
          }}
          onClose={() => setEditingMetaTarget(null)}
        />
      )}

      {importModalPath !== undefined && (
        <DeckTransferModal
          initialFilePath={importModalPath}
          onImported={() => {
            void loadLibrary()
            void loadMediaCatalog()
          }}
          onClose={() => setImportModalPath(undefined)}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
            <h2 className="text-sm font-semibold text-zinc-100">Delete Presentation?</h2>
            <p className="mt-2 text-xs text-zinc-300">
              Delete <span className="font-semibold text-zinc-100">{deleteTarget.name}</span> from
              the Presentation Library? Shared Media Library images, videos, and imported PowerPoint
              files will be preserved.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await deletePresentation(deleteTarget.id)
                  if (!res.ok && res.error) setActionError(res.error)
                  if (selectedId === deleteTarget.id) setSelectedId(null)
                  setDeleteTarget(null)
                }}
                className="cursor-pointer rounded-md bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
