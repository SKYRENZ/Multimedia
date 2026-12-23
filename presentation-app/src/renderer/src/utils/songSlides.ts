import type { LyricsSplitOptions, SlideStyle, Song, SongSection, TextSlide } from '@shared/types'
import { createDefaultSlideStyle } from '../store/themeStore'

const SECTION_MAX_RECOMMENDED_LINES = 8
const SECTION_MAX_RECOMMENDED_CHARS = 340

export const DEFAULT_LYRICS_SPLIT_OPTIONS: LyricsSplitOptions = {
  enabled: true,
  maxLinesPerSlide: 4,
  maxCharsPerSlide: 180,
  sectionMode: 'new-slide',
  preserveSectionBoundaries: true
}

export function isSectionLyricsLong(lyrics: string): boolean {
  if (!lyrics) return false
  const lines = lyrics.split('\n')
  if (lines.length > SECTION_MAX_RECOMMENDED_LINES) return true
  if (lyrics.length > SECTION_MAX_RECOMMENDED_CHARS) return true
  return lines.some((line) => line.length > 72)
}

/**
 * Splits a section's lyrics into readable slide chunks without breaking lines or sentences unnecessarily.
 */
export function splitSectionLyrics(lyrics: string, options: LyricsSplitOptions): string[] {
  const trimmed = lyrics.replace(/\r\n/g, '\n').trim()
  if (!trimmed) return ['']
  if (!options.enabled || options.sectionMode === 'keep-whole') {
    return [trimmed]
  }

  const maxLines = Math.max(1, options.maxLinesPerSlide)
  const maxChars = Math.max(40, options.maxCharsPerSlide)
  const rawLines = trimmed.split('\n')
  const chunks: string[] = []
  let currentLines: string[] = []
  let currentChars = 0

  const flush = (): void => {
    if (currentLines.length > 0) {
      chunks.push(currentLines.join('\n'))
      currentLines = []
      currentChars = 0
    }
  }

  for (const line of rawLines) {
    // Empty line acts as a natural stanza break when we already have content
    if (line.trim() === '') {
      if (currentLines.length > 0) {
        flush()
      }
      continue
    }

    const nextChars = currentChars === 0 ? line.length : currentChars + 1 + line.length
    if (currentLines.length > 0 && (currentLines.length + 1 > maxLines || nextChars > maxChars)) {
      flush()
    }

    currentLines.push(line)
    currentChars = currentLines.join('\n').length
  }

  flush()
  return chunks.length > 0 ? chunks : ['']
}

function buildTextSlideFromStyle(params: {
  text: string
  style: SlideStyle
  songId: string
  sectionId: string
  partIndex: number
  totalParts: number
}): TextSlide {
  const { text, style, songId, sectionId, partIndex, totalParts } = params
  return {
    id: crypto.randomUUID(),
    type: 'text',
    background: {
      ...style.background,
      overlay: { ...style.background.overlay }
    },
    text,
    textColor: style.textColor,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    horizontalAlign: style.horizontalAlign,
    verticalAlign: style.verticalAlign,
    lineHeight: style.lineHeight,
    textShadow: style.textShadow,
    marginX: style.marginX,
    marginY: style.marginY,
    maxWidthPercent: style.maxWidthPercent,
    hasCustomStyleOverride: false,
    source: {
      songId,
      sectionId,
      partIndex,
      totalParts
    }
  }
}

/**
 * Generates independent TextSlides from a Song using its presentationOrder
 * and configurable LyricsSplitOptions.
 * Never renders section labels (e.g. "Verse 1") onto the slide output.
 */
export function generateSlidesFromSong(
  song: Song,
  inheritedStyle?: SlideStyle,
  splitOptions: LyricsSplitOptions = DEFAULT_LYRICS_SPLIT_OPTIONS
): TextSlide[] {
  const sectionMap = new Map<string, SongSection>(
    song.sections.map((section) => [section.id, section])
  )

  const orderedSectionIds =
    song.presentationOrder.length > 0
      ? song.presentationOrder
      : song.sections.map((section) => section.id)

  const effectiveStyle = song.style ?? inheritedStyle ?? createDefaultSlideStyle()
  const slides: TextSlide[] = []

  for (const sectionId of orderedSectionIds) {
    const section = sectionMap.get(sectionId)
    if (!section) continue

    const parts = splitSectionLyrics(section.lyrics, splitOptions)

    // Optionally merge short section onto previous slide if space permits
    if (
      splitOptions.enabled &&
      splitOptions.sectionMode === 'continue-if-fits' &&
      !splitOptions.preserveSectionBoundaries &&
      parts.length === 1 &&
      slides.length > 0
    ) {
      const prev = slides[slides.length - 1]
      const combined = `${prev.text}\n${parts[0]}`
      const combinedLines = combined.split('\n').length
      if (
        combinedLines <= splitOptions.maxLinesPerSlide &&
        combined.length <= splitOptions.maxCharsPerSlide
      ) {
        prev.text = combined
        continue
      }
    }

    parts.forEach((partText, idx) => {
      slides.push(
        buildTextSlideFromStyle({
          text: partText,
          style: effectiveStyle,
          songId: song.id,
          sectionId: section.id,
          partIndex: idx,
          totalParts: parts.length
        })
      )
    })
  }

  return slides
}
