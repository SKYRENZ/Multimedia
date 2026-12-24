import type {
  FontFamily,
  FontWeight,
  HorizontalAlign,
  TextSlide,
  VerticalAlign
} from '@shared/types'
import type { TextSlidePatch } from '../store/slideStore'
import { ColorControl } from './ColorControl'
import { computeAutoFitFontSize, measureTextBlockOverflow } from '../utils/textMeasure'
import { splitSectionLyrics, DEFAULT_LYRICS_SPLIT_OPTIONS } from '../utils/songSlides'

const FONT_FAMILIES: FontFamily[] = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma']

const MIN_FONT_SIZE = 16
const MAX_FONT_SIZE = 240
const FONT_SIZE_STEP = 4

interface TextEditorPanelProps {
  slide: TextSlide
  isOverflowing: boolean
  onUpdate: (patch: TextSlidePatch) => void
  onSplitSlide?: (chunks: string[]) => void
}

export function TextEditorPanel({
  slide,
  isOverflowing,
  onUpdate,
  onSplitSlide
}: TextEditorPanelProps): React.JSX.Element {
  const clampFontSize = (size: number): number =>
    Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)))

  const marginX = slide.marginX ?? 96
  const marginY = slide.marginY ?? 80
  const maxWidthPercent = slide.maxWidthPercent ?? 100
  const boxWidth = Math.max(200, ((1920 - marginX * 2) * maxWidthPercent) / 100)
  const boxHeight = Math.max(160, 1080 - marginY * 2)

  const measure = measureTextBlockOverflow({
    text: slide.text,
    fontFamily: slide.fontFamily,
    fontSize: slide.fontSize,
    fontWeight: slide.fontWeight,
    lineHeight: slide.lineHeight ?? 1.25,
    boxWidth,
    boxHeight
  })
  const effectiveOverflow = isOverflowing || measure.isOverflowing

  return (
    <div className="space-y-3.5">
      {/* Text Content */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="slide-text-input" className="block text-[11px] font-medium text-zinc-400">
            Slide Text / Lyrics
          </label>
          {slide.source && slide.hasLyricEdits && (
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              Slide Edited
            </span>
          )}
        </div>
        <textarea
          id="slide-text-input"
          rows={4}
          value={slide.text}
          placeholder="Enter slide text... (Shift+Enter for manual line break)"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.shiftKey) {
              e.stopPropagation()
              e.preventDefault()
              const target = e.currentTarget
              const start = target.selectionStart ?? slide.text.length
              const end = target.selectionEnd ?? slide.text.length
              const nextText = `${slide.text.slice(0, start)}\n${slide.text.slice(end)}`
              onUpdate({ text: nextText, ...(slide.source ? { hasLyricEdits: true } : {}) })
              requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 1
              })
              return
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ') {
              e.stopPropagation()
            }
          }}
          onChange={(e) =>
            onUpdate({ text: e.target.value, ...(slide.source ? { hasLyricEdits: true } : {}) })
          }
          className="w-full resize-y rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
        />
        <p className="text-[10px] text-zinc-500">
          Press <kbd className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-300">Shift+Enter</kbd> for
          a line break, or blank line for a new paragraph.
        </p>
        {effectiveOverflow && (
          <div
            role="alert"
            className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200"
          >
            <div>
              <strong>Text Overflow:</strong>{' '}
              {[
                measure.horizontalOverflow ? 'Horizontal width exceeded' : null,
                measure.verticalOverflow || isOverflowing ? 'Vertical safe area exceeded' : null
              ]
                .filter(Boolean)
                .join(' & ')}
              .
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const fitted = computeAutoFitFontSize({
                    text: slide.text,
                    fontFamily: slide.fontFamily,
                    startFontSize: slide.fontSize,
                    minFontSize: 24,
                    fontWeight: slide.fontWeight,
                    lineHeight: slide.lineHeight ?? 1.25,
                    boxWidth,
                    boxHeight
                  })
                  onUpdate({ fontSize: fitted })
                }}
                className="cursor-pointer rounded bg-amber-600 px-2 py-1 font-medium text-white hover:bg-amber-500"
              >
                Auto Fit Font
              </button>
              {onSplitSlide && slide.text.includes('\n') && (
                <button
                  type="button"
                  onClick={() => {
                    const chunks = splitSectionLyrics(slide.text, {
                      ...DEFAULT_LYRICS_SPLIT_OPTIONS,
                      maxLinesPerSlide: Math.max(2, Math.floor(slide.text.split('\n').length / 2))
                    })
                    if (chunks.length > 1) onSplitSlide(chunks)
                  }}
                  className="cursor-pointer rounded border border-amber-500/40 bg-zinc-900 px-2 py-1 text-amber-200 hover:bg-zinc-800"
                >
                  Split Across Slides
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Font Family */}
      <div className="space-y-1">
        <label htmlFor="font-family-select" className="block text-[11px] font-medium text-zinc-400">
          Font Family
        </label>
        <select
          id="font-family-select"
          value={slide.fontFamily}
          onChange={(e) => onUpdate({ fontFamily: e.target.value as FontFamily })}
          className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
        >
          {FONT_FAMILIES.map((family) => (
            <option key={family} value={family}>
              {family}
            </option>
          ))}
        </select>
      </div>

      {/* Font Size & Weight */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <label htmlFor="font-size-input" className="block text-[11px] font-medium text-zinc-400">
            Font Size
          </label>
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => onUpdate({ fontSize: clampFontSize(slide.fontSize - FONT_SIZE_STEP) })}
              disabled={slide.fontSize <= MIN_FONT_SIZE}
              aria-label="Decrease font size"
              className="cursor-pointer rounded-l-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              -
            </button>
            <input
              id="font-size-input"
              type="number"
              min={MIN_FONT_SIZE}
              max={MAX_FONT_SIZE}
              value={slide.fontSize}
              onChange={(e) => {
                const parsed = Number(e.target.value)
                if (!Number.isNaN(parsed)) {
                  onUpdate({ fontSize: clampFontSize(parsed) })
                }
              }}
              className="w-full border-y border-zinc-700 bg-zinc-950 py-1.5 text-center text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onUpdate({ fontSize: clampFontSize(slide.fontSize + FONT_SIZE_STEP) })}
              disabled={slide.fontSize >= MAX_FONT_SIZE}
              aria-label="Increase font size"
              className="cursor-pointer rounded-r-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <span className="block text-[11px] font-medium text-zinc-400">Font Weight</span>
          <div className="grid grid-cols-2 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
            {(['normal', 'bold'] as FontWeight[]).map((weight) => (
              <button
                key={weight}
                type="button"
                onClick={() => onUpdate({ fontWeight: weight })}
                className={`cursor-pointer rounded py-1 text-xs capitalize ${
                  slide.fontWeight === weight
                    ? 'bg-sky-600 font-semibold text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {weight}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Horizontal Alignment */}
      <div className="space-y-1">
        <span className="block text-[11px] font-medium text-zinc-400">Horizontal Alignment</span>
        <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
          {(['left', 'center', 'right'] as HorizontalAlign[]).map((align) => (
            <button
              key={align}
              type="button"
              onClick={() => onUpdate({ horizontalAlign: align })}
              className={`cursor-pointer rounded py-1 text-xs capitalize ${
                slide.horizontalAlign === align
                  ? 'bg-sky-600 font-semibold text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {align}
            </button>
          ))}
        </div>
      </div>

      {/* Vertical Alignment */}
      <div className="space-y-1">
        <span className="block text-[11px] font-medium text-zinc-400">Vertical Alignment</span>
        <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
          {(['top', 'center', 'bottom'] as VerticalAlign[]).map((align) => (
            <button
              key={align}
              type="button"
              onClick={() => onUpdate({ verticalAlign: align })}
              className={`cursor-pointer rounded py-1 text-xs capitalize ${
                slide.verticalAlign === align
                  ? 'bg-sky-600 font-semibold text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {align}
            </button>
          ))}
        </div>
      </div>

      {/* Text Color */}
      <ColorControl
        id="text-color-input"
        label="Text Color"
        value={slide.textColor}
        onChange={(hex) => onUpdate({ textColor: hex })}
      />

      {/* Spacing Controls */}
      <div className="space-y-2.5 rounded-md border border-zinc-800 bg-zinc-950/60 p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-zinc-400">Lyrics Spacing</span>
          <button
            type="button"
            onClick={() => onUpdate({ lineHeight: 1.25, paragraphSpacing: 0 })}
            className="cursor-pointer text-[10px] text-sky-400 hover:text-sky-300"
          >
            Reset
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="line-spacing-slider" className="text-zinc-400">
              Line Spacing
            </label>
            <span className="font-mono text-zinc-200">{(slide.lineHeight ?? 1.25).toFixed(2)}</span>
          </div>
          <input
            id="line-spacing-slider"
            type="range"
            min={0.8}
            max={2.5}
            step={0.05}
            value={slide.lineHeight ?? 1.25}
            onChange={(e) => onUpdate({ lineHeight: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="paragraph-spacing-slider" className="text-zinc-400">
              Paragraph Spacing
            </label>
            <span className="font-mono text-zinc-200">{slide.paragraphSpacing ?? 0}px</span>
          </div>
          <input
            id="paragraph-spacing-slider"
            type="range"
            min={0}
            max={120}
            step={4}
            value={slide.paragraphSpacing ?? 0}
            onChange={(e) => onUpdate({ paragraphSpacing: Number(e.target.value) })}
            className="w-full accent-sky-500"
          />
        </div>
      </div>
    </div>
  )
}
