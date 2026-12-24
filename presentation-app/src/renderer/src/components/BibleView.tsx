import { useEffect, useMemo, useState } from 'react'
import type {
  BibleSlide,
  FontFamily,
  FontWeight,
  HorizontalAlign,
  VerticalAlign
} from '@shared/types'
import { useBibleStore } from '../store/bibleStore'
import { useThemeStore } from '../store/themeStore'
import { generateBibleSlides, type BibleSplitMode } from '../utils/bibleSlides'
import {
  extractBibleLanguages,
  filterTranslationsByLanguage,
  normalizeLanguageKey
} from '../utils/bibleLanguages'
import { SlideRenderer } from './SlideRenderer'
import { ColorControl } from './ColorControl'
import { BibleLibraryModal } from './BibleLibraryModal'

const FONT_FAMILIES: FontFamily[] = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma']

interface HighlightQueryProps {
  text: string
  query: string
}

function HighlightQuery({ text, query }: HighlightQueryProps): React.JSX.Element {
  const trimmed = query.trim()
  if (!trimmed) return <>{text}</>

  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase())
  if (idx === -1) return <>{text}</>

  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-xs bg-sky-500/30 px-0.5 text-sky-200">
        {text.slice(idx, idx + trimmed.length)}
      </mark>
      {text.slice(idx + trimmed.length)}
    </>
  )
}

interface BibleViewProps {
  onAddToPresentation: (slides: BibleSlide[]) => void
  onQuickGoLive: (slide: BibleSlide) => void
  onPopOut?: () => void
  isPopout?: boolean
}

