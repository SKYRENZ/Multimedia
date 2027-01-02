import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  OutputMode,
  PresentationState,
  PresentationTroubleshootingConfig,
  Slide,
  SlideTransition
} from '@shared/types'
import { SlideRenderer } from './SlideRenderer'
import {
  DEFAULT_SLIDE_TRANSITION as DEFAULT_TRANSITION,
  computeSlideScale,
  getIncomingAnimationStyle,
  getOutgoingAnimationStyle,
  hasSameSlideBackground as hasSameBackground,
  recordTransitionDiagnostic
} from '../utils/slideTransitionUtils'

interface ActiveTransitionState {
  key: number
  incomingKey: number
  outgoingSlide: Slide | null
  transition: SlideTransition
  sameBackground: boolean
}

interface OutputMetrics {
  width: number
  height: number
  scale: number | null
}

/**
 * Dedicated fullscreen presentation output view (?mode=presentation).
 * Executes GPU-composited, keyframe-driven dual-layer transitions (Fade, Push,
 * Wipe, Zoom, None) on live slide changes while respecting prefers-reduced-motion.
 *
 * Key stability guarantees:
 * 1. Measures output dimensions/scale synchronously via useLayoutEffect + ResizeObserver
 *    and passes `scale` to every SlideRenderer layer so newly mounted outgoing/incoming
 *    slides NEVER paint an unscaled (scale=1) frame.
 * 2. Keeps the incoming SlideRenderer key (`incomingKey`) stable when a transition finishes
 *    so the completed slide is never unmounted or remounted.
 * 3. Preserves the ResizeObserver container across Normal / Black / Clear / Freeze modes.
 */
