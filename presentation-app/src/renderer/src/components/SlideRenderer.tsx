import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  BackgroundFit,
  CountdownTimerRuntime,
  Slide,
  SlideElement,
  VerticalAlign
} from '@shared/types'
import { formatCountdownMs } from '../utils/countdownTimer'

export type SlideRenderMode = 'preview' | 'thumbnail' | 'output'
export type SlideRenderLayers = 'all' | 'background' | 'foreground'

export const LOGICAL_SLIDE_WIDTH = 1920
export const LOGICAL_SLIDE_HEIGHT = 1080

interface SlideRendererProps {
  slide: Slide | null
  mode?: SlideRenderMode
  layers?: SlideRenderLayers
  paused?: boolean
  editingElementId?: string | null
  className?: string
  /**
   * Optional pre-measured logical-to-output scale supplied by a parent container
   * (e.g. PresentationOutput). Ensures newly mounted transition layers render at
   * the exact output scale on their very first frame with zero unscaled flash.
   */
  scale?: number
  /** Dev-only troubleshooting override: skips mounting <video> backgrounds when true. */
  disableVideo?: boolean
  /** Authoritative timer state supplied by PresentationOutput in live output mode. */
  timerRuntime?: CountdownTimerRuntime | null
  onScaleChange?: (scale: number) => void
  onOverflowChange?: (isOverflowing: boolean) => void
  onImageErrorChange?: (hasError: boolean) => void
}

function mapVerticalAlign(align: VerticalAlign): 'flex-start' | 'center' | 'flex-end' {
  switch (align) {
    case 'top':
      return 'flex-start'
    case 'bottom':
      return 'flex-end'
    case 'center':
    default:
      return 'center'
  }
}

function mapFontFamilyWithFallback(family: string): string {
  switch (family) {
    case 'Georgia':
      return 'Georgia, "Times New Roman", serif'
    case 'Times New Roman':
      return '"Times New Roman", Times, serif'
    case 'Verdana':
      return 'Verdana, Geneva, sans-serif'
    case 'Tahoma':
      return 'Tahoma, Geneva, sans-serif'
    case 'Arial':
    default:
      return 'Arial, Helvetica, sans-serif'
  }
}

function mapObjectFit(fit: BackgroundFit): 'cover' | 'contain' | 'fill' {
  switch (fit) {
    case 'contain':
      return 'contain'
    case 'stretch':
      return 'fill'
    case 'cover':
    default:
      return 'cover'
  }
}

/**
 * Renders slide content consistently across thumbnails, workspace preview,
 * and fullscreen presentation output using a logical 1920x1080 16:9 canvas.
 *
 * Layer order:
 * 1. Slide background color
 * 2. Background image or video (with fit mode and opacity)
 * 3. Background color overlay
 * 4. Slide text / Scripture
 */
