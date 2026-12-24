import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Slide, SlideType, SorterThumbnailSize } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'
import { getSlideDisplayLabel, PRESET_SLIDE_LABELS } from '../utils/slideLabels'
import { useSongStore } from '../store/songStore'

type DropPosition = 'before' | 'after'

interface DropIndicator {
  targetIndex: number
  position: DropPosition
}

interface ContextMenuState {
  slideId: string
  targetIds: string[]
  x: number
  y: number
}

const SIZE_MIN_WIDTH: Record<SorterThumbnailSize, number> = {
  small: 168,
  medium: 236,
  large: 320
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

interface SorterCardProps {
  slide: Slide
  label: string
  index: number
  isPreview: boolean
  isMultiSelected: boolean
  isLive: boolean
  isNext: boolean
  isDragging: boolean
  dropPosition: DropPosition | null
  onSelect: (e: React.MouseEvent | React.KeyboardEvent, id: string) => void
  onDoubleClick: (id: string) => void
  onContextMenu: (e: React.MouseEvent, id: string) => void
  onDragStart: (e: React.DragEvent, slideId: string, index: number) => void
  onDragOver: (e: React.DragEvent, index: number) => void
  onDrop: (e: React.DragEvent, index: number) => void
  onDragEnd: () => void
}

const SorterCard = memo(function SorterCard({
  slide,
  label,
  index,
  isPreview,
  isMultiSelected,
  isLive,
  isNext,
  isDragging,
  dropPosition,
  onSelect,
  onDoubleClick,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: SorterCardProps): React.JSX.Element {
  const isSelected = isMultiSelected || isPreview

  let borderClass = 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-600'
  if (isSelected && isLive) {
    borderClass = 'border-sky-500 bg-sky-500/15 ring-2 ring-emerald-500/80'
  } else if (isMultiSelected) {
    borderClass = 'border-sky-400 bg-sky-500/15'
  } else if (isPreview) {
    borderClass = 'border-sky-500 bg-sky-500/10'
  } else if (isLive) {
    borderClass = 'border-emerald-500 bg-emerald-500/10'
  } else if (isNext) {
    borderClass = 'border-amber-500/60 border-dashed bg-amber-500/5'
  }

  return (
    <div className="relative" data-slide-id={slide.id}>
      {dropPosition === 'before' && (
        <div className="pointer-events-none absolute top-0 bottom-0 -left-1.5 z-10 w-1 rounded-full bg-sky-400" />
      )}

      <div
        role="option"
        aria-selected={isSelected}
        tabIndex={0}
        draggable
        onClick={(e) => onSelect(e, slide.id)}
        onDoubleClick={() => onDoubleClick(slide.id)}
        onKeyDown={(e) => {
          if (e.key === ' ') {
            e.preventDefault()
            onSelect(e, slide.id)
          }
        }}
        onContextMenu={(e) => onContextMenu(e, slide.id)}
        onDragStart={(e) => onDragStart(e, slide.id, index)}
        onDragOver={(e) => onDragOver(e, index)}
        onDrop={(e) => onDrop(e, index)}
        onDragEnd={onDragEnd}
        className={`group flex cursor-pointer flex-col rounded-lg border p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${borderClass} ${
          isDragging ? 'opacity-40' : ''
        }`}
      >
        <div className="aspect-video w-full overflow-hidden rounded border border-zinc-800 bg-black">
          <SlideRenderer slide={slide} mode="thumbnail" />
        </div>

        <div className="mt-2 flex items-center justify-between gap-1.5 px-0.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-xs font-semibold text-zinc-200">{index + 1}</span>
              <span className="truncate text-[11px] font-medium text-zinc-400" title={label}>
                {label}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {isPreview && (
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-400">
                Preview
              </span>
            )}
            {isMultiSelected && !isPreview && (
              <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                Selected
              </span>
            )}
            {isLive && (
              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                Live
              </span>
            )}
            {isNext && !isLive && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                Next
              </span>
            )}
          </div>
        </div>
      </div>

      {dropPosition === 'after' && (
        <div className="pointer-events-none absolute top-0 -right-1.5 bottom-0 z-10 w-1 rounded-full bg-sky-400" />
      )}
    </div>
  )
})

interface SlideSorterViewProps {
  slides: Slide[]
  selectedSlideId: string | null
  selectedSlideIds: string[]
  liveSlideId: string | null
  nextSlideId: string | null
  thumbnailSize: SorterThumbnailSize
  onChangeThumbnailSize: (size: SorterThumbnailSize) => void
  onSelectSlide: (id: string) => void
  onSelectSlideWithMode: (id: string, mode: 'single' | 'toggle' | 'range') => void
  onSelectAllSlides: () => void
  onClearSlideSelection: () => void
  onOpenInEditor: (id: string) => void
  onNewSlide: (type: SlideType) => void
  onDuplicateSlide: (id: string) => void
  onDuplicateSlides: (ids: string[]) => void
  onDeleteSlide: (id: string) => void
  onDeleteSlides: (ids: string[]) => void
  onReorderSlides: (fromIndex: number, toIndex: number) => void
  onReorderSlidesGroup: (ids: string[], targetIndex: number) => void
  onUpdateSlideLabel: (id: string, label: string | undefined) => void
}

export function SlideSorterView({
  slides,
  selectedSlideId,
  selectedSlideIds,
  liveSlideId,
  nextSlideId,
  thumbnailSize,
  onChangeThumbnailSize,
  onSelectSlide,
  onSelectSlideWithMode,
  onSelectAllSlides,
  onClearSlideSelection,
  onOpenInEditor,
  onNewSlide,
  onDuplicateSlide,
  onDuplicateSlides,
  onDeleteSlide,
  onDeleteSlides,
  onReorderSlides,
  onReorderSlidesGroup,
  onUpdateSlideLabel
}: SlideSorterViewProps): React.JSX.Element {
  const [draggingIds, setDraggingIds] = useState<string[]>([])
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null)
  const [editingLabelSlideId, setEditingLabelSlideId] = useState<string | null>(null)
  const [labelDraft, setLabelDraft] = useState('')
  const menuRef = useRef<HTMLDivElement | null>(null)
  const songs = useSongStore((s) => s.songs)

  const effectiveSelectedIds = useMemo(() => {
    const validIds = new Set(slides.map((s) => s.id))
    const raw =
      selectedSlideIds.length > 0 ? selectedSlideIds : selectedSlideId ? [selectedSlideId] : []
    return raw.filter((id) => validIds.has(id))
  }, [slides, selectedSlideIds, selectedSlideId])

  const selectedIdSet = useMemo(() => new Set(effectiveSelectedIds), [effectiveSelectedIds])
  const multiSelectedCount = effectiveSelectedIds.length

  useEffect(() => {
    if (!contextMenu) return
    const closeMenu = (): void => setContextMenu(null)
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setContextMenu(null)
      }
    }
    window.addEventListener('mousedown', closeMenu)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('mousedown', closeMenu)
      window.removeEventListener('keydown', handleKey)
    }
  }, [contextMenu])

  const handleSelect = (e: React.MouseEvent | React.KeyboardEvent, slideId: string): void => {
    if (e.shiftKey) {
      onSelectSlideWithMode(slideId, 'range')
    } else if (e.ctrlKey || e.metaKey) {
      onSelectSlideWithMode(slideId, 'toggle')
    } else {
      // Single-click navigation: select slide, update Preview only, and return
      // to the workspace (Editor or Live Mode) from which Slide Sorter was opened.
      onOpenInEditor(slideId)
    }
  }

  const handleContextMenu = (e: React.MouseEvent, slideId: string): void => {
    e.preventDefault()
    e.stopPropagation()

    let targetIds: string[]
    if (selectedIdSet.has(slideId)) {
      targetIds = effectiveSelectedIds
    } else {
      targetIds = [slideId]
      onSelectSlideWithMode(slideId, 'single')
    }

    const menuWidth = 208
    const menuHeight = targetIds.length > 1 ? 116 : 168
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8))
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8))
    setContextMenu({ slideId, targetIds, x, y })
  }

  const requestDelete = (ids: string[]): void => {
    if (ids.length === 0) return
    if (ids.length > 1) {
      setPendingDeleteIds(ids)
      return
    }
    onDeleteSlide(ids[0])
  }

  const handleDragStart = (e: React.DragEvent, slideId: string, index: number): void => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault()
      return
    }
    const group =
      selectedIdSet.has(slideId) && multiSelectedCount > 1 ? effectiveSelectedIds : [slideId]
    setDraggingIds(group)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }

  const handleDragOver = (e: React.DragEvent, targetIndex: number): void => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (draggingIds.length === 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const position: DropPosition = e.clientX - rect.left < rect.width / 2 ? 'before' : 'after'
    setDropIndicator({ targetIndex, position })
  }

  const handleDrop = (e: React.DragEvent, targetIndex: number): void => {
    e.preventDefault()
    const activeIds = draggingIds
    const indicator = dropIndicator
    setDraggingIds([])
    setDropIndicator(null)
    if (activeIds.length === 0) return

    const pos = indicator?.targetIndex === targetIndex ? indicator.position : 'before'
    const insertIndex = pos === 'after' ? targetIndex + 1 : targetIndex

    if (activeIds.length === 1) {
      const fromIndex = slides.findIndex((s) => s.id === activeIds[0])
      if (fromIndex === -1) return
      const toIndex = fromIndex < insertIndex ? insertIndex - 1 : insertIndex
      if (fromIndex !== toIndex) {
        onReorderSlides(fromIndex, toIndex)
      }
      return
    }

    onReorderSlidesGroup(activeIds, insertIndex)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (isEditableElement(e.target) || contextMenu || pendingDeleteIds || editingLabelSlideId) {
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      onSelectAllSlides()
      return
    }
    if (e.key === 'Escape' && multiSelectedCount > 1) {
      e.preventDefault()
      onClearSlideSelection()
      return
    }
    if (e.key === 'Enter' && selectedSlideId) {
      e.preventDefault()
      onOpenInEditor(selectedSlideId)
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (effectiveSelectedIds.length > 0) {
        e.preventDefault()
        requestDelete(effectiveSelectedIds)
      }
    }
  }

  const minColWidth = SIZE_MIN_WIDTH[thumbnailSize]
  const contextIsMulti = (contextMenu?.targetIds.length ?? 0) > 1
  const draggingSet = new Set(draggingIds)

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-zinc-950"
      onKeyDown={handleKeyDown}
    >
      {/* Sorter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/70 px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Slide Sorter
          </span>
          <span className="text-xs text-zinc-500">{slides.length} slides</span>
          {multiSelectedCount > 1 && (
            <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
              {multiSelectedCount} slides selected
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <span>Size:</span>
            {(['small', 'medium', 'large'] as SorterThumbnailSize[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onChangeThumbnailSize(size)}
                className={`cursor-pointer rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                  thumbnailSize === size
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {size}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onNewSlide('text')}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
          >
            + Add Slide
          </button>
        </div>
      </div>

      {/* Responsive Grid */}
      <div
        role="listbox"
        aria-multiselectable="true"
        aria-label="Slide Sorter"
        tabIndex={-1}
        className="flex-1 overflow-y-auto p-5 focus:outline-none"
      >
        {slides.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <div className="rounded-lg border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-500">
              No slides in this presentation. Click &ldquo;+ Add Slide&rdquo; to begin.
            </div>
          </div>
        ) : (
          <div
            className="grid gap-4"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${minColWidth}px, 1fr))`
            }}
          >
            {slides.map((slide, index) => (
              <SorterCard
                key={slide.id}
                slide={slide}
                label={getSlideDisplayLabel(slide, songs)}
                index={index}
                isPreview={slide.id === selectedSlideId}
                isMultiSelected={multiSelectedCount > 1 && selectedIdSet.has(slide.id)}
                isLive={slide.id === liveSlideId}
                isNext={slide.id === nextSlideId}
                isDragging={draggingSet.has(slide.id)}
                dropPosition={dropIndicator?.targetIndex === index ? dropIndicator.position : null}
                onSelect={handleSelect}
                onDoubleClick={onOpenInEditor}
                onContextMenu={handleContextMenu}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onDragEnd={() => {
                  setDraggingIds([])
                  setDropIndicator(null)
                }}
              />
            ))}
          </div>
        )}
      </div>

      {contextMenu &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-52 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
          >
            {!contextIsMulti && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const id = contextMenu.slideId
                    setContextMenu(null)
                    onOpenInEditor(id)
                  }}
                  className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-sky-300 hover:bg-zinc-800"
                >
                  Open in Editor
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const slide = slides.find((s) => s.id === contextMenu.slideId)
                    setContextMenu(null)
                    if (slide) {
                      setEditingLabelSlideId(slide.id)
                      setLabelDraft(slide.label ?? '')
                    }
                  }}
                  className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                >
                  Edit Label...
                </button>
              </>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setContextMenu(null)
                onSelectAllSlides()
              }}
              className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
            >
              Select All
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetIds = contextMenu.targetIds
                setContextMenu(null)
                if (targetIds.length > 1) onDuplicateSlides(targetIds)
                else onDuplicateSlide(targetIds[0])
              }}
              className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
            >
              {contextIsMulti ? 'Duplicate Selected Slides' : 'Duplicate Slide'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetIds = contextMenu.targetIds
                setContextMenu(null)
                requestDelete(targetIds)
              }}
              className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-rose-400 hover:bg-zinc-800"
            >
              {contextIsMulti ? 'Delete Selected Slides' : 'Delete Slide'}
            </button>
          </div>,
          document.body
        )}

      {editingLabelSlideId &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setEditingLabelSlideId(null)
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-sm rounded-lg border border-zinc-700 bg-zinc-900 p-4 shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-semibold text-zinc-100">Edit Slide Label</h3>
              <p className="mt-1 text-[11px] text-zinc-400">
                Editor metadata only. Labels are never shown on the projector.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {PRESET_SLIDE_LABELS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setLabelDraft(preset)}
                    className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                autoFocus
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateSlideLabel(editingLabelSlideId, labelDraft || undefined)
                    onSelectSlide(editingLabelSlideId)
                    setEditingLabelSlideId(null)
                  } else if (e.key === 'Escape') {
                    setEditingLabelSlideId(null)
                  }
                }}
                placeholder="Custom label (leave empty to clear)"
                className="mt-3 w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              />
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSlideLabel(editingLabelSlideId, undefined)
                    setEditingLabelSlideId(null)
                  }}
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-700"
                >
                  Clear Label
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSlideLabel(editingLabelSlideId, labelDraft || undefined)
                    setEditingLabelSlideId(null)
                  }}
                  className="cursor-pointer rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                >
                  Save
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {pendingDeleteIds &&
        pendingDeleteIds.length > 1 &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setPendingDeleteIds(null)
            }}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              className="w-full max-w-xs rounded-lg border border-zinc-700 bg-zinc-900 p-4 shadow-2xl"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-semibold text-zinc-100">
                Delete {pendingDeleteIds.length} selected slides?
              </h3>
              <p className="mt-1.5 text-xs text-zinc-400">
                This can be undone with Undo. Unrelated slides will be kept.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDeleteIds(null)}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ids = pendingDeleteIds
                    setPendingDeleteIds(null)
                    onDeleteSlides(ids)
                  }}
                  className="cursor-pointer rounded-md bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  Delete Slides
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  )
}
