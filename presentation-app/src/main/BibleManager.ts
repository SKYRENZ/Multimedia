import { app } from 'electron'
import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import type {
  BibleBookSummary,
  BibleChapterData,
  BiblePassageResult,
  BibleSearchHit,
  BibleTranslationCatalog,
  BibleTranslationMeta,
  BibleVerse
} from '../shared/types'
import { validateTranslationMetadata, type BibleProvider } from './bible/BibleProvider'
import { HelloAoBibleProvider } from './bible/HelloAoBibleProvider'

interface RawBibleChapter {
  number: number
  verses: BibleVerse[]
}

interface RawBibleBook {
  id: string
  name: string
  chapters: RawBibleChapter[]
}

interface LoadedBible {
  metadata: BibleTranslationMeta
  books: RawBibleBook[]
  bookById: Map<string, RawBibleBook>
  aliasMap: Map<string, RawBibleBook>
}

const BOOK_ALIASES: Record<string, string[]> = {
  GEN: ['gen', 'ge', 'gn', 'genesis'],
  EXO: ['exo', 'ex', 'exod', 'exodus'],
  LEV: ['lev', 'le', 'lv', 'leviticus'],
  NUM: ['num', 'nu', 'nm', 'nb', 'numbers'],
  DEU: ['deu', 'dt', 'deut', 'deuteronomy'],
  JOS: ['jos', 'josh', 'joshua'],
  JDG: ['jdg', 'judg', 'jg', 'jdgs', 'judges'],
  RUT: ['rut', 'rth', 'ru', 'ruth'],
  '1SA': ['1sa', '1sam', '1sm', '1samuel', 'isamuel', 'firstsamuel'],
  '2SA': ['2sa', '2sam', '2sm', '2samuel', 'iisamuel', 'secondsamuel'],
  '1KI': ['1ki', '1kgs', '1kg', '1kings', 'ikings', 'firstkings'],
  '2KI': ['2ki', '2kgs', '2kg', '2kings', 'iikings', 'secondkings'],
  '1CH': ['1ch', '1chr', '1chron', '1chronicles'],
  '2CH': ['2ch', '2chr', '2chron', '2chronicles'],
  EZR: ['ezr', 'ezra'],
  NEH: ['neh', 'ne', 'nehemiah'],
  EST: ['est', 'esth', 'es', 'esther'],
  JOB: ['job', 'jb'],
  PSA: ['psa', 'ps', 'psalm', 'psalms', 'psm', 'pss'],
  PRO: ['pro', 'pr', 'prov', 'proverbs'],
  ECC: ['ecc', 'ec', 'eccl', 'eccles', 'ecclesiastes'],
  SOL: ['sol', 'sos', 'song', 'songofsolomon', 'songofsongs', 'canticles'],
  ISA: ['isa', 'is', 'isaiah'],
  JER: ['jer', 'je', 'jr', 'jeremiah'],
  LAM: ['lam', 'la', 'lamentations'],
  EZE: ['eze', 'ezek', 'ezk', 'ezekiel'],
  DAN: ['dan', 'da', 'dn', 'daniel'],
  HOS: ['hos', 'ho', 'hosea'],
  JOE: ['joe', 'jl', 'joel'],
  AMO: ['amo', 'am', 'amos'],
  OBA: ['oba', 'ob', 'obad', 'obadiah'],
  JON: ['jon', 'jnh', 'jonah'],
  MIC: ['mic', 'mc', 'micah'],
  NAH: ['nah', 'na', 'nahum'],
  HAB: ['hab', 'hb', 'habakkuk'],
  ZEP: ['zep', 'zeph', 'zp', 'zephaniah'],
  HAG: ['hag', 'hg', 'haggai'],
  ZEC: ['zec', 'zech', 'zc', 'zechariah'],
  MAL: ['mal', 'ml', 'malachi'],
  MAT: ['mat', 'mt', 'matt', 'matthew'],
  MAR: ['mar', 'mk', 'mrk', 'mark'],
  LUK: ['luk', 'lk', 'luke'],
  JOH: ['joh', 'jn', 'jhn', 'john'],
  ACT: ['act', 'ac', 'acts'],
  ROM: ['rom', 'ro', 'rm', 'romans'],
  '1CO': ['1co', '1cor', '1corinthians', 'icorinthians'],
  '2CO': ['2co', '2cor', '2corinthians', 'iicorinthians'],
  GAL: ['gal', 'ga', 'galatians'],
  EPH: ['eph', 'ephes', 'ephesians'],
  PHI: ['phi', 'php', 'phil', 'philippians'],
  COL: ['col', 'colossians'],
  '1TH': ['1th', '1thess', '1thes', '1thessalonians'],
  '2TH': ['2th', '2thess', '2thes', '2thessalonians'],
  '1TI': ['1ti', '1tim', '1tm', '1timothy'],
  '2TI': ['2ti', '2tim', '2tm', '2timothy'],
  TIT: ['tit', 'ti', 'titus'],
  PHM: ['phm', 'phlm', 'philemon'],
  HEB: ['heb', 'hebrews'],
  JAM: ['jam', 'jas', 'jm', 'james'],
  '1PE': ['1pe', '1pet', '1pt', '1peter'],
  '2PE': ['2pe', '2pet', '2pt', '2peter'],
  '1JO': ['1jo', '1jn', '1john'],
  '2JO': ['2jo', '2jn', '2john'],
  '3JO': ['3jo', '3jn', '3john'],
  JUD: ['jud', 'jd', 'jude'],
  REV: ['rev', 're', 'rv', 'revelation', 'revelations']
}

