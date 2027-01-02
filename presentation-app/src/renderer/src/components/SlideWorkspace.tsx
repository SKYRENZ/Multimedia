import { useState } from 'react'
import type { MediaAsset, Slide, SlideType } from '@shared/types'
import { LOGICAL_SLIDE_HEIGHT, LOGICAL_SLIDE_WIDTH, SlideRenderer } from './SlideRenderer'
import { SlideCanvasOverlay } from './SlideCanvasOverlay'
import { CanvasToolbar } from './CanvasToolbar'
import { BulkImageImportModal } from './BulkImageImportModal'
import { useSlideStore, type CanvasZoomMode } from '../store/slideStore'
import { useMediaStore } from '../store/mediaStore'
import { useThemeStore } from '../store/themeStore'
import { SELAH_MEDIA_DRAG_TYPE } from './InspectorMediaTab'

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
  const [isDragOverCanvas, setIsDragOverCanvas] = useState(false)
  const [dropNotice, setDropNotice] = useState<string | null>(null)
  const [bulkImportState, setBulkImportState] = useState<{
    assets: MediaAsset[]
    warnings: string[]
    skippedCount: number
  } | null>(null)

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
  const addTimerElement = useSlideStore((s) => s.addTimerElement)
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
  const isImportingMedia = useMediaStore((s) => s.isImporting)
  const importMediaPaths = useMediaStore((s) => s.importMediaPaths)
  const imageAssets = mediaAssets.filter((a) => a.kind === 'image')

  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!selectedSlide) return
    const hasFiles = e.dataTransfer.types.includes('Files')
    const hasSelahMedia = e.dataTransfer.types.includes(SELAH_MEDIA_DRAG_TYPE)
    if (!hasFiles && !hasSelahMedia) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (!isDragOverCanvas) setIsDragOverCanvas(true)
  }

  const handleCanvasDragLeave = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOverCanvas(false)
    }
  }

  const handleCanvasDrop = async (e: React.DragEvent<HTMLDivElement>): Promise<void> => {
    e.preventDefault()
    setIsDragOverCanvas(false)
    if (!selectedSlide) return
    setDropNotice(null)

    // 1. Existing asset dragged from the right-sidebar Media tab
    const selahAssetId = e.dataTransfer.getData(SELAH_MEDIA_DRAG_TYPE)
    if (selahAssetId) {
      const asset = useMediaStore.getState().assets.find((a) => a.id === selahAssetId)
      if (asset?.kind === 'image') {
        addImageElement(selectedSlide.id, asset)
      }
      return
    }

    // 2. Local image file(s) dragged from Windows Explorer / macOS Finder
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return

    const paths: string[] = []
    for (const file of files) {
      try {
        const p = window.api.getPathForFile(file)
        if (p) paths.push(p)
      } catch {
        // Ignore files without a host filesystem path
      }
    }

    if (paths.length === 0) {
      setDropNotice('Could not read dropped file path(s). Use + Import in the Media tab instead.')
      return
    }

    const result = await importMediaPaths(paths)
    if (!result) return

    const candidates = [
      ...result.importedAssets,
      ...result.skippedAssets
        .map((s) => result.catalog.assets.find((a) => a.id === s.existingAssetId))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
    ]
    const imageCandidates = candidates.filter((a) => a.kind === 'image')
    if (imageCandidates.length > 1) {
      setBulkImportState({
        assets: imageCandidates,
        warnings: result.errors,
        skippedCount: result.skippedAssets.length
      })
      return
    }
    for (const imgAsset of imageCandidates) {
      addImageElement(selectedSlide.id, imgAsset)
    }

    const videoCount = candidates.filter((a) => a.kind === 'video').length
    if (videoCount > 0 && imageCandidates.length === 0) {
      setDropNotice(
        'Video imported to Media Library. Videos can be applied as slide backgrounds from the Media tab.'
      )
    } else if (result.errors.length > 0) {
      setDropNotice(result.errors.slice(0, 2).join(' '))
    }
  }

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
        onAddTimer={() => {
          if (selectedSlide) {
            addTimerElement(selectedSlide.id, presentationStyle ?? defaultStyle)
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

              <div
                onDragOver={handleCanvasDragOver}
                onDragLeave={handleCanvasDragLeave}
                onDrop={(e) => void handleCanvasDrop(e)}
                className={`relative overflow-hidden rounded-md border shadow-2xl transition-colors ${
                  isDragOverCanvas ? 'border-sky-400 ring-2 ring-sky-400/70' : 'border-sky-500/50'
                }`}
              >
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
                {(isDragOverCanvas || isImportingMedia) && (
                  <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-sky-950/60 backdrop-blur-[1px]">
                    <div className="rounded-lg border border-sky-400/60 bg-zinc-950/90 px-4 py-2.5 text-xs font-semibold text-sky-200 shadow-lg">
                      {isImportingMedia
                        ? 'Importing image into Media Library...'
                        : 'Drop image to import & insert onto slide'}
                    </div>
                  </div>
                )}
              </div>
              {dropNotice && (
                <div className="mt-2 flex items-center justify-between rounded border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                  <span>{dropNotice}</span>
                  <button
                    type="button"
                    onClick={() => setDropNotice(null)}
                    className="ml-3 cursor-pointer text-amber-300 hover:text-amber-100"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex w-full max-w-2xl flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-900/30 p-12 text-center">
              <p className="text-sm font-medium text-zinc-300">Start by adding your first slide.</p>
              <p className="mt-1 text-xs text-zinc-500">
                Add a slide to preview it here and present it to an output monitor.
              </p>
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onNewSlide('text')}
                  className="cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/90 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  + Add Slide
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {bulkImportState && (
        <BulkImageImportModal
          isOpen
          assets={bulkImportState.assets}
          warnings={bulkImportState.warnings}
          skippedCount={bulkImportState.skippedCount}
          onClose={() => setBulkImportState(null)}
          onCompleted={(summary) => setDropNotice(summary)}
        />
      )}
    </section>
  )
}
