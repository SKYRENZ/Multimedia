import type { Slide, SlideTransition } from '@shared/types'

export const DEFAULT_SLIDE_TRANSITION: SlideTransition = {
  effect: 'fade',
  durationMs: 500,
  direction: 'left'
}

export function getIncomingStartStyle(transition: SlideTransition): React.CSSProperties {
  switch (transition.effect) {
    case 'fade':
      return { opacity: 0, transform: 'none' }
    case 'zoom':
      return { opacity: 0, transform: 'scale(0.9)' }
    case 'push': {
      const tx =
        transition.direction === 'left'
          ? 'translate3d(100%, 0, 0)'
          : transition.direction === 'right'
            ? 'translate3d(-100%, 0, 0)'
            : transition.direction === 'up'
              ? 'translate3d(0, 100%, 0)'
              : 'translate3d(0, -100%, 0)'
      return { opacity: 1, transform: tx }
    }
    case 'wipe': {
      const clip =
        transition.direction === 'left'
          ? 'inset(0 0 0 100%)'
          : transition.direction === 'right'
            ? 'inset(0 100% 0 0)'
            : transition.direction === 'up'
              ? 'inset(100% 0 0 0)'
              : 'inset(0 0 100% 0)'
      return { opacity: 1, clipPath: clip }
    }
    case 'none':
    default:
      return { opacity: 1, transform: 'none' }
  }
}

export function getOutgoingEndStyle(transition: SlideTransition): React.CSSProperties {
  switch (transition.effect) {
    case 'fade':
      return { opacity: 0, transform: 'none' }
    case 'zoom':
      return { opacity: 0, transform: 'scale(1.08)' }
    case 'push': {
      const tx =
        transition.direction === 'left'
          ? 'translate3d(-100%, 0, 0)'
          : transition.direction === 'right'
            ? 'translate3d(100%, 0, 0)'
            : transition.direction === 'up'
              ? 'translate3d(0, -100%, 0)'
              : 'translate3d(0, 100%, 0)'
      return { opacity: 1, transform: tx }
    }
    case 'wipe':
    case 'none':
    default:
      return { opacity: 1, transform: 'none' }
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