function normalizeBookKey(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function validateBiblePayload(raw: unknown): LoadedBible | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const metaRaw = obj.metadata as Record<string, unknown> | undefined
  if (!metaRaw || typeof metaRaw.id !== 'string' || typeof metaRaw.name !== 'string') {
    return null
  }
  if (!Array.isArray(obj.books)) return null

  const metadata = validateTranslationMetadata(metaRaw, 'offline-local', {
    offlineAvailable: true,
    onlineAvailable: false
  })
  if (!metadata) return null

  const books: RawBibleBook[] = []
  const bookById = new Map<string, RawBibleBook>()
  const aliasMap = new Map<string, RawBibleBook>()

  for (const bRaw of obj.books) {
    if (!bRaw || typeof bRaw !== 'object') continue
    const bObj = bRaw as Record<string, unknown>
    if (
      typeof bObj.id !== 'string' ||
      typeof bObj.name !== 'string' ||
      !Array.isArray(bObj.chapters)
    ) {
      continue
    }

    const chapters: RawBibleChapter[] = []
    for (const cRaw of bObj.chapters) {
      if (!cRaw || typeof cRaw !== 'object') continue
      const cObj = cRaw as Record<string, unknown>
      if (typeof cObj.number !== 'number' || !Array.isArray(cObj.verses)) continue

      const verses: BibleVerse[] = []
      for (const vRaw of cObj.verses) {
        if (!vRaw || typeof vRaw !== 'object') continue
        const vObj = vRaw as Record<string, unknown>
        if (typeof vObj.number === 'number' && typeof vObj.text === 'string') {
          verses.push({ number: vObj.number, text: vObj.text })
        }
      }
      chapters.push({ number: cObj.number, verses })
    }

    const book: RawBibleBook = { id: bObj.id, name: bObj.name, chapters }
    books.push(book)
    bookById.set(book.id, book)

    aliasMap.set(normalizeBookKey(book.id), book)
    aliasMap.set(normalizeBookKey(book.name), book)
    const knownAliases = BOOK_ALIASES[book.id]
    if (knownAliases) {
      for (const alias of knownAliases) {
        aliasMap.set(alias, book)
      }
    }
  }

  if (books.length === 0) return null
  return { metadata, books, bookById, aliasMap }
}

/**
 * Manages offline Bible translations bundled with the app and optional
 * user-installed translations in userData/bibles.
 */
export class BibleManager {
  private translations = new Map<string, LoadedBible>()
  private bundledIds = new Set<string>()
  private providers = new Map<string, BibleProvider>()
  private initialized = false

  public getBundledIds(): Set<string> {
    return new Set(this.bundledIds)
  }

  public async reloadUserPackages(): Promise<void> {
    // Keep all bundled translations intact and reload userData/bibles packages cleanly
    for (const id of Array.from(this.translations.keys())) {
      if (!this.bundledIds.has(id)) {
        this.translations.delete(id)
      }
    }
    await this.loadFromDirectory(join(app.getPath('userData'), 'bibles'), false)
  }

  public registerProvider(provider: BibleProvider): void {
    this.providers.set(provider.id, provider)
  }

  public getProviders(): BibleProvider[] {
    return Array.from(this.providers.values())
  }

  public getProviderById(providerId: string): BibleProvider | undefined {
    return this.providers.get(providerId)
  }