export function SlideRenderer({
  slide,
  mode = 'preview',
  layers = 'all',
  paused = false,
  editingElementId = null,
  className = '',
  scale: externalScale,
  disableVideo = false,
  timerRuntime = null,
  onScaleChange,
  onOverflowChange,
  onImageErrorChange
}: SlideRendererProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const safeAreaRef = useRef<HTMLDivElement | null>(null)
  const bgImageRef = useRef<HTMLImageElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [measuredScale, setMeasuredScale] = useState<number | null>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const [erroredSrc, setErroredSrc] = useState<string | null>(null)
  const [useFallbackFor, setUseFallbackFor] = useState<string | null>(null)
  const [liveTimerMs, setLiveTimerMs] = useState<number | null>(null)

  const timerEl = slide?.elements?.find((el) => el.type === 'timer' && el.visible)
  const timerCfg =
    timerEl && timerEl.type === 'timer'
      ? {
          durationSeconds: timerEl.durationSeconds,
          showHours: timerEl.showHours
        }
      : slide?.type === 'text' && slide.timer?.enabled
        ? {
            durationSeconds: slide.timer.durationSeconds,
            showHours: slide.timer.showHours
          }
        : null
  const isTimerActiveForSlide = timerCfg !== null && timerRuntime?.slideId === slide?.id

  // Monotonic ticking strictly when authoritative Live timerRuntime is supplied
  // for this slide (output window & Live Output monitor), while running and not frozen.
  // Editor Preview and Thumbnail modes never receive timerRuntime and never start.
  const isTimerRunning = isTimerActiveForSlide && timerRuntime?.status === 'running' && !paused

  useEffect(() => {
    if (!isTimerRunning || !timerRuntime) return
    const anchorMs = timerRuntime.remainingMs
    const anchorPerf = performance.now()
    const id = window.setInterval(() => {
      setLiveTimerMs(Math.max(0, anchorMs - (performance.now() - anchorPerf)))
    }, 100)
    return () => window.clearInterval(id)
  }, [isTimerRunning, timerRuntime])

  const displayedTimerMs =
    timerCfg === null
      ? 0
      : isTimerRunning && liveTimerMs !== null
        ? liveTimerMs
        : isTimerActiveForSlide && timerRuntime
          ? timerRuntime.remainingMs
          : timerCfg.durationSeconds * 1000

  const hasValidExternalScale =
    typeof externalScale === 'number' && Number.isFinite(externalScale) && externalScale > 0

  useLayoutEffect(() => {
    if (hasValidExternalScale) {
      onScaleChange?.(externalScale)
      return
    }

    const el = containerRef.current
    if (!el) return

    const updateScale = (): void => {
      const { clientWidth, clientHeight } = el
      if (clientWidth === 0 || clientHeight === 0) return
      const nextScale = Math.min(
        clientWidth / LOGICAL_SLIDE_WIDTH,
        clientHeight / LOGICAL_SLIDE_HEIGHT
      )
      setMeasuredScale((prev) =>
        prev !== null && Math.abs(prev - nextScale) < 0.0001 ? prev : nextScale
      )
      onScaleChange?.(nextScale)
    }

    updateScale()
    const observer = new ResizeObserver(updateScale)
    observer.observe(el)
    return () => observer.disconnect()
  }, [hasValidExternalScale, externalScale, onScaleChange])

  const effectiveScale = hasValidExternalScale ? externalScale : measuredScale

  useLayoutEffect(() => {
    if (!onOverflowChange) return
    const safeArea = safeAreaRef.current
    if (!safeArea || !slide || (slide.type !== 'text' && slide.type !== 'bible')) {
      onOverflowChange(false)
      return
    }
    const isOverflowing =
      safeArea.scrollHeight > safeArea.clientHeight + 1 ||
      safeArea.scrollWidth > safeArea.clientWidth + 1
    onOverflowChange(isOverflowing)
  }, [slide, onOverflowChange])

  const bgType = slide?.background.type
  const pptxPrimarySrc =
    slide?.type === 'blank' && slide.pptxSource
      ? `stage-media://${mode === 'thumbnail' ? 'pptx-thumb' : 'pptx'}/${slide.pptxSource.presentationId}/${slide.pptxSource.slideNumber}`
      : null
  const pptxFallbackSrc =
    slide?.type === 'blank' && slide.pptxSource && mode === 'thumbnail'
      ? `stage-media://pptx/${slide.pptxSource.presentationId}/${slide.pptxSource.slideNumber}`
      : null
  const mediaAssetId =
    bgType === 'image' || bgType === 'video' ? (slide?.background.imageAssetId ?? null) : null
  const imgPrimarySrc =
    pptxPrimarySrc ??
    (bgType === 'image' && mediaAssetId
      ? `stage-media://${mode === 'thumbnail' ? 'thumb' : 'asset'}/${mediaAssetId}`
      : bgType === 'video' && mediaAssetId && mode === 'thumbnail'
        ? `stage-media://thumb/${mediaAssetId}`
        : null)
  const imgFallbackSrc =
    pptxFallbackSrc ??
    (bgType === 'image' && mediaAssetId && mode === 'thumbnail'
      ? `stage-media://asset/${mediaAssetId}`
      : null)
  const videoThumbSrc =
    bgType === 'video' && mediaAssetId && mode === 'thumbnail'
      ? `stage-media://thumb/${mediaAssetId}`
      : null
  const isVideoThumbFailed = videoThumbSrc !== null && erroredSrc === videoThumbSrc
  const imageSrc =
    imgPrimarySrc && useFallbackFor === imgPrimarySrc && imgFallbackSrc
      ? imgFallbackSrc
      : imgPrimarySrc
  const videoSrc =
    bgType === 'video' && mediaAssetId && mode !== 'thumbnail' && !disableVideo
      ? `stage-media://asset/${mediaAssetId}`
      : null
  const videoPosterFallbackSrc =
    bgType === 'video' && mediaAssetId && mode === 'thumbnail' && isVideoThumbFailed
      ? `stage-media://asset/${mediaAssetId}#t=0.5`
      : null
  const activeMediaSrc = videoPosterFallbackSrc ?? imageSrc ?? videoSrc

  useLayoutEffect(() => {
    if (!imageSrc) return
    const img = bgImageRef.current
    if (img && img.complete && img.naturalWidth > 0) {
      setLoadedSrc(imageSrc)
      setErroredSrc((prev) => (prev === imageSrc ? null : prev))
    }
  }, [imageSrc])

  useEffect(() => {
    if (!onImageErrorChange) return
    onImageErrorChange(activeMediaSrc !== null && erroredSrc === activeMediaSrc)
  }, [activeMediaSrc, erroredSrc, onImageErrorChange])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (paused) {
      video.pause()
    } else {
      void video.play().catch(() => undefined)
    }
  }, [paused, videoSrc])

  const sizeClasses = mode === 'output' ? 'h-screen w-screen' : 'aspect-video w-full'

  if (!slide) {
    return (
      <div
        ref={containerRef}
        className={`flex items-center justify-center bg-black text-zinc-500 ${sizeClasses} ${className}`}
      >
        {mode === 'preview' && <span className="text-sm">No slide selected</span>}
      </div>
    )
  }

  const isMediaLoaded = activeMediaSrc !== null && loadedSrc === activeMediaSrc
  const isMediaErrored = activeMediaSrc !== null && erroredSrc === activeMediaSrc
  const { background } = slide
  const renderBackground = layers === 'all' || layers === 'background'
  const renderForeground = layers === 'all' || layers === 'foreground'

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden ${sizeClasses} ${className}`}
      style={{ backgroundColor: renderBackground ? background.color : 'transparent' }}
      data-slide-id={slide.id}
      data-slide-type={slide.type}
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: `${LOGICAL_SLIDE_WIDTH}px`,
          height: `${LOGICAL_SLIDE_HEIGHT}px`,
          transform: `translate3d(-50%, -50%, 0) scale(${effectiveScale ?? 1})`,
          transformOrigin: 'center center',
          visibility: effectiveScale === null ? 'hidden' : 'visible',
          backgroundColor: renderBackground ? background.color : 'transparent'
        }}
        data-slide-scale={effectiveScale !== null ? effectiveScale.toFixed(6) : 'unmeasured'}
      >
        {/* Layer 2A: Background Image (also renders static poster frames for video backgrounds in thumbnails) */}
        {renderBackground && imageSrc && !isMediaErrored && !isVideoThumbFailed && (
          <img
            ref={bgImageRef}
            key={imageSrc}
            src={imageSrc}
            alt=""
            draggable={false}
            loading={mode === 'thumbnail' ? 'lazy' : undefined}
            decoding={mode === 'output' ? 'sync' : 'async'}
            onLoad={() => {
              setLoadedSrc(imageSrc)
              if (erroredSrc === imageSrc) setErroredSrc(null)
            }}
            onError={() => {
              if (imgPrimarySrc && imgFallbackSrc && imageSrc === imgPrimarySrc) {
                setUseFallbackFor(imgPrimarySrc)
              } else {
                setErroredSrc(imageSrc)
              }
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: mapObjectFit(background.fit),
              opacity: isMediaLoaded ? background.imageOpacity / 100 : 0,
              pointerEvents: 'none'
            }}
          />
        )}

        {/* Layer 2A-fallback: Muted non-playing video poster frame if cached video thumbnail is unavailable */}
        {renderBackground && videoPosterFallbackSrc && !isMediaErrored && (
          <video
            key={videoPosterFallbackSrc}
            src={videoPosterFallbackSrc}
            muted
            preload="metadata"
            playsInline
            onLoadedData={() => {
              setLoadedSrc(videoPosterFallbackSrc)
              if (erroredSrc === videoPosterFallbackSrc) setErroredSrc(null)
            }}
            onError={() => {
              setErroredSrc(videoPosterFallbackSrc)
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: mapObjectFit(background.fit),
              opacity: isMediaLoaded ? background.imageOpacity / 100 : 0,
              pointerEvents: 'none'
            }}
          />
        )}

        {/* Missing-asset placeholder in thumbnails/previews when media cannot be resolved */}
        {renderBackground && isMediaErrored && mode !== 'output' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(24, 24, 27, 0.72)',
              color: '#fca5a5',
              fontSize: '64px',
              fontWeight: 600,
              pointerEvents: 'none'
            }}
          >
            Missing Media
          </div>
        )}

        {/* Layer 2B: Background Video (streamed in preview/output; lightweight badge in thumbnails) */}
        {renderBackground && videoSrc && !isMediaErrored && (
          <video
            key={videoSrc}
            ref={videoRef}
            src={videoSrc}
            autoPlay={!paused}
            loop
            muted
            playsInline
            onLoadedData={() => {
              setLoadedSrc(videoSrc)
              if (erroredSrc === videoSrc) setErroredSrc(null)
            }}
            onError={() => {
              setErroredSrc(videoSrc)
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: mapObjectFit(background.fit),
              opacity: isMediaLoaded ? background.imageOpacity / 100 : 0,
              pointerEvents: 'none'
            }}
          />
        )}

        {renderBackground && bgType === 'video' && mediaAssetId && mode === 'thumbnail' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'flex-start',
              padding: '48px',
              pointerEvents: 'none'
            }}
          >
            <span
              style={{
                backgroundColor: 'rgba(24, 24, 27, 0.85)',
                color: '#7dd3fc',
                fontSize: '72px',
                fontWeight: 700,
                padding: '16px 32px',
                borderRadius: '16px',
                border: '3px solid rgba(56, 189, 248, 0.4)'
              }}
            >
              VIDEO BG
            </span>
          </div>
        )}

        {/* Layer 3: Background Overlay */}
        {renderBackground && background.overlay.enabled && background.overlay.opacity > 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: background.overlay.color,
              opacity: background.overlay.opacity / 100,
              pointerEvents: 'none'
            }}
          />
        )}

        {/* Layer 4: Slide Text / Bible Scripture */}
        {renderForeground && slide.type === 'text' ? (
          <div
            ref={safeAreaRef}
            style={{
              position: 'relative',
              zIndex: 10,
              width: '100%',
              height: '100%',
              padding: `${slide.marginY ?? 80}px ${slide.marginX ?? 96}px`,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: mapVerticalAlign(slide.verticalAlign),
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                width: `${slide.maxWidthPercent ?? 100}%`,
                color: slide.textColor,
                fontFamily: mapFontFamilyWithFallback(slide.fontFamily),
                fontSize: `${slide.fontSize}px`,
                fontWeight: slide.fontWeight,
                lineHeight: slide.lineHeight ?? 1.25,
                textShadow: slide.textShadow ? '0 4px 16px rgba(0,0,0,0.85)' : 'none',
                textAlign: slide.horizontalAlign,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'break-word',
                fontVariantNumeric: slide.timer?.enabled ? 'tabular-nums' : undefined
              }}
            >
              {slide.timer?.enabled
                ? formatCountdownMs(displayedTimerMs, slide.timer.showHours)
                : (slide.paragraphSpacing ?? 0) > 0
                  ? slide.text.split(/\n{2,}/).map((para, idx, arr) => (
                      <div
                        key={idx}
                        style={{
                          marginBottom:
                            idx < arr.length - 1 ? `${slide.paragraphSpacing}px` : undefined
                        }}
                      >
                        {para}
                      </div>
                    ))
                  : slide.text}
            </div>
          </div>
        ) : renderForeground && slide.type === 'bible' ? (
          <div
            style={{
              position: 'relative',
              zIndex: 10,
              width: '100%',
              height: '100%',
              padding: `${slide.marginY ?? 80}px ${slide.marginX ?? 96}px`,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            <div
              ref={safeAreaRef}
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: mapVerticalAlign(slide.verticalAlign),
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  width: `${slide.maxWidthPercent ?? 100}%`,
                  color: slide.textColor,
                  fontFamily: mapFontFamilyWithFallback(slide.fontFamily),
                  fontSize: `${slide.fontSize}px`,
                  fontWeight: slide.fontWeight,
                  lineHeight: slide.lineHeight ?? 1.28,
                  textShadow: slide.textShadow ? '0 4px 16px rgba(0,0,0,0.85)' : 'none',
                  textAlign: slide.horizontalAlign,
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'break-word'
                }}
              >
                {slide.text}
              </div>
            </div>

            {(slide.showReference || slide.showTranslation) && (
              <div
                style={{
                  flexShrink: 0,
                  marginTop: '36px',
                  width: '100%',
                  color: slide.textColor,
                  opacity: 0.85,
                  fontFamily: mapFontFamilyWithFallback(slide.fontFamily),
                  fontSize: `${Math.max(24, Math.round(slide.fontSize * 0.55))}px`,
                  fontWeight: 'bold',
                  textShadow: slide.textShadow ? '0 3px 10px rgba(0,0,0,0.85)' : 'none',
                  textAlign: slide.horizontalAlign,
                  letterSpacing: '0.02em'
                }}
              >
                {[
                  slide.showReference ? slide.referenceLabel : null,
                  slide.showTranslation ? slide.translationAbbr : null
                ]
                  .filter(Boolean)
                  .join(' | ')}
              </div>
            )}
          </div>
        ) : null}

        {/* Layer 5: Editable Slide Elements (Text, Image, Shape) */}
        {renderForeground &&
          Array.isArray(slide.elements) &&
          slide.elements.length > 0 &&
          [...slide.elements]
            .filter((el) => el.visible)
            .sort((a, b) => a.zIndex - b.zIndex)
            .map((el: SlideElement) => {
              const baseStyle: React.CSSProperties = {
                position: 'absolute',
                left: `${el.x}px`,
                top: `${el.y}px`,
                width: `${el.width}px`,
                height: `${el.height}px`,
                zIndex: 20 + el.zIndex,
                opacity: Math.max(0, Math.min(100, el.opacity ?? 100)) / 100,
                transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                transformOrigin: 'center center',
                pointerEvents: 'none',
                boxSizing: 'border-box'
              }

              if (el.type === 'text') {
                return (
                  <div
                    key={el.id}
                    style={{
                      ...baseStyle,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: mapVerticalAlign(el.verticalAlign),
                      padding: '12px 16px',
                      overflow: 'hidden'
                    }}
                  >
                    {editingElementId !== el.id && (
                      <div
                        style={{
                          width: '100%',
                          color: el.textColor,
                          fontFamily: mapFontFamilyWithFallback(el.fontFamily),
                          fontSize: `${el.fontSize}px`,
                          fontWeight: el.fontWeight,
                          lineHeight: el.lineHeight ?? 1.25,
                          textShadow: el.textShadow ? '0 4px 16px rgba(0,0,0,0.85)' : 'none',
                          textAlign: el.horizontalAlign,
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'break-word'
                        }}
                      >
                        {el.text}
                      </div>
                    )}
                  </div>
                )
              }

              if (el.type === 'timer') {
                const displayMs =
                  isTimerRunning && liveTimerMs !== null
                    ? liveTimerMs
                    : isTimerActiveForSlide && timerRuntime
                      ? timerRuntime.remainingMs
                      : el.durationSeconds * 1000
                return (
                  <div
                    key={el.id}
                    style={{
                      ...baseStyle,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: mapVerticalAlign(el.verticalAlign),
                      padding: '12px 16px',
                      overflow: 'hidden'
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        color: el.textColor,
                        fontFamily: mapFontFamilyWithFallback(el.fontFamily),
                        fontSize: `${el.fontSize}px`,
                        fontWeight: el.fontWeight,
                        lineHeight: 1.1,
                        textShadow: el.textShadow ? '0 4px 16px rgba(0,0,0,0.85)' : 'none',
                        textAlign: el.horizontalAlign,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {formatCountdownMs(displayMs, el.showHours)}
                    </div>
                  </div>
                )
              }

              if (el.type === 'image') {
                const src = `stage-media://${mode === 'thumbnail' ? 'thumb' : 'asset'}/${el.imageAssetId}`
                return (
                  <div key={el.id} style={{ ...baseStyle, overflow: 'hidden' }}>
                    <img
                      src={src}
                      alt=""
                      draggable={false}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: mapObjectFit(el.fit),
                        display: 'block'
                      }}
                    />
                  </div>
                )
              }

              if (el.shapeType === 'line') {
                return (
                  <div
                    key={el.id}
                    style={{
                      ...baseStyle,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: `${Math.max(4, el.borderWidth || 8)}px`,
                        backgroundColor: el.fillColor,
                        borderRadius: '9999px'
                      }}
                    />
                  </div>
                )
              }

              return (
                <div
                  key={el.id}
                  style={{
                    ...baseStyle,
                    backgroundColor: el.fillColor,
                    border:
                      el.borderWidth > 0 ? `${el.borderWidth}px solid ${el.borderColor}` : 'none',
                    borderRadius:
                      el.shapeType === 'ellipse'
                        ? '9999px'
                        : el.shapeType === 'rounded-rectangle'
                          ? `${el.borderRadius}px`
                          : '0px'
                  }}
                />
              )
            })}
      </div>
    </div>
  )
}