export function PresentationOutput(): React.JSX.Element {
  const mainRef = useRef<HTMLElement | null>(null)
  const [metrics, setMetrics] = useState<OutputMetrics>({
    width: 0,
    height: 0,
    scale: null
  })
  const metricsRef = useRef<OutputMetrics>({ width: 0, height: 0, scale: null })
  const [troubleshooting, setTroubleshooting] = useState<PresentationTroubleshootingConfig>({
    softwareRendering: false,
    fullscreenStrategy: 'borderless',
    transitionsEnabled: true,
    videoBackgroundsEnabled: true
  })
  const transitionsEnabledRef = useRef(true)

  useEffect(() => {
    if (!window.api.getTroubleshootingConfig) return
    let active = true
    void window.api.getTroubleshootingConfig().then((cfg) => {
      if (!active) return
      transitionsEnabledRef.current = cfg.transitionsEnabled
      setTroubleshooting(cfg)
    })
    const unsub = window.api.onTroubleshootingConfigChanged?.((cfg) => {
      transitionsEnabledRef.current = cfg.transitionsEnabled
      setTroubleshooting(cfg)
    })
    return () => {
      active = false
      unsub?.()
    }
  }, [])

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
    incomingKey: 0,
    outgoingSlide: null,
    transition: DEFAULT_TRANSITION,
    sameBackground: false
  })

  const revisionRef = useRef(-1)
  const displayedSlideRef = useRef<Slide | null>(null)
  const prevOutputModeRef = useRef<OutputMode>('normal')
  const transitionKeyRef = useRef(0)
  const incomingKeyRef = useRef(0)
  const activeTransitionRef = useRef<ActiveTransitionState | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useLayoutEffect(() => {
    const el = mainRef.current
    if (!el) return

    const updateMetrics = (): void => {
      const { clientWidth, clientHeight } = el
      const scale = computeSlideScale(clientWidth, clientHeight)
      const next: OutputMetrics = { width: clientWidth, height: clientHeight, scale }
      metricsRef.current = next
      setMetrics((prev) =>
        prev.width === next.width &&
        prev.height === next.height &&
        ((prev.scale === null && next.scale === null) ||
          (prev.scale !== null &&
            next.scale !== null &&
            Math.abs(prev.scale - next.scale) < 0.0001))
          ? prev
          : next
      )
    }

    updateMetrics()
    const observer = new ResizeObserver(updateMetrics)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const finishTransition = (
    targetKey: number,
    phase: 'complete' | 'interrupt',
    reason?: string
  ): void => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const activeAnim = activeTransitionRef.current
    if (!activeAnim || activeAnim.key !== targetKey || activeAnim.outgoingSlide === null) {
      return
    }
    const m = metricsRef.current
    recordTransitionDiagnostic({
      phase,
      effect: activeAnim.transition.effect,
      durationMs: activeAnim.transition.durationMs,
      outgoingSlideId: activeAnim.outgoingSlide.id,
      incomingSlideId: displayedSlideRef.current?.id ?? null,
      sameBackground: activeAnim.sameBackground,
      outputWidth: m.width,
      outputHeight: m.height,
      scale: m.scale,
      reason
    })
    activeTransitionRef.current = { ...activeAnim, outgoingSlide: null }
    setAnim((current) =>
      current.key === targetKey && current.outgoingSlide !== null
        ? { ...current, outgoingSlide: null }
        : current
    )
  }

  useEffect(() => {
    let active = true

    const applyIfNewer = (nextState: PresentationState): void => {
      if (!active || nextState.revision < revisionRef.current) return
      revisionRef.current = nextState.revision

      const prevShown = displayedSlideRef.current
      const prevMode = prevOutputModeRef.current
      const nextShown =
        nextState.outputMode === 'frozen'
          ? (nextState.frozenSlide ?? nextState.activeSlide)
          : nextState.activeSlide

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const transition = nextShown?.transition ?? DEFAULT_TRANSITION
      const slideChanged = prevShown?.id !== nextShown?.id
      const returningFromHidden =
        (prevMode === 'black' || prevMode === 'clear') && nextState.outputMode === 'normal'
      const enteringHidden = nextState.outputMode === 'black' || nextState.outputMode === 'clear'
      const m = metricsRef.current

      if (enteringHidden) {
        if (activeTransitionRef.current?.outgoingSlide) {
          finishTransition(
            activeTransitionRef.current.key,
            'interrupt',
            `outputMode=${nextState.outputMode}`
          )
        }
        displayedSlideRef.current = nextShown
        prevOutputModeRef.current = nextState.outputMode
        setState(nextState)
        return
      }

      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }

      if (
        slideChanged &&
        prevShown &&
        nextShown &&
        nextState.outputMode === 'normal' &&
        !returningFromHidden &&
        !reducedMotion &&
        transitionsEnabledRef.current &&
        transition.effect !== 'none' &&
        transition.durationMs > 0
      ) {
        if (activeTransitionRef.current?.outgoingSlide) {
          recordTransitionDiagnostic({
            phase: 'interrupt',
            effect: activeTransitionRef.current.transition.effect,
            durationMs: activeTransitionRef.current.transition.durationMs,
            outgoingSlideId: activeTransitionRef.current.outgoingSlide.id,
            incomingSlideId: nextShown.id,
            sameBackground: activeTransitionRef.current.sameBackground,
            outputWidth: m.width,
            outputHeight: m.height,
            scale: m.scale,
            reason: 'rapid slide change'
          })
        }

        const nextKey = transitionKeyRef.current + 1
        const nextIncomingKey = incomingKeyRef.current + 1
        transitionKeyRef.current = nextKey
        incomingKeyRef.current = nextIncomingKey
        const sameBg = hasSameBackground(prevShown, nextShown)

        const nextAnim: ActiveTransitionState = {
          key: nextKey,
          incomingKey: nextIncomingKey,
          outgoingSlide: prevShown,
          transition,
          sameBackground: sameBg
        }
        activeTransitionRef.current = nextAnim
        setAnim(nextAnim)

        recordTransitionDiagnostic({
          phase: 'start',
          effect: transition.effect,
          durationMs: transition.durationMs,
          outgoingSlideId: prevShown.id,
          incomingSlideId: nextShown.id,
          sameBackground: sameBg,
          outputWidth: m.width,
          outputHeight: m.height,
          scale: m.scale
        })

        // Safety fallback in case CSS animationend does not fire (e.g. hidden/throttled frame)
        timerRef.current = setTimeout(() => {
          if (active && transitionKeyRef.current === nextKey) {
            finishTransition(nextKey, 'complete', 'fallback-timer')
          }
        }, transition.durationMs + 80)
      } else if (slideChanged || returningFromHidden) {
        if (activeTransitionRef.current?.outgoingSlide) {
          finishTransition(
            activeTransitionRef.current.key,
            'interrupt',
            returningFromHidden ? 'returned-from-hidden' : 'no-transition'
          )
        } else if (slideChanged && nextShown) {
          recordTransitionDiagnostic({
            phase: 'skip',
            effect: transition.effect,
            durationMs: transition.durationMs,
            outgoingSlideId: prevShown?.id ?? null,
            incomingSlideId: nextShown.id,
            sameBackground: hasSameBackground(prevShown, nextShown),
            outputWidth: m.width,
            outputHeight: m.height,
            scale: m.scale,
            reason: reducedMotion
              ? 'reduced-motion'
              : returningFromHidden
                ? 'returned-from-hidden'
                : transition.effect === 'none'
                  ? 'effect-none'
                  : nextState.outputMode !== 'normal'
                    ? `outputMode=${nextState.outputMode}`
                    : 'no-previous-slide'
          })
        }
        const nextIncomingKey = slideChanged ? incomingKeyRef.current + 1 : incomingKeyRef.current
        incomingKeyRef.current = nextIncomingKey
        const nextAnim: ActiveTransitionState = {
          key: transitionKeyRef.current,
          incomingKey: nextIncomingKey,
          outgoingSlide: null,
          transition,
          sameBackground: hasSameBackground(prevShown, nextShown)
        }
        activeTransitionRef.current = nextAnim
        setAnim(nextAnim)
      }

      displayedSlideRef.current = nextShown
      prevOutputModeRef.current = nextState.outputMode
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

  const isHiddenMode = state.outputMode === 'black' || state.outputMode === 'clear'
  const displayedSlide =
    state.outputMode === 'frozen' ? (state.frozenSlide ?? state.activeSlide) : state.activeSlide

  const isAnimating = !isHiddenMode && anim.outgoingSlide !== null
  const incomingAnimStyle = isAnimating ? getIncomingAnimationStyle(anim.transition) : undefined
  const outgoingAnimStyle = isAnimating ? getOutgoingAnimationStyle(anim.transition) : undefined
  const outputScale = metrics.scale ?? undefined
  // Keep full-layer mode active after a different-background transition finishes
  // so the incoming SlideRenderer (and any background video/image) never remounts.
  const useFullLayerMode = !anim.sameBackground

  return (
    <main
      ref={mainRef}
      className="relative h-screen w-screen overflow-hidden"
      style={{
        backgroundColor:
          state.outputMode === 'clear' ? state.clearBackgroundColor || '#000000' : '#000000'
      }}
      data-output-mode={state.outputMode}
      data-output-scale={metrics.scale !== null ? metrics.scale.toFixed(6) : 'unmeasured'}
    >
      {isHiddenMode ? null : useFullLayerMode ? (
        <>
          {isAnimating && anim.outgoingSlide && (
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
              <SlideRenderer
                slide={anim.outgoingSlide}
                mode="output"
                paused
                scale={outputScale}
                timerRuntime={state.timerRuntime}
                disableVideo={!troubleshooting.videoBackgroundsEnabled}
              />
            </div>
          )}

          {displayedSlide && (
            <div
              key={`in-${anim.incomingKey}`}
              className={isAnimating ? 'selah-transition-layer' : undefined}
              onAnimationEnd={
                isAnimating
                  ? (e) => {
                      if (e.target === e.currentTarget) {
                        finishTransition(anim.key, 'complete', 'animationend')
                      }
                    }
                  : undefined
              }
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
                scale={outputScale}
                timerRuntime={state.timerRuntime}
                disableVideo={!troubleshooting.videoBackgroundsEnabled}
              />
            </div>
          )}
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
              scale={outputScale}
              disableVideo={!troubleshooting.videoBackgroundsEnabled}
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
              <SlideRenderer
                slide={anim.outgoingSlide}
                mode="output"
                layers="foreground"
                scale={outputScale}
                timerRuntime={state.timerRuntime}
              />
            </div>
          )}

          {displayedSlide && (
            <div
              key={`fg-${anim.incomingKey}`}
              className={isAnimating ? 'selah-transition-layer' : undefined}
              onAnimationEnd={
                isAnimating
                  ? (e) => {
                      if (e.target === e.currentTarget) {
                        finishTransition(anim.key, 'complete', 'animationend')
                      }
                    }
                  : undefined
              }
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
                layers="foreground"
                scale={outputScale}
                timerRuntime={state.timerRuntime}
              />
            </div>
          )}
        </>
      )}
    </main>
  )
}
