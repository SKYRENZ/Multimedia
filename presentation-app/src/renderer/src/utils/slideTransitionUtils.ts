import type { Slide, SlideTransition } from '@shared/types'

export const LOGICAL_CANVAS_WIDTH = 1920
export const LOGICAL_CANVAS_HEIGHT = 1080

export const DEFAULT_SLIDE_TRANSITION: SlideTransition = {
  effect: 'fade',
  durationMs: 500,
  direction: 'left'
}

export function computeSlideScale(width: number, height: number): number | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }
  return Math.min(width / LOGICAL_CANVAS_WIDTH, height / LOGICAL_CANVAS_HEIGHT)
}

export interface TransitionDiagnosticEvent {
  timestamp: number
  phase: 'start' | 'complete' | 'interrupt' | 'skip' | 'error'
  effect: SlideTransition['effect']
  durationMs: number
  outgoingSlideId: string | null
  incomingSlideId: string | null
  sameBackground: boolean
  outputWidth: number
  outputHeight: number
  scale: number | null
  reason?: string
}

const MAX_TRANSITION_DIAGNOSTICS = 60
const transitionDiagnosticsBuffer: TransitionDiagnosticEvent[] = []

export function recordTransitionDiagnostic(
  event: Omit<TransitionDiagnosticEvent, 'timestamp'>
): void {
  const entry: TransitionDiagnosticEvent = {
    timestamp: Date.now(),
    ...event
  }
  transitionDiagnosticsBuffer.push(entry)
  if (transitionDiagnosticsBuffer.length > MAX_TRANSITION_DIAGNOSTICS) {
    transitionDiagnosticsBuffer.splice(
      0,
      transitionDiagnosticsBuffer.length - MAX_TRANSITION_DIAGNOSTICS
    )
  }
  if (typeof window !== 'undefined' && import.meta.env.DEV) {
    console.debug('[SELAH Transition]', entry)
  }
}

export function getTransitionDiagnostics(): TransitionDiagnosticEvent[] {
  return [...transitionDiagnosticsBuffer]
}

export function clearTransitionDiagnostics(): void {
  transitionDiagnosticsBuffer.length = 0
}

export function formatTransitionDiagnosticsReport(): string {
  if (transitionDiagnosticsBuffer.length === 0) {
    return 'No transition diagnostic events recorded.'
  }
  return transitionDiagnosticsBuffer
    .map((ev) => {
      const time = new Date(ev.timestamp).toISOString().split('T')[1].slice(0, 12)
      const scaleStr = ev.scale !== null ? ev.scale.toFixed(4) : 'unmeasured'
      const reasonStr = ev.reason ? ` (${ev.reason})` : ''
      return `[${time}] [${ev.phase.toUpperCase()}] effect=${ev.effect} dur=${ev.durationMs}ms out=${ev.outgoingSlideId ?? 'none'} in=${ev.incomingSlideId ?? 'none'} sameBg=${ev.sameBackground} size=${ev.outputWidth}x${ev.outputHeight} scale=${scaleStr}${reasonStr}`
    })
    .join('\n')
}

export function getIncomingAnimationStyle(transition: SlideTransition): React.CSSProperties {
  if (transition.effect === 'none' || transition.durationMs <= 0) {
    return {}
  }

  const dur = `${transition.durationMs}ms`
  switch (transition.effect) {
    case 'fade':
      return {
        animation: `selah-in-fade ${dur} cubic-bezier(0.4, 0, 0.2, 1) both`,
        willChange: 'opacity',
        backfaceVisibility: 'hidden',
        transform: 'translate3d(0, 0, 0)'
      }
    case 'zoom':
      return {
        animation: `selah-in-zoom ${dur} cubic-bezier(0.22, 1, 0.36, 1) both`,
        willChange: 'opacity, transform',
        backfaceVisibility: 'hidden'
      }
    case 'push':
      return {
        animation: `selah-in-push-${transition.direction} ${dur} cubic-bezier(0.22, 1, 0.36, 1) both`,
        willChange: 'transform',
        backfaceVisibility: 'hidden'
      }
    case 'wipe':
      return {
        animation: `selah-in-wipe-${transition.direction} ${dur} cubic-bezier(0.22, 1, 0.36, 1) both`,
        willChange: 'clip-path',
        backfaceVisibility: 'hidden',
        transform: 'translate3d(0, 0, 0)'
      }
    default:
      return {}
  }
}

export function getOutgoingAnimationStyle(transition: SlideTransition): React.CSSProperties {
  if (transition.effect === 'none' || transition.durationMs <= 0) {
    return {}
  }

  const dur = `${transition.durationMs}ms`
  switch (transition.effect) {
    case 'fade':
      return {
        animation: `selah-out-fade ${dur} cubic-bezier(0.4, 0, 0.2, 1) both`,
        willChange: 'opacity',
        backfaceVisibility: 'hidden',
        transform: 'translate3d(0, 0, 0)'
      }
    case 'zoom':
      return {
        animation: `selah-out-zoom ${dur} cubic-bezier(0.22, 1, 0.36, 1) both`,
        willChange: 'opacity, transform',
        backfaceVisibility: 'hidden'
      }
    case 'push':
      return {
        animation: `selah-out-push-${transition.direction} ${dur} cubic-bezier(0.22, 1, 0.36, 1) both`,
        willChange: 'transform',
        backfaceVisibility: 'hidden'
      }
    case 'wipe':
      return {
        backfaceVisibility: 'hidden',
        transform: 'translate3d(0, 0, 0)'
      }
    default:
      return {}
  }
}

export function hasSameSlideBackground(a: Slide | null, b: Slide | null): boolean {
  if (!a || !b) return false
  const aPptx = a.type === 'blank' ? a.pptxSource : undefined
  const bPptx = b.type === 'blank' ? b.pptxSource : undefined
  if (aPptx || bPptx) {
    return (
      aPptx?.presentationId === bPptx?.presentationId && aPptx?.slideNumber === bPptx?.slideNumber
    )
  }

  const bgA = a.background
  const bgB = b.background
  if (bgA.type !== bgB.type) return false
  if (bgA.color.toLowerCase() !== bgB.color.toLowerCase()) return false
  if ((bgA.imageAssetId ?? null) !== (bgB.imageAssetId ?? null)) return false
  if (bgA.fit !== bgB.fit) return false
  if (bgA.imageOpacity !== bgB.imageOpacity) return false
  if (bgA.overlay.enabled !== bgB.overlay.enabled) return false
  if (bgA.overlay.enabled) {
    if (bgA.overlay.color.toLowerCase() !== bgB.overlay.color.toLowerCase()) return false
    if (bgA.overlay.opacity !== bgB.overlay.opacity) return false
  }
  return true
}
