import { useEffect, useMemo, useRef, useState } from 'react'
import type { Slide, SlideElement } from '@shared/types'
import { LOGICAL_SLIDE_HEIGHT, LOGICAL_SLIDE_WIDTH } from './SlideRenderer'
import { MIN_ELEMENT_SIZE } from '../store/slideStore'
import { measureTextElementOverflow } from '../utils/textMeasure'

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

interface GuideLine {
  orientation: 'v' | 'h'
  pos: number
}

interface SlideCanvasOverlayProps {
  slide: Slide
  scale: number
  selectedElementIds: string[]
  editingElementId: string | null
  snapEnabled: boolean
  showSafeGuides?: boolean
  onSelectElements: (ids: string[], mode?: 'replace' | 'toggle' | 'add') => void
  onClearSelection: () => void
  onSetEditingElementId: (id: string | null) => void
  onPushHistoryCheckpoint: () => void
  onUpdateElement: (
    elementId: string,
    patch: Partial<SlideElement>,
    recordHistory?: boolean
  ) => void
  onUpdateElementsBatch: (
    updates: Record<string, Partial<SlideElement>>,
    recordHistory?: boolean
  ) => void
}

const SNAP_THRESHOLD = 12
const SAFE_LEFT = 96
const SAFE_RIGHT = LOGICAL_SLIDE_WIDTH - 96
const SAFE_TOP = 80
const SAFE_BOTTOM = LOGICAL_SLIDE_HEIGHT - 80

