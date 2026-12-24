import type {
  LyricsSplitOptions,
  SlideStyle,
  Song,
  SongSection,
  TextSlide,
  TextSlideElement
} from '@shared/types'
import { createDefaultSlideStyle } from '../store/themeStore'
import { formatSongSectionSlideLabel } from './slideLabels'

export const SONG_TITLE_SECTION_ID = '__song_title__'
export const SONG_ARTIST_ELEMENT_NAME = 'Song Artist'

export function isSongTitleSlide(slide: {
  type: string
  source?: { isTitleSlide?: boolean; sectionId?: string }
}): boolean {
  return (
    slide.type === 'text' &&
    Boolean(slide.source?.isTitleSlide || slide.source?.sectionId === SONG_TITLE_SECTION_ID)
  )
}

export function buildSongArtistElement(artist: string, style: SlideStyle): TextSlideElement {
  return {
    id: crypto.randomUUID(),
    type: 'text',
    name: SONG_ARTIST_ELEMENT_NAME,
    x: 240,
    y: 680,
    width: 1440,
    height: 110,
    rotation: 0,
    zIndex: 1,
    locked: false,
    visible: true,
    opacity: 90,
    text: artist,
    fontFamily: style.fontFamily,
    fontSize: Math.max(32, Math.min(54, Math.round(style.fontSize * 0.62))),
    fontWeight: 'normal',
    textColor: style.textColor,
    horizontalAlign: 'center',
    verticalAlign: 'top',
    lineHeight: 1.2,
    textShadow: style.textShadow,
    hasCustomStyleOverride: false
  }
}

export function buildSongTitleSlide(song: Song, style: SlideStyle): TextSlide {
  const titleText = song.title.trim() || 'Untitled Song'
  const artistText = song.artist.trim()
  const titleFontSize = Math.max(84, Math.min(132, Math.round(style.fontSize * 1.35)))

  return {
    id: crypto.randomUUID(),
    type: 'text',
    label: 'Title',
    background: {
      ...style.background,
      overlay: { ...style.background.overlay }
    },
    text: titleText,
    textColor: style.textColor,
    fontFamily: style.fontFamily,
    fontSize: titleFontSize,
    fontWeight: 'bold',
    horizontalAlign: 'center',
    verticalAlign: 'center',
    lineHeight: 1.15,
    textShadow: style.textShadow,
    marginX: style.marginX,
    marginY: artistText ? Math.max(style.marginY, 120) : style.marginY,
    maxWidthPercent: style.maxWidthPercent,
    hasCustomStyleOverride: false,
    source: {
      songId: song.id,
      sectionId: SONG_TITLE_SECTION_ID,
      sectionLabel: 'Title',
      partIndex: 0,
      totalParts: 1,
      isTitleSlide: true
    },
    ...(artistText ? { elements: [buildSongArtistElement(artistText, style)] } : {})
  }
}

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
  label: string
  sectionLabel: string
  style: SlideStyle
  songId: string
  sectionId: string
  partIndex: number
  totalParts: number
}): TextSlide {
  const { text, label, sectionLabel, style, songId, sectionId, partIndex, totalParts } = params
  return {
    id: crypto.randomUUID(),
    type: 'text',
    label,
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
      sectionLabel,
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
  const slides: TextSlide[] = [buildSongTitleSlide(song, effectiveStyle)]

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
          label: formatSongSectionSlideLabel(section.label, idx, parts.length),
          sectionLabel: section.label,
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
