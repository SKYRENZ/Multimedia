import type {
  BackgroundFit,
  FontFamily,
  FontWeight,
  HorizontalAlign,
  SlideElement,
  VerticalAlign
} from '@shared/types'
import { MIN_ELEMENT_SIZE } from '../store/slideStore'
import { ColorControl } from './ColorControl'
import { computeAutoFitFontSize, measureTextElementOverflow } from '../utils/textMeasure'

const FONT_FAMILIES: FontFamily[] = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma']

interface ElementPropertiesSectionProps {
  elements: SlideElement[]
  onUpdateElement: (id: string, patch: Partial<SlideElement>, recordHistory?: boolean) => void
  onUpdateBatch: (updates: Record<string, Partial<SlideElement>>, recordHistory?: boolean) => void
  onReorderLayer: (id: string, action: 'front' | 'forward' | 'backward' | 'back') => void
  onResetPosition: (id: string) => void
  onDuplicate: () => void
  onDelete: () => void
  onClearSelection: () => void
}

export function ElementPropertiesSection({
  elements,
  onUpdateElement,
  onUpdateBatch,
  onReorderLayer,
  onResetPosition,
  onDuplicate,
  onDelete,
  onClearSelection
}: ElementPropertiesSectionProps): React.JSX.Element {
  if (elements.length > 1) {
    const anyUnlocked = elements.some((e) => !e.locked)
    return (
      <div className="space-y-3 p-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sky-300">{elements.length} Elements Selected</span>
          <button
            type="button"
            onClick={onClearSelection}
            className="cursor-pointer text-[11px] text-zinc-400 hover:text-zinc-200"
          >
            Clear
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const batch: Record<string, Partial<SlideElement>> = {}
              for (const el of elements) {
                batch[el.id] = { locked: anyUnlocked }
              }
              onUpdateBatch(batch, true)
            }}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200 hover:bg-zinc-700"
          >
            {anyUnlocked ? 'Lock All' : 'Unlock All'}
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-zinc-200 hover:bg-zinc-700"
          >
            Duplicate
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="col-span-2 cursor-pointer rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1.5 text-rose-200 hover:bg-rose-500/25"
          >
            Delete Selected
          </button>
        </div>
      </div>
    )
  }

  const el = elements[0]
  const disabled = el.locked
  const textOverflow = el.type === 'text' ? measureTextElementOverflow(el) : null

  return (
    <div className="space-y-3.5 p-3.5 text-xs">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-semibold text-sky-300">{el.name}</div>
          <div className="text-[10px] text-zinc-500 uppercase">{el.type} Element</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdateElement(el.id, { locked: !el.locked }, true)}
            className={`cursor-pointer rounded border px-2 py-0.5 text-[11px] ${
              el.locked
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            {el.locked ? 'Unlock' : 'Lock'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateElement(el.id, { visible: !el.visible }, true)}
            className="cursor-pointer rounded border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            {el.visible ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      {disabled && (
        <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
          This element is locked. Unlock it to move, resize, rotate, or change styles.
        </div>
      )}

      {/* Element-Type Specific Properties */}
      {el.type === 'text' && (
        <div className="space-y-3 border-b border-zinc-800 pb-3">
          {textOverflow?.isOverflowing && (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-200"
            >
              <div>
                <strong>Text Overflow Detected:</strong>{' '}
                {[
                  textOverflow.horizontalOverflow ? 'Horizontal (word wider than box)' : null,
                  textOverflow.verticalOverflow
                    ? `Vertical (${Math.round(textOverflow.contentHeight)}px > ${Math.round(el.height - 24)}px)`
                    : null
                ]
                  .filter(Boolean)
                  .join(' & ')}
                .
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    const fitted = computeAutoFitFontSize({
                      text: el.text,
                      fontFamily: el.fontFamily,
                      startFontSize: el.fontSize,
                      minFontSize: 20,
                      fontWeight: el.fontWeight,
                      lineHeight: el.lineHeight ?? 1.25,
                      boxWidth: Math.max(1, el.width - 32),
                      boxHeight: Math.max(1, el.height - 24)
                    })
                    onUpdateElement(el.id, { fontSize: fitted, hasCustomStyleOverride: true }, true)
                  }}
                  className="cursor-pointer rounded bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-500 disabled:opacity-40"
                >
                  Auto Fit Font
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    const neededH = Math.min(920, Math.ceil(textOverflow.contentHeight + 36))
                    const nextH = Math.max(el.height, neededH)
                    const nextY = Math.min(el.y, Math.max(80, 1000 - nextH))
                    onUpdateElement(el.id, { height: nextH, y: nextY }, true)
                  }}
                  className="cursor-pointer rounded border border-amber-500/40 bg-zinc-900 px-2 py-1 text-amber-200 hover:bg-zinc-800 disabled:opacity-40"
                >
                  Expand Text Box
                </button>
              </div>
            </div>
          )}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-zinc-400">Text Content</label>
            <textarea
              rows={3}
              disabled={disabled}
              value={el.text}
              onChange={(e) => onUpdateElement(el.id, { text: e.target.value }, true)}
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 disabled:opacity-50"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Element font family"
              disabled={disabled}
              value={el.fontFamily}
              onChange={(e) =>
                onUpdateElement(
                  el.id,
                  { fontFamily: e.target.value as FontFamily, hasCustomStyleOverride: true },
                  true
                )
              }
              className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 disabled:opacity-50"
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <input
              aria-label="Element font size"
              type="number"
              disabled={disabled}
              min={12}
              max={240}
              value={el.fontSize}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (!Number.isNaN(v)) {
                  onUpdateElement(
                    el.id,
                    {
                      fontSize: Math.min(240, Math.max(12, Math.round(v))),
                      hasCustomStyleOverride: true
                    },
                    true
                  )
                }
              }}
              className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 disabled:opacity-50"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div className="grid grid-cols-2 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
              {(['normal', 'bold'] as FontWeight[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onUpdateElement(el.id, { fontWeight: w, hasCustomStyleOverride: true }, true)
                  }
                  className={`cursor-pointer rounded py-1 text-[11px] ${
                    el.fontWeight === w ? 'bg-sky-600 text-white' : 'text-zinc-400'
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
                  disabled={disabled}
                  onClick={() =>
                    onUpdateElement(
                      el.id,
                      { horizontalAlign: a, hasCustomStyleOverride: true },
                      true
                    )
                  }
                  className={`cursor-pointer rounded py-1 text-[11px] uppercase ${
                    el.horizontalAlign === a ? 'bg-sky-600 text-white' : 'text-zinc-400'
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
                  disabled={disabled}
                  onClick={() =>
                    onUpdateElement(el.id, { verticalAlign: a, hasCustomStyleOverride: true }, true)
                  }
                  className={`cursor-pointer rounded py-1 text-[11px] uppercase ${
                    el.verticalAlign === a ? 'bg-sky-600 text-white' : 'text-zinc-400'
                  }`}
                >
                  {a[0]}
                </button>
              ))}
            </div>
          </div>

          <ColorControl
            id="element-text-color"
            label="Text Color"
            value={el.textColor}
            onChange={(hex) =>
              onUpdateElement(el.id, { textColor: hex, hasCustomStyleOverride: true }, true)
            }
          />

          <div className="flex items-center justify-between">
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
              <input
                type="checkbox"
                disabled={disabled}
                checked={el.textShadow}
                onChange={(e) =>
                  onUpdateElement(
                    el.id,
                    { textShadow: e.target.checked, hasCustomStyleOverride: true },
                    true
                  )
                }
                className="accent-sky-500"
              />
              Text Shadow
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-zinc-400">Line</span>
              <input
                type="number"
                step={0.05}
                min={0.9}
                max={2.5}
                disabled={disabled}
                value={el.lineHeight}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isNaN(v)) {
                    onUpdateElement(
                      el.id,
                      {
                        lineHeight: Math.min(2.5, Math.max(0.9, v)),
                        hasCustomStyleOverride: true
                      },
                      true
                    )
                  }
                }}
                className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-xs text-zinc-100"
              />
            </div>
          </div>
        </div>
      )}

      {el.type === 'image' && (
        <div className="space-y-3 border-b border-zinc-800 pb-3">
          <div className="space-y-1">
            <span className="block text-[11px] font-medium text-zinc-400">Image Fit</span>
            <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
              {(['contain', 'cover', 'stretch'] as BackgroundFit[]).map((fit) => (
                <button
                  key={fit}
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdateElement(el.id, { fit }, true)}
                  className={`cursor-pointer rounded py-1 text-xs capitalize ${
                    el.fit === fit ? 'bg-sky-600 font-semibold text-white' : 'text-zinc-400'
                  }`}
                >
                  {fit}
                </button>
              ))}
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
            <input
              type="checkbox"
              disabled={disabled}
              checked={el.lockAspectRatio}
              onChange={(e) => onUpdateElement(el.id, { lockAspectRatio: e.target.checked }, true)}
              className="accent-sky-500"
            />
            Preserve Aspect Ratio on Resize
          </label>
        </div>
      )}

      {el.type === 'shape' && (
        <div className="space-y-3 border-b border-zinc-800 pb-3">
          <ColorControl
            id="shape-fill-color"
            label={el.shapeType === 'line' ? 'Line Color' : 'Fill Color'}
            value={el.fillColor}
            onChange={(hex) => onUpdateElement(el.id, { fillColor: hex }, true)}
          />
          {el.shapeType !== 'line' && (
            <ColorControl
              id="shape-border-color"
              label="Border Color"
              value={el.borderColor}
              onChange={(hex) => onUpdateElement(el.id, { borderColor: hex }, true)}
            />
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-zinc-400">
                {el.shapeType === 'line' ? 'Thickness' : 'Border Width'}
              </label>
              <input
                type="number"
                min={0}
                max={48}
                disabled={disabled}
                value={el.borderWidth}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isNaN(v)) {
                    onUpdateElement(el.id, { borderWidth: Math.min(48, Math.max(0, v)) }, true)
                  }
                }}
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
              />
            </div>
            {el.shapeType === 'rounded-rectangle' && (
              <div>
                <label className="block text-[11px] text-zinc-400">Corner Radius</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  disabled={disabled}
                  value={el.borderRadius}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    if (!Number.isNaN(v)) {
                      onUpdateElement(el.id, { borderRadius: Math.min(200, Math.max(0, v)) }, true)
                    }
                  }}
                  className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Position, Size, Rotation, Opacity */}
      <div className="space-y-2.5 border-b border-zinc-800 pb-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Position &amp; Size
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onResetPosition(el.id)}
            className="cursor-pointer text-[11px] text-sky-400 hover:underline disabled:opacity-40"
          >
            Reset Position
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { key: 'x', label: 'X' },
              { key: 'y', label: 'Y' },
              { key: 'width', label: 'Width', min: MIN_ELEMENT_SIZE },
              { key: 'height', label: 'Height', min: MIN_ELEMENT_SIZE }
            ] as { key: 'x' | 'y' | 'width' | 'height'; label: string; min?: number }[]
          ).map((field) => (
            <label key={field.key} className="block text-[11px] text-zinc-400">
              {field.label}
              <input
                type="number"
                disabled={disabled}
                value={Math.round(el[field.key])}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  if (!Number.isNaN(v)) {
                    const clamped = field.min !== undefined ? Math.max(field.min, v) : v
                    onUpdateElement(el.id, { [field.key]: Math.round(clamped) }, true)
                  }
                }}
                className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 disabled:opacity-50"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[11px] text-zinc-400">
            Rotation (°)
            <input
              type="number"
              min={0}
              max={359}
              disabled={disabled}
              value={Math.round(el.rotation)}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (!Number.isNaN(v)) {
                  const norm = ((Math.round(v) % 360) + 360) % 360
                  onUpdateElement(el.id, { rotation: norm }, true)
                }
              }}
              className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 disabled:opacity-50"
            />
          </label>
          <label className="block text-[11px] text-zinc-400">
            Opacity ({Math.round(el.opacity)}%)
            <input
              type="range"
              min={0}
              max={100}
              disabled={disabled}
              value={el.opacity}
              onChange={(e) => onUpdateElement(el.id, { opacity: Number(e.target.value) }, true)}
              className="mt-2 w-full accent-sky-500"
            />
          </label>
        </div>
      </div>

      {/* Layer Order & Actions */}
      <div className="space-y-2">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Layer Order
        </span>
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { action: 'front', label: 'Front' },
              { action: 'forward', label: 'Fwd' },
              { action: 'backward', label: 'Backw' },
              { action: 'back', label: 'Back' }
            ] as { action: 'front' | 'forward' | 'backward' | 'back'; label: string }[]
          ).map((item) => (
            <button
              key={item.action}
              type="button"
              onClick={() => onReorderLayer(el.id, item.action)}
              className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onDuplicate}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 py-1.5 text-zinc-200 hover:bg-zinc-700"
          >
            Duplicate
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onDelete}
            className="cursor-pointer rounded border border-rose-500/40 bg-rose-500/15 py-1.5 text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}
