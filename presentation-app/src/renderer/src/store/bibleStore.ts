import { create } from 'zustand'
import type {
  BibleBookSummary,
  BibleChapterData,
  BibleSearchHit,
  BibleTranslationMeta
} from '@shared/types'
import {
  createDefaultBibleFormatting,
  type BibleSlideFormatting,
  type BibleSplitMode
} from '../utils/bibleSlides'

interface BibleStoreState {
  translations: BibleTranslationMeta[]
  selectedTranslationId: string | null
  books: BibleBookSummary[]
  selectedBookId: string | null
  selectedChapterNumber: number | null
  currentChapter: BibleChapterData | null
  startVerse: number
  endVerse: number
  splitMode: BibleSplitMode
  formatting: BibleSlideFormatting
  searchHits: BibleSearchHit[]
  searchQuery: string
  errorMessage: string | null
  isLoading: boolean
  initialize: () => Promise<void>
  refreshTranslations: () => Promise<void>
  selectTranslation: (translationId: string) => Promise<void>
  selectBook: (bookId: string) => Promise<void>
  selectChapter: (chapterNumber: number) => Promise<void>
  setVerseRange: (startVerse: number, endVerse: number) => void
  selectEntireChapter: () => void
  setSplitMode: (mode: BibleSplitMode) => void
  updateFormatting: (patch: Partial<BibleSlideFormatting>) => void
  lookupReference: (reference: string) => Promise<void>
  searchKeywords: (query: string) => Promise<void>
  openSearchHit: (hit: BibleSearchHit) => Promise<void>
  clearError: () => void
}

