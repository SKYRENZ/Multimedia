import { useEffect, useRef, useState } from 'react'
import type { PresentationState, Slide, SlideTransition } from '@shared/types'
import { SlideRenderer } from './SlideRenderer'
import {
  DEFAULT_SLIDE_TRANSITION as DEFAULT_TRANSITION,
  getIncomingAnimationStyle,
  getOutgoingAnimationStyle,
  hasSameSlideBackground as hasSameBackground
} from '../utils/slideTransitionUtils'

interface ActiveTransitionState {
  key: number
  outgoingSlide: Slide | null
  transition: SlideTransition
  sameBackground: boolean
}

/**
 * Dedicated fullscreen presentation output view (?mode=presentation).
 * Executes GPU-composited, keyframe-driven dual-layer transitions (Fade, Push,
 * Wipe, Zoom, None) on live slide changes while respecting prefers-reduced-motion.
 * Keyed layers with `animation-fill-mode: both` guarantee incoming text starts
 * at its initial frame on mount — eliminating 1-frame word pops/flashes.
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

  const [anim, setAnim] = useState<ActiveTransitionState>({
    key: 0,
    outgoingSlide: null,
    transition: DEFAULT_TRANSITION,
    sameBackground: false
  })

  const revisionRef = useRef(-1)
  const displayedSlideRef = useRef<Slide | null>(null)
  const transitionKeyRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let active = true

    const applyIfNewer = (nextState: PresentationState): void => {
      if (!active || nextState.revision < revisionRef.current) return
      revisionRef.current = nextState.revision

      const prevShown = displayedSlideRef.current
      const nextShown =
        nextState.outputMode === 'frozen'
          ? (nextState.frozenSlide ?? nextState.activeSlide)
          : nextState.activeSlide

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const transition = nextShown?.transition ?? DEFAULT_TRANSITION
      const slideChanged = prevShown?.id !== nextShown?.id

      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }

      if (
        slideChanged &&
        prevShown &&
        nextShown &&
        nextState.outputMode === 'normal' &&
        !reducedMotion &&
        transition.effect !== 'none' &&
        transition.durationMs > 0
      ) {
        const nextKey = transitionKeyRef.current + 1
        transitionKeyRef.current = nextKey
        const sameBg = hasSameBackground(prevShown, nextShown)

        setAnim({
          key: nextKey,
          outgoingSlide: prevShown,
          transition,
          sameBackground: sameBg
        })

        timerRef.current = setTimeout(() => {
          if (active && transitionKeyRef.current === nextKey) {
            setAnim((current) =>
              current.key === nextKey ? { ...current, outgoingSlide: null } : current
            )
          }
        }, transition.durationMs + 40)
      } else if (slideChanged) {
        setAnim((current) =>
          current.outgoingSlide ? { ...current, outgoingSlide: null } : current
        )
      }

      displayedSlideRef.current = nextShown
      setState(nextState)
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

  const displayedSlide =
    state.outputMode === 'frozen' ? (state.frozenSlide ?? state.activeSlide) : state.activeSlide

  const isAnimating = anim.outgoingSlide !== null
  const incomingAnimStyle = isAnimating ? getIncomingAnimationStyle(anim.transition) : undefined
  const outgoingAnimStyle = isAnimating ? getOutgoingAnimationStyle(anim.transition) : undefined

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black">
      {isAnimating && anim.outgoingSlide && !anim.sameBackground ? (
        <>
          <div
            key={`out-${anim.key}`}
            className="selah-transition-layer"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 1,
              ...outgoingAnimStyle
            }}
          >
            <SlideRenderer slide={anim.outgoingSlide} mode="output" paused />
          </div>

          <div
            key={`in-${anim.key}`}
            className="selah-transition-layer"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              ...incomingAnimStyle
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

          {isAnimating && anim.outgoingSlide && anim.sameBackground && (
            <div
              key={`out-fg-${anim.key}`}
              className="selah-transition-layer"
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 1,
                ...outgoingAnimStyle
              }}
            >
              <SlideRenderer slide={anim.outgoingSlide} mode="output" layers="foreground" />
            </div>
          )}

          {displayedSlide && (
            <div
              key={isAnimating ? `in-fg-${anim.key}` : `fg-${displayedSlide.id}`}
              className={isAnimating ? 'selah-transition-layer' : undefined}
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 2,
                ...incomingAnimStyle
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
