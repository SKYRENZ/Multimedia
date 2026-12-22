import type { Slide } from '@shared/types'

const THUMB_W = 320
const THUMB_H = 180

async function loadImage(
  src: string
): Promise<{ img: HTMLImageElement; objectUrl: string | null } | null> {
  try {
    const res = await fetch(src)
    if (!res.ok) return null
    const blob = await res.blob()
    const objectUrl = URL.createObjectURL(blob)
    return await new Promise((resolve) => {
      const img = new Image()
      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl)
        resolve(null)
      }, 2000)
      img.onload = () => {
        window.clearTimeout(timer)
        resolve({ img, objectUrl })
      }
      img.onerror = () => {
        window.clearTimeout(timer)
        URL.revokeObjectURL(objectUrl)
        resolve(null)
      }
      img.src = objectUrl
    })
  } catch {
    return null
  }
}

/**
 * Generates a lightweight 320x180 PNG data URL representing the first slide of a presentation.
 * Runs completely offscreen on an HTML5 Canvas without touching live output or video playback.
 */
export async function generateSlideThumbnailDataUrl(
  slide: Slide | undefined
): Promise<string | null> {
  if (!slide) return null

  const canvas = document.createElement('canvas')
  canvas.width = THUMB_W
  canvas.height = THUMB_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // 1. Base background color
  ctx.fillStyle = slide.background.color || '#000000'
  ctx.fillRect(0, 0, THUMB_W, THUMB_H)

  // 2. Background image / video thumbnail / PPTX slide thumbnail
  let mediaUrl: string | null = null
  if (slide.type === 'blank' && slide.pptxSource) {
    mediaUrl = `stage-media://pptx-thumb/${slide.pptxSource.presentationId}/${slide.pptxSource.slideNumber}`
  } else if (
    (slide.background.type === 'image' || slide.background.type === 'video') &&
    slide.background.imageAssetId
  ) {
    mediaUrl = `stage-media://thumb/${slide.background.imageAssetId}`
  }

  if (mediaUrl) {
    const loaded = await loadImage(mediaUrl)
    if (loaded) {
      const { img, objectUrl } = loaded
      try {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          ctx.save()
          ctx.globalAlpha = Math.max(0, Math.min(1, slide.background.imageOpacity / 100))

          const fit = slide.type === 'blank' && slide.pptxSource ? 'contain' : slide.background.fit
          if (fit === 'stretch') {
            ctx.drawImage(img, 0, 0, THUMB_W, THUMB_H)
          } else {
            const scale =
              fit === 'contain'
                ? Math.min(THUMB_W / img.naturalWidth, THUMB_H / img.naturalHeight)
                : Math.max(THUMB_W / img.naturalWidth, THUMB_H / img.naturalHeight)
            const dw = img.naturalWidth * scale
            const dh = img.naturalHeight * scale
            const dx = (THUMB_W - dw) / 2
            const dy = (THUMB_H - dh) / 2
            ctx.drawImage(img, dx, dy, dw, dh)
          }
          ctx.restore()
        }
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl)
      }
    }
  }

  // 3. Background overlay
  if (slide.background.overlay.enabled && slide.background.overlay.opacity > 0) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, slide.background.overlay.opacity / 100))
    ctx.fillStyle = slide.background.overlay.color || '#000000'
    ctx.fillRect(0, 0, THUMB_W, THUMB_H)
    ctx.restore()
  }

  // 4. Text / Bible preview text
  if (slide.type === 'text' || slide.type === 'bible') {
    const scale = THUMB_W / 1920
    const fontSize = Math.max(8, Math.round(slide.fontSize * scale))
    const padX = Math.round((slide.marginX ?? 96) * scale)
    const padY = Math.round((slide.marginY ?? 80) * scale)
    const maxW = Math.max(40, (THUMB_W - padX * 2) * ((slide.maxWidthPercent ?? 100) / 100))

    ctx.save()
    ctx.fillStyle = slide.textColor || '#ffffff'
    ctx.font = `${slide.fontWeight === 'bold' ? 'bold ' : ''}${fontSize}px ${slide.fontFamily || 'Arial'}, sans-serif`
    ctx.textBaseline = 'top'
    if (slide.textShadow) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)'
      ctx.shadowBlur = 4
    }

    const rawLines = slide.text.split('\n').slice(0, 6)
    const lineHeight = fontSize * (slide.lineHeight ?? 1.25)
    const totalHeight = rawLines.length * lineHeight

    let startY = padY
    if (slide.verticalAlign === 'center') {
      startY = Math.max(padY, (THUMB_H - totalHeight) / 2)
    } else if (slide.verticalAlign === 'bottom') {
      startY = Math.max(padY, THUMB_H - padY - totalHeight)
    }

    ctx.textAlign = slide.horizontalAlign
    const textX =
      slide.horizontalAlign === 'left'
        ? (THUMB_W - maxW) / 2
        : slide.horizontalAlign === 'right'
          ? (THUMB_W + maxW) / 2
          : THUMB_W / 2

    rawLines.forEach((line, idx) => {
      ctx.fillText(line.slice(0, 60), textX, startY + idx * lineHeight, maxW)
    })
    ctx.restore()
  }

  try {
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}
