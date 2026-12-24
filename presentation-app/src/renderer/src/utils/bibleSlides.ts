import type {
  BibleChapterData,
  BibleSlide,
  BibleTranslationMeta,
  BibleVerse,
  FontFamily,
  FontWeight,
  HorizontalAlign,
  SlideBackground,
  VerticalAlign
} from '@shared/types'
import { createDefaultBackground } from '../store/slideStore'

export type BibleSplitMode = 'multiple' | 'single'

export interface BibleSlideFormatting {
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  textColor: string
  horizontalAlign: HorizontalAlign
  verticalAlign: VerticalAlign
  showReference: boolean
  showTranslation: boolean
  background?: SlideBackground
}

export function createDefaultBibleFormatting(): BibleSlideFormatting {
  return {
    fontFamily: 'Georgia',
    fontSize: 56,
    fontWeight: 'normal',
    textColor: '#ffffff',
    horizontalAlign: 'center',
    verticalAlign: 'center',
    showReference: true,
    showTranslation: true
  }
}

export function formatReferenceLabel(
  bookName: string,
  chapter: number,
  startVerse: number,
  endVerse: number
): string {
  return startVerse === endVerse
    ? `${bookName} ${chapter}:${startVerse}`
    : `${bookName} ${chapter}:${startVerse}-${endVerse}`
}

function estimateVerseLines(text: string, fontSize: number): number {
  const charsPerLine = Math.max(18, Math.floor((1728 / fontSize) * 1.85))
  return Math.max(1, Math.ceil(text.length / charsPerLine))
}

function getMaxLinesForFontSize(fontSize: number): number {
  // Logical safe area height is 1080 - 160 = 920px, minus ~90px footer = 830px
  const lineHeightPx = fontSize * 1.28
  return Math.max(2, Math.floor(800 / lineHeightPx))
}

/**
 * Generates BibleSlide(s) from selected verses.
 * In 'multiple' mode, packs consecutive verses per slide and splits cleanly
 * at verse boundaries when a passage exceeds the safe area.
 */
export function generateBibleSlides(params: {
  translation: BibleTranslationMeta
  chapterData: BibleChapterData
  startVerse: number
  endVerse: number
  splitMode: BibleSplitMode
  formatting: BibleSlideFormatting
}): BibleSlide[] {
  const { translation, chapterData, startVerse, endVerse, splitMode, formatting } = params

  const selectedVerses = chapterData.verses.filter(
    (v) => v.number >= startVerse && v.number <= endVerse
  )
  if (selectedVerses.length === 0) return []

  const buildSlide = (verses: BibleVerse[], showVerseNumbers: boolean): BibleSlide => {
    const first = verses[0].number
    const last = verses[verses.length - 1].number
    const text = showVerseNumbers
      ? verses.map((v) => `${v.number} ${v.text}`).join('\n')
      : verses[0].text

    const bg = formatting.background
      ? {
          ...formatting.background,
          overlay: { ...formatting.background.overlay }
        }
      : createDefaultBackground()

    const refLabel = formatReferenceLabel(chapterData.bookName, chapterData.chapter, first, last)

    return {
      id: crypto.randomUUID(),
      type: 'bible',
      label: `Scripture · ${refLabel}`,
      background: bg,
      translationId: translation.id,
      translationAbbr: translation.abbreviation,
      bookId: chapterData.bookId,
      bookName: chapterData.bookName,
      chapter: chapterData.chapter,
      startVerse: first,
      endVerse: last,
      referenceLabel: refLabel,
      text,
      textColor: formatting.textColor,
      fontFamily: formatting.fontFamily,
      fontSize: formatting.fontSize,
      fontWeight: formatting.fontWeight,
      horizontalAlign: formatting.horizontalAlign,
      verticalAlign: formatting.verticalAlign,
      showReference: formatting.showReference,
      showTranslation: formatting.showTranslation
    }
  }

  if (splitMode === 'single' || selectedVerses.length === 1) {
    return selectedVerses.map((v) => buildSlide([v], selectedVerses.length > 1))
  }

  const maxLines = getMaxLinesForFontSize(formatting.fontSize)
  const groups: BibleVerse[][] = []
  let currentGroup: BibleVerse[] = []
  let currentLines = 0

  for (const verse of selectedVerses) {
    const formatted = `${verse.number} ${verse.text}`
    const verseLines = estimateVerseLines(formatted, formatting.fontSize)

    if (currentGroup.length > 0 && currentLines + verseLines > maxLines) {
      groups.push(currentGroup)
      currentGroup = [verse]
      currentLines = verseLines
    } else {
      currentGroup.push(verse)
      currentLines += verseLines
    }
  }

  if (currentGroup.length > 0) {
    groups.push(currentGroup)
  }

  return groups.map((group) => buildSlide(group, true))
}
