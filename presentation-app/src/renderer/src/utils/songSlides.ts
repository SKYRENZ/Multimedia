import type { SlideStyle, Song, SongSection, TextSlide } from '@shared/types'
import { createDefaultSlideStyle } from '../store/themeStore'

const SECTION_MAX_RECOMMENDED_LINES = 8
const SECTION_MAX_RECOMMENDED_CHARS = 340

export function isSectionLyricsLong(lyrics: string): boolean {
  if (!lyrics) return false
  const lines = lyrics.split('\n')
  if (lines.length > SECTION_MAX_RECOMMENDED_LINES) return true
  if (lyrics.length > SECTION_MAX_RECOMMENDED_CHARS) return true
  return lines.some((line) => line.length > 72)
}

/**
 * Generates independent TextSlides from a Song using its presentationOrder.
 * Falls back to section order if presentationOrder is empty.
 * Never renders section labels (e.g. "Verse 1") onto the slide output.
 */
export function generateSlidesFromSong(song: Song, inheritedStyle?: SlideStyle): TextSlide[] {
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

    slides.push({
      id: crypto.randomUUID(),
      type: 'text',
      background: {
        ...effectiveStyle.background,
        overlay: { ...effectiveStyle.background.overlay }
      },
      text: section.lyrics,
      textColor: effectiveStyle.textColor,
      fontFamily: effectiveStyle.fontFamily,
      fontSize: effectiveStyle.fontSize,
      fontWeight: effectiveStyle.fontWeight,
      horizontalAlign: effectiveStyle.horizontalAlign,
      verticalAlign: effectiveStyle.verticalAlign,
      lineHeight: effectiveStyle.lineHeight,
      textShadow: effectiveStyle.textShadow,
      marginX: effectiveStyle.marginX,
      marginY: effectiveStyle.marginY,
      maxWidthPercent: effectiveStyle.maxWidthPercent,
      hasCustomStyleOverride: false,
      source: {
        songId: song.id,
        sectionId: section.id
      }
    })
  }

  return slides
}
