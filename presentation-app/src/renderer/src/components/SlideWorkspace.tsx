import { useState } from 'react'
import type { Slide, SlideType } from '@shared/types'
import { LOGICAL_SLIDE_HEIGHT, LOGICAL_SLIDE_WIDTH, SlideRenderer } from './SlideRenderer'
import { SlideCanvasOverlay } from './SlideCanvasOverlay'
import { CanvasToolbar } from './CanvasToolbar'
import { useSlideStore, type CanvasZoomMode } from '../store/slideStore'
import { useMediaStore } from '../store/mediaStore'
import { useThemeStore } from '../store/themeStore'

interface SlideWorkspaceProps {
  selectedSlide: Slide | null
  selectedSlideNumber: number | null
  isSelectedSlideLive: boolean
  isSingleMonitor: boolean
  errorMessage: string | null
  onDismissError: () => void
  onNewSlide: (type: SlideType) => void
  onOverflowChange: (isOverflowing: boolean) => void
  onImageErrorChange: (hasError: boolean) => void
  onZoomPersisted?: (zoom: CanvasZoomMode) => void
}

export function SlideWorkspace({
  selectedSlide,
  selectedSlideNumber,
  isSelectedSlideLive,
  isSingleMonitor,
  errorMessage,
  onDismissError,
  onNewSlide,
  onOverflowChange,
  onImageErrorChange,
  onZoomPersisted
}: SlideWorkspaceProps): React.JSX.Element {
  const [fitScale, setFitScale] = useState(0.5)
  const [showSafeGuides, setShowSafeGuides] = useState(true)

  const selectedElementIds = useSlideStore((s) => s.selectedElementIds)
  const editingElementId = useSlideStore((s) => s.editingElementId)
  const snapEnabled = useSlideStore((s) => s.snapEnabled)
  const canvasZoom = useSlideStore((s) => s.canvasZoom)
  const historyPast = useSlideStore((s) => s.historyPast)
  const historyFuture = useSlideStore((s) => s.historyFuture)
  const presentationStyle = useSlideStore((s) => s.presentationStyle)
  const defaultStyle = useThemeStore((s) => s.defaultStyle)

  const selectElements = useSlideStore((s) => s.selectElements)
  const clearElementSelection = useSlideStore((s) => s.clearElementSelection)
  const setEditingElementId = useSlideStore((s) => s.setEditingElementId)
  const pushHistoryCheckpoint = useSlideStore((s) => s.pushHistoryCheckpoint)
  const updateElement = useSlideStore((s) => s.updateElement)
  const updateElementsBatch = useSlideStore((s) => s.updateElementsBatch)
  const addTextElement = useSlideStore((s) => s.addTextElement)
  const addImageElement = useSlideStore((s) => s.addImageElement)
  const addShapeElement = useSlideStore((s) => s.addShapeElement)
  const duplicateSelectedElements = useSlideStore((s) => s.duplicateSelectedElements)
  const deleteSelectedElements = useSlideStore((s) => s.deleteSelectedElements)
  const undo = useSlideStore((s) => s.undo)
  const redo = useSlideStore((s) => s.redo)
  const setSnapEnabled = useSlideStore((s) => s.setSnapEnabled)
  const setCanvasZoom = useSlideStore((s) => s.setCanvasZoom)
  const copySelectedElements = useSlideStore((s) => s.copySelectedElements)
  const cutSelectedElements = useSlideStore((s) => s.cutSelectedElements)
  const pasteElements = useSlideStore((s) => s.pasteElements)
  const nudgeSelectedElements = useSlideStore((s) => s.nudgeSelectedElements)
  const resetElementPosition = useSlideStore((s) => s.resetElementPosition)

  const mediaAssets = useMediaStore((s) => s.assets)
  const imageAssets = mediaAssets.filter((a) => a.kind === 'image')

  const activeScale = canvasZoom === 'fit' ? fitScale : canvasZoom
  const elements = selectedSlide?.elements ?? []
  const outOfBoundsElements = elements.filter(
    (el) =>
      el.x + el.width < 20 ||
      el.x > LOGICAL_SLIDE_WIDTH - 20 ||
      el.y + el.height < 20 ||
      el.y > LOGICAL_SLIDE_HEIGHT - 20
  )

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (!selectedSlide) return
    const target = e.target as HTMLElement | null
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      return
    }
    if (editingElementId) return

    const ctrl = e.ctrlKey || e.metaKey
    if (ctrl && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) redo()
      else undo()
      return
    }
    if (ctrl && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      e.stopPropagation()
      redo()
      return
    }
    if (ctrl && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      e.stopPropagation()
      selectElements(
        elements.filter((el) => el.visible && !el.locked).map((el) => el.id),
        'replace'
      )
      return
    }
    if (ctrl && e.key.toLowerCase() === 'c') {
      if (selectedElementIds.length > 0) {
        e.preventDefault()
        e.stopPropagation()
        copySelectedElements(selectedSlide.id)
      }
      return
    }
    if (ctrl && e.key.toLowerCase() === 'x') {
      if (selectedElementIds.length > 0) {
        e.preventDefault()
        e.stopPropagation()
        cutSelectedElements(selectedSlide.id)
      }
      return
    }
    if (ctrl && e.key.toLowerCase() === 'v') {
      e.preventDefault()
      e.stopPropagation()
      pasteElements(selectedSlide.id)
      return
    }
    if (ctrl && e.key.toLowerCase() === 'd') {
      if (selectedElementIds.length > 0) {
        e.preventDefault()
        e.stopPropagation()
        duplicateSelectedElements(selectedSlide.id)
      }
      return
    }

    if (selectedElementIds.length === 0) return

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      e.stopPropagation()
      deleteSelectedElements(selectedSlide.id)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      clearElementSelection()
      return
    }

    const step = e.shiftKey ? 20 : 4
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      e.stopPropagation()
      nudgeSelectedElements(selectedSlide.id, -step, 0)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      e.stopPropagation()
      nudgeSelectedElements(selectedSlide.id, step, 0)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      nudgeSelectedElements(selectedSlide.id, 0, -step)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      nudgeSelectedElements(selectedSlide.id, 0, step)
    }
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-zinc-950">
      {isSingleMonitor && (
        <div className="flex items-center justify-between border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          <span>
            Single monitor detected. Presenting will open fullscreen on your primary display and
            cover this window. Use <kbd className="rounded bg-zinc-800 px-1.5 py-0.5">Alt+F4</kbd>{' '}
            or <kbd className="rounded bg-zinc-800 px-1.5 py-0.5">Alt+Tab</kbd> to return and stop.
          </span>
        </div>
      )}

      {errorMessage && (
        <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="cursor-pointer font-medium text-rose-300 hover:text-rose-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <CanvasToolbar
        hasSelectedSlide={Boolean(selectedSlide)}
        hasSelectedElements={selectedElementIds.length > 0}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        snapEnabled={snapEnabled}
        showSafeGuides={showSafeGuides}
        zoom={canvasZoom}
        imageAssets={imageAssets}
        onAddText={() => {
          if (selectedSlide) {
            addTextElement(selectedSlide.id, presentationStyle ?? defaultStyle)
          }
        }}
        onAddImage={(asset) => {
          if (selectedSlide) {
            addImageElement(selectedSlide.id, asset)
          }
        }}
        onAddShape={(shapeType) => {
          if (selectedSlide) {
            addShapeElement(selectedSlide.id, shapeType)
          }
        }}
        onDuplicate={() => {
          if (selectedSlide) duplicateSelectedElements(selectedSlide.id)
        }}
        onDelete={() => {
          if (selectedSlide) deleteSelectedElements(selectedSlide.id)
        }}
        onUndo={() => {
          undo()
        }}
        onRedo={() => {
          redo()
        }}
        onToggleSnap={() => setSnapEnabled(!snapEnabled)}
        onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
        onChangeZoom={(z) => {
          setCanvasZoom(z)
          onZoomPersisted?.(z)
        }}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          tabIndex={0}
          onKeyDown={handleCanvasKeyDown}
          className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6 outline-none lg:p-8"
        >
          {selectedSlide ? (
            <div
              className={canvasZoom === 'fit' ? 'w-full max-w-4xl' : 'shrink-0'}
              style={
                canvasZoom === 'fit'
                  ? undefined
                  : {
                      width: `${Math.round(LOGICAL_SLIDE_WIDTH * canvasZoom)}px`
                    }
              }
            >
              <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sky-400">
                    Preview: Slide {selectedSlideNumber}
                  </span>
                  {isSelectedSlideLive && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-400">
                      Currently Live
                    </span>
                  )}
                  {outOfBoundsElements.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        for (const el of outOfBoundsElements) {
                          resetElementPosition(selectedSlide.id, el.id)
                        }
                      }}
                      className="cursor-pointer rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200 hover:bg-amber-500/25"
                    >
                      Recover {outOfBoundsElements.length} Off-Canvas Element(s)
                    </button>
                  )}
                </div>
                <span className="text-zinc-500">
                  16:9 ·{' '}
                  {selectedSlide.type === 'bible'
                    ? `${selectedSlide.referenceLabel} (${selectedSlide.translationAbbr})`
                    : selectedSlide.type === 'text'
                      ? 'Text'
                      : 'Blank'}
                  {elements.length > 0 ? ` · ${elements.length} element(s)` : ''}
                </span>
              </div>

              <div className="relative overflow-hidden rounded-md border border-sky-500/50 shadow-2xl">
                <SlideRenderer
                  slide={selectedSlide}
                  mode="preview"
                  editingElementId={editingElementId}
                  onScaleChange={setFitScale}
                  onOverflowChange={onOverflowChange}
                  onImageErrorChange={onImageErrorChange}
                />
                <SlideCanvasOverlay
                  slide={selectedSlide}
                  scale={activeScale}
                  selectedElementIds={selectedElementIds}
                  editingElementId={editingElementId}
                  snapEnabled={snapEnabled}
                  showSafeGuides={showSafeGuides}
                  onSelectElements={selectElements}
                  onClearSelection={clearElementSelection}
                  onSetEditingElementId={setEditingElementId}
                  onPushHistoryCheckpoint={() => pushHistoryCheckpoint()}
                  onUpdateElement={(elementId, patch, recordHistory) =>
                    updateElement(selectedSlide.id, elementId, patch, recordHistory)
                  }
                  onUpdateElementsBatch={(updates, recordHistory) =>
                    updateElementsBatch(selectedSlide.id, updates, recordHistory)
                  }
                />
              </div>
            </div>
          ) : (
            <div className="flex w-full max-w-2xl flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-900/30 p-12 text-center">
              <p className="text-sm font-medium text-zinc-300">Start by adding your first slide.</p>
              <p className="mt-1 text-xs text-zinc-500">
                Create a blank or text slide to preview it here and present it to an output monitor.
              </p>
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNewSlide('blank')}
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                >
                  + Blank Slide
                </button>
                <button
                  type="button"
                  onClick={() => onNewSlide('text')}
                  className="cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/90 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  + Text Slide
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
