import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Slide, SlideType } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'
import { getSlideDisplayLabel } from '../utils/slideLabels'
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

let persistedSidebarScrollTop = 0

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

interface SlideThumbnailItemProps {
  slide: Slide
  label: string
  index: number
  isPreview: boolean
  isMultiSelected: boolean
  isLive: boolean
  isNext: boolean
  isDragging: boolean
  canDrag: boolean
  dropPosition: DropPosition | null
  onSelect: (e: React.MouseEvent | React.KeyboardEvent, id: string) => void
  onContextMenu: (e: React.MouseEvent, slideId: string) => void
  onDragStart: (e: React.DragEvent, index: number) => void
  onDragOver: (e: React.DragEvent, index: number) => void
  onDrop: (e: React.DragEvent, index: number) => void
  onDragEnd: () => void
}

const SlideThumbnailItem = memo(function SlideThumbnailItem({
  slide,
  label,
  index,
  isPreview,
  isMultiSelected,
  isLive,
  isNext,
  isDragging,
  canDrag,
  dropPosition,
  onSelect,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: SlideThumbnailItemProps): React.JSX.Element {
  const isSelected = isMultiSelected || isPreview

  let borderClass = 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 hover:bg-zinc-900'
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
        <div className="pointer-events-none absolute -top-1.5 right-0 left-0 z-10 h-0.5 rounded-full bg-sky-400" />
      )}

      <div
        role="option"
        aria-selected={isSelected}
        tabIndex={0}
        draggable={canDrag}
        onClick={(e) => onSelect(e, slide.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(e, slide.id)
          }
        }}
        onContextMenu={(e) => onContextMenu(e, slide.id)}
        onDragStart={(e) => onDragStart(e, index)}
        onDragOver={(e) => onDragOver(e, index)}
        onDrop={(e) => onDrop(e, index)}
        onDragEnd={onDragEnd}
        className={`group w-full cursor-pointer rounded-md border p-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${borderClass} ${
          isDragging ? 'opacity-40' : ''
        }`}
      >
        <div className="overflow-hidden rounded-sm border border-zinc-800">
          <SlideRenderer slide={slide} mode="thumbnail" />
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
          <span className="truncate text-xs font-medium text-zinc-200">
            {index + 1}
            <span className="ml-1.5 text-[11px] font-normal text-zinc-400">{label}</span>
          </span>

          <div className="flex items-center gap-1">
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
        <div className="pointer-events-none absolute right-0 -bottom-1.5 left-0 z-10 h-0.5 rounded-full bg-sky-400" />
      )}
    </div>
  )
})

interface SlideSidebarProps {
  slides: Slide[]
  selectedSlideId: string | null
  selectedSlideIds?: string[]
  hasSelectedCanvasElements?: boolean
  liveSlideId: string | null
  nextSlideId?: string | null
  collapsed?: boolean
  width?: number
  onToggleCollapse?: () => void
  onNewSlide?: (type: SlideType) => void
  onSelectSlide: (id: string) => void
  onSelectSlideWithMode?: (id: string, mode: 'single' | 'toggle' | 'range') => void
  onSelectAllSlides?: () => void
  onClearSlideSelection?: () => void
  onDuplicateSlide: (id: string) => void
  onDuplicateSlides?: (ids: string[]) => void
  onDeleteSlide: (id: string) => void
  onDeleteSlides?: (ids: string[]) => void
  onReorderSlides: (fromIndex: number, toIndex: number) => void
}

