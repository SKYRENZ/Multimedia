import { useState } from 'react'
import type {
  FontFamily,
  FontWeight,
  HorizontalAlign,
  Slide,
  SlideTransition,
  TransitionDirection,
  TransitionEffect,
  VerticalAlign
} from '@shared/types'
import {
  DEFAULT_SLIDE_TRANSITION,
  useSlideStore,
  type BackgroundPatch,
  type BibleSlidePatch,
  type TextSlidePatch
} from '../store/slideStore'
import { TextEditorPanel } from './TextEditorPanel'
import { BackgroundPanel } from './BackgroundPanel'
import { ColorControl } from './ColorControl'
import { ElementPropertiesSection } from './ElementPropertiesSection'
import { LayersPanel } from './LayersPanel'
import { InspectorMediaTab } from './InspectorMediaTab'

interface SlidePropertiesPanelProps {
  slide: Slide
  isOverflowing: boolean
  isImageError: boolean
  hasSongStyle?: boolean
  hasPresentationStyle?: boolean
  collapsed?: boolean
  width?: number
  onToggleCollapse?: () => void
  onUpdateText: (patch: TextSlidePatch) => void
  onUpdateBible: (patch: BibleSlidePatch) => void
  onUpdateBackground: (patch: BackgroundPatch) => void
  onUpdateTransition?: (patch: Partial<SlideTransition>) => void
  onResetToSongStyle?: () => void
  onResetToPresentationStyle?: () => void
  onResetToDefaultStyle?: () => void
}