export function BibleView({
  onAddToPresentation,
  onQuickGoLive,
  onPopOut,
  isPopout = false
}: BibleViewProps): React.JSX.Element {
  const translations = useBibleStore((s) => s.translations)
  const selectedTranslationId = useBibleStore((s) => s.selectedTranslationId)
  const books = useBibleStore((s) => s.books)
  const selectedBookId = useBibleStore((s) => s.selectedBookId)
  const selectedChapterNumber = useBibleStore((s) => s.selectedChapterNumber)
  const currentChapter = useBibleStore((s) => s.currentChapter)
  const startVerse = useBibleStore((s) => s.startVerse)
  const endVerse = useBibleStore((s) => s.endVerse)
  const splitMode = useBibleStore((s) => s.splitMode)
  const formatting = useBibleStore((s) => s.formatting)
  const searchHits = useBibleStore((s) => s.searchHits)
  const searchQuery = useBibleStore((s) => s.searchQuery)
  const errorMessage = useBibleStore((s) => s.errorMessage)
  const isLoading = useBibleStore((s) => s.isLoading)

  const initialize = useBibleStore((s) => s.initialize)
  const refreshTranslations = useBibleStore((s) => s.refreshTranslations)
  const selectTranslation = useBibleStore((s) => s.selectTranslation)
  const selectBook = useBibleStore((s) => s.selectBook)
  const selectChapter = useBibleStore((s) => s.selectChapter)
  const setVerseRange = useBibleStore((s) => s.setVerseRange)
  const selectEntireChapter = useBibleStore((s) => s.selectEntireChapter)
  const setSplitMode = useBibleStore((s) => s.setSplitMode)
  const updateFormatting = useBibleStore((s) => s.updateFormatting)
  const templates = useThemeStore((s) => s.templates)
  const [selectedTemplateId, setSelectedTemplateId] = useState('')
  const lookupReference = useBibleStore((s) => s.lookupReference)
  const searchKeywords = useBibleStore((s) => s.searchKeywords)
  const openSearchHit = useBibleStore((s) => s.openSearchHit)
  const clearError = useBibleStore((s) => s.clearError)

  const [bookFilter, setBookFilter] = useState('')
  const [referenceInput, setReferenceInput] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [previewSlideIndex, setPreviewSlideIndex] = useState(0)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [selectedLanguageKey, setSelectedLanguageKey] = useState<string>(() => {
    try {
      return window.localStorage.getItem('selah:bible-language') ?? ''
    } catch {
      return ''
    }
  })

  useEffect(() => {
    void initialize()
  }, [initialize])

  const languages = useMemo(() => extractBibleLanguages(translations), [translations])

  const activeLanguageKey = useMemo(() => {
    if (selectedLanguageKey && languages.some((l) => l.key === selectedLanguageKey)) {
      return selectedLanguageKey
    }
    const activeTrans = translations.find((t) => t.id === selectedTranslationId)
    if (activeTrans) return normalizeLanguageKey(activeTrans.language)
    return languages[0]?.key ?? 'english'
  }, [selectedLanguageKey, languages, translations, selectedTranslationId])

  const languageTranslations = useMemo(
    () => filterTranslationsByLanguage(translations, activeLanguageKey),
    [translations, activeLanguageKey]
  )

  const handleSelectLanguage = (langKey: string): void => {
    setSelectedLanguageKey(langKey)
    try {
      window.localStorage.setItem('selah:bible-language', langKey)
    } catch {
      // Ignore storage quota/access errors
    }
    const matching = filterTranslationsByLanguage(translations, langKey)
    if (matching.length > 0 && !matching.some((t) => t.id === selectedTranslationId)) {
      const preferredOffline = matching.find((t) => t.offlineAvailable !== false) ?? matching[0]
      setPreviewSlideIndex(0)
      void selectTranslation(preferredOffline.id)
      try {
        window.localStorage.setItem('selah:bible-translation', preferredOffline.id)
      } catch {
        // Ignore
      }
    }
  }

  const selectedTranslation = useMemo(
    () => translations.find((t) => t.id === selectedTranslationId) ?? null,
    [translations, selectedTranslationId]
  )

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? null,
    [books, selectedBookId]
  )

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase()
    if (!q) return books
    return books.filter((b) => b.name.toLowerCase().includes(q) || b.id.toLowerCase().includes(q))
  }, [books, bookFilter])

  const generatedSlides = useMemo(() => {
    if (!selectedTranslation || !currentChapter) return []
    return generateBibleSlides({
      translation: selectedTranslation,
      chapterData: currentChapter,
      startVerse,
      endVerse,
      splitMode,
      formatting
    })
  }, [selectedTranslation, currentChapter, startVerse, endVerse, splitMode, formatting])

  const safePreviewIndex =
    generatedSlides.length > 0 ? Math.min(previewSlideIndex, generatedSlides.length - 1) : 0
  const previewSlide = generatedSlides[safePreviewIndex] ?? null

  const handleVerseClick = (verseNumber: number, shiftKey: boolean): void => {
    if (shiftKey) {
      setVerseRange(startVerse, verseNumber)
    } else {
      setVerseRange(verseNumber, verseNumber)
    }
    setPreviewSlideIndex(0)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* TOP BAR: Translation, Reference Lookup, Keyword Search */}
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800 bg-zinc-900/50 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="bible-language-select" className="text-xs font-medium text-zinc-400">
            Language
          </label>
          <select
            id="bible-language-select"
            value={activeLanguageKey}
            onChange={(e) => handleSelectLanguage(e.target.value)}
            className="max-w-44 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
          >
            {languages.map((lang) => (
              <option key={lang.key} value={lang.key}>
                {lang.label} ({lang.count})
              </option>
            ))}
          </select>

          <label htmlFor="bible-translation-select" className="text-xs font-medium text-zinc-400">
            Version
          </label>
          <select
            id="bible-translation-select"
            value={selectedTranslationId ?? ''}
            onChange={(e) => {
              const id = e.target.value
              setPreviewSlideIndex(0)
              void selectTranslation(id)
              try {
                window.localStorage.setItem('selah:bible-translation', id)
              } catch {
                // Ignore
              }
            }}
            className="max-w-64 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
          >
            {languageTranslations.length === 0 ? (
              <option value="">No versions available</option>
            ) : (
              languageTranslations.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.abbreviation} — {t.name}
                  {t.offlineAvailable === false ? ' (Online)' : ''}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            title="Open Bible Translation Library"
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Library
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            setPreviewSlideIndex(0)
            void lookupReference(referenceInput)
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={referenceInput}
            onChange={(e) => setReferenceInput(e.target.value)}
            placeholder="Reference (e.g. John 3:16, Ps 23:1-6)"
            className="w-60 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
          >
            Go
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void searchKeywords(keywordInput)
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="search"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            placeholder="Search Bible keywords..."
            className="w-56 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLoading}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-50"
          >
            Search
          </button>
        </form>

        <div className="ml-auto flex items-center gap-2">
          {selectedTranslation && (
            <span className="text-[11px] text-zinc-500" title={selectedTranslation.license}>
              {selectedTranslation.edition} · Public Domain
            </span>
          )}
          {!isPopout && onPopOut && (
            <button
              type="button"
              onClick={onPopOut}
              title="Open Bible in a separate window"
              className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
            >
              ↗ Open in New Window
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={clearError}
            className="cursor-pointer font-medium text-rose-300 hover:text-rose-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* MAIN 3-COLUMN BIBLE LAYOUT */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: Book Navigation */}
        <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/70">
          <div className="border-b border-zinc-800 p-2.5">
            <input
              type="search"
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              placeholder="Filter books..."
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {filteredBooks.map((book) => {
              const isSelected = book.id === selectedBookId
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => {
                    setPreviewSlideIndex(0)
                    void selectBook(book.id)
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                    isSelected
                      ? 'bg-sky-600 font-semibold text-white'
                      : 'text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <span className="truncate">{book.name}</span>
                  <span className={`text-[10px] ${isSelected ? 'text-sky-100' : 'text-zinc-500'}`}>
                    {book.chapters.length}
                  </span>
                </button>
              )
            })}
          </div>
        </aside>

        {/* CENTER: Chapter & Verse Browser + Search Results */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden border-r border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900/40 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-200">
                {selectedBook?.name ?? 'Select Book'}
              </span>
              <select
                aria-label="Chapter"
                value={selectedChapterNumber ?? ''}
                onChange={(e) => {
                  setPreviewSlideIndex(0)
                  void selectChapter(Number(e.target.value))
                }}
                disabled={!selectedBook}
                className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              >
                {selectedBook?.chapters.map((ch) => (
                  <option key={ch} value={ch}>
                    Ch {ch}
                  </option>
                ))}
              </select>
            </div>

            {currentChapter && (
              <div className="flex items-center gap-2">
                <label htmlFor="start-verse-select" className="text-[11px] text-zinc-400">
                  Verses
                </label>
                <select
                  id="start-verse-select"
                  value={startVerse}
                  onChange={(e) => {
                    setPreviewSlideIndex(0)
                    setVerseRange(Number(e.target.value), endVerse)
                  }}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
                >
                  {currentChapter.verses.map((v) => (
                    <option key={v.number} value={v.number}>
                      {v.number}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-zinc-500">to</span>
                <select
                  aria-label="Ending verse"
                  value={endVerse}
                  onChange={(e) => {
                    setPreviewSlideIndex(0)
                    setVerseRange(startVerse, Number(e.target.value))
                  }}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
                >
                  {currentChapter.verses.map((v) => (
                    <option key={v.number} value={v.number}>
                      {v.number}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewSlideIndex(0)
                    selectEntireChapter()
                  }}
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                >
                  Select Chapter
                </button>
              </div>
            )}
          </div>

          {searchHits.length > 0 && (
            <div className="max-h-56 overflow-y-auto border-b border-zinc-800 bg-zinc-900/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                  Search Results ({searchHits.length})
                </span>
                <span className="text-[11px] text-zinc-500">Click a result to open passage</span>
              </div>
              <div className="space-y-1.5">
                {searchHits.map((hit) => (
                  <button
                    key={`${hit.bookId}-${hit.chapter}-${hit.verse}`}
                    type="button"
                    onClick={() => {
                      setPreviewSlideIndex(0)
                      void openSearchHit(hit)
                    }}
                    className="block w-full cursor-pointer rounded border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 text-left hover:border-sky-500/60"
                  >
                    <span className="mr-2 text-xs font-semibold text-sky-400">
                      {hit.bookName} {hit.chapter}:{hit.verse}
                    </span>
                    <span className="text-xs text-zinc-300">
                      <HighlightQuery text={hit.text} query={searchQuery} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex-1 space-y-1 overflow-y-auto p-3">
            {currentChapter ? (
              currentChapter.verses.map((verse) => {
                const isSelected = verse.number >= startVerse && verse.number <= endVerse
                return (
                  <button
                    key={verse.number}
                    type="button"
                    onClick={(e) => handleVerseClick(verse.number, e.shiftKey)}
                    className={`flex w-full cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-sky-500 bg-sky-500/15 text-zinc-100'
                        : 'border-transparent text-zinc-300 hover:border-zinc-800 hover:bg-zinc-900/60'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-6 shrink-0 font-mono text-xs font-semibold ${
                        isSelected ? 'text-sky-400' : 'text-zinc-500'
                      }`}
                    >
                      {verse.number}
                    </span>
                    <span className="text-xs leading-relaxed">{verse.text}</span>
                  </button>
                )
              })
            ) : (
              <div className="p-6 text-center text-xs text-zinc-500">
                Select a book and chapter to browse verses.
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: Preview, Formatting, Add to Presentation, Go Live */}
        <aside className="flex w-80 shrink-0 flex-col bg-zinc-900/70 lg:w-96">
          <div className="border-b border-zinc-800 px-3.5 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Scripture Preview & Format
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
            {/* Preview */}
            <div className="space-y-2">
              <div className="overflow-hidden rounded-md border border-zinc-800 shadow-lg">
                <SlideRenderer slide={previewSlide} mode="preview" />
              </div>

              {generatedSlides.length > 1 && (
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>
                    Slide {safePreviewIndex + 1} of {generatedSlides.length} (auto-split at verse
                    boundaries)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewSlideIndex((i) => Math.max(0, i - 1))}
                      disabled={safePreviewIndex === 0}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-zinc-200 disabled:opacity-40"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSlideIndex((i) => Math.min(generatedSlides.length - 1, i + 1))
                      }
                      disabled={safePreviewIndex >= generatedSlides.length - 1}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-zinc-200 disabled:opacity-40"
                    >
                      ›
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scripture / Slide Template */}
            {templates.length > 0 && (
              <div className="space-y-1">
                <label className="block text-[11px] text-zinc-400">Layout Template</label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => {
                    const id = e.target.value
                    setSelectedTemplateId(id)
                    const tpl = templates.find((t) => t.id === id)
                    if (!tpl) return
                    updateFormatting({
                      fontFamily: tpl.style.fontFamily,
                      fontSize: tpl.style.fontSize,
                      fontWeight: tpl.style.fontWeight,
                      textColor: tpl.style.textColor,
                      horizontalAlign: tpl.style.horizontalAlign,
                      verticalAlign: tpl.style.verticalAlign,
                      ...(tpl.showReference !== undefined
                        ? { showReference: tpl.showReference }
                        : {}),
                      ...(tpl.showTranslation !== undefined
                        ? { showTranslation: tpl.showTranslation }
                        : {}),
                      background: {
                        ...tpl.style.background,
                        overlay: { ...tpl.style.background.overlay }
                      }
                    })
                  }}
                  className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                >
                  <option value="">Custom / Current Style</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.category})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Split Mode */}
            <div className="space-y-1">
              <span className="block text-[11px] font-medium text-zinc-400">
                Multi-Verse Layout
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
                {(
                  [
                    { value: 'multiple', label: 'Multiple / Slide' },
                    { value: 'single', label: '1 Verse / Slide' }
                  ] as { value: BibleSplitMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setPreviewSlideIndex(0)
                      setSplitMode(opt.value)
                    }}
                    className={`cursor-pointer rounded py-1 text-xs ${
                      splitMode === opt.value
                        ? 'bg-sky-600 font-semibold text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reference Footer Toggles */}
            <div className="flex items-center gap-4 text-xs text-zinc-300">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={formatting.showReference}
                  onChange={(e) => updateFormatting({ showReference: e.target.checked })}
                  className="cursor-pointer accent-sky-500"
                />
                Show Reference
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={formatting.showTranslation}
                  onChange={(e) => updateFormatting({ showTranslation: e.target.checked })}
                  className="cursor-pointer accent-sky-500"
                />
                Show Translation
              </label>
            </div>

            {/* Typography */}
            <div className="grid grid-cols-2 gap-2.5 border-t border-zinc-800 pt-3">
              <div className="space-y-1">
                <label htmlFor="bible-font-family" className="block text-[11px] text-zinc-400">
                  Font Family
                </label>
                <select
                  id="bible-font-family"
                  value={formatting.fontFamily}
                  onChange={(e) => updateFormatting({ fontFamily: e.target.value as FontFamily })}
                  className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100"
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="bible-font-size" className="block text-[11px] text-zinc-400">
                  Font Size
                </label>
                <input
                  id="bible-font-size"
                  type="number"
                  min={20}
                  max={160}
                  value={formatting.fontSize}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    if (!Number.isNaN(n)) {
                      updateFormatting({ fontSize: Math.min(160, Math.max(20, n)) })
                    }
                  }}
                  className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <span className="block text-[11px] text-zinc-400">Weight</span>
                <div className="grid grid-cols-2 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                  {(['normal', 'bold'] as FontWeight[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => updateFormatting({ fontWeight: w })}
                      className={`cursor-pointer rounded py-1 text-[11px] capitalize ${
                        formatting.fontWeight === w ? 'bg-sky-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      {w === 'normal' ? 'Reg' : 'Bold'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] text-zinc-400">H-Align</span>
                <div className="grid grid-cols-3 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                  {(['left', 'center', 'right'] as HorizontalAlign[]).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => updateFormatting({ horizontalAlign: a })}
                      className={`cursor-pointer rounded py-1 text-[11px] uppercase ${
                        formatting.horizontalAlign === a ? 'bg-sky-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      {a[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] text-zinc-400">V-Align</span>
                <div className="grid grid-cols-3 gap-0.5 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                  {(['top', 'center', 'bottom'] as VerticalAlign[]).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => updateFormatting({ verticalAlign: a })}
                      className={`cursor-pointer rounded py-1 text-[11px] uppercase ${
                        formatting.verticalAlign === a ? 'bg-sky-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      {a[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <ColorControl
              id="bible-text-color"
              label="Text Color"
              value={formatting.textColor}
              onChange={(hex) => updateFormatting({ textColor: hex })}
            />
          </div>

          {/* BOTTOM ACTIONS */}
          <div className="grid grid-cols-2 gap-2 border-t border-zinc-800 bg-zinc-900 p-3">
            <button
              type="button"
              onClick={() => onAddToPresentation(generatedSlides)}
              disabled={generatedSlides.length === 0}
              className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Add to Presentation
            </button>
            <button
              type="button"
              onClick={() => {
                if (previewSlide) onQuickGoLive(previewSlide)
              }}
              disabled={!previewSlide}
              className="cursor-pointer rounded-md bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
            >
              Go Live
            </button>
          </div>
        </aside>
      </div>
      <BibleLibraryModal
        isOpen={libraryOpen}
        translations={translations}
        selectedTranslationId={selectedTranslationId}
        onSelectTranslation={(id) => {
          setPreviewSlideIndex(0)
          void selectTranslation(id)
        }}
        onLibraryChanged={() => void refreshTranslations()}
        onClose={() => setLibraryOpen(false)}
      />
    </div>
  )
}
