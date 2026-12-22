import { create } from 'zustand'
import type {
  BackgroundOverlay,
  BibleSlide,
  BlankSlide,
  Slide,
  SlideBackground,
  SlideStyle,
  SlideTransition,
  SlideType,
  Song,
  TextSlide
} from '@shared/types'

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
  liveSlideId: string | null
  presentationStatus: PresentationStatus
  presentationStyle: SlideStyle | null
  styleUndoStack: Slide[][]
  addSlide: (type?: SlideType, inheritedStyle?: SlideStyle) => Slide
  addSlides: (newSlides: Slide[]) => void
  replaceSlides: (newSlides: Slide[], presentationStyle?: SlideStyle | null) => void
  refreshSongSlides: (song: Song, fallbackStyle?: SlideStyle) => number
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
  duplicateSlide: (id: string) => Slide | null
  deleteSlide: (id: string) => DeleteSlideResult
  reorderSlides: (fromIndex: number, toIndex: number) => void
  selectSlide: (id: string) => void
  setLiveSlide: (id: string | null) => Slide | null
  setPresentationStatus: (status: PresentationStatus, liveSlideId?: string | null) => void
  nextSlide: () => Slide | null
  previousSlide: () => Slide | null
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

export const useSlideStore = create<SlideStoreState>((set, get) => ({
  slides: [],
  selectedSlideId: null,
  liveSlideId: null,
  presentationStatus: 'offline',
  presentationStyle: null,
  styleUndoStack: [],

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

  replaceSlides: (newSlides: Slide[], presentationStyle?: SlideStyle | null) => {
    set((state) => ({
      slides: newSlides,
      selectedSlideId: newSlides[0]?.id ?? null,
      presentationStyle:
        presentationStyle === undefined ? state.presentationStyle : presentationStyle
    }))
  },

  refreshSongSlides: (song: Song, fallbackStyle?: SlideStyle) => {
    const sectionMap = new Map(song.sections.map((section) => [section.id, section]))
    const effectiveStyle = song.style ?? get().presentationStyle ?? fallbackStyle
    let updatedCount = 0

    set((state) => ({
      slides: state.slides.map((slide) => {
        if (slide.type !== 'text' || slide.source?.songId !== song.id) {
          return slide
        }
        const section = sectionMap.get(slide.source.sectionId)
        if (!section) {
          return slide
        }
        let nextSlide: TextSlide = { ...slide, text: section.lyrics }
        if (effectiveStyle && !slide.hasCustomStyleOverride) {
          const styled = applyStyleToSlide(nextSlide, effectiveStyle, false)
          if (styled.type === 'text') {
            nextSlide = styled
          }
        }
        if (JSON.stringify(nextSlide) !== JSON.stringify(slide)) {
          updatedCount += 1
        }
        return nextSlide
      })
    }))

    return updatedCount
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

  duplicateSlide: (id: string) => {
    const { slides } = get()
    const index = slides.findIndex((slide) => slide.id === id)
    if (index === -1) return null

    const original = slides[index]
    const copy: Slide = {
      ...original,
      id: crypto.randomUUID(),
      background: {
        ...original.background,
        overlay: { ...original.background.overlay }
      }
    }

    const nextSlides = [...slides]
    nextSlides.splice(index + 1, 0, copy)

    set({
      slides: nextSlides,
      selectedSlideId: copy.id
    })

    return copy
  },

  deleteSlide: (id: string) => {
    const { slides, selectedSlideId, liveSlideId, presentationStatus } = get()
    const deletedIndex = slides.findIndex((slide) => slide.id === id)
    if (deletedIndex === -1) {
      return { liveSlideChanged: false, nextLiveSlide: null }
    }

    const nextSlides = slides.filter((slide) => slide.id !== id)
    const nextSelectedId =
      selectedSlideId === id ? getNearestSlideId(nextSlides, deletedIndex) : selectedSlideId

    let nextLiveId = liveSlideId
    let liveSlideChanged = false

    if (presentationStatus === 'live' && liveSlideId === id) {
      nextLiveId = getNearestSlideId(nextSlides, deletedIndex)
      liveSlideChanged = true
    } else if (liveSlideId === id) {
      nextLiveId = null
    }

    set({
      slides: nextSlides,
      selectedSlideId: nextSelectedId,
      liveSlideId: nextLiveId
    })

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

  selectSlide: (id: string) => {
    set({ selectedSlideId: id })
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
  }
}))
