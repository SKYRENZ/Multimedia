import { create } from 'zustand'
import type {
  PresentationLibraryActionResult,
  PresentationSaveStatus,
  PresentationStorageStatus,
  SavedPresentationMeta,
  SavedPresentationRecord,
  Slide,
  SlideStyle,
  UpdatePresentationMetaPatch
} from '@shared/types'
import { DEFAULT_PRESENTATION_CATEGORIES } from '@shared/types'
import { generateSlideThumbnailDataUrl } from '../utils/slideThumbnail'

interface PresentationLibraryStoreState {
  status: PresentationStorageStatus
  presentations: SavedPresentationMeta[]
  categories: string[]
  error: string | null
  backupAvailable: boolean
  activePresentationId: string | null
  activePresentationMeta: SavedPresentationMeta | null
  isDirty: boolean
  saveStatus: PresentationSaveStatus
  lastSavedAt: number | null
  saveError: string | null

  loadLibrary: () => Promise<void>
  markDirty: () => void
  setActivePresentation: (meta: SavedPresentationMeta | null) => void
  saveNewPresentation: (params: {
    name: string
    description?: string
    category: string
    tags?: string[]
    slides: Slide[]
    presentationStyle?: SlideStyle
  }) => Promise<PresentationLibraryActionResult>
  saveCurrentPresentation: (
    slides: Slide[],
    presentationStyle?: SlideStyle,
    skipThumbnail?: boolean
  ) => Promise<PresentationLibraryActionResult>
  saveAsPresentation: (params: {
    name: string
    description?: string
    category: string
    tags?: string[]
    slides: Slide[]
    presentationStyle?: SlideStyle
  }) => Promise<PresentationLibraryActionResult>
  loadSavedPresentationRecord: (
    presentationId: string
  ) => Promise<{ ok: boolean; record?: SavedPresentationRecord; error?: string }>
  duplicatePresentation: (presentationId: string) => Promise<PresentationLibraryActionResult>
  updatePresentationMeta: (
    presentationId: string,
    patch: UpdatePresentationMetaPatch
  ) => Promise<PresentationLibraryActionResult>
  deletePresentation: (presentationId: string) => Promise<PresentationLibraryActionResult>
  createCategory: (name: string) => Promise<PresentationLibraryActionResult>
  scheduleAutosave: (slides: Slide[], presentationStyle?: SlideStyle) => void
  flushPendingSave: (slides: Slide[], presentationStyle?: SlideStyle) => Promise<void>
}

let autosaveTimer: ReturnType<typeof setTimeout> | null = null

