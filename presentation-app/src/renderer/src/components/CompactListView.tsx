import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Slide, SlideType } from '@shared/types'
import {
  getSlideContentPreview,
  getSlideDisplayLabel,
  PRESET_SLIDE_LABELS
} from '../utils/slideLabels'
import { useSongStore } from '../store/songStore'

interface ContextMenuState {
  slideId: string
  targetIds: string[]
  x: number
  y: number
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

interface CompactListViewProps {
  slides: Slide[]
  selectedSlideId: string | null
  selectedSlideIds: string[]
  liveSlideId: string | null
  nextSlideId: string | null
  onSelectSlideWithMode: (id: string, mode: 'single' | 'toggle' | 'range') => void
  onSelectAllSlides: () => void
  onClearSlideSelection: () => void
  onOpenInEditor: (id: string) => void
  onNewSlide: (type: SlideType) => void
  onDuplicateSlide: (id: string) => void
  onDuplicateSlides: (ids: string[]) => void
  onDeleteSlide: (id: string) => void
  onDeleteSlides: (ids: string[]) => void
  onUpdateSlideLabel: (id: string, label: string | undefined) => void
}

export function CompactListView({
  slides,
  selectedSlideId,
  selectedSlideIds,
  liveSlideId,
  nextSlideId,
  onSelectSlideWithMode,
  onSelectAllSlides,
  onClearSlideSelection,
  onOpenInEditor,
  onNewSlide,
  onDuplicateSlide,
  onDuplicateSlides,
  onDeleteSlide,
  onDeleteSlides,
  onUpdateSlideLabel
}: CompactListViewProps): React.JSX.Element {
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

  const requestDelete = (ids: string[]): void => {
    if (ids.length === 0) return
    if (ids.length > 1) {
      setPendingDeleteIds(ids)
      return
    }
    onDeleteSlide(ids[0])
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
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (slides.length === 0) return
      e.preventDefault()
      const idx = slides.findIndex((s) => s.id === selectedSlideId)
      const nextIdx =
        e.key === 'ArrowDown'
          ? Math.min(slides.length - 1, idx + 1)
          : Math.max(0, (idx === -1 ? 0 : idx) - 1)
      onSelectSlideWithMode(slides[nextIdx].id, e.shiftKey ? 'range' : 'single')
    }
  }

  const contextIsMulti = (contextMenu?.targetIds.length ?? 0) > 1

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-zinc-950"
      onKeyDown={handleKeyDown}
    >
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/70 px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Compact List
          </span>
          <span className="text-xs text-zinc-500">{slides.length} slides</span>
          {multiSelectedCount > 1 && (
            <span className="rounded bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
              {multiSelectedCount} slides selected
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onNewSlide('text')}
          className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
        >
          + Add Slide
        </button>
      </div>

      <div className="grid grid-cols-[48px_160px_1fr_auto] gap-3 border-b border-zinc-800/80 bg-zinc-900/40 px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        <span>#</span>
        <span>Label</span>
        <span>Content Preview</span>
        <span>Status</span>
      </div>

      <div
        role="listbox"
        aria-multiselectable="true"
        aria-label="Compact Slide List"
        tabIndex={-1}
        className="flex-1 divide-y divide-zinc-800/60 overflow-y-auto focus:outline-none"
      >
        {slides.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            No slides yet. Click &ldquo;+ Add Slide&rdquo; to create one.
          </div>
        ) : (
          slides.map((slide, index) => {
            const isPreview = slide.id === selectedSlideId
            const isMultiSelected = multiSelectedCount > 1 && selectedIdSet.has(slide.id)
            const isLive = slide.id === liveSlideId
            const isNext = slide.id === nextSlideId
            const isSelected = isPreview || isMultiSelected

            return (
              <div
                key={slide.id}
                role="option"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={(e) => {
                  if (e.shiftKey) onSelectSlideWithMode(slide.id, 'range')
                  else if (e.ctrlKey || e.metaKey) onSelectSlideWithMode(slide.id, 'toggle')
                  else onSelectSlideWithMode(slide.id, 'single')
                }}
                onDoubleClick={() => onOpenInEditor(slide.id)}
                onContextMenu={(e) => handleContextMenu(e, slide.id)}
                className={`grid cursor-pointer grid-cols-[48px_160px_1fr_auto] items-center gap-3 px-4 py-2 text-xs transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-sky-400 ${
                  isSelected && isLive
                    ? 'bg-sky-500/15 ring-1 ring-inset ring-emerald-500/60'
                    : isMultiSelected
                      ? 'bg-sky-500/15'
                      : isPreview
                        ? 'bg-sky-500/10'
                        : isLive
                          ? 'bg-emerald-500/10'
                          : 'hover:bg-zinc-900/80'
                }`}
              >
                <span className="font-mono text-xs font-semibold text-zinc-400">{index + 1}</span>
                <span className="truncate font-medium text-zinc-200">
                  {getSlideDisplayLabel(slide, songs)}
                </span>
                <span className="truncate text-zinc-400">{getSlideContentPreview(slide)}</span>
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
            )
          })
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