export function SlideSidebar({
  slides,
  selectedSlideId,
  selectedSlideIds,
  hasSelectedCanvasElements = false,
  liveSlideId,
  nextSlideId = null,
  collapsed = false,
  width = 240,
  onToggleCollapse,
  onNewSlide,
  onSelectSlide,
  onSelectSlideWithMode,
  onSelectAllSlides,
  onClearSlideSelection,
  onDuplicateSlide,
  onDuplicateSlides,
  onDeleteSlide,
  onDeleteSlides,
  onReorderSlides
}: SlideSidebarProps): React.JSX.Element {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null)
  const listContainerRef = useRef<HTMLDivElement | null>(null)
  const prevSelectedSlideIdRef = useRef<string | null>(selectedSlideId)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const confirmDialogRef = useRef<HTMLDivElement | null>(null)
  const songs = useSongStore((s) => s.songs)

  useEffect(() => {
    if (!pendingDeleteIds || pendingDeleteIds.length <= 1) return

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setPendingDeleteIds(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    confirmDialogRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [pendingDeleteIds])

  const effectiveSelectedIds = useMemo(() => {
    const validIds = new Set(slides.map((s) => s.id))
    const raw =
      selectedSlideIds && selectedSlideIds.length > 0
        ? selectedSlideIds
        : selectedSlideId
          ? [selectedSlideId]
          : []
    return raw.filter((id) => validIds.has(id))
  }, [slides, selectedSlideIds, selectedSlideId])

  const selectedIdSet = useMemo(() => new Set(effectiveSelectedIds), [effectiveSelectedIds])
  const multiSelectedCount = effectiveSelectedIds.length

  // Restore manual scroll position across Editor/Live mode switches.
  useLayoutEffect(() => {
    if (collapsed || !listContainerRef.current) return
    listContainerRef.current.scrollTop = persistedSidebarScrollTop
  }, [collapsed])

  // Auto-scroll only when the user intentionally changes selectedSlideId (Preview).
  // Never scroll in response to liveSlideId changes or initial mount/remount.
  useEffect(() => {
    const prevSelectedId = prevSelectedSlideIdRef.current
    prevSelectedSlideIdRef.current = selectedSlideId
    if (!selectedSlideId || prevSelectedId === null || prevSelectedId === selectedSlideId) {
      return
    }
    if (collapsed || !listContainerRef.current) return
    const escaped =
      typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(selectedSlideId) : selectedSlideId
    const el = listContainerRef.current.querySelector(`[data-slide-id="${escaped}"]`)
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selectedSlideId, collapsed])

  useEffect(() => {
    if (!contextMenu) return

    const closeMenu = (): void => setContextMenu(null)
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setContextMenu(null)
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
        if (!items || items.length === 0) return
        e.preventDefault()
        const currentIndex = Array.from(items).findIndex((el) => el === document.activeElement)
        const nextIndex =
          e.key === 'ArrowDown'
            ? (currentIndex + 1) % items.length
            : (currentIndex - 1 + items.length) % items.length
        items[nextIndex].focus()
      }
    }

    window.addEventListener('mousedown', closeMenu)
    window.addEventListener('keydown', handleKeyDown)
    requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      first?.focus()
    })
    return () => {
      window.removeEventListener('mousedown', closeMenu)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [contextMenu])

  const requestDelete = (ids: string[]): void => {
    if (ids.length === 0) return
    if (ids.length > 1) {
      setPendingDeleteIds(ids)
      return
    }
    onDeleteSlide(ids[0])
  }

  const handleDuplicate = (ids: string[]): void => {
    if (ids.length === 0) return
    if (ids.length > 1 && onDuplicateSlides) {
      onDuplicateSlides(ids)
      return
    }
    onDuplicateSlide(ids[0])
  }

  const confirmPendingDelete = (): void => {
    if (!pendingDeleteIds || pendingDeleteIds.length === 0) {
      setPendingDeleteIds(null)
      return
    }
    const ids = pendingDeleteIds
    setPendingDeleteIds(null)
    if (onDeleteSlides) {
      onDeleteSlides(ids)
    } else {
      for (const id of ids) onDeleteSlide(id)
    }
  }

  const handleSelectThumbnail = (
    e: React.MouseEvent | React.KeyboardEvent,
    slideId: string
  ): void => {
    if (onSelectSlideWithMode) {
      if (e.shiftKey) {
        onSelectSlideWithMode(slideId, 'range')
      } else if (e.ctrlKey || e.metaKey) {
        onSelectSlideWithMode(slideId, 'toggle')
      } else {
        onSelectSlideWithMode(slideId, 'single')
      }
      return
    }
    onSelectSlide(slideId)
  }

  const handleContextMenu = (e: React.MouseEvent, slideId: string): void => {
    e.preventDefault()
    e.stopPropagation()

    let targetIds: string[]
    if (selectedIdSet.has(slideId)) {
      targetIds = effectiveSelectedIds
    } else {
      targetIds = [slideId]
      if (onSelectSlideWithMode) {
        onSelectSlideWithMode(slideId, 'single')
      } else {
        onSelectSlide(slideId)
      }
    }

    const menuWidth = 204
    const menuHeight = targetIds.length > 1 ? 84 : 116
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8))
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8))
    setContextMenu({ slideId, targetIds, x, y })
  }

  const handleSidebarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (isEditableElement(e.target) || contextMenu || pendingDeleteIds) {
      return
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      if (slides.length > 0 && onSelectAllSlides) {
        e.preventDefault()
        onSelectAllSlides()
      }
      return
    }

    if (e.key === 'Escape') {
      if (multiSelectedCount > 1 && onClearSlideSelection) {
        e.preventDefault()
        onClearSlideSelection()
      }
      return
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (hasSelectedCanvasElements) {
        return
      }
      if (effectiveSelectedIds.length > 0) {
        e.preventDefault()
        e.stopPropagation()
        requestDelete(effectiveSelectedIds)
      }
    }
  }

  const handleDragStart = (e: React.DragEvent, index: number): void => {
    if (e.shiftKey || e.ctrlKey || e.metaKey || multiSelectedCount > 1) {
      e.preventDefault()
      return
    }
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }

  const handleDragOver = (e: React.DragEvent, targetIndex: number): void => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (draggedIndex === null || draggedIndex === targetIndex) {
      if (dropIndicator !== null) setDropIndicator(null)
      return
    }

    const rect = e.currentTarget.getBoundingClientRect()
    const position: DropPosition = e.clientY - rect.top < rect.height / 2 ? 'before' : 'after'
    setDropIndicator({ targetIndex, position })
  }

  const handleDrop = (e: React.DragEvent, targetIndex: number): void => {
    e.preventDefault()
    const fromIndex = draggedIndex
    const currentIndicator = dropIndicator
    setDraggedIndex(null)
    setDropIndicator(null)

    if (fromIndex === null) return

    const position =
      currentIndicator?.targetIndex === targetIndex ? currentIndicator.position : 'before'
    const rawTarget = position === 'after' ? targetIndex + 1 : targetIndex
    const toIndex = fromIndex < rawTarget ? rawTarget - 1 : rawTarget

    if (fromIndex !== toIndex) {
      onReorderSlides(fromIndex, toIndex)
    }
  }

  const handleDragEnd = (): void => {
    setDraggedIndex(null)
    setDropIndicator(null)
  }

  if (collapsed) {
    return (
      <aside className="flex w-10 shrink-0 flex-col items-center border-r border-zinc-800 bg-zinc-900/70 py-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Slides Sidebar"
          aria-label="Expand Slides Sidebar"
          className="cursor-pointer rounded p-1.5 text-xs font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          &gt;
        </button>
      </aside>
    )
  }

  const contextIsMulti = (contextMenu?.targetIds.length ?? 0) > 1
  const addSlideLabel = width >= 250 ? '+ Add Slide' : width >= 200 ? '+ Add' : '+'

  return (
    <aside
      style={{ width: `${width}px` }}
      className="flex shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/70"
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Slides
          </span>
          <span className="shrink-0 text-[11px] text-zinc-500">({slides.length})</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onNewSlide && (
            <button
              type="button"
              onClick={() => onNewSlide('text')}
              title="Add New Slide"
              aria-label="Add New Slide"
              className="shrink-0 cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-zinc-200 hover:bg-zinc-700"
            >
              {addSlideLabel}
            </button>
          )}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Slides Sidebar"
              aria-label="Collapse Slides Sidebar"
              className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              &lt;
            </button>
          )}
        </div>
      </div>

      {multiSelectedCount > 1 && (
        <div className="flex items-center justify-between border-b border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-300">
          <span className="font-medium">{multiSelectedCount} slides selected</span>
          {onClearSlideSelection && (
            <button
              type="button"
              onClick={onClearSlideSelection}
              className="cursor-pointer text-[10px] font-medium text-sky-300/80 hover:text-sky-200"
            >
              Clear
            </button>
          )}
        </div>
      )}

      <div
        ref={listContainerRef}
        role="listbox"
        aria-multiselectable="true"
        aria-label="Slides"
        tabIndex={-1}
        onKeyDown={handleSidebarKeyDown}
        onScroll={(e) => {
          persistedSidebarScrollTop = e.currentTarget.scrollTop
        }}
        className="flex-1 space-y-2.5 overflow-y-auto p-3 focus:outline-none"
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDropIndicator(null)
          }
        }}
      >
        {slides.length === 0 ? (
          <div className="rounded-md border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
            Start by adding your first slide.
          </div>
        ) : (
          slides.map((slide, index) => (
            <SlideThumbnailItem
              key={slide.id}
              slide={slide}
              label={getSlideDisplayLabel(slide, songs)}
              index={index}
              isPreview={slide.id === selectedSlideId}
              isMultiSelected={multiSelectedCount > 1 && selectedIdSet.has(slide.id)}
              isLive={slide.id === liveSlideId}
              isNext={slide.id === nextSlideId}
              isDragging={draggedIndex === index}
              canDrag={multiSelectedCount <= 1}
              dropPosition={dropIndicator?.targetIndex === index ? dropIndicator.position : null}
              onSelect={handleSelectThumbnail}
              onContextMenu={handleContextMenu}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
            />
          ))
        )}
      </div>

      {contextMenu &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-48 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
          >
            {!contextIsMulti && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSelectSlide(contextMenu.slideId)
                  setContextMenu(null)
                  requestAnimationFrame(() => {
                    const input = document.getElementById('slide-text-input')
                    if (input instanceof HTMLTextAreaElement) {
                      input.focus()
                      input.select()
                    }
                  })
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-sky-300 hover:bg-zinc-800 focus:bg-zinc-800 focus:outline-none"
              >
                Edit Lyrics
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const targetIds = contextMenu.targetIds
                setContextMenu(null)
                handleDuplicate(targetIds)
              }}
              className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 focus:bg-zinc-800 focus:outline-none"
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
              className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-rose-400 hover:bg-zinc-800 focus:bg-zinc-800 focus:outline-none"
            >
              {contextIsMulti ? 'Delete Selected Slides' : 'Delete Slide'}
            </button>
          </div>,
          document.body
        )}

      {pendingDeleteIds &&
        pendingDeleteIds.length > 1 &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setPendingDeleteIds(null)
              }
            }}
          >
            <div
              ref={confirmDialogRef}
              tabIndex={-1}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="bulk-delete-title"
              className="w-full max-w-xs rounded-lg border border-zinc-700 bg-zinc-900 p-4 shadow-2xl focus:outline-none"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <h3 id="bulk-delete-title" className="text-sm font-semibold text-zinc-100">
                Delete {pendingDeleteIds.length} selected slides?
              </h3>
              <p className="mt-1.5 text-xs text-zinc-400">
                This can be undone with Undo. Unrelated slides will be kept.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setPendingDeleteIds(null)
                  }}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-bulk-delete-confirm="true"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    confirmPendingDelete()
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
    </aside>
  )
}