  public getTranslationCatalog(): BibleTranslationCatalog {
    const installed: BibleTranslationMeta[] = []
    const online: BibleTranslationMeta[] = []
    const downloadable: BibleTranslationMeta[] = []

    for (const meta of this.listTranslations()) {
      if (meta.offlineAvailable !== false) {
        installed.push(meta)
      } else if (meta.onlineAvailable) {
        online.push(meta)
      } else if (meta.availabilityStatus === 'downloadable') {
        downloadable.push(meta)
      }
    }

    return { installed, online, downloadable }
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    const bundledDirs = [
      join(__dirname, '../../resources/bibles'),
      join(process.resourcesPath, 'app.asar.unpacked/resources/bibles')
    ]
    for (const dir of bundledDirs) {
      await this.loadFromDirectory(dir, true)
    }
    await this.loadFromDirectory(join(app.getPath('userData'), 'bibles'), false)

    // Register built-in offline provider wrapping loaded local translations (including WEB)
    this.registerProvider({
      id: 'offline-local',
      name: 'Local Offline Bible Library',
      kind: 'offline',
      listTranslations: () => this.listTranslations(),
      getBooks: (translationId) => this.getBooks(translationId),
      getChapter: (translationId, bookId, chapter) =>
        this.getChapter(translationId, bookId, chapter),
      lookupReference: (translationId, query) => this.lookupReference(translationId, query),
      searchKeywords: (translationId, query, limit) =>
        this.searchKeywords(translationId, query, limit),
      isTranslationAvailable: (translationId) => this.translations.has(translationId),
      isOfflineAvailable: (translationId) => this.translations.has(translationId)
    })

    // Register legitimate free-use online Bible provider (no API key required)
    this.registerProvider(new HelloAoBibleProvider())
  }

  public listTranslations(): BibleTranslationMeta[] {
    return Array.from(this.translations.values()).map((t) => t.metadata)
  }

  public async listAllTranslations(): Promise<BibleTranslationMeta[]> {
    const local = this.listTranslations()
    const onlineProvider = this.providers.get('helloao-online')
    if (!onlineProvider) return local
    try {
      const online = await onlineProvider.listTranslations()
      return [...local, ...online]
    } catch {
      // Never break offline Bible access if online provider is unavailable
      return local
    }
  }

  public async getBooksAsync(translationId: string): Promise<BibleBookSummary[]> {
    if (translationId.startsWith('helloao:')) {
      const provider = this.providers.get('helloao-online')
      if (!provider) return []
      try {
        return await provider.getBooks(translationId)
      } catch {
        return []
      }
    }
    return this.getBooks(translationId)
  }

  public async getChapterAsync(
    translationId: string,
    bookId: string,
    chapterNumber: number
  ): Promise<BibleChapterData | null> {
    if (translationId.startsWith('helloao:')) {
      const provider = this.providers.get('helloao-online')
      if (!provider) return null
      try {
        return await provider.getChapter(translationId, bookId, chapterNumber)
      } catch {
        return null
      }
    }
    return this.getChapter(translationId, bookId, chapterNumber)
  }

