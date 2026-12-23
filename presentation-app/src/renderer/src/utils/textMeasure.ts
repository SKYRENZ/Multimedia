import type { FontFamily, FontWeight, TextSlideElement } from '@shared/types'

export interface TextOverflowReport {
  isOverflowing: boolean
  horizontalOverflow: boolean
  verticalOverflow: boolean
  lineCount: number
  contentHeight: number
  maxLineWidth: number
}

let cachedCtx: CanvasRenderingContext2D | null = null

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedCtx) return cachedCtx
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  cachedCtx = canvas.getContext('2d')
  return cachedCtx
}

function mapFontCss(family: FontFamily): string {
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

export function measureTextBlockOverflow(params: {
  text: string
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  lineHeight: number
  boxWidth: number
  boxHeight: number
}): TextOverflowReport {
  const { text, fontFamily, fontSize, fontWeight, lineHeight, boxWidth, boxHeight } = params
  if (!text.trim() || boxWidth <= 0 || boxHeight <= 0) {
    return {
      isOverflowing: false,
      horizontalOverflow: false,
      verticalOverflow: false,
      lineCount: 0,
      contentHeight: 0,
      maxLineWidth: 0
    }
  }

  const ctx = getMeasureContext()
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n')

  if (!ctx) {
    const avgCharW = fontSize * 0.56
    const maxCharsPerLine = Math.max(1, Math.floor(boxWidth / avgCharW))
    let lines = 0
    for (const p of paragraphs) {
      lines += Math.max(1, Math.ceil(p.length / maxCharsPerLine))
    }
    const contentHeight = lines * fontSize * lineHeight
    const verticalOverflow = contentHeight > boxHeight + 1
    return {
      isOverflowing: verticalOverflow,
      horizontalOverflow: false,
      verticalOverflow,
      lineCount: lines,
      contentHeight,
      maxLineWidth: boxWidth
    }
  }

  ctx.font = `${fontWeight} ${fontSize}px ${mapFontCss(fontFamily)}`
  let wrappedLines = 0
  let maxWordWidth = 0
  let horizontalOverflow = false

  for (const para of paragraphs) {
    if (!para) {
      wrappedLines += 1
      continue
    }
    const words = para.split(/(\s+)/)
    let currentLine = ''
    for (const token of words) {
      const candidate = currentLine + token
      const w = ctx.measureText(candidate).width
      if (w > boxWidth + 1 && currentLine.trim().length > 0) {
        wrappedLines += 1
        maxWordWidth = Math.max(maxWordWidth, ctx.measureText(currentLine).width)
        currentLine = token.trimStart()
      } else {
        currentLine = candidate
      }
      if (token.trim().length > 0) {
        const tokenW = ctx.measureText(token).width
        maxWordWidth = Math.max(maxWordWidth, tokenW)
        if (tokenW > boxWidth + 1) {
          horizontalOverflow = true
        }
      }
    }
    if (currentLine.length > 0) {
      wrappedLines += 1
      maxWordWidth = Math.max(maxWordWidth, ctx.measureText(currentLine).width)
    }
  }

  const contentHeight = wrappedLines * fontSize * lineHeight
  const verticalOverflow = contentHeight > boxHeight + 1

  return {
    isOverflowing: horizontalOverflow || verticalOverflow,
    horizontalOverflow,
    verticalOverflow,
    lineCount: wrappedLines,
    contentHeight,
    maxLineWidth: maxWordWidth
  }
}

export function measureTextElementOverflow(el: TextSlideElement): TextOverflowReport {
  return measureTextBlockOverflow({
    text: el.text,
    fontFamily: el.fontFamily,
    fontSize: el.fontSize,
    fontWeight: el.fontWeight,
    lineHeight: el.lineHeight ?? 1.25,
    boxWidth: Math.max(1, el.width - 32),
    boxHeight: Math.max(1, el.height - 24)
  })
}

export function computeAutoFitFontSize(params: {
  text: string
  fontFamily: FontFamily
  startFontSize: number
  minFontSize?: number
  fontWeight: FontWeight
  lineHeight: number
  boxWidth: number
  boxHeight: number
}): number {
  const minSize = params.minFontSize ?? 24
  let size = Math.max(minSize, Math.round(params.startFontSize))
  while (size > minSize) {
    const report = measureTextBlockOverflow({
      ...params,
      fontSize: size
    })
    if (!report.isOverflowing) return size
    size -= 2
  }
  return minSize
}