export const usePresentationLibraryStore = create<PresentationLibraryStoreState>((set, get) => ({
  status: 'loading',
  presentations: [],
  categories: [...DEFAULT_PRESENTATION_CATEGORIES],
  error: null,
  backupAvailable: false,
  activePresentationId: null,
  activePresentationMeta: null,
  isDirty: false,
  saveStatus: 'idle',
  lastSavedAt: null,
  saveError: null,

  loadLibrary: async () => {
    try {
      const snapshot = await window.api.getPresentationLibrarySnapshot()
      set((state) => ({
        status: snapshot.status,
        presentations: snapshot.presentations,
        categories: snapshot.categories,
        error: snapshot.error,
        backupAvailable: snapshot.backupAvailable,
        activePresentationMeta: state.activePresentationId
          ? (snapshot.presentations.find((p) => p.id === state.activePresentationId) ??
            state.activePresentationMeta)
          : null
      }))
    } catch (error) {
      set({
        status: 'load-failed',
        error: error instanceof Error ? error.message : 'Failed to load presentation library.'
      })
    }
  },

  markDirty: () => {
    set((state) => ({
      isDirty: true,
      saveStatus: state.activePresentationId ? 'unsaved' : state.saveStatus,
      saveError: null
    }))
  },

  setActivePresentation: (meta) => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer)
      autosaveTimer = null
    }
    set({
      activePresentationId: meta?.id ?? null,
      activePresentationMeta: meta,
      isDirty: false,
      saveStatus: meta ? 'saved' : 'idle',
      saveError: null
    })
  },

  saveNewPresentation: async ({ name, description, category, tags, slides, presentationStyle }) => {
    set({ saveStatus: 'saving', saveError: null })
    const thumbnailDataUrl = await generateSlideThumbnailDataUrl(slides[0])
    const result = await window.api.savePresentationToLibrary({
      name,
      description,
      category,
      tags,
      slides,
      presentationStyle,
      thumbnailDataUrl
    })

    if (result.ok && result.presentation && result.snapshot) {
      set({
        presentations: result.snapshot.presentations,
        categories: result.snapshot.categories,
        activePresentationId: result.presentation.id,
        activePresentationMeta: result.presentation,
        isDirty: false,
        saveStatus: 'saved',
        lastSavedAt: Date.now(),
        saveError: null
      })
    } else {
      set({
        saveStatus: 'failed',
        saveError: result.error ?? 'Failed to save presentation.'
      })
    }
    return result
  },

  saveCurrentPresentation: async (slides, presentationStyle, skipThumbnail = false) => {
    const active = get().activePresentationMeta
    if (!active) {
      return { ok: false, error: 'No saved presentation is currently active.' }
    }
    if (autosaveTimer) {
      clearTimeout(autosaveTimer)
      autosaveTimer = null
    }
    set({ saveStatus: 'saving', saveError: null })
    const thumbnailDataUrl = skipThumbnail ? null : await generateSlideThumbnailDataUrl(slides[0])
    const result = await window.api.savePresentationToLibrary({
      id: active.id,
      name: active.name,
      description: active.description,
      category: active.category,
      tags: active.tags,
      favorite: active.favorite,
      slides,
      presentationStyle,
      thumbnailDataUrl
    })

    if (result.ok && result.presentation && result.snapshot) {
      set({
        presentations: result.snapshot.presentations,
        categories: result.snapshot.categories,
        activePresentationId: result.presentation.id,
        activePresentationMeta: result.presentation,
        isDirty: false,
        saveStatus: 'saved',
        lastSavedAt: Date.now(),
        saveError: null
      })
    } else {
      set({
        saveStatus: 'failed',
        saveError: result.error ?? 'Failed to save presentation.'
      })
    }
    return result
  },

  saveAsPresentation: async ({ name, description, category, tags, slides, presentationStyle }) => {
    return get().saveNewPresentation({
      name,
      description,
      category,
      tags,
      slides,
      presentationStyle
    })
  },

  loadSavedPresentationRecord: async (presentationId) => {
    return window.api.loadSavedPresentation(presentationId)
  },

  duplicatePresentation: async (presentationId) => {
    const result = await window.api.duplicateSavedPresentation(presentationId)
    if (result.ok && result.snapshot) {
      set({
        presentations: result.snapshot.presentations,
        categories: result.snapshot.categories
      })
    }
    return result
  },

  updatePresentationMeta: async (presentationId, patch) => {
    const result = await window.api.updateSavedPresentationMeta(presentationId, patch)
    if (result.ok && result.snapshot) {
      set((state) => ({
        presentations: result.snapshot!.presentations,
        categories: result.snapshot!.categories,
        activePresentationMeta:
          state.activePresentationId === presentationId && result.presentation
            ? result.presentation
            : state.activePresentationMeta
      }))
    }
    return result
  },

  deletePresentation: async (presentationId) => {
    const result = await window.api.deleteSavedPresentation(presentationId)
    if (result.ok && result.snapshot) {
      set((state) => {
        const isDeletedActive = state.activePresentationId === presentationId
        return {
          presentations: result.snapshot!.presentations,
          categories: result.snapshot!.categories,
          ...(isDeletedActive
            ? {
                activePresentationId: null,
                activePresentationMeta: null,
                isDirty: false,
                saveStatus: 'idle' as const
              }
            : {})
        }
      })
    }
    return result
  },

  createCategory: async (name) => {
    const result = await window.api.createPresentationCategory(name)
    if (result.ok && result.snapshot) {
      set({ categories: result.snapshot.categories })
    }
    return result
  },

  scheduleAutosave: (slides, presentationStyle) => {
    const state = get()
    if (!state.activePresentationId || state.status !== 'ready') return
    if (autosaveTimer) clearTimeout(autosaveTimer)
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null
      if (get().activePresentationId && get().isDirty) {
        void get().saveCurrentPresentation(slides, presentationStyle)
      }
    }, 1500)
  },

  flushPendingSave: async (slides, presentationStyle) => {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer)
      autosaveTimer = null
    }
    const state = get()
    if (state.activePresentationId && state.isDirty && state.status === 'ready') {
      await state.saveCurrentPresentation(slides, presentationStyle, true)
    }
  }
}))