export const useBibleStore = create<BibleStoreState>((set, get) => ({
  translations: [],
  selectedTranslationId: null,
  books: [],
  selectedBookId: null,
  selectedChapterNumber: null,
  currentChapter: null,
  startVerse: 1,
  endVerse: 1,
  splitMode: 'multiple',
  formatting: createDefaultBibleFormatting(),
  searchHits: [],
  searchQuery: '',
  errorMessage: null,
  isLoading: false,

  initialize: async () => {
    if (get().translations.length > 0) return
    set({ isLoading: true, errorMessage: null })
    try {
      const translations = await window.api.listBibleTranslations()
      if (translations.length === 0) {
        set({
          translations: [],
          isLoading: false,
          errorMessage: 'No offline Bible translations were found.'
        })
        return
      }
      let savedId: string | null = null
      try {
        savedId = window.localStorage.getItem('selah:bible-translation')
      } catch {
        savedId = null
      }
      const preferred =
        savedId && translations.some((t) => t.id === savedId) ? savedId : translations[0].id
      set({ translations, selectedTranslationId: preferred })
      await get().selectTranslation(preferred)
    } catch {
      set({ isLoading: false, errorMessage: 'Failed to load offline Bible translations.' })
    }
  },

  refreshTranslations: async () => {
    try {
      const translations = await window.api.listBibleTranslations()
      set({ translations })
    } catch {
      // Keep existing translations if refresh fails
    }
  },

  selectTranslation: async (translationId: string) => {
    set({ isLoading: true, errorMessage: null, searchHits: [] })
    const books = await window.api.getBibleBooks(translationId)
    if (books.length === 0) {
      set({
        selectedTranslationId: translationId,
        books: [],
        selectedBookId: null,
        selectedChapterNumber: null,
        currentChapter: null,
        isLoading: false,
        errorMessage: 'No books found in the selected translation.'
      })
      return
    }

    const prevBookId = get().selectedBookId
    const targetBook = books.find((b) => b.id === prevBookId) ?? books[0]
    const prevChapter = get().selectedChapterNumber
    const targetChapter =
      prevChapter !== null && targetBook.chapters.includes(prevChapter)
        ? prevChapter
        : (targetBook.chapters[0] ?? 1)

    const chapterData = await window.api.getBibleChapter(
      translationId,
      targetBook.id,
      targetChapter
    )

    const firstVerse = chapterData?.verses[0]?.number ?? 1
    set({
      selectedTranslationId: translationId,
      books,
      selectedBookId: targetBook.id,
      selectedChapterNumber: targetChapter,
      currentChapter: chapterData,
      startVerse: firstVerse,
      endVerse: firstVerse,
      isLoading: false
    })
  },

  selectBook: async (bookId: string) => {
    const { selectedTranslationId, books } = get()
    if (!selectedTranslationId) return
    const book = books.find((b) => b.id === bookId)
    if (!book) return

    const firstChapter = book.chapters[0] ?? 1
    set({ isLoading: true, errorMessage: null })
    const chapterData = await window.api.getBibleChapter(
      selectedTranslationId,
      book.id,
      firstChapter
    )
    const firstVerse = chapterData?.verses[0]?.number ?? 1
    set({
      selectedBookId: book.id,
      selectedChapterNumber: firstChapter,
      currentChapter: chapterData,
      startVerse: firstVerse,
      endVerse: firstVerse,
      isLoading: false
    })
  },

  selectChapter: async (chapterNumber: number) => {
    const { selectedTranslationId, selectedBookId } = get()
    if (!selectedTranslationId || !selectedBookId) return

    set({ isLoading: true, errorMessage: null })
    const chapterData = await window.api.getBibleChapter(
      selectedTranslationId,
      selectedBookId,
      chapterNumber
    )
    if (!chapterData) {
      set({
        isLoading: false,
        errorMessage: `Chapter ${chapterNumber} is not available in this book.`
      })
      return
    }
    const firstVerse = chapterData.verses[0]?.number ?? 1
    set({
      selectedChapterNumber: chapterNumber,
      currentChapter: chapterData,
      startVerse: firstVerse,
      endVerse: firstVerse,
      isLoading: false
    })
  },

  setVerseRange: (startVerse: number, endVerse: number) => {
    const minV = Math.min(startVerse, endVerse)
    const maxV = Math.max(startVerse, endVerse)
    set({ startVerse: minV, endVerse: maxV })
  },

  selectEntireChapter: () => {
    const chapter = get().currentChapter
    if (!chapter || chapter.verses.length === 0) return
    set({
      startVerse: chapter.verses[0].number,
      endVerse: chapter.verses[chapter.verses.length - 1].number
    })
  },

  setSplitMode: (mode: BibleSplitMode) => set({ splitMode: mode }),

  updateFormatting: (patch: Partial<BibleSlideFormatting>) =>
    set((state) => ({
      formatting: { ...state.formatting, ...patch }
    })),

  lookupReference: async (reference: string) => {
    const translationId = get().selectedTranslationId
    if (!translationId) return

    set({ isLoading: true, errorMessage: null })
    const result = await window.api.lookupBibleReference(translationId, reference)
    if (!result.ok) {
      set({ isLoading: false, errorMessage: result.error })
      return
    }

    set({
      selectedBookId: result.chapter.bookId,
      selectedChapterNumber: result.chapter.chapter,
      currentChapter: result.chapter,
      startVerse: result.startVerse,
      endVerse: result.endVerse,
      searchHits: [],
      isLoading: false
    })
  },

  searchKeywords: async (query: string) => {
    const translationId = get().selectedTranslationId
    if (!translationId) return

    const trimmed = query.trim()
    set({ searchQuery: trimmed, errorMessage: null })
    if (trimmed.length < 2) {
      set({ searchHits: [], errorMessage: 'Enter at least 2 characters to search Bible text.' })
      return
    }

    set({ isLoading: true })
    const hits = await window.api.searchBibleKeywords(translationId, trimmed, 100)
    set({
      searchHits: hits,
      isLoading: false,
      errorMessage: hits.length === 0 ? `No verses found matching "${trimmed}".` : null
    })
  },

  openSearchHit: async (hit: BibleSearchHit) => {
    set({ isLoading: true, errorMessage: null })
    const chapterData = await window.api.getBibleChapter(hit.translationId, hit.bookId, hit.chapter)
    if (!chapterData) {
      set({ isLoading: false, errorMessage: 'Could not open selected Scripture passage.' })
      return
    }
    set({
      selectedBookId: hit.bookId,
      selectedChapterNumber: hit.chapter,
      currentChapter: chapterData,
      startVerse: hit.verse,
      endVerse: hit.verse,
      isLoading: false
    })
  },

  clearError: () => set({ errorMessage: null })
}))
