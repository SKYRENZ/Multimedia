import { create } from 'zustand'
import type {
  BackgroundOverlay,
  BibleSlide,
  BlankSlide,
  ImageSlideElement,
  MediaAsset,
  ShapeSlideElement,
  ShapeType,
  Slide,
  SlideBackground,
  SlideElement,
  SlideStyle,
  SlideTransition,
  SlideType,
  Song,
  TextSlide,
  TextSlideElement,
  TimerSlideElement
} from '@shared/types'
import {
  SONG_ARTIST_ELEMENT_NAME,
  buildSongArtistElement,
  buildSongTitleSlide,
  isSongTitleSlide
} from '../utils/songSlides'
import { formatSongSectionSlideLabel } from '../utils/slideLabels'
import { DEFAULT_COUNTDOWN_TIMER } from '../utils/countdownTimer'

export const DEFAULT_SLIDE_TRANSITION: SlideTransition = {
  effect: 'fade',
  durationMs: 500,
  direction: 'left'
}

export type PresentationStatus = 'offline' | 'live'

export type TextSlidePatch = Partial<Omit<TextSlide, 'id' | 'type' | 'background'>>

export type BibleSlidePatch = Partial<
  Pick<
    BibleSlide,
    | 'textColor'
    | 'fontFamily'
    | 'fontSize'
    | 'fontWeight'
    | 'horizontalAlign'
    | 'verticalAlign'
    | 'showReference'
    | 'showTranslation'
  >
>

export type BackgroundPatch = Partial<Omit<SlideBackground, 'overlay'>> & {
  overlay?: Partial<BackgroundOverlay>
}

export interface DeleteSlideResult {
  liveSlideChanged: boolean
  nextLiveSlide: Slide | null
}

export function createDefaultBackground(): SlideBackground {
  return {
    type: 'solid',
    color: '#000000',
    imageAssetId: null,
    fit: 'cover',
    imageOpacity: 100,
    overlay: {
      enabled: false,
      color: '#000000',
      opacity: 0
    }
  }
}

export const MAX_ELEMENT_HISTORY = 40
export const MIN_ELEMENT_SIZE = 24
export type CanvasZoomMode = 'fit' | number

function cloneSlidesForHistory(slides: Slide[]): Slide[] {
  try {
    return structuredClone(slides)
  } catch {
    return JSON.parse(JSON.stringify(slides)) as Slide[]
  }
}

function normalizeElementZIndices(elements: SlideElement[]): SlideElement[] {
  return [...elements]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((el, idx) => ({ ...el, zIndex: idx + 1 }))
}

function getNextZIndex(elements: SlideElement[] | undefined): number {
  if (!elements || elements.length === 0) return 1
  return Math.max(...elements.map((e) => e.zIndex)) + 1
}

function updateSlideElements(
  slides: Slide[],
  slideId: string,
  updater: (elements: SlideElement[]) => SlideElement[]
): Slide[] {
  return slides.map((slide) => {
    if (slide.id !== slideId) return slide
    return {
      ...slide,
      elements: updater(slide.elements ?? [])
    }
  })
}

function applyStyleToSlide(slide: Slide, style: SlideStyle, isOverride = false): Slide {
  if (slide.type === 'blank') {
    if (slide.pptxSource) return slide
    return {
      ...slide,
      background: {
        ...style.background,
        overlay: { ...style.background.overlay }
      }
    }
  }

  return {
    ...slide,
    background: {
      ...style.background,
      overlay: { ...style.background.overlay }
    },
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
    hasCustomStyleOverride: isOverride
  }
}

interface SlideStoreState {
  slides: Slide[]
  selectedSlideId: string | null
  selectedSlideIds: string[]
  selectionAnchorSlideId: string | null
  liveSlideId: string | null
  presentationStatus: PresentationStatus
  presentationStyle: SlideStyle | null
  styleUndoStack: Slide[][]
  selectedElementIds: string[]
  editingElementId: string | null
  clipboardElements: SlideElement[]
  snapEnabled: boolean
  canvasZoom: CanvasZoomMode
  historyPast: Slide[][]
  historyFuture: Slide[][]
  addSlide: (type?: SlideType, inheritedStyle?: SlideStyle) => Slide
  addSlides: (newSlides: Slide[]) => void
  insertSlidesAfterSelected: (newSlides: Slide[]) => void
  replaceSlides: (newSlides: Slide[], presentationStyle?: SlideStyle | null) => void
  refreshSongSlides: (song: Song, fallbackStyle?: SlideStyle) => number
  regenerateSongSlides: (params: {
    song: Song
    generatedSlides: TextSlide[]
    sectionId?: string
  }) => number
  splitSlideIntoMultiple: (slideId: string, chunks: string[]) => number
  applyStyleToSlides: (params: {
    scope: 'song' | 'presentation'
    style: SlideStyle
    songId?: string
    overwriteOverrides?: boolean
  }) => number
  undoBulkStyle: () => boolean
  resetSlideStyle: (slideId: string, style: SlideStyle) => void
  updateTextSlide: (id: string, patch: TextSlidePatch) => void
  updateBibleSlide: (id: string, patch: BibleSlidePatch) => void
  updateSlideBackground: (id: string, patch: BackgroundPatch) => void
  updateSlideTransition: (id: string, patch: Partial<SlideTransition>) => void
  updateSlideLabel: (id: string, label: string | undefined) => void
  duplicateSlide: (id: string) => Slide | null
  duplicateSlides: (ids: string[]) => Slide[]
  deleteSlide: (id: string) => DeleteSlideResult
  deleteSlides: (ids: string[]) => DeleteSlideResult
  reorderSlides: (fromIndex: number, toIndex: number) => void
  reorderSlidesGroup: (ids: string[], targetIndex: number) => void
  selectSlide: (id: string) => void
  selectSlideWithMode: (id: string, mode: 'single' | 'toggle' | 'range') => void
  selectAllSlides: () => void
  clearSlideSelection: () => void
  setLiveSlide: (id: string | null) => Slide | null
  setPresentationStatus: (status: PresentationStatus, liveSlideId?: string | null) => void
  nextSlide: () => Slide | null
  previousSlide: () => Slide | null
  setSnapEnabled: (enabled: boolean) => void
  setCanvasZoom: (zoom: CanvasZoomMode) => void
  selectElements: (ids: string[], mode?: 'replace' | 'toggle' | 'add') => void
  clearElementSelection: () => void
  setEditingElementId: (id: string | null) => void
  pushHistoryCheckpoint: (snapshot?: Slide[]) => void
  undo: () => boolean
  redo: () => boolean
  addTextElement: (slideId: string, inheritedStyle?: SlideStyle) => TextSlideElement | null
  addImageElement: (slideId: string, asset: MediaAsset) => ImageSlideElement | null
  addImageElementsBatch: (slideId: string, assets: MediaAsset[]) => void
  addShapeElement: (slideId: string, shapeType: ShapeType) => ShapeSlideElement | null
  addTimerElement: (slideId: string, inheritedStyle?: SlideStyle) => TimerSlideElement | null
  updateElement: (
    slideId: string,
    elementId: string,
    patch: Partial<SlideElement>,
    recordHistory?: boolean
  ) => void
  updateElementsBatch: (
    slideId: string,
    updates: Record<string, Partial<SlideElement>>,
    recordHistory?: boolean
  ) => void
  deleteSelectedElements: (slideId: string) => void
  duplicateSelectedElements: (slideId: string) => void
  reorderElementLayer: (
    slideId: string,
    elementId: string,
    action: 'front' | 'forward' | 'backward' | 'back' | { toIndex: number }
  ) => void
  copySelectedElements: (slideId: string) => void
  cutSelectedElements: (slideId: string) => void
  pasteElements: (slideId: string) => void
  nudgeSelectedElements: (slideId: string, dx: number, dy: number) => void
  resetElementPosition: (slideId: string, elementId: string) => void
}