export function SlideCanvasOverlay({
  slide,
  scale,
  selectedElementIds,
  editingElementId,
  snapEnabled,
  showSafeGuides = true,
  onSelectElements,
  onClearSelection,
  onSetEditingElementId,
  onPushHistoryCheckpoint,
  onUpdateElement,
  onUpdateElementsBatch
}: SlideCanvasOverlayProps): React.JSX.Element {
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const [guides, setGuides] = useState<GuideLine[]>([])
  const [marquee, setMarquee] = useState<{
    x1: number
    y1: number
    x2: number
    y2: number
  } | null>(null)

  const elements = slide.elements ?? []
  const selectedSet = new Set(selectedElementIds)
  const visibleElements = [...elements].filter((e) => e.visible).sort((a, b) => a.zIndex - b.zIndex)

  const slideMarginX =
    slide.type === 'text' || slide.type === 'bible' ? (slide.marginX ?? SAFE_LEFT) : SAFE_LEFT
  const slideMarginY =
    slide.type === 'text' || slide.type === 'bible' ? (slide.marginY ?? SAFE_TOP) : SAFE_TOP

  const overflowingIds = useMemo(() => {
    const ids = new Set<string>()
    for (const el of visibleElements) {
      if (el.type === 'text' && measureTextElementOverflow(el).isOverflowing) {
        ids.add(el.id)
      }
    }
    return ids
  }, [visibleElements])

  const toLogical = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = overlayRef.current?.getBoundingClientRect()
    if (!rect || scale <= 0) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left) / scale,
      y: (clientY - rect.top) / scale
    }
  }

  const computeSnap = (
    movingId: string,
    x: number,
    y: number,
    w: number,
    h: number
  ): { x: number; y: number; guides: GuideLine[] } => {
    if (!snapEnabled) return { x, y, guides: [] }
    const vTargets = [0, SAFE_LEFT, LOGICAL_SLIDE_WIDTH / 2, SAFE_RIGHT, LOGICAL_SLIDE_WIDTH]
    const hTargets = [0, SAFE_TOP, LOGICAL_SLIDE_HEIGHT / 2, SAFE_BOTTOM, LOGICAL_SLIDE_HEIGHT]

    for (const other of visibleElements) {
      if (other.id === movingId || selectedSet.has(other.id)) continue
      vTargets.push(other.x, other.x + other.width / 2, other.x + other.width)
      hTargets.push(other.y, other.y + other.height / 2, other.y + other.height)
    }

    let snappedX = x
    let snappedY = y
    const nextGuides: GuideLine[] = []

    const xCandidates = [
      { edge: x, offset: 0 },
      { edge: x + w / 2, offset: -w / 2 },
      { edge: x + w, offset: -w }
    ]
    let bestDx = SNAP_THRESHOLD + 1
    let bestGuideX: number | null = null
    for (const c of xCandidates) {
      for (const target of vTargets) {
        const dist = Math.abs(c.edge - target)
        if (dist < bestDx) {
          bestDx = dist
          snappedX = target + c.offset
          bestGuideX = target
        }
      }
    }
    if (bestGuideX !== null) nextGuides.push({ orientation: 'v', pos: bestGuideX })

    const yCandidates = [
      { edge: y, offset: 0 },
      { edge: y + h / 2, offset: -h / 2 },
      { edge: y + h, offset: -h }
    ]
    let bestDy = SNAP_THRESHOLD + 1
    let bestGuideY: number | null = null
    for (const c of yCandidates) {
      for (const target of hTargets) {
        const dist = Math.abs(c.edge - target)
        if (dist < bestDy) {
          bestDy = dist
          snappedY = target + c.offset
          bestGuideY = target
        }
      }
    }
    if (bestGuideY !== null) nextGuides.push({ orientation: 'h', pos: bestGuideY })

    return { x: Math.round(snappedX), y: Math.round(snappedY), guides: nextGuides }
  }

  const startDragMove = (e: React.PointerEvent, el: SlideElement): void => {
    if (e.button !== 0 || editingElementId === el.id) return
    e.stopPropagation()

    if (e.shiftKey) {
      onSelectElements([el.id], 'toggle')
      return
    }

    const activeIds = selectedSet.has(el.id) ? selectedElementIds : [el.id]
    if (!selectedSet.has(el.id)) {
      onSelectElements([el.id], 'replace')
    }

    if (el.locked) return

    const startPt = toLogical(e.clientX, e.clientY)
    const initialPositions = new Map<string, { x: number; y: number; w: number; h: number }>()
    for (const item of elements) {
      if (activeIds.includes(item.id) && !item.locked) {
        initialPositions.set(item.id, {
          x: item.x,
          y: item.y,
          w: item.width,
          h: item.height
        })
      }
    }
    if (initialPositions.size === 0) return

    let historySaved = false
    const onMove = (moveEvent: PointerEvent): void => {
      const pt = toLogical(moveEvent.clientX, moveEvent.clientY)
      const dx = pt.x - startPt.x
      const dy = pt.y - startPt.y
      if (!historySaved && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        onPushHistoryCheckpoint()
        historySaved = true
      }

      const primaryInit = initialPositions.get(el.id)!
      const snapped = computeSnap(
        el.id,
        primaryInit.x + dx,
        primaryInit.y + dy,
        primaryInit.w,
        primaryInit.h
      )
      const finalDx = snapped.x - primaryInit.x
      const finalDy = snapped.y - primaryInit.y
      setGuides(snapped.guides)

      const batch: Record<string, Partial<SlideElement>> = {}
      initialPositions.forEach((pos, id) => {
        batch[id] = { x: Math.round(pos.x + finalDx), y: Math.round(pos.y + finalDy) }
      })
      onUpdateElementsBatch(batch, false)
    }

    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setGuides([])
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startResize = (e: React.PointerEvent, el: SlideElement, dir: HandleDir): void => {
    if (e.button !== 0 || el.locked) return
    e.stopPropagation()
    const startPt = toLogical(e.clientX, e.clientY)
    const init = { x: el.x, y: el.y, w: el.width, h: el.height }
    const keepRatio = el.type === 'image' && el.lockAspectRatio
    const ratio = el.width / Math.max(1, el.height)
    let historySaved = false

    const onMove = (moveEvent: PointerEvent): void => {
      const pt = toLogical(moveEvent.clientX, moveEvent.clientY)
      const dx = pt.x - startPt.x
      const dy = pt.y - startPt.y
      if (!historySaved && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        onPushHistoryCheckpoint()
        historySaved = true
      }

      let nx = init.x
      let ny = init.y
      let nw = init.w
      let nh = init.h

      if (dir.includes('e')) nw = Math.max(MIN_ELEMENT_SIZE, init.w + dx)
      if (dir.includes('s')) nh = Math.max(MIN_ELEMENT_SIZE, init.h + dy)
      if (dir.includes('w')) {
        const nextW = Math.max(MIN_ELEMENT_SIZE, init.w - dx)
        nx = init.x + (init.w - nextW)
        nw = nextW
      }
      if (dir.includes('n')) {
        const nextH = Math.max(MIN_ELEMENT_SIZE, init.h - dy)
        ny = init.y + (init.h - nextH)
        nh = nextH
      }

      if (keepRatio) {
        if (dir === 'n' || dir === 's') {
          nw = Math.max(MIN_ELEMENT_SIZE, Math.round(nh * ratio))
        } else {
          nh = Math.max(MIN_ELEMENT_SIZE, Math.round(nw / ratio))
          if (dir.includes('n')) ny = init.y + (init.h - nh)
        }
      }

      onUpdateElement(
        el.id,
        {
          x: Math.round(nx),
          y: Math.round(ny),
          width: Math.round(nw),
          height: Math.round(nh)
        },
        false
      )
    }

    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startRotate = (e: React.PointerEvent, el: SlideElement): void => {
    if (e.button !== 0 || el.locked) return
    e.stopPropagation()
    const cx = el.x + el.width / 2
    const cy = el.y + el.height / 2
    let historySaved = false

    const onMove = (moveEvent: PointerEvent): void => {
      const pt = toLogical(moveEvent.clientX, moveEvent.clientY)
      if (!historySaved) {
        onPushHistoryCheckpoint()
        historySaved = true
      }
      const rad = Math.atan2(pt.y - cy, pt.x - cx)
      let deg = (rad * 180) / Math.PI + 90
      if (deg < 0) deg += 360
      if (moveEvent.shiftKey) {
        deg = Math.round(deg / 15) * 15
      }
      onUpdateElement(el.id, { rotation: Math.round(deg) % 360 }, false)
    }

    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const handleCanvasPointerDown = (e: React.PointerEvent): void => {
    if (e.button !== 0) return
    if (editingElementId) {
      onSetEditingElementId(null)
    }
    onClearSelection()
    const startPt = toLogical(e.clientX, e.clientY)
    setMarquee({ x1: startPt.x, y1: startPt.y, x2: startPt.x, y2: startPt.y })

    const onMove = (moveEvent: PointerEvent): void => {
      const pt = toLogical(moveEvent.clientX, moveEvent.clientY)
      setMarquee({ x1: startPt.x, y1: startPt.y, x2: pt.x, y2: pt.y })
    }

    const onUp = (upEvent: PointerEvent): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      const endPt = toLogical(upEvent.clientX, upEvent.clientY)
      const rx = Math.min(startPt.x, endPt.x)
      const ry = Math.min(startPt.y, endPt.y)
      const rw = Math.abs(endPt.x - startPt.x)
      const rh = Math.abs(endPt.y - startPt.y)
      setMarquee(null)
      if (rw > 8 && rh > 8) {
        const hits = visibleElements
          .filter(
            (el) =>
              el.x < rx + rw && el.x + el.width > rx && el.y < ry + rh && el.y + el.height > ry
          )
          .map((el) => el.id)
        if (hits.length > 0) {
          onSelectElements(hits, 'replace')
        }
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Keep textarea focused when entering inline edit mode
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    if (editingElementId && textareaRef.current) {
      textareaRef.current.focus()
      textareaRef.current.select()
    }
  }, [editingElementId])

  const handleSize = Math.max(10, Math.round(12 / Math.max(0.25, scale)))

  return (
    <div
      ref={overlayRef}
      onPointerDown={handleCanvasPointerDown}
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: `${LOGICAL_SLIDE_WIDTH}px`,
        height: `${LOGICAL_SLIDE_HEIGHT}px`,
        transform: `translate(-50%, -50%) scale(${scale})`,
        transformOrigin: 'center center',
        zIndex: 50,
        userSelect: editingElementId ? 'text' : 'none'
      }}
    >
      {/* Safe-area margin guides (16:9 configurable + 4:3 inner reference) */}
      {showSafeGuides && (
        <>
          <div
            style={{
              position: 'absolute',
              left: `${slideMarginX}px`,
              top: `${slideMarginY}px`,
              width: `${Math.max(40, LOGICAL_SLIDE_WIDTH - slideMarginX * 2)}px`,
              height: `${Math.max(40, LOGICAL_SLIDE_HEIGHT - slideMarginY * 2)}px`,
              border: '1px dashed rgba(148, 163, 184, 0.28)',
              pointerEvents: 'none'
            }}
          />
          <div
            title="4:3 Safe Frame Reference"
            style={{
              position: 'absolute',
              left: '240px',
              top: '0px',
              width: '1440px',
              height: '1080px',
              borderLeft: '1px dotted rgba(56, 189, 248, 0.16)',
              borderRight: '1px dotted rgba(56, 189, 248, 0.16)',
              pointerEvents: 'none'
            }}
          />
        </>
      )}

      {/* Active Snap Guides */}
      {guides.map((g, idx) =>
        g.orientation === 'v' ? (
          <div
            key={`gv-${idx}`}
            style={{
              position: 'absolute',
              left: `${g.pos}px`,
              top: 0,
              bottom: 0,
              width: '2px',
              backgroundColor: '#38bdf8',
              pointerEvents: 'none',
              zIndex: 999
            }}
          />
        ) : (
          <div
            key={`gh-${idx}`}
            style={{
              position: 'absolute',
              top: `${g.pos}px`,
              left: 0,
              right: 0,
              height: '2px',
              backgroundColor: '#38bdf8',
              pointerEvents: 'none',
              zIndex: 999
            }}
          />
        )
      )}

      {/* Element Hitboxes, Selection Outlines, Handles, and Inline Editor */}
      {visibleElements.map((el) => {
        const isSelected = selectedSet.has(el.id)
        const isEditing = editingElementId === el.id
        const isOverflowing = overflowingIds.has(el.id)
        const showHandles =
          isSelected && !isEditing && selectedElementIds.length === 1 && !el.locked

        const handles: { dir: HandleDir; left: string; top: string; cursor: string }[] = [
          { dir: 'nw', left: '0%', top: '0%', cursor: 'nwse-resize' },
          { dir: 'n', left: '50%', top: '0%', cursor: 'ns-resize' },
          { dir: 'ne', left: '100%', top: '0%', cursor: 'nesw-resize' },
          { dir: 'e', left: '100%', top: '50%', cursor: 'ew-resize' },
          { dir: 'se', left: '100%', top: '100%', cursor: 'nwse-resize' },
          { dir: 's', left: '50%', top: '100%', cursor: 'ns-resize' },
          { dir: 'sw', left: '0%', top: '100%', cursor: 'nesw-resize' },
          { dir: 'w', left: '0%', top: '50%', cursor: 'ew-resize' }
        ]

        return (
          <div
            key={el.id}
            onPointerDown={(e) => startDragMove(e, el)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              if (el.type === 'text' && !el.locked) {
                onPushHistoryCheckpoint()
                onSetEditingElementId(el.id)
              }
            }}
            style={{
              position: 'absolute',
              left: `${el.x}px`,
              top: `${el.y}px`,
              width: `${el.width}px`,
              height: `${el.height}px`,
              zIndex: 20 + el.zIndex,
              transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
              transformOrigin: 'center center',
              cursor: isEditing ? 'text' : el.locked ? 'not-allowed' : 'move',
              outline: isSelected
                ? el.locked
                  ? `${Math.max(2, 3 / scale)}px solid #f59e0b`
                  : isOverflowing
                    ? `${Math.max(2, 3 / scale)}px solid #fb7185`
                    : `${Math.max(2, 3 / scale)}px solid #38bdf8`
                : isOverflowing
                  ? `${Math.max(2, 2 / scale)}px dashed #f59e0b`
                  : 'none',
              boxSizing: 'border-box'
            }}
          >
            {isEditing && el.type === 'text' && (
              <textarea
                ref={textareaRef}
                value={el.text}
                onChange={(e) => onUpdateElement(el.id, { text: e.target.value }, false)}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Escape') {
                    onSetEditingElementId(null)
                  }
                }}
                onBlur={() => onSetEditingElementId(null)}
                style={{
                  width: '100%',
                  height: '100%',
                  padding: '12px 16px',
                  background: 'rgba(9, 9, 11, 0.45)',
                  color: el.textColor,
                  fontFamily: el.fontFamily,
                  fontSize: `${el.fontSize}px`,
                  fontWeight: el.fontWeight,
                  lineHeight: el.lineHeight,
                  textAlign: el.horizontalAlign,
                  border: 'none',
                  outline: 'none',
                  resize: 'none',
                  overflow: 'hidden'
                }}
              />
            )}

            {showHandles && (
              <>
                {/* Rotation handle */}
                <div
                  onPointerDown={(e) => startRotate(e, el)}
                  title="Drag to rotate (Hold Shift for 15° snap)"
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: `${-handleSize * 2.4}px`,
                    width: `${handleSize * 1.1}px`,
                    height: `${handleSize * 1.1}px`,
                    transform: 'translate(-50%, -50%)',
                    borderRadius: '9999px',
                    backgroundColor: '#38bdf8',
                    border: '2px solid #09090b',
                    cursor: 'grab'
                  }}
                />
                {handles.map((h) => (
                  <div
                    key={h.dir}
                    onPointerDown={(e) => startResize(e, el, h.dir)}
                    style={{
                      position: 'absolute',
                      left: h.left,
                      top: h.top,
                      width: `${handleSize}px`,
                      height: `${handleSize}px`,
                      transform: 'translate(-50%, -50%)',
                      backgroundColor: '#ffffff',
                      border: '2px solid #0284c7',
                      borderRadius: '2px',
                      cursor: h.cursor
                    }}
                  />
                ))}
              </>
            )}
          </div>
        )
      })}

      {/* Marquee Drag Selection Box */}
      {marquee && (
        <div
          style={{
            position: 'absolute',
            left: `${Math.min(marquee.x1, marquee.x2)}px`,
            top: `${Math.min(marquee.y1, marquee.y2)}px`,
            width: `${Math.abs(marquee.x2 - marquee.x1)}px`,
            height: `${Math.abs(marquee.y2 - marquee.y1)}px`,
            border: '2px solid #38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.14)',
            pointerEvents: 'none',
            zIndex: 1000
          }}
        />
      )}
    </div>
  )
}
