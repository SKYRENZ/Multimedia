import type {
  BibleBookSummary,
  BibleChapterData,
  BiblePassageResult,
  BibleSearchHit,
  BibleTranslationMeta,
  BibleVerse
} from '../../shared/types'
import { validateTranslationMetadata, type BibleProvider } from './BibleProvider'

const API_BASE = 'https://bible.helloao.org/api'
const REQUEST_TIMEOUT_MS = 10_000
const TRANSLATIONS_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const CHAPTER_TTL_MS = 60 * 60 * 1000 // 1 hour
const MAX_CHAPTER_CACHE_ENTRIES = 100

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

function sanitizeText(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractVerseText(content: unknown[]): string {
  const parts: string[] = []
  for (const item of content) {
    if (typeof item === 'string') {
      parts.push(item)
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>
      if (typeof obj.text === 'string') {
        parts.push(obj.text)
      }
    }
  }
  return sanitizeText(parts.join(' '))
}

/**
 * Online Bible provider backed by the documented, free-use HelloAO Bible API
 * (https://bible.helloao.org/api). No API key required, no scraping.
 *
 * Uses bounded in-memory TTL caching strictly for temporary session performance —
 * cached chapters are NOT treated as installed offline Bible packages.
 */
export class HelloAoBibleProvider implements BibleProvider {
  public readonly id = 'helloao-online'
  public readonly name = 'Free Use Bible API (HelloAO)'
  public readonly kind = 'online' as const

  private translationsCache: CacheEntry<BibleTranslationMeta[]> | null = null
  private booksCache = new Map<string, CacheEntry<BibleBookSummary[]>>()
  private chapterCache = new Map<string, CacheEntry<BibleChapterData>>()
  private readonly fetchImpl: typeof fetch

  constructor(fetchImpl: typeof fetch = globalThis.fetch) {
    this.fetchImpl = fetchImpl
  }

  public async listTranslations(): Promise<BibleTranslationMeta[]> {
    if (this.translationsCache && this.translationsCache.expiresAt > Date.now()) {
      return this.translationsCache.value
    }

    const raw = await this.fetchJson(`${API_BASE}/available_translations.json`)
    if (!raw || typeof raw !== 'object') {
      throw new Error('Malformed response from online Bible API.')
    }
    const list = (raw as Record<string, unknown>).translations
    if (!Array.isArray(list)) {
      throw new Error('Missing translations list in online Bible API response.')
    }

    const mapped: BibleTranslationMeta[] = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const t = item as Record<string, unknown>
      if (typeof t.id !== 'string' || typeof t.name !== 'string') continue
      const meta = validateTranslationMetadata(
        {
          id: `helloao:${t.id}`,
          name: sanitizeText(t.name),
          abbreviation:
            typeof t.shortName === 'string' && t.shortName.trim()
              ? sanitizeText(t.shortName)
              : t.id,
          language:
            typeof t.languageEnglishName === 'string'
              ? sanitizeText(t.languageEnglishName)
              : typeof t.language === 'string'
                ? sanitizeText(t.language)
                : 'Unknown',
          source: 'HelloAO Free Use Bible API',
          license:
            typeof t.licenseUrl === 'string' && t.licenseUrl.trim()
              ? `See ${t.licenseUrl.trim()}`
              : 'Free Use Bible API license',
          description:
            typeof t.englishName === 'string' && t.englishName !== t.name
              ? sanitizeText(t.englishName)
              : undefined
        },
        this.id,
        { offlineAvailable: false, onlineAvailable: true }
      )
      if (meta) mapped.push(meta)
    }

    this.translationsCache = {
      value: mapped,
      expiresAt: Date.now() + TRANSLATIONS_TTL_MS
    }
    return mapped
  }

  public async getBooks(translationId: string): Promise<BibleBookSummary[]> {
    const code = this.stripPrefix(translationId)
    if (!code) return []

    const cached = this.booksCache.get(code)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }

    const raw = await this.fetchJson(`${API_BASE}/${encodeURIComponent(code)}/books.json`)
    if (!raw || typeof raw !== 'object') {
      throw new Error('Malformed books response from online Bible API.')
    }
    const list = (raw as Record<string, unknown>).books
    if (!Array.isArray(list)) {
      throw new Error('Missing books list in online Bible API response.')
    }

    const books: BibleBookSummary[] = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const b = item as Record<string, unknown>
      if (typeof b.id !== 'string' || typeof b.name !== 'string') continue
      const total =
        typeof b.numberOfChapters === 'number' && b.numberOfChapters > 0
          ? Math.min(b.numberOfChapters, 200)
          : 0
      const chapters = Array.from({ length: total }, (_, idx) => idx + 1)
      books.push({
        id: b.id,
        name: sanitizeText(b.name),
        chapters
      })
    }

    this.booksCache.set(code, { value: books, expiresAt: Date.now() + TRANSLATIONS_TTL_MS })
    return books
  }

  public async getChapter(
    translationId: string,
    bookId: string,
    chapterNumber: number
  ): Promise<BibleChapterData | null> {
    const code = this.stripPrefix(translationId)
    if (!code) return null

    const cacheKey = `${code}:${bookId}:${chapterNumber}`
    const cached = this.chapterCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }

    const raw = await this.fetchJson(
      `${API_BASE}/${encodeURIComponent(code)}/${encodeURIComponent(bookId)}/${chapterNumber}.json`
    )
    if (!raw || typeof raw !== 'object') return null

    const obj = raw as Record<string, unknown>
    const chapterObj = obj.chapter as Record<string, unknown> | undefined
    const bookObj = obj.book as Record<string, unknown> | undefined
    if (!chapterObj || !Array.isArray(chapterObj.content)) {
      throw new Error('Malformed chapter content from online Bible API.')
    }

    const verses: BibleVerse[] = []
    for (const entry of chapterObj.content) {
      if (!entry || typeof entry !== 'object') continue
      const e = entry as Record<string, unknown>
      if (e.type !== 'verse' || typeof e.number !== 'number' || !Array.isArray(e.content)) {
        continue
      }
      const text = extractVerseText(e.content)
      if (text) {
        verses.push({ number: e.number, text })
      }
    }

    const result: BibleChapterData = {
      translationId,
      bookId,
      bookName: typeof bookObj?.name === 'string' ? sanitizeText(bookObj.name) : bookId,
      chapter: chapterNumber,
      verses
    }

    this.setChapterCache(cacheKey, result)
    return result
  }

  public async lookupReference(
    translationId: string,
    rawQuery: string
  ): Promise<BiblePassageResult> {
    const trimmed = rawQuery.trim()
    const match = trimmed.match(/^(.+?)\s+(\d+)(?::(\d+)(?:\s*-\s*(\d+))?)?$/)
    if (!match) {
      return {
        ok: false,
        error: `Could not parse reference "${trimmed}". Try "John 3:16" or "Psalm 23:1-6".`
      }
    }

    const [, bookPart, chapterStr, startStr, endStr] = match
    const normalizedQuery = bookPart.toLowerCase().replace(/[^a-z0-9]/g, '')
    const books = await this.getBooks(translationId)
    const book = books.find(
      (b) =>
        b.id.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedQuery ||
        b.name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .startsWith(normalizedQuery)
    )
    if (!book) {
      return { ok: false, error: `Book "${bookPart.trim()}" was not found in this translation.` }
    }

    const chapterNum = Number(chapterStr)
    const chapter = await this.getChapter(translationId, book.id, chapterNum)
    if (!chapter || chapter.verses.length === 0) {
      return { ok: false, error: `${book.name} chapter ${chapterNum} could not be retrieved.` }
    }

    const first = chapter.verses[0].number
    const last = chapter.verses[chapter.verses.length - 1].number
    const startVerse = startStr ? Number(startStr) : first
    const endVerse = endStr ? Number(endStr) : startStr ? startVerse : last

    if (endVerse < startVerse) {
      return { ok: false, error: `Invalid verse range ${startVerse}-${endVerse}.` }
    }

    return { ok: true, chapter, startVerse, endVerse }
  }

  public async searchKeywords(
    translationId: string,
    rawQuery: string,
    limit = 50
  ): Promise<BibleSearchHit[]> {
    // HelloAO is a static JSON API with no server-side search endpoint;
    // search strictly across already-cached chapters for this translation without
    // scraping or fetching the entire Bible.
    const code = this.stripPrefix(translationId)
    if (!code) return []
    const q = rawQuery.trim().toLowerCase()
    if (q.length < 2) return []

    const hits: BibleSearchHit[] = []
    for (const [key, entry] of this.chapterCache.entries()) {
      if (!key.startsWith(`${code}:`) || entry.expiresAt <= Date.now()) continue
      const ch = entry.value
      for (const verse of ch.verses) {
        if (verse.text.toLowerCase().includes(q)) {
          hits.push({
            translationId,
            bookId: ch.bookId,
            bookName: ch.bookName,
            chapter: ch.chapter,
            verse: verse.number,
            text: verse.text
          })
          if (hits.length >= limit) return hits
        }
      }
    }
    return hits
  }

  public async isTranslationAvailable(translationId: string): Promise<boolean> {
    if (!this.stripPrefix(translationId)) return false
    try {
      const list = await this.listTranslations()
      return list.some((t) => t.id === translationId)
    } catch {
      return false
    }
  }

  public isOfflineAvailable(): boolean {
    return false
  }

  private stripPrefix(translationId: string): string | null {
    if (!translationId.startsWith('helloao:')) return null
    const code = translationId.slice('helloao:'.length).trim()
    return code.length > 0 ? code : null
  }

  private setChapterCache(key: string, value: BibleChapterData): void {
    if (this.chapterCache.size >= MAX_CHAPTER_CACHE_ENTRIES) {
      const oldestKey = this.chapterCache.keys().next().value
      if (oldestKey) this.chapterCache.delete(oldestKey)
    }
    this.chapterCache.set(key, {
      value,
      expiresAt: Date.now() + CHAPTER_TTL_MS
    })
  }

  private async fetchJson(url: string): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await this.fetchImpl(url, { signal: controller.signal })
      if (res.status === 429) {
        throw new Error('Online Bible API rate limit reached. Please wait a moment and retry.')
      }
      if (res.status === 404) {
        throw new Error('Requested Bible translation or passage was not found online.')
      }
      if (!res.ok) {
        throw new Error(`Online Bible API error (HTTP ${res.status}).`)
      }
      return await res.json()
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Online Bible request timed out. Check your internet connection.')
      }
      throw err
    } finally {
      clearTimeout(timer)
    }
  }
}
