import { useEffect, useRef, useState } from 'react'
import type { PresentationState, Slide } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'
import {
  DEFAULT_SLIDE_TRANSITION as DEFAULT_TRANSITION,
  getIncomingStartStyle,
  getOutgoingEndStyle,
  hasSameSlideBackground as hasSameBackground
} from '../utils/slideTransitionUtils'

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
