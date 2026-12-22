import { useEffect, useRef, useState } from 'react'
import type { PresentationState, Slide, SlideTransition } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'

const DEFAULT_TRANSITION: SlideTransition = {
  effect: 'fade',
  durationMs: 500,
  direction: 'left'
}

function getIncomingStartStyle(transition: SlideTransition): React.CSSProperties {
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

function getOutgoingEndStyle(transition: SlideTransition): React.CSSProperties {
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

function hasSameBackground(a: Slide | null, b: Slide | null): boolean {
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

/**
 * Dedicated fullscreen presentation output view (?mode=presentation).
 * Executes GPU-accelerated dual-layer transitions (Fade, Push, Wipe, Zoom, None)
 * on live slide changes while respecting prefers-reduced-motion.
 * When consecutive slides share the exact same background, the background stays
 * steady and only the foreground content (lyrics/text/scripture) transitions.
 */
export function PresentationOutput(): React.JSX.Element {
  const [state, setState] = useState<PresentationState>({
    isLive: false,
    displayId: null,
    activeSlide: null,
    frozenSlide: null,
    outputMode: 'normal',
    lastOutputMode: 'normal',
    connectionStatus: 'offline',
    disconnectedWarning: null,
    clearBackgroundColor: '#000000',
    revision: 0
  })

  const [outgoingSlide, setOutgoingSlide] = useState<Slide | null>(null)
  const [isAnimating, setIsAnimating] = useState(false)
  const [phase, setPhase] = useState<'start' | 'end'>('end')

  const displayedSlide =
    state.outputMode === 'frozen' ? (state.frozenSlide ?? state.activeSlide) : state.activeSlide

  const currentSlideRef = useRef<Slide | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let active = true

    const applyIfNewer = (nextState: PresentationState): void => {
      if (!active) return
      setState((prev) => {
        if (nextState.revision < prev.revision) return prev

        const prevShown =
          prev.outputMode === 'frozen' ? (prev.frozenSlide ?? prev.activeSlide) : prev.activeSlide
        const nextShown =
          nextState.outputMode === 'frozen'
            ? (nextState.frozenSlide ?? nextState.activeSlide)
            : nextState.activeSlide

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const transition = nextShown?.transition ?? DEFAULT_TRANSITION

        if (
          prevShown &&
          nextShown &&
          prevShown.id !== nextShown.id &&
          nextState.outputMode === 'normal' &&
          !reducedMotion &&
          transition.effect !== 'none'
        ) {
          if (timerRef.current) clearTimeout(timerRef.current)
          setOutgoingSlide(prevShown)
          setIsAnimating(true)
          setPhase('start')

          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (active) setPhase('end')
            })
          })

          timerRef.current = setTimeout(() => {
            if (active) {
              setIsAnimating(false)
              setOutgoingSlide(null)
            }
          }, transition.durationMs + 30)
        } else if (prevShown?.id !== nextShown?.id) {
          if (timerRef.current) clearTimeout(timerRef.current)
          setIsAnimating(false)
          setOutgoingSlide(null)
          setPhase('end')
        }

        currentSlideRef.current = nextShown
        return nextState
      })
    }

    window.api.getPresentationState().then(applyIfNewer)
    const unsubscribe = window.api.onPresentationStateChanged(applyIfNewer)

    return () => {
      active = false
      if (timerRef.current) clearTimeout(timerRef.current)
      unsubscribe()
    }
  }, [])

  if (state.outputMode === 'black') {
    return <main className="h-screen w-screen overflow-hidden bg-black" />
  }

  if (state.outputMode === 'clear') {
    return (
      <main
        className="h-screen w-screen overflow-hidden"
        style={{ backgroundColor: state.clearBackgroundColor || '#000000' }}
      />
    )
  }

  const transition = displayedSlide?.transition ?? DEFAULT_TRANSITION
  const cssTransition =
    isAnimating && phase === 'end' && transition.effect !== 'none'
      ? `opacity ${transition.durationMs}ms ease-in-out, transform ${transition.durationMs}ms ease-in-out, clip-path ${transition.durationMs}ms ease-in-out`
      : 'none'

  const incomingStyle: React.CSSProperties =
    isAnimating && phase === 'start'
      ? getIncomingStartStyle(transition)
      : { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0 0)' }

  const outgoingStyle: React.CSSProperties =
    isAnimating && phase === 'end'
      ? getOutgoingEndStyle(transition)
      : { opacity: 1, transform: 'none' }

  const sameBackground =
    isAnimating && outgoingSlide !== null && hasSameBackground(outgoingSlide, displayedSlide)

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black">
      {isAnimating && outgoingSlide && !sameBackground ? (
        <>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 1,
              transition: cssTransition,
              willChange: 'opacity, transform',
              ...outgoingStyle
            }}
          >
            <SlideRenderer slide={outgoingSlide} mode="output" paused />
          </div>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              transition: cssTransition,
              willChange: 'opacity, transform, clip-path',
              ...incomingStyle
            }}
          >
            <SlideRenderer
              slide={displayedSlide}
              mode="output"
              paused={state.outputMode === 'frozen'}
            />
          </div>
        </>
      ) : (
        <>
          <div style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
            <SlideRenderer
              key="steady-background"
              slide={displayedSlide}
              mode="output"
              layers="background"
              paused={state.outputMode === 'frozen'}
            />
          </div>

          {sameBackground && outgoingSlide && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 1,
                transition: cssTransition,
                willChange: 'opacity, transform',
                ...outgoingStyle
              }}
            >
              <SlideRenderer slide={outgoingSlide} mode="output" layers="foreground" />
            </div>
          )}

          {displayedSlide && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 2,
                transition: cssTransition,
                willChange: 'opacity, transform, clip-path',
                ...incomingStyle
              }}
            >
              <SlideRenderer slide={displayedSlide} mode="output" layers="foreground" />
            </div>
          )}
        </>
      )}
    </main>
  )
}