function createBlankSlide(): BlankSlide {
  return {
    id: crypto.randomUUID(),
    type: 'blank',
    background: createDefaultBackground()
  }
}

function createTextSlide(): TextSlide {
  return {
    id: crypto.randomUUID(),
    type: 'text',
    background: createDefaultBackground(),
    text: '',
    textColor: '#ffffff',
    fontFamily: 'Arial',
    fontSize: 72,
    fontWeight: 'normal',
    horizontalAlign: 'center',
    verticalAlign: 'center'
  }
}

function getNearestSlideId(remaining: Slide[], deletedIndex: number): string | null {
  if (remaining.length === 0) return null
  const nearestIndex = Math.min(deletedIndex, remaining.length - 1)
  return remaining[nearestIndex].id
}

function cloneSlideWithNewIds(original: Slide): Slide {
  let cloned: Slide
  try {
    cloned = structuredClone(original)
  } catch {
    cloned = JSON.parse(JSON.stringify(original)) as Slide
  }
  const copy: Slide = {
    ...cloned,
    id: crypto.randomUUID(),
    ...(cloned.elements
      ? {
          elements: cloned.elements.map((el) => ({
            ...el,
            id: crypto.randomUUID()
          }))
        }
      : {})
  }
  return copy
}

function reconcileSelectedSlideIds(
  slides: Slide[],
  selectedSlideIds: string[],
  selectedSlideId: string | null
): { selectedSlideId: string | null; selectedSlideIds: string[] } {
  const validIds = new Set(slides.map((s) => s.id))
  const filtered = selectedSlideIds.filter((id) => validIds.has(id))
  const nextPrimary =
    selectedSlideId && validIds.has(selectedSlideId)
      ? selectedSlideId
      : (filtered[filtered.length - 1] ?? slides[0]?.id ?? null)
  const nextSelectedIds = filtered.length > 0 ? filtered : nextPrimary !== null ? [nextPrimary] : []
  return { selectedSlideId: nextPrimary, selectedSlideIds: nextSelectedIds }
}

