import type { Slide, SlideTransition } from '@shared/types'

export const DEFAULT_SLIDE_TRANSITION: SlideTransition = {
  effect: 'fade',
  durationMs: 500,
  direction: 'left'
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
