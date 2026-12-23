import { memo, useEffect, useRef, useState } from 'react'
import type { Slide, SlideType } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'

type DropPosition = 'before' | 'after'

interface DropIndicator {
  targetIndex: number
  position: DropPosition
}

interface ContextMenuState {
  slideId: string
  x: number
  y: number
}

interface SlideThumbnailItemProps {
  slide: Slide
  index: number
  isSelected: boolean
  isLive: boolean
  isNext: boolean
  isDragging: boolean
  dropPosition: DropPosition | null
  onSelect: (id: string) => void
  onContextMenu: (e: React.MouseEvent, slideId: string) => void
  onDragStart: (e: React.DragEvent, index: number) => void
  onDragOver: (e: React.DragEvent, index: number) => void
  onDrop: (e: React.DragEvent, index: number) => void
  onDragEnd: () => void
}

const SlideThumbnailItem = memo(function SlideThumbnailItem({
  slide,
  index,
  isSelected,
  isLive,
  isNext,
  isDragging,
  dropPosition,
  onSelect,
  onContextMenu,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: SlideThumbnailItemProps): React.JSX.Element {
  let borderClass = 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 hover:bg-zinc-900'
  if (isSelected && isLive) {
    borderClass = 'border-sky-500 bg-sky-500/10 ring-2 ring-emerald-500/80'
  } else if (isSelected) {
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
        role="button"
        tabIndex={0}
        draggable
        onClick={() => onSelect(slide.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(slide.id)
          }
        }}
        onContextMenu={(e) => onContextMenu(e, slide.id)}
        onDragStart={(e) => onDragStart(e, index)}
        onDragOver={(e) => onDragOver(e, index)}
        onDrop={(e) => onDrop(e, index)}
        onDragEnd={onDragEnd}
        className={`group w-full cursor-pointer rounded-md border p-1.5 text-left transition-colors ${borderClass} ${
          isDragging ? 'opacity-40' : ''
        }`}
      >
        <div className="overflow-hidden rounded-sm border border-zinc-800">
          <SlideRenderer slide={slide} mode="thumbnail" />
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
          <span className="truncate text-xs font-medium text-zinc-200">
            {index + 1}
            <span className="ml-1.5 text-[11px] font-normal text-zinc-500">
              {slide.type === 'bible'
                ? slide.referenceLabel
                : slide.type === 'text'
                  ? 'Text'
                  : 'Blank'}
            </span>
          </span>

          <div className="flex items-center gap-1">
            {isSelected && (
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-400">
                Preview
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
  liveSlideId: string | null
  nextSlideId?: string | null
  collapsed?: boolean
  width?: number
  onToggleCollapse?: () => void
  onNewSlide?: (type: SlideType) => void
  onSelectSlide: (id: string) => void
  onDuplicateSlide: (id: string) => void
  onDeleteSlide: (id: string) => void
  onReorderSlides: (fromIndex: number, toIndex: number) => void
}

export function SlideSidebar({
  slides,
  selectedSlideId,
  liveSlideId,
  nextSlideId = null,
  collapsed = false,
  width = 240,
  onToggleCollapse,
  onNewSlide,
  onSelectSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onReorderSlides
}: SlideSidebarProps): React.JSX.Element {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const listContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const targetId = liveSlideId ?? selectedSlideId
    if (!targetId || collapsed || !listContainerRef.current) return
    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(targetId) : targetId
    const el = listContainerRef.current.querySelector(`[data-slide-id="${escaped}"]`)
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [liveSlideId, selectedSlideId, collapsed])

  useEffect(() => {
    if (!contextMenu) return

    const closeMenu = (): void => setContextMenu(null)
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setContextMenu(null)
      }
    }

    window.addEventListener('mousedown', closeMenu)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', closeMenu)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [contextMenu])

  const handleContextMenu = (e: React.MouseEvent, slideId: string): void => {
    e.preventDefault()
    const menuWidth = 148
    const menuHeight = 84
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8)
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8)
    setContextMenu({ slideId, x, y })
  }

  const handleDragStart = (e: React.DragEvent, index: number): void => {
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

  return (
    <aside
      style={{ width: `${width}px` }}
      className="flex shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/70"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Slides
          </span>
          <span className="text-[11px] text-zinc-500">({slides.length})</span>
        </div>
        <div className="flex items-center gap-1">
          {onNewSlide && (
            <button
              type="button"
              onClick={() => onNewSlide('text')}
              title="Add New Text Slide"
              className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
            >
              + Add
            </button>
          )}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Slides Sidebar"
              aria-label="Collapse Slides Sidebar"
              className="cursor-pointer rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              &lt;
            </button>
          )}
        </div>
      </div>

      <div
        ref={listContainerRef}
        className="flex-1 space-y-2.5 overflow-y-auto p-3"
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
              index={index}
              isSelected={slide.id === selectedSlideId}
              isLive={slide.id === liveSlideId}
              isNext={slide.id === nextSlideId}
              isDragging={draggedIndex === index}
              dropPosition={dropIndicator?.targetIndex === index ? dropIndicator.position : null}
              onSelect={onSelectSlide}
              onContextMenu={handleContextMenu}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
            />
          ))
        )}
      </div>

      {contextMenu && (
        <div
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 w-36 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateSlide(contextMenu.slideId)
              setContextMenu(null)
            }}
            className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
          >
            Duplicate
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteSlide(contextMenu.slideId)
              setContextMenu(null)
            }}
            className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-rose-400 hover:bg-zinc-800"
          >
            Delete
          </button>
        </div>
      )}
    </aside>
  )
}
