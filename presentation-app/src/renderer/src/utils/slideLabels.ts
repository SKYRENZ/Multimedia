import type { Slide, Song } from '@shared/types'

export const PRESET_SLIDE_LABELS = [
  'Title',
  'Verse',
  'Chorus',
  'Pre-Chorus',
  'Bridge',
  'Outro',
  'Instrumental',
  'Scripture',
  'Scripture Reference',
  'Announcement',
  'Media'
] as const

export function formatSongSectionSlideLabel(
  sectionLabel: string,
  partIndex = 0,
  totalParts = 1
): string {
  const base = sectionLabel.trim() || 'Lyrics'
  if (totalParts > 1) {
    return `${base} (${partIndex + 1}/${totalParts})`
  }
  return base
}

/**
 * Resolves a song slide's section label using structured metadata only:
 * 1. `source.sectionLabel` embedded on the slide
 * 2. Matching section label in the Song Library (by songId + sectionId)
 * Never guesses labels from lyrics text.
 */
export function resolveSongSectionLabel(
  source: {
    songId: string
    sectionId: string
    sectionLabel?: string
    partIndex?: number
    totalParts?: number
    isTitleSlide?: boolean
  },
  songs?: Song[]
): string | null {
  if (source.isTitleSlide || source.sectionId === '__song_title__') {
    return 'Title'
  }

  const partIndex = source.partIndex ?? 0
  const totalParts = source.totalParts ?? 1

  if (typeof source.sectionLabel === 'string' && source.sectionLabel.trim().length > 0) {
    return formatSongSectionSlideLabel(source.sectionLabel, partIndex, totalParts)
  }

  if (Array.isArray(songs) && songs.length > 0) {
    const song = songs.find((s) => s.id === source.songId)
    const section = song?.sections.find((sec) => sec.id === source.sectionId)
    if (section && section.label.trim().length > 0) {
      return formatSongSectionSlideLabel(section.label, partIndex, totalParts)
    }
  }

  return null
}

/**
 * Shared slide label resolver used across Slide Sorter, Slide Sidebar, and Compact List.
 * Priority:
 * 1. Explicit custom slide label
 * 2. Song section metadata (embedded or looked up from Song Library)
 * 3. Scripture metadata
 * 4. Existing slide type
 * 5. Generic fallback
 */
export function getSlideDisplayLabel(slide: Slide, songs?: Song[]): string {
  if (typeof slide.label === 'string' && slide.label.trim().length > 0) {
    return slide.label.trim()
  }

  if (slide.type === 'text' && slide.source) {
    const resolved = resolveSongSectionLabel(slide.source, songs)
    if (resolved) return resolved
  }

  if (slide.type === 'bible') {
    return slide.referenceLabel ? `Scripture · ${slide.referenceLabel}` : 'Scripture'
  }

  if (slide.type === 'text' && slide.timer?.enabled) {
    return 'Countdown Timer'
  }

  if (slide.type === 'text') {
    return 'Text'
  }

  if (slide.pptxSource) {
    return `Slide ${slide.pptxSource.slideNumber}`
  }

  return 'Blank'
}

export function getSlideContentPreview(slide: Slide, maxLength = 72): string {
  if (slide.type === 'bible') {
    const clean = `${slide.referenceLabel} — ${slide.text}`.replace(/\s+/g, ' ').trim()
    return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean
  }

  if (slide.type === 'text' && slide.timer?.enabled) {
    return slide.text || 'Countdown Timer'
  }

  if (slide.type === 'text') {
    const clean = slide.text.replace(/\s+/g, ' ').trim()
    if (!clean) return 'Empty text slide'
    return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean
  }

  if (slide.pptxSource) {
    return `Imported PowerPoint (${slide.pptxSource.aspectRatio})`
  }

  if (slide.elements && slide.elements.length > 0) {
    const textEl = slide.elements.find((el) => el.type === 'text' && el.text.trim().length > 0)
    if (textEl && textEl.type === 'text') {
      const clean = textEl.text.replace(/\s+/g, ' ').trim()
      return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean
    }
    return `${slide.elements.length} element(s)`
  }

  return slide.background.type === 'image'
    ? 'Image background'
    : slide.background.type === 'video'
      ? 'Video background'
      : 'Blank slide'
}
