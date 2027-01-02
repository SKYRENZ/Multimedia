import { useState } from 'react'
import type { SlideElement } from '@shared/types'

interface LayersPanelProps {
  elements: SlideElement[]
  selectedElementIds: string[]
  onSelectElement: (id: string, shiftKey: boolean) => void
  onUpdateElement: (id: string, patch: Partial<SlideElement>, recordHistory?: boolean) => void
  onReorderLayer: (id: string, action: 'front' | 'forward' | 'backward' | 'back') => void
  onDuplicate: () => void
  onDelete: () => void
}

function elementIcon(el: SlideElement): string {
  if (el.type === 'text') return 'T'
  if (el.type === 'image') return 'IMG'
  if (el.type === 'timer') return 'TMR'
  return 'SHP'
}

export function LayersPanel({
  elements,
  selectedElementIds,
  onSelectElement,
  onUpdateElement,
  onReorderLayer,
  onDuplicate,
  onDelete
}: LayersPanelProps): React.JSX.Element {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')

  // Display top-most layer first
  const ordered = [...elements].sort((a, b) => b.zIndex - a.zIndex)
  const selectedSet = new Set(selectedElementIds)

  return (
    <div className="flex flex-1 flex-col text-xs">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Layers ({elements.length})
        </span>
        {selectedElementIds.length > 0 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onDuplicate}
              title="Duplicate Selected"
              className="cursor-pointer rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800"
            >
              Dup
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Delete Selected"
              className="cursor-pointer rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/15"
            >
              Del
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-2">
        {ordered.length === 0 ? (
          <p className="py-6 text-center text-[11px] text-zinc-500">
            No elements on this slide yet. Use + Add Text, + Image, or + Shape above the canvas.
          </p>
        ) : (
          ordered.map((el) => {
            const isSelected = selectedSet.has(el.id)
            return (
              <div
                key={el.id}
                onClick={(e) => onSelectElement(el.id, e.shiftKey)}
                className={`group flex cursor-pointer items-center justify-between gap-1.5 rounded border px-2 py-1.5 ${
                  isSelected
                    ? 'border-sky-500/60 bg-sky-500/15 text-zinc-100'
                    : 'border-zinc-800/80 bg-zinc-950/50 text-zinc-300 hover:bg-zinc-800/60'
                } ${!el.visible ? 'opacity-50' : ''}`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-[9px] font-semibold text-zinc-400">
                    {elementIcon(el)}
                  </span>
                  {renamingId === el.id ? (
                    <input
                      value={draftName}
                      autoFocus
                      onChange={(e) => setDraftName(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') {
                          if (draftName.trim()) {
                            onUpdateElement(el.id, { name: draftName.trim() }, true)
                          }
                          setRenamingId(null)
                        } else if (e.key === 'Escape') {
                          setRenamingId(null)
                        }
                      }}
                      onBlur={() => {
                        if (draftName.trim()) {
                          onUpdateElement(el.id, { name: draftName.trim() }, true)
                        }
                        setRenamingId(null)
                      }}
                      className="w-full rounded border border-sky-500 bg-zinc-950 px-1 py-0.5 text-[11px] text-zinc-100 outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={(e) => {
                        e.stopPropagation()
                        setRenamingId(el.id)
                        setDraftName(el.name)
                      }}
                      title="Double-click to rename layer"
                      className="truncate text-[11px]"
                    >
                      {el.name}
                    </span>
                  )}
                </div>

                <div
                  className="flex shrink-0 items-center gap-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    title="Move Up"
                    onClick={() => onReorderLayer(el.id, 'forward')}
                    className="cursor-pointer rounded px-1 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    title="Move Down"
                    onClick={() => onReorderLayer(el.id, 'backward')}
                    className="cursor-pointer rounded px-1 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    title={el.locked ? 'Unlock Element' : 'Lock Element'}
                    onClick={() => onUpdateElement(el.id, { locked: !el.locked }, true)}
                    className={`cursor-pointer rounded px-1 py-0.5 text-[10px] ${
                      el.locked ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {el.locked ? 'Lock' : 'Unl'}
                  </button>
                  <button
                    type="button"
                    title={el.visible ? 'Hide Element' : 'Show Element'}
                    onClick={() => onUpdateElement(el.id, { visible: !el.visible }, true)}
                    className={`cursor-pointer rounded px-1 py-0.5 text-[10px] ${
                      el.visible ? 'text-zinc-400 hover:text-zinc-100' : 'text-rose-300'
                    }`}
                  >
                    {el.visible ? 'Vis' : 'Hid'}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