export function SlidePropertiesPanel({
  slide,
  isOverflowing,
  isImageError,
  hasSongStyle = false,
  hasPresentationStyle = false,
  collapsed = false,
  width = 300,
  onToggleCollapse,
  onUpdateText,
  onUpdateBible,
  onUpdateBackground,
  onUpdateTransition,
  onResetToSongStyle,
  onResetToPresentationStyle,
  onResetToDefaultStyle
}: SlidePropertiesPanelProps): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<'properties' | 'layers' | 'media'>('properties')
  const [contentOpen, setContentOpen] = useState(true)
  const [backgroundOpen, setBackgroundOpen] = useState(true)
  const [transitionsOpen, setTransitionsOpen] = useState(false)
  const [previewPhase, setPreviewPhase] = useState<'idle' | 'start' | 'end'>('idle')

  const selectedElementIds = useSlideStore((s) => s.selectedElementIds)
  const addImageElement = useSlideStore((s) => s.addImageElement)
  const selectElements = useSlideStore((s) => s.selectElements)
  const updateElement = useSlideStore((s) => s.updateElement)
  const updateElementsBatch = useSlideStore((s) => s.updateElementsBatch)
  const reorderElementLayer = useSlideStore((s) => s.reorderElementLayer)
  const resetElementPosition = useSlideStore((s) => s.resetElementPosition)
  const duplicateSelectedElements = useSlideStore((s) => s.duplicateSelectedElements)
  const deleteSelectedElements = useSlideStore((s) => s.deleteSelectedElements)
  const splitSlideIntoMultiple = useSlideStore((s) => s.splitSlideIntoMultiple)
  const clearElementSelection = useSlideStore((s) => s.clearElementSelection)

  const elements = slide.elements ?? []
  const selectedElements = elements.filter((el) => selectedElementIds.includes(el.id))

  const transition = slide.transition ?? DEFAULT_SLIDE_TRANSITION

  const runTransitionPreview = (): void => {
    setPreviewPhase('start')
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setPreviewPhase('end')
      })
    })
  }

  if (collapsed) {
    return (
      <aside className="flex w-10 shrink-0 flex-col items-center border-l border-zinc-800 bg-zinc-900/70 py-3">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Properties & Layers"
          aria-label="Expand Properties & Layers"
          className="cursor-pointer rounded p-1.5 text-xs font-semibold text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          &lt;
        </button>
      </aside>
    )
  }

  return (
    <aside
      style={{ width: `${width}px` }}
      className="flex shrink-0 flex-col border-l border-zinc-800 bg-zinc-900/70"
    >
      <div className="flex items-center justify-between border-b border-zinc-800 px-2.5 py-2">
        <div
          role="tablist"
          aria-label="Inspector tabs"
          className="flex rounded border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'properties'}
            onClick={() => setActiveTab('properties')}
            className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
              activeTab === 'properties'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Properties
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'layers'}
            onClick={() => setActiveTab('layers')}
            className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
              activeTab === 'layers'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Layers ({elements.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'media'}
            onClick={() => setActiveTab('media')}
            className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
              activeTab === 'media'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Media
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Inspector"
          aria-label="Collapse Inspector"
          className="cursor-pointer rounded px-1.5 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          &gt;
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'media' ? (
          <InspectorMediaTab
            onInsertImage={(asset) => {
              addImageElement(slide.id, asset)
            }}
            onSetBackground={(asset) => {
              onUpdateBackground({
                type: asset.kind === 'video' ? 'video' : 'image',
                imageAssetId: asset.id
              })
            }}
          />
        ) : activeTab === 'layers' ? (
          <LayersPanel
            elements={elements}
            selectedElementIds={selectedElementIds}
            onSelectElement={(id, shiftKey) =>
              selectElements([id], shiftKey ? 'toggle' : 'replace')
            }
            onUpdateElement={(id, patch, recordHistory) =>
              updateElement(slide.id, id, patch, recordHistory)
            }
            onReorderLayer={(id, action) => reorderElementLayer(slide.id, id, action)}
            onDuplicate={() => duplicateSelectedElements(slide.id)}
            onDelete={() => deleteSelectedElements(slide.id)}
          />
        ) : selectedElements.length > 0 ? (
          <ElementPropertiesSection
            elements={selectedElements}
            onUpdateElement={(id, patch, recordHistory) =>
              updateElement(slide.id, id, patch, recordHistory)
            }
            onUpdateBatch={(updates, recordHistory) =>
              updateElementsBatch(slide.id, updates, recordHistory)
            }
            onReorderLayer={(id, action) => reorderElementLayer(slide.id, id, action)}
            onResetPosition={(id) => resetElementPosition(slide.id, id)}
            onDuplicate={() => duplicateSelectedElements(slide.id)}
            onDelete={() => deleteSelectedElements(slide.id)}
            onClearSelection={clearElementSelection}
          />
        ) : (
          <>
            {(slide.type === 'text' || slide.type === 'bible') && (
              <div className="border-b border-zinc-800">
                <button
                  type="button"
                  onClick={() => setContentOpen((prev) => !prev)}
                  className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-300 hover:bg-zinc-800/40"
                >
                  <span>{slide.type === 'bible' ? 'Scripture' : 'Content'}</span>
                  <span className="text-zinc-500">{contentOpen ? '▾' : '▸'}</span>
                </button>
                {contentOpen && slide.type === 'text' && (
                  <div className="px-3.5 pb-4">
                    <TextEditorPanel
                      slide={slide}
                      isOverflowing={isOverflowing}
                      onUpdate={onUpdateText}
                      onSplitSlide={(chunks) => splitSlideIntoMultiple(slide.id, chunks)}
                    />
                  </div>
                )}
                {contentOpen && slide.type === 'bible' && (
                  <div className="space-y-3 px-3.5 pb-4">
                    <div className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-300">
                      <div className="font-semibold text-sky-400">
                        {slide.referenceLabel} ({slide.translationAbbr})
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-zinc-300">
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={slide.showReference}
                          onChange={(e) => onUpdateBible({ showReference: e.target.checked })}
                          className="cursor-pointer accent-sky-500"
                        />
                        Reference
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={slide.showTranslation}
                          onChange={(e) => onUpdateBible({ showTranslation: e.target.checked })}
                          className="cursor-pointer accent-sky-500"
                        />
                        Translation
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Scripture font family"
                        value={slide.fontFamily}
                        onChange={(e) =>
                          onUpdateBible({ fontFamily: e.target.value as FontFamily })
                        }
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
                      >
                        {(
                          [
                            'Arial',
                            'Georgia',
                            'Times New Roman',
                            'Verdana',
                            'Tahoma'
                          ] as FontFamily[]
                        ).map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="Scripture font size"
                        type="number"
                        min={20}
                        max={160}
                        value={slide.fontSize}
                        onChange={(e) => {
                          const n = Number(e.target.value)
                          if (!Number.isNaN(n)) {
                            onUpdateBible({ fontSize: Math.min(160, Math.max(20, n)) })
                          }
                        }}
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="grid grid-cols-2 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                        {(['normal', 'bold'] as FontWeight[]).map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onUpdateBible({ fontWeight: w })}
                            className={`cursor-pointer rounded py-1 text-[11px] ${
                              slide.fontWeight === w ? 'bg-sky-600 text-white' : 'text-zinc-400'
                            }`}
                          >
                            {w === 'normal' ? 'Reg' : 'B'}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                        {(['left', 'center', 'right'] as HorizontalAlign[]).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => onUpdateBible({ horizontalAlign: a })}
                            className={`cursor-pointer rounded py-1 text-[11px] uppercase ${
                              slide.horizontalAlign === a
                                ? 'bg-sky-600 text-white'
                                : 'text-zinc-400'
                            }`}
                          >
                            {a[0]}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                        {(['top', 'center', 'bottom'] as VerticalAlign[]).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => onUpdateBible({ verticalAlign: a })}
                            className={`cursor-pointer rounded py-1 text-[11px] uppercase ${
                              slide.verticalAlign === a ? 'bg-sky-600 text-white' : 'text-zinc-400'
                            }`}
                          >
                            {a[0]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <ColorControl
                      id="scripture-text-color"
                      label="Text Color"
                      value={slide.textColor}
                      onChange={(hex) => onUpdateBible({ textColor: hex })}
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={() => setBackgroundOpen((prev) => !prev)}
                className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-300 hover:bg-zinc-800/40"
              >
                <span>Background</span>
                <span className="text-zinc-500">{backgroundOpen ? '▾' : '▸'}</span>
              </button>
              {backgroundOpen && (
                <div className="px-3.5 pb-4">
                  <BackgroundPanel
                    background={slide.background}
                    isImageError={isImageError}
                    onUpdateBackground={onUpdateBackground}
                  />
                </div>
              )}
            </div>

            {(slide.type === 'text' || slide.type === 'bible') && (
              <div className="space-y-1.5 border-t border-zinc-800 px-3.5 py-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-zinc-400">
                    Style Inheritance
                  </span>
                  {slide.hasCustomStyleOverride && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                      Custom Override
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {hasSongStyle && onResetToSongStyle && (
                    <button
                      type="button"
                      onClick={onResetToSongStyle}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                    >
                      Reset to Song Style
                    </button>
                  )}
                  {hasPresentationStyle && onResetToPresentationStyle && (
                    <button
                      type="button"
                      onClick={onResetToPresentationStyle}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                    >
                      Reset to Presentation Style
                    </button>
                  )}
                  {onResetToDefaultStyle && (
                    <button
                      type="button"
                      onClick={onResetToDefaultStyle}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                    >
                      Reset to Default Style
                    </button>
                  )}
                </div>
              </div>
            )}
            {onUpdateTransition && (
              <div className="border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setTransitionsOpen((prev) => !prev)}
                  className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-zinc-300 hover:bg-zinc-800/40"
                >
                  <span>Transitions ({transition.effect})</span>
                  <span className="text-zinc-500">{transitionsOpen ? '▾' : '▸'}</span>
                </button>
                {transitionsOpen && (
                  <div className="space-y-3 px-3.5 pb-4">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="transition-effect-select"
                          className="block text-[11px] text-zinc-400"
                        >
                          Effect
                        </label>
                        <select
                          id="transition-effect-select"
                          value={transition.effect}
                          onChange={(e) =>
                            onUpdateTransition({ effect: e.target.value as TransitionEffect })
                          }
                          className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
                        >
                          <option value="none">None</option>
                          <option value="fade">Fade</option>
                          <option value="push">Push</option>
                          <option value="wipe">Wipe</option>
                          <option value="zoom">Zoom</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="transition-duration-input"
                          className="block text-[11px] text-zinc-400"
                        >
                          Duration (ms)
                        </label>
                        <input
                          id="transition-duration-input"
                          type="number"
                          min={100}
                          max={3000}
                          step={50}
                          disabled={transition.effect === 'none'}
                          value={transition.durationMs}
                          onChange={(e) => {
                            const n = Number(e.target.value)
                            if (!Number.isNaN(n)) {
                              onUpdateTransition({
                                durationMs: Math.min(3000, Math.max(100, n))
                              })
                            }
                          }}
                          className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 disabled:opacity-40"
                        />
                      </div>
                    </div>

                    {(transition.effect === 'push' || transition.effect === 'wipe') && (
                      <div className="space-y-1">
                        <span className="block text-[11px] text-zinc-400">Direction</span>
                        <div className="grid grid-cols-4 gap-1 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                          {(['left', 'right', 'up', 'down'] as TransitionDirection[]).map((dir) => (
                            <button
                              key={dir}
                              type="button"
                              onClick={() => onUpdateTransition({ direction: dir })}
                              className={`cursor-pointer rounded py-1 text-[11px] capitalize ${
                                transition.direction === dir
                                  ? 'bg-sky-600 font-semibold text-white'
                                  : 'text-zinc-400'
                              }`}
                            >
                              {dir}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={runTransitionPreview}
                        className="w-full cursor-pointer rounded border border-zinc-700 bg-zinc-800 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                      >
                        Preview Transition
                      </button>

                      <div className="relative h-14 w-full overflow-hidden rounded border border-zinc-800 bg-zinc-950">
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-500">
                          Outgoing Slide
                        </div>
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            fontSize: '11px',
                            fontWeight: 600,
                            transition:
                              previewPhase === 'end' && transition.effect !== 'none'
                                ? `all ${transition.durationMs}ms ease-in-out`
                                : 'none',
                            opacity:
                              previewPhase === 'start' &&
                              (transition.effect === 'fade' || transition.effect === 'zoom')
                                ? 0
                                : 1,
                            transform:
                              previewPhase === 'start' && transition.effect === 'zoom'
                                ? 'scale(0.88)'
                                : previewPhase === 'start' && transition.effect === 'push'
                                  ? transition.direction === 'left'
                                    ? 'translateX(100%)'
                                    : transition.direction === 'right'
                                      ? 'translateX(-100%)'
                                      : transition.direction === 'up'
                                        ? 'translateY(100%)'
                                        : 'translateY(-100%)'
                                  : 'none',
                            clipPath:
                              previewPhase === 'start' && transition.effect === 'wipe'
                                ? transition.direction === 'left'
                                  ? 'inset(0 0 0 100%)'
                                  : transition.direction === 'right'
                                    ? 'inset(0 100% 0 0)'
                                    : transition.direction === 'up'
                                      ? 'inset(100% 0 0 0)'
                                      : 'inset(0 0 100% 0)'
                                : 'inset(0 0 0 0)'
                          }}
                        >
                          Incoming Slide
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  )
}