  public async lookupReferenceAsync(
    translationId: string,
    rawQuery: string
  ): Promise<BiblePassageResult> {
    if (translationId.startsWith('helloao:')) {
      const provider = this.providers.get('helloao-online')
      if (!provider) {
        return { ok: false, error: 'Online Bible provider is unavailable.' }
      }
      try {
        return await provider.lookupReference(translationId, rawQuery)
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to look up online Bible reference.'
        }
      }
    }
    return this.lookupReference(translationId, rawQuery)
  }

  public async searchKeywordsAsync(
    translationId: string,
    rawQuery: string,
    limit = 100
  ): Promise<BibleSearchHit[]> {
    if (translationId.startsWith('helloao:')) {
      const provider = this.providers.get('helloao-online')
      if (!provider) return []
      try {
        return await provider.searchKeywords(translationId, rawQuery, limit)
      } catch {
        return []
      }
    }
    return this.searchKeywords(translationId, rawQuery, limit)
  }

  public getBooks(translationId: string): BibleBookSummary[] {
    const bible = this.translations.get(translationId)
    if (!bible) return []
    return bible.books.map((book) => ({
      id: book.id,
      name: book.name,
      chapters: book.chapters.map((c) => c.number)
    }))
  }

  public getChapter(
    translationId: string,
    bookId: string,
    chapterNumber: number
  ): BibleChapterData | null {
    const bible = this.translations.get(translationId)
    if (!bible) return null
    const book = bible.bookById.get(bookId)
    if (!book) return null
    const chapter = book.chapters.find((c) => c.number === chapterNumber)
    if (!chapter) return null

    return {
      translationId,
      bookId: book.id,
      bookName: book.name,
      chapter: chapter.number,
      verses: chapter.verses
    }
  }

  public lookupReference(translationId: string, rawQuery: string): BiblePassageResult {
    const bible = this.translations.get(translationId)
    if (!bible) {
      return { ok: false, error: 'Selected Bible translation is not available.' }
    }

    const trimmed = rawQuery.trim()
    if (!trimmed) {
      return { ok: false, error: 'Enter a Scripture reference (e.g. John 3:16 or Psalm 23:1-6).' }
    }

    const match = trimmed.match(/^(.+?)\s+(\d+)(?::(\d+)(?:\s*-\s*(\d+))?)?$/)
    if (!match) {
      return {
        ok: false,
        error: `Could not parse reference "${trimmed}". Try formats like "John 3:16", "Psalm 23:1-6", or "1 Corinthians 13".`
      }
    }

    const [, bookPart, chapterStr, startVerseStr, endVerseStr] = match
    const book = bible.aliasMap.get(normalizeBookKey(bookPart))
    if (!book) {
      return {
        ok: false,
        error: `Book "${bookPart.trim()}" was not found in ${bible.metadata.abbreviation}.`
      }
    }

    const chapterNum = Number(chapterStr)
    const chapter = book.chapters.find((c) => c.number === chapterNum)
    if (!chapter || chapter.verses.length === 0) {
      return {
        ok: false,
        error: `${book.name} chapter ${chapterNum} does not exist in ${bible.metadata.abbreviation}.`
      }
    }

    const firstVerseNum = chapter.verses[0].number
    const lastVerseNum = chapter.verses[chapter.verses.length - 1].number

    if (!startVerseStr) {
      return {
        ok: true,
        chapter: {
          translationId,
          bookId: book.id,
          bookName: book.name,
          chapter: chapter.number,
          verses: chapter.verses
        },
        startVerse: firstVerseNum,
        endVerse: lastVerseNum
      }
    }

    const startVerse = Number(startVerseStr)
    const endVerse = endVerseStr ? Number(endVerseStr) : startVerse

    if (endVerse < startVerse) {
      return {
        ok: false,
        error: `Invalid verse range ${startVerse}-${endVerse}: ending verse cannot be less than starting verse.`
      }
    }

    const startExists = chapter.verses.some((v) => v.number === startVerse)
    const endExists = chapter.verses.some((v) => v.number === endVerse)
    if (!startExists || !endExists) {
      return {
        ok: false,
        error: `${book.name} ${chapterNum}:${startVerse}${endVerse !== startVerse ? `-${endVerse}` : ''} is outside available verses (${firstVerseNum}-${lastVerseNum}).`
      }
    }

    return {
      ok: true,
      chapter: {
        translationId,
        bookId: book.id,
        bookName: book.name,
        chapter: chapter.number,
        verses: chapter.verses
      },
      startVerse,
      endVerse
    }
  }

  public searchKeywords(translationId: string, rawQuery: string, limit = 100): BibleSearchHit[] {
    const bible = this.translations.get(translationId)
    if (!bible) return []

    const q = rawQuery.trim().toLowerCase()
    if (q.length < 2) return []

    const hits: BibleSearchHit[] = []
    for (const book of bible.books) {
      for (const chapter of book.chapters) {
        for (const verse of chapter.verses) {
          if (verse.text.toLowerCase().includes(q)) {
            hits.push({
              translationId,
              bookId: book.id,
              bookName: book.name,
              chapter: chapter.number,
              verse: verse.number,
              text: verse.text
            })
            if (hits.length >= limit) {
              return hits
            }
          }
        }
      }
    }
    return hits
  }

  private async loadFromDirectory(dirPath: string, isBundled = false): Promise<void> {
    try {
      const entries = await readdir(dirPath)
      for (const entry of entries) {
        if (!entry.endsWith('.json') || entry === 'manifest.json') continue
        try {
          const content = await readFile(join(dirPath, entry), 'utf-8')
          const parsed = JSON.parse(content)
          const validated = validateBiblePayload(parsed)
          if (validated && !this.translations.has(validated.metadata.id)) {
            this.translations.set(validated.metadata.id, validated)
            if (isBundled) {
              this.bundledIds.add(validated.metadata.id)
            }
          }
        } catch {
          // Skip corrupted or unreadable Bible file gracefully
        }
      }
    } catch {
      // Directory may not exist yet (e.g. userData/bibles)
    }
  }
}