export const useSlideStore = create<SlideStoreState>((set, get) => ({
  slides: [],
  selectedSlideId: null,
  selectedSlideIds: [],
  selectionAnchorSlideId: null,
  liveSlideId: null,
  presentationStatus: 'offline',
  presentationStyle: null,
  styleUndoStack: [],
  selectedElementIds: [],
  editingElementId: null,
  clipboardElements: [],
  snapEnabled: true,
  canvasZoom: 'fit',
  historyPast: [],
  historyFuture: [],

  addSlide: (type: SlideType = 'blank', inheritedStyle?: SlideStyle) => {
    const baseStyle = inheritedStyle ?? get().presentationStyle
    let newSlide: Slide = type === 'text' ? createTextSlide() : createBlankSlide()
    if (baseStyle) {
      newSlide = applyStyleToSlide(newSlide, baseStyle, false)
    }

    set((state) => ({
      slides: [...state.slides, newSlide],
      selectedSlideId: newSlide.id
    }))

    return newSlide
  },

  addSlides: (newSlides: Slide[]) => {
    if (newSlides.length === 0) return
    set((state) => ({
      slides: [...state.slides, ...newSlides],
      selectedSlideId: newSlides[0].id
    }))
  },

  insertSlidesAfterSelected: (newSlides: Slide[]) => {
    if (newSlides.length === 0) return
    set((state) => {
      const previousSnapshot = cloneSlidesForHistory(state.slides)
      const selectedIdx = state.selectedSlideId
        ? state.slides.findIndex((s) => s.id === state.selectedSlideId)
        : -1
      const insertAt = selectedIdx >= 0 ? selectedIdx + 1 : state.slides.length
      const nextSlides = [
        ...state.slides.slice(0, insertAt),
        ...newSlides,
        ...state.slides.slice(insertAt)
      ]
      return {
        slides: nextSlides,
        selectedSlideId: newSlides[0].id,
        selectedSlideIds: [newSlides[0].id],
        selectionAnchorSlideId: newSlides[0].id,
        selectedElementIds: [],
        editingElementId: null,
        historyPast: [...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)), previousSnapshot],
        historyFuture: []
      }
    })
  },

  replaceSlides: (newSlides: Slide[], presentationStyle?: SlideStyle | null) => {
    const firstId = newSlides[0]?.id ?? null
    set((state) => ({
      slides: newSlides,
      selectedSlideId: firstId,
      selectedSlideIds: firstId ? [firstId] : [],
      selectionAnchorSlideId: firstId,
      selectedElementIds: [],
      editingElementId: null,
      historyPast: [],
      historyFuture: [],
      presentationStyle:
        presentationStyle === undefined ? state.presentationStyle : presentationStyle
    }))
  },

  refreshSongSlides: (song: Song, fallbackStyle?: SlideStyle) => {
    const sectionMap = new Map(song.sections.map((section) => [section.id, section]))
    const effectiveStyle = song.style ?? get().presentationStyle ?? fallbackStyle
    let updatedCount = 0

    set((state) => {
      const hasSongSlides = state.slides.some(
        (slide) => slide.type === 'text' && slide.source?.songId === song.id
      )
      if (!hasSongSlides) return state

      const hasTitleSlide = state.slides.some(
        (slide) =>
          slide.type === 'text' && slide.source?.songId === song.id && isSongTitleSlide(slide)
      )
      let insertedMissingTitle = false
      const nextSlides: Slide[] = []

      for (const slide of state.slides) {
        if (slide.type !== 'text' || slide.source?.songId !== song.id) {
          nextSlides.push(slide)
          continue
        }

        // Safely add missing title slide before the first slide of older presentations
        if (!hasTitleSlide && !insertedMissingTitle && effectiveStyle) {
          nextSlides.push(buildSongTitleSlide(song, effectiveStyle))
          insertedMissingTitle = true
          updatedCount += 1
        }

        if (isSongTitleSlide(slide)) {
          // Preserve manual edits / custom overrides on title slides
          if (slide.hasCustomStyleOverride || slide.hasLyricEdits) {
            nextSlides.push(slide)
            continue
          }

          const titleText = song.title.trim() || 'Untitled Song'
          const artistText = song.artist.trim()
          const otherElements = (slide.elements ?? []).filter(
            (el) => !(el.type === 'text' && el.name === SONG_ARTIST_ELEMENT_NAME)
          )
          const existingArtistEl = (slide.elements ?? []).find(
            (el): el is TextSlideElement =>
              el.type === 'text' && el.name === SONG_ARTIST_ELEMENT_NAME
          )

          let nextTitleSlide: TextSlide = { ...slide, text: titleText }
          if (effectiveStyle) {
            const styled = applyStyleToSlide(nextTitleSlide, effectiveStyle, false)
            if (styled.type === 'text') {
              nextTitleSlide = {
                ...styled,
                fontSize: Math.max(84, Math.min(132, Math.round(effectiveStyle.fontSize * 1.35))),
                fontWeight: 'bold',
                horizontalAlign: 'center',
                verticalAlign: 'center',
                lineHeight: 1.15,
                marginY: artistText ? Math.max(effectiveStyle.marginY, 120) : effectiveStyle.marginY
              }
            }
          }

          if (artistText) {
            const artistStyle = effectiveStyle ?? {
              fontFamily: nextTitleSlide.fontFamily,
              fontSize: Math.round(nextTitleSlide.fontSize / 1.35),
              fontWeight: 'normal' as const,
              textColor: nextTitleSlide.textColor,
              horizontalAlign: 'center' as const,
              verticalAlign: 'center' as const,
              lineHeight: 1.2,
              textShadow: Boolean(nextTitleSlide.textShadow),
              marginX: nextTitleSlide.marginX ?? 96,
              marginY: nextTitleSlide.marginY ?? 80,
              maxWidthPercent: nextTitleSlide.maxWidthPercent ?? 100,
              background: nextTitleSlide.background
            }
            const nextArtistEl: TextSlideElement = existingArtistEl
              ? {
                  ...existingArtistEl,
                  text: artistText,
                  fontFamily: artistStyle.fontFamily,
                  fontSize: Math.max(32, Math.min(54, Math.round(artistStyle.fontSize * 0.62))),
                  textColor: artistStyle.textColor,
                  textShadow: artistStyle.textShadow
                }
              : buildSongArtistElement(artistText, artistStyle)
            nextTitleSlide = {
              ...nextTitleSlide,
              elements: [...otherElements, nextArtistEl]
            }
          } else {
            nextTitleSlide = {
              ...nextTitleSlide,
              elements: otherElements.length > 0 ? otherElements : undefined
            }
          }

          if (JSON.stringify(nextTitleSlide) !== JSON.stringify(slide)) {
            updatedCount += 1
          }
          nextSlides.push(nextTitleSlide)
          continue
        }

        const section = sectionMap.get(slide.source.sectionId)
        if (!section) {
          nextSlides.push(slide)
          continue
        }
        // Preserve custom Phase 9 elements and only overwrite text directly for unsplit slides
        const shouldUpdateText = !slide.source.totalParts || slide.source.totalParts <= 1
        const nextSource = { ...slide.source, sectionLabel: section.label }
        const nextLabel =
          slide.label && slide.label.trim().length > 0
            ? slide.label
            : formatSongSectionSlideLabel(
                section.label,
                slide.source.partIndex ?? 0,
                slide.source.totalParts ?? 1
              )
        let nextSlide: TextSlide =
          shouldUpdateText && !slide.hasLyricEdits
            ? { ...slide, text: section.lyrics, label: nextLabel, source: nextSource }
            : { ...slide, label: nextLabel, source: nextSource }
        if (effectiveStyle && !slide.hasCustomStyleOverride) {
          const styled = applyStyleToSlide(nextSlide, effectiveStyle, false)
          if (styled.type === 'text') {
            nextSlide = { ...styled, elements: slide.elements }
          }
        }
        if (JSON.stringify(nextSlide) !== JSON.stringify(slide)) {
          updatedCount += 1
        }
        nextSlides.push(nextSlide)
      }

      return { slides: nextSlides }
    })

    return updatedCount
  },

  regenerateSongSlides: ({ song, generatedSlides, sectionId }) => {
    const currentSlides = get().slides
    const isTarget = (s: Slide): boolean =>
      s.type === 'text' &&
      s.source?.songId === song.id &&
      (sectionId ? !isSongTitleSlide(s) && s.source.sectionId === sectionId : true)

    const replacement = sectionId
      ? generatedSlides.filter((g) => !isSongTitleSlide(g) && g.source?.sectionId === sectionId)
      : generatedSlides

    const firstIdx = currentSlides.findIndex(isTarget)
    if (firstIdx === -1) return 0

    const nextSlides: Slide[] = []
    let inserted = false
    for (const s of currentSlides) {
      if (isTarget(s)) {
        if (!inserted) {
          nextSlides.push(...replacement)
          inserted = true
        }
      } else {
        nextSlides.push(s)
      }
    }

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: nextSlides,
      selectedSlideId: replacement[0]?.id ?? state.selectedSlideId,
      selectedElementIds: [],
      editingElementId: null
    }))
    return replacement.length
  },

  splitSlideIntoMultiple: (slideId: string, chunks: string[]) => {
    if (chunks.length <= 1) return 0
    const { slides } = get()
    const idx = slides.findIndex((s) => s.id === slideId)
    if (idx === -1) return 0
    const orig = slides[idx]
    if (orig.type !== 'text' && orig.type !== 'bible') return 0

    const newSlides: Slide[] = chunks.map((chunk, partIdx) => ({
      ...structuredClone(orig),
      id: partIdx === 0 ? orig.id : crypto.randomUUID(),
      text: chunk,
      ...(orig.type === 'text' && orig.source
        ? {
            source: {
              ...orig.source,
              partIndex: partIdx,
              totalParts: chunks.length
            }
          }
        : {}),
      ...(partIdx > 0 && orig.elements ? { elements: undefined } : {})
    }))

    const nextSlides = [...slides]
    nextSlides.splice(idx, 1, ...newSlides)
    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: nextSlides,
      selectedSlideId: newSlides[0].id
    }))
    return newSlides.length
  },

  applyStyleToSlides: ({ scope, style, songId, overwriteOverrides = false }) => {
    const currentSlides = get().slides
    let affected = 0

    const nextSlides = currentSlides.map((slide) => {
      if (slide.type === 'blank' && slide.pptxSource) {
        return slide
      }
      if (scope === 'song') {
        if (slide.type !== 'text' || slide.source?.songId !== songId) {
          return slide
        }
      } else if (slide.type === 'blank') {
        return slide
      }

      if (
        (slide.type === 'text' || slide.type === 'bible') &&
        slide.hasCustomStyleOverride &&
        !overwriteOverrides
      ) {
        return slide
      }

      affected += 1
      return applyStyleToSlide(slide, style, false)
    })

    if (affected === 0 && scope === 'song') {
      return 0
    }

    set((state) => ({
      slides: nextSlides,
      presentationStyle: scope === 'presentation' ? style : state.presentationStyle,
      styleUndoStack: [...state.styleUndoStack.slice(-9), currentSlides]
    }))

    return affected
  },

  undoBulkStyle: () => {
    const stack = get().styleUndoStack
    if (stack.length === 0) return false
    const previous = stack[stack.length - 1]
    set({
      slides: previous,
      styleUndoStack: stack.slice(0, -1)
    })
    return true
  },

  resetSlideStyle: (slideId: string, style: SlideStyle) => {
    set((state) => ({
      slides: state.slides.map((slide) =>
        slide.id === slideId ? applyStyleToSlide(slide, style, false) : slide
      )
    }))
  },

  updateTextSlide: (id: string, patch: TextSlidePatch) => {
    const isStyleEdit =
      patch.fontFamily !== undefined ||
      patch.fontSize !== undefined ||
      patch.fontWeight !== undefined ||
      patch.textColor !== undefined ||
      patch.horizontalAlign !== undefined ||
      patch.verticalAlign !== undefined ||
      patch.lineHeight !== undefined ||
      patch.textShadow !== undefined ||
      patch.marginX !== undefined ||
      patch.marginY !== undefined ||
      patch.maxWidthPercent !== undefined

    set((state) => ({
      slides: state.slides.map((slide) =>
        slide.id === id && slide.type === 'text'
          ? {
              ...slide,
              ...patch,
              hasCustomStyleOverride: isStyleEdit ? true : slide.hasCustomStyleOverride
            }
          : slide
      )
    }))
  },

  updateBibleSlide: (id: string, patch: BibleSlidePatch) => {
    set((state) => ({
      slides: state.slides.map((slide) =>
        slide.id === id && slide.type === 'bible'
          ? { ...slide, ...patch, hasCustomStyleOverride: true }
          : slide
      )
    }))
  },

  updateSlideBackground: (id: string, patch: BackgroundPatch) => {
    set((state) => ({
      slides: state.slides.map((slide) => {
        if (slide.id !== id) return slide
        return {
          ...slide,
          ...(slide.type === 'text' || slide.type === 'bible'
            ? { hasCustomStyleOverride: true }
            : {}),
          background: {
            ...slide.background,
            ...patch,
            overlay: patch.overlay
              ? { ...slide.background.overlay, ...patch.overlay }
              : slide.background.overlay
          }
        }
      })
    }))
  },

  updateSlideTransition: (id: string, patch: Partial<SlideTransition>) => {
    set((state) => ({
      slides: state.slides.map((slide) => {
        if (slide.id !== id) return slide
        const current = slide.transition ?? DEFAULT_SLIDE_TRANSITION
        return {
          ...slide,
          transition: { ...current, ...patch }
        }
      })
    }))
  },

  updateSlideLabel: (id: string, label: string | undefined) => {
    const trimmed = label?.trim()
    set((state) => ({
      slides: state.slides.map((slide) => {
        if (slide.id !== id) return slide
        if (!trimmed) {
          const next = { ...slide }
          delete next.label
          return next
        }
        return {
          ...slide,
          label: trimmed
        }
      })
    }))
  },

  duplicateSlide: (id: string) => {
    const duplicated = get().duplicateSlides([id])
    return duplicated[0] ?? null
  },

  duplicateSlides: (ids: string[]) => {
    const { slides } = get()
    if (ids.length === 0) return []
    const idSet = new Set(ids)
    const selectedEntries = slides
      .map((slide, index) => ({ slide, index }))
      .filter(({ slide }) => idSet.has(slide.id))
    if (selectedEntries.length === 0) return []

    const copies = selectedEntries.map(({ slide }) => cloneSlideWithNewIds(slide))
    const insertAfterIndex = selectedEntries[selectedEntries.length - 1].index
    const nextSlides = [...slides]
    nextSlides.splice(insertAfterIndex + 1, 0, ...copies)
    const copyIds = copies.map((c) => c.id)

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: nextSlides,
      selectedSlideId: copyIds[0],
      selectedSlideIds: copyIds,
      selectionAnchorSlideId: copyIds[0],
      selectedElementIds: [],
      editingElementId: null
    }))

    return copies
  },

  deleteSlide: (id: string) => {
    return get().deleteSlides([id])
  },

  deleteSlides: (ids: string[]) => {
    const { slides, selectedSlideId, selectedSlideIds, liveSlideId, presentationStatus } = get()
    if (ids.length === 0) {
      return { liveSlideChanged: false, nextLiveSlide: null }
    }
    const idSet = new Set(ids)
    const firstDeletedIndex = slides.findIndex((slide) => idSet.has(slide.id))
    if (firstDeletedIndex === -1) {
      return { liveSlideChanged: false, nextLiveSlide: null }
    }

    const nextSlides = slides.filter((slide) => !idSet.has(slide.id))
    const nextValidIds = new Set(nextSlides.map((slide) => slide.id))
    const nextSelectedId =
      selectedSlideId && nextValidIds.has(selectedSlideId)
        ? selectedSlideId
        : getNearestSlideId(nextSlides, firstDeletedIndex)
    const remainingSelected = selectedSlideIds.filter((id) => nextValidIds.has(id))
    const nextSelectedIds =
      remainingSelected.length > 0
        ? remainingSelected
        : nextSelectedId !== null
          ? [nextSelectedId]
          : []

    let nextLiveId = liveSlideId
    let liveSlideChanged = false

    if (presentationStatus === 'live' && liveSlideId && idSet.has(liveSlideId)) {
      nextLiveId = getNearestSlideId(nextSlides, firstDeletedIndex)
      liveSlideChanged = true
    } else if (liveSlideId && idSet.has(liveSlideId)) {
      nextLiveId = null
    }

    const previousSnapshot = cloneSlidesForHistory(slides)
    set((state) => ({
      historyPast: [...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)), previousSnapshot],
      historyFuture: [],
      slides: nextSlides,
      selectedSlideId: nextSelectedId,
      selectedSlideIds: nextSelectedIds,
      selectionAnchorSlideId: nextSelectedId,
      selectedElementIds: [],
      editingElementId: null,
      liveSlideId: nextLiveId
    }))

    const nextLiveSlide =
      liveSlideChanged && nextLiveId !== null
        ? (nextSlides.find((slide) => slide.id === nextLiveId) ?? null)
        : null

    return { liveSlideChanged, nextLiveSlide }
  },

  reorderSlides: (fromIndex: number, toIndex: number) => {
    const { slides } = get()
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= slides.length ||
      toIndex >= slides.length
    ) {
      return
    }

    const nextSlides = [...slides]
    const [moved] = nextSlides.splice(fromIndex, 1)
    nextSlides.splice(toIndex, 0, moved)

    set({ slides: nextSlides })
  },

  reorderSlidesGroup: (ids: string[], targetIndex: number) => {
    const { slides } = get()
    if (ids.length === 0 || slides.length < 2) return
    const idSet = new Set(ids)
    const movingSlides = slides.filter((s) => idSet.has(s.id))
    if (movingSlides.length === 0) return
    const remaining = slides.filter((s) => !idSet.has(s.id))

    // Adjust target index by how many moving slides originally appeared before it
    const clampedRaw = Math.max(0, Math.min(slides.length, targetIndex))
    let beforeCount = 0
    for (let i = 0; i < clampedRaw; i++) {
      if (idSet.has(slides[i].id)) beforeCount += 1
    }
    const insertAt = Math.max(0, Math.min(remaining.length, clampedRaw - beforeCount))
    const nextSlides = [
      ...remaining.slice(0, insertAt),
      ...movingSlides,
      ...remaining.slice(insertAt)
    ]

    const changed = nextSlides.some((s, i) => s.id !== slides[i].id)
    if (!changed) return

    const previousSnapshot = cloneSlidesForHistory(slides)
    set((state) => ({
      historyPast: [...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)), previousSnapshot],
      historyFuture: [],
      slides: nextSlides
    }))
  },

  selectSlide: (id: string) => {
    set({
      selectedSlideId: id,
      selectedSlideIds: [id],
      selectionAnchorSlideId: id,
      selectedElementIds: [],
      editingElementId: null
    })
  },

  selectSlideWithMode: (id: string, mode: 'single' | 'toggle' | 'range') => {
    const { slides, selectedSlideIds, selectedSlideId, selectionAnchorSlideId } = get()
    const clickedIndex = slides.findIndex((s) => s.id === id)
    if (clickedIndex === -1) return

    if (mode === 'single') {
      set({
        selectedSlideId: id,
        selectedSlideIds: [id],
        selectionAnchorSlideId: id,
        selectedElementIds: [],
        editingElementId: null
      })
      return
    }

    if (mode === 'toggle') {
      const current = new Set(
        selectedSlideIds.length > 0 ? selectedSlideIds : selectedSlideId ? [selectedSlideId] : []
      )
      if (current.has(id)) {
        // Keep at least one slide selected in Preview if user tries to unselect the last one
        if (current.size > 1) {
          current.delete(id)
        }
      } else {
        current.add(id)
      }
      const nextIds = slides.filter((s) => current.has(s.id)).map((s) => s.id)
      const nextPrimary = current.has(id)
        ? id
        : (nextIds[nextIds.length - 1] ?? selectedSlideId ?? id)
      set({
        selectedSlideId: nextPrimary,
        selectedSlideIds: nextIds,
        selectionAnchorSlideId: id,
        selectedElementIds: [],
        editingElementId: null
      })
      return
    }

    // range selection (Shift + Click)
    const anchorId = selectionAnchorSlideId ?? selectedSlideId ?? id
    const anchorIndex = slides.findIndex((s) => s.id === anchorId)
    if (anchorIndex === -1) {
      set({
        selectedSlideId: id,
        selectedSlideIds: [id],
        selectionAnchorSlideId: id,
        selectedElementIds: [],
        editingElementId: null
      })
      return
    }
    const start = Math.min(anchorIndex, clickedIndex)
    const end = Math.max(anchorIndex, clickedIndex)
    const rangeIds = slides.slice(start, end + 1).map((s) => s.id)
    set({
      selectedSlideId: id,
      selectedSlideIds: rangeIds,
      selectionAnchorSlideId: anchorId,
      selectedElementIds: [],
      editingElementId: null
    })
  },

  selectAllSlides: () => {
    const { slides, selectedSlideId } = get()
    if (slides.length === 0) return
    const allIds = slides.map((s) => s.id)
    set({
      selectedSlideIds: allIds,
      selectedSlideId:
        selectedSlideId && allIds.includes(selectedSlideId) ? selectedSlideId : allIds[0],
      selectionAnchorSlideId: allIds[0],
      selectedElementIds: [],
      editingElementId: null
    })
  },

  clearSlideSelection: () => {
    const { selectedSlideId, slides } = get()
    const fallbackId = selectedSlideId ?? slides[0]?.id ?? null
    set({
      selectedSlideIds: fallbackId ? [fallbackId] : [],
      selectionAnchorSlideId: fallbackId
    })
  },

  setLiveSlide: (id: string | null) => {
    if (id === null) {
      set({ liveSlideId: null })
      return null
    }

    const target = get().slides.find((slide) => slide.id === id) ?? null
    if (!target) return null

    set({ liveSlideId: target.id })
    return target
  },

  setPresentationStatus: (status: PresentationStatus, liveSlideId?: string | null) => {
    set((state) => ({
      presentationStatus: status,
      liveSlideId:
        status === 'offline' ? null : liveSlideId !== undefined ? liveSlideId : state.liveSlideId
    }))
  },

  nextSlide: () => {
    const { slides, presentationStatus, liveSlideId, selectedSlideId } = get()
    if (slides.length === 0) return null

    if (presentationStatus === 'live') {
      const currentIndex = slides.findIndex((slide) => slide.id === liveSlideId)
      if (currentIndex === -1 || currentIndex >= slides.length - 1) {
        return null
      }
      const next = slides[currentIndex + 1]
      set({ liveSlideId: next.id })
      return next
    }

    const currentIndex = slides.findIndex((slide) => slide.id === selectedSlideId)
    if (currentIndex === -1) {
      set({ selectedSlideId: slides[0].id })
      return null
    }
    if (currentIndex < slides.length - 1) {
      set({ selectedSlideId: slides[currentIndex + 1].id })
    }
    return null
  },

  previousSlide: () => {
    const { slides, presentationStatus, liveSlideId, selectedSlideId } = get()
    if (slides.length === 0) return null

    if (presentationStatus === 'live') {
      const currentIndex = slides.findIndex((slide) => slide.id === liveSlideId)
      if (currentIndex <= 0) {
        return null
      }
      const prev = slides[currentIndex - 1]
      set({ liveSlideId: prev.id })
      return prev
    }

    const currentIndex = slides.findIndex((slide) => slide.id === selectedSlideId)
    if (currentIndex === -1) {
      set({ selectedSlideId: slides[0].id })
      return null
    }
    if (currentIndex > 0) {
      set({ selectedSlideId: slides[currentIndex - 1].id })
    }
    return null
  },

  setSnapEnabled: (enabled: boolean) => set({ snapEnabled: enabled }),

  setCanvasZoom: (zoom: CanvasZoomMode) => set({ canvasZoom: zoom }),

  selectElements: (ids: string[], mode: 'replace' | 'toggle' | 'add' = 'replace') => {
    set((state) => {
      if (mode === 'replace') {
        return { selectedElementIds: Array.from(new Set(ids)), editingElementId: null }
      }
      if (mode === 'add') {
        return {
          selectedElementIds: Array.from(new Set([...state.selectedElementIds, ...ids])),
          editingElementId: null
        }
      }
      const next = new Set(state.selectedElementIds)
      for (const id of ids) {
        if (next.has(id)) next.delete(id)
        else next.add(id)
      }
      return { selectedElementIds: Array.from(next), editingElementId: null }
    })
  },

  clearElementSelection: () => set({ selectedElementIds: [], editingElementId: null }),

  setEditingElementId: (id: string | null) => set({ editingElementId: id }),

  pushHistoryCheckpoint: (snapshot?: Slide[]) => {
    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(snapshot ?? state.slides)
      ],
      historyFuture: []
    }))
  },

  undo: () => {
    const { historyPast, slides } = get()
    if (historyPast.length === 0) return false
    const previous = historyPast[historyPast.length - 1]
    set((state) => {
      const reconciled = reconcileSelectedSlideIds(
        previous,
        state.selectedSlideIds,
        state.selectedSlideId
      )
      return {
        slides: previous,
        historyPast: historyPast.slice(0, -1),
        historyFuture: [cloneSlidesForHistory(slides), ...state.historyFuture].slice(
          0,
          MAX_ELEMENT_HISTORY
        ),
        selectedSlideId: reconciled.selectedSlideId,
        selectedSlideIds: reconciled.selectedSlideIds,
        selectionAnchorSlideId: reconciled.selectedSlideId,
        selectedElementIds: [],
        editingElementId: null
      }
    })
    return true
  },

  redo: () => {
    const { historyFuture, slides } = get()
    if (historyFuture.length === 0) return false
    const next = historyFuture[0]
    set((state) => {
      const reconciled = reconcileSelectedSlideIds(
        next,
        state.selectedSlideIds,
        state.selectedSlideId
      )
      return {
        slides: next,
        historyPast: [
          ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
          cloneSlidesForHistory(slides)
        ],
        historyFuture: historyFuture.slice(1),
        selectedSlideId: reconciled.selectedSlideId,
        selectedSlideIds: reconciled.selectedSlideIds,
        selectionAnchorSlideId: reconciled.selectedSlideId,
        selectedElementIds: [],
        editingElementId: null
      }
    })
    return true
  },

  addTextElement: (slideId: string, inheritedStyle?: SlideStyle) => {
    const slide = get().slides.find((s) => s.id === slideId)
    if (!slide) return null
    const baseStyle = inheritedStyle ?? get().presentationStyle
    const count = (slide.elements ?? []).filter((e) => e.type === 'text').length + 1
    const element: TextSlideElement = {
      id: crypto.randomUUID(),
      type: 'text',
      name: `Text ${count}`,
      x: 360,
      y: 380,
      width: 1200,
      height: 320,
      rotation: 0,
      zIndex: getNextZIndex(slide.elements),
      locked: false,
      visible: true,
      opacity: 100,
      text: 'Double-click to edit text',
      fontFamily: baseStyle?.fontFamily ?? 'Arial',
      fontSize: baseStyle?.fontSize ?? 72,
      fontWeight: baseStyle?.fontWeight ?? 'normal',
      textColor: baseStyle?.textColor ?? '#ffffff',
      horizontalAlign: baseStyle?.horizontalAlign ?? 'center',
      verticalAlign: baseStyle?.verticalAlign ?? 'center',
      lineHeight: baseStyle?.lineHeight ?? 1.25,
      textShadow: baseStyle?.textShadow ?? true,
      hasCustomStyleOverride: false
    }
    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, element])
      ),
      selectedElementIds: [element.id],
      editingElementId: element.id
    }))
    return element
  },

  addImageElement: (slideId: string, asset: MediaAsset) => {
    const slide = get().slides.find((s) => s.id === slideId)
    if (!slide || asset.kind !== 'image') return null
    const naturalW = asset.width && asset.width > 0 ? asset.width : 800
    const naturalH = asset.height && asset.height > 0 ? asset.height : 600
    const ratio = naturalW / naturalH
    const maxW = 640
    const maxH = 720
    let width = Math.min(maxW, Math.max(200, naturalW))
    let height = Math.round(width / ratio)
    if (height > maxH) {
      height = maxH
      width = Math.max(MIN_ELEMENT_SIZE, Math.round(height * ratio))
    }
    height = Math.max(MIN_ELEMENT_SIZE, height)
    const element: ImageSlideElement = {
      id: crypto.randomUUID(),
      type: 'image',
      name: asset.displayName || 'Image',
      x: Math.round((1920 - width) / 2),
      y: Math.round((1080 - height) / 2),
      width,
      height,
      rotation: 0,
      zIndex: getNextZIndex(slide.elements),
      locked: false,
      visible: true,
      opacity: 100,
      imageAssetId: asset.id,
      fit: 'contain',
      lockAspectRatio: true,
      aspectRatio: ratio
    }
    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, element])
      ),
      selectedElementIds: [element.id],
      editingElementId: null
    }))
    return element
  },

  addImageElementsBatch: (slideId: string, assets: MediaAsset[]) => {
    const slide = get().slides.find((s) => s.id === slideId)
    const images = assets.filter((a) => a.kind === 'image')
    if (!slide || images.length === 0) return
    const previousSnapshot = cloneSlidesForHistory(get().slides)
    const baseZ = getNextZIndex(slide.elements)
    const newElements: ImageSlideElement[] = images.map((asset, idx) => {
      const naturalW = asset.width && asset.width > 0 ? asset.width : 800
      const naturalH = asset.height && asset.height > 0 ? asset.height : 600
      const ratio = naturalW / naturalH
      const maxW = 640
      const maxH = 720
      let width = Math.min(maxW, Math.max(200, naturalW))
      let height = Math.round(width / ratio)
      if (height > maxH) {
        height = maxH
        width = Math.max(MIN_ELEMENT_SIZE, Math.round(height * ratio))
      }
      height = Math.max(MIN_ELEMENT_SIZE, height)
      const offset = (idx % 6) * 28 - Math.min(images.length - 1, 5) * 14
      return {
        id: crypto.randomUUID(),
        type: 'image',
        name: asset.displayName || 'Image',
        x: Math.max(0, Math.min(1920 - width, Math.round((1920 - width) / 2 + offset))),
        y: Math.max(0, Math.min(1080 - height, Math.round((1080 - height) / 2 + offset))),
        width,
        height,
        rotation: 0,
        zIndex: baseZ + idx,
        locked: false,
        visible: true,
        opacity: 100,
        imageAssetId: asset.id,
        fit: 'contain',
        lockAspectRatio: true,
        aspectRatio: ratio
      }
    })
    set((state) => ({
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, ...newElements])
      ),
      selectedElementIds: newElements.map((el) => el.id),
      historyPast: [...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)), previousSnapshot],
      historyFuture: []
    }))
  },

  addShapeElement: (slideId: string, shapeType: ShapeType) => {
    const slide = get().slides.find((s) => s.id === slideId)
    if (!slide) return null
    const labelMap: Record<ShapeType, string> = {
      rectangle: 'Rectangle',
      'rounded-rectangle': 'Rounded Rectangle',
      ellipse: 'Circle / Ellipse',
      line: 'Line'
    }
    const width = shapeType === 'line' ? 600 : 420
    const height = shapeType === 'line' ? 24 : shapeType === 'ellipse' ? 320 : 280
    const element: ShapeSlideElement = {
      id: crypto.randomUUID(),
      type: 'shape',
      name: labelMap[shapeType],
      shapeType,
      x: Math.round((1920 - width) / 2),
      y: Math.round((1080 - height) / 2),
      width,
      height,
      rotation: 0,
      zIndex: getNextZIndex(slide.elements),
      locked: false,
      visible: true,
      opacity: 100,
      fillColor: shapeType === 'line' ? '#38bdf8' : '#0ea5e9',
      borderColor: '#ffffff',
      borderWidth: shapeType === 'line' ? 0 : 4,
      borderRadius: shapeType === 'rounded-rectangle' ? 28 : 0
    }
    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, element])
      ),
      selectedElementIds: [element.id],
      editingElementId: null
    }))
    return element
  },

  addTimerElement: (slideId: string, inheritedStyle?: SlideStyle) => {
    const slide = get().slides.find((s) => s.id === slideId)
    if (!slide) return null
    const style = inheritedStyle ?? get().presentationStyle
    const element: TimerSlideElement = {
      id: crypto.randomUUID(),
      type: 'timer',
      name: 'Countdown Timer',
      x: 560,
      y: 380,
      width: 800,
      height: 260,
      rotation: 0,
      zIndex: getNextZIndex(slide.elements),
      locked: false,
      visible: true,
      opacity: 100,
      durationSeconds: DEFAULT_COUNTDOWN_TIMER.durationSeconds,
      showHours: DEFAULT_COUNTDOWN_TIMER.showHours,
      autoStartOnLive: DEFAULT_COUNTDOWN_TIMER.autoStartOnLive,
      fontFamily: style?.fontFamily ?? 'Arial',
      fontSize: 140,
      fontWeight: 'bold',
      textColor: style?.textColor ?? '#FFFFFF',
      horizontalAlign: 'center',
      verticalAlign: 'center',
      textShadow: style?.textShadow ?? true
    }
    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, element])
      ),
      selectedElementIds: [element.id],
      editingElementId: null
    }))
    return element
  },

  updateElement: (slideId, elementId, patch, recordHistory = false) => {
    set((state) => ({
      ...(recordHistory
        ? {
            historyPast: [
              ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
              cloneSlidesForHistory(state.slides)
            ],
            historyFuture: []
          }
        : {}),
      slides: updateSlideElements(state.slides, slideId, (els) =>
        els.map((el) => {
          if (el.id !== elementId) return el
          // Locked elements only allow explicit unlock or rename/visibility changes
          const isUnlockOnly = patch.locked === false
          if (
            el.locked &&
            !isUnlockOnly &&
            patch.visible === undefined &&
            patch.name === undefined
          ) {
            return el
          }
          return { ...el, ...patch } as SlideElement
        })
      )
    }))
  },

  updateElementsBatch: (slideId, updates, recordHistory = false) => {
    set((state) => ({
      ...(recordHistory
        ? {
            historyPast: [
              ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
              cloneSlidesForHistory(state.slides)
            ],
            historyFuture: []
          }
        : {}),
      slides: updateSlideElements(state.slides, slideId, (els) =>
        els.map((el) => {
          const patch = updates[el.id]
          if (!patch) return el
          if (el.locked && patch.locked !== false) return el
          return { ...el, ...patch } as SlideElement
        })
      )
    }))
  },

  deleteSelectedElements: (slideId: string) => {
    const { selectedElementIds, slides } = get()
    if (selectedElementIds.length === 0) return
    const selectedSet = new Set(selectedElementIds)
    const slide = slides.find((s) => s.id === slideId)
    if (!slide?.elements?.length) return

    const remaining = slide.elements.filter((el) => !selectedSet.has(el.id) || el.locked)
    if (remaining.length === slide.elements.length) return

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, () => normalizeElementZIndices(remaining)),
      selectedElementIds: remaining.filter((e) => selectedSet.has(e.id)).map((e) => e.id),
      editingElementId: null
    }))
  },

  duplicateSelectedElements: (slideId: string) => {
    const { selectedElementIds, slides } = get()
    const slide = slides.find((s) => s.id === slideId)
    if (!slide?.elements?.length || selectedElementIds.length === 0) return

    const selectedSet = new Set(selectedElementIds)
    const originals = slide.elements.filter((el) => selectedSet.has(el.id))
    if (originals.length === 0) return

    let nextZ = getNextZIndex(slide.elements)
    const copies = originals.map((el) => {
      const cloned = structuredClone(el)
      cloned.id = crypto.randomUUID()
      cloned.name = `${el.name} (Copy)`
      cloned.x = Math.min(1920 - Math.min(cloned.width, 1920), Math.max(0, cloned.x + 28))
      cloned.y = Math.min(1080 - Math.min(cloned.height, 1080), Math.max(0, cloned.y + 28))
      cloned.zIndex = nextZ++
      cloned.locked = false
      return cloned
    })

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, ...copies])
      ),
      selectedElementIds: copies.map((c) => c.id),
      editingElementId: null
    }))
  },

  reorderElementLayer: (slideId, elementId, action) => {
    const slide = get().slides.find((s) => s.id === slideId)
    if (!slide?.elements?.length) return
    const sorted = normalizeElementZIndices(slide.elements)
    const idx = sorted.findIndex((el) => el.id === elementId)
    if (idx === -1) return

    let targetIdx = idx
    if (action === 'front') targetIdx = sorted.length - 1
    else if (action === 'back') targetIdx = 0
    else if (action === 'forward') targetIdx = Math.min(sorted.length - 1, idx + 1)
    else if (action === 'backward') targetIdx = Math.max(0, idx - 1)
    else targetIdx = Math.min(sorted.length - 1, Math.max(0, action.toIndex))

    if (targetIdx === idx) return
    const [moved] = sorted.splice(idx, 1)
    sorted.splice(targetIdx, 0, moved)
    const normalized = sorted.map((el, i) => ({ ...el, zIndex: i + 1 }))

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, () => normalized)
    }))
  },

  copySelectedElements: (slideId: string) => {
    const { selectedElementIds, slides } = get()
    const slide = slides.find((s) => s.id === slideId)
    if (!slide?.elements?.length || selectedElementIds.length === 0) return
    const selectedSet = new Set(selectedElementIds)
    const picked = slide.elements.filter((el) => selectedSet.has(el.id))
    if (picked.length > 0) {
      set({ clipboardElements: structuredClone(picked) })
    }
  },

  cutSelectedElements: (slideId: string) => {
    get().copySelectedElements(slideId)
    get().deleteSelectedElements(slideId)
  },

  pasteElements: (slideId: string) => {
    const { clipboardElements, slides } = get()
    if (clipboardElements.length === 0) return
    const slide = slides.find((s) => s.id === slideId)
    if (!slide) return

    let nextZ = getNextZIndex(slide.elements)
    const pasted = clipboardElements.map((el) => {
      const cloned = structuredClone(el)
      cloned.id = crypto.randomUUID()
      cloned.x = Math.min(1920 - Math.min(cloned.width, 1920), Math.max(0, cloned.x + 24))
      cloned.y = Math.min(1080 - Math.min(cloned.height, 1080), Math.max(0, cloned.y + 24))
      cloned.zIndex = nextZ++
      return cloned
    })

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        normalizeElementZIndices([...els, ...pasted])
      ),
      selectedElementIds: pasted.map((p) => p.id),
      editingElementId: null
    }))
  },

  nudgeSelectedElements: (slideId: string, dx: number, dy: number) => {
    const { selectedElementIds, slides } = get()
    const slide = slides.find((s) => s.id === slideId)
    if (!slide?.elements?.length || selectedElementIds.length === 0) return
    const selectedSet = new Set(selectedElementIds)
    const eligible = slide.elements.some((el) => selectedSet.has(el.id) && !el.locked)
    if (!eligible) return

    set((state) => ({
      historyPast: [
        ...state.historyPast.slice(-(MAX_ELEMENT_HISTORY - 1)),
        cloneSlidesForHistory(state.slides)
      ],
      historyFuture: [],
      slides: updateSlideElements(state.slides, slideId, (els) =>
        els.map((el) =>
          selectedSet.has(el.id) && !el.locked
            ? { ...el, x: Math.round(el.x + dx), y: Math.round(el.y + dy) }
            : el
        )
      )
    }))
  },

  resetElementPosition: (slideId: string, elementId: string) => {
    const slide = get().slides.find((s) => s.id === slideId)
    const el = slide?.elements?.find((e) => e.id === elementId)
    if (!el || el.locked) return
    get().updateElement(
      slideId,
      elementId,
      {
        x: Math.round((1920 - el.width) / 2),
        y: Math.round((1080 - el.height) / 2),
        rotation: 0
      },
      true
    )
  }
}))
