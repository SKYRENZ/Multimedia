import { app } from 'electron'
import { copyFile, mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import type {
  DeleteSongResult,
  SaveSongResult,
  Song,
  SongDiagnosticEvent,
  SongLanguage,
  SongLibraryLoadResult,
  SongPersistenceDiagnostics,
  SongSection,
  SongSectionType,
  SongStorageStatus
} from '../shared/types'

const MAX_DIAGNOSTIC_EVENTS = 30

const VALID_SECTION_TYPES = new Set<SongSectionType>([
  'verse',
  'chorus',
  'bridge',
  'intro',
  'outro',
  'pre-chorus',
  'instrumental',
  'custom'
])

function sanitizeSection(raw: unknown): SongSection | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.trim().length === 0) return null

  const type = VALID_SECTION_TYPES.has(record.type as SongSectionType)
    ? (record.type as SongSectionType)
    : 'custom'

  return {
    id: record.id,
    type,
    label: typeof record.label === 'string' ? record.label : 'Section',
    lyrics: typeof record.lyrics === 'string' ? record.lyrics : ''
  }
}

const VALID_SONG_LANGUAGES = new Set<SongLanguage>(['english', 'tagalog', 'uncategorized'])

function sanitizeSongLanguage(raw: unknown): SongLanguage {
  return typeof raw === 'string' && VALID_SONG_LANGUAGES.has(raw as SongLanguage)
    ? (raw as SongLanguage)
    : 'uncategorized'
}

function sanitizeSong(raw: unknown): Song | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.trim().length === 0) return null

  const sections = Array.isArray(record.sections)
    ? record.sections.map(sanitizeSection).filter((s): s is SongSection => s !== null)
    : []
  const validSectionIds = new Set(sections.map((s) => s.id))

  const presentationOrder = Array.isArray(record.presentationOrder)
    ? record.presentationOrder.filter(
        (id): id is string => typeof id === 'string' && validSectionIds.has(id)
      )
    : []

  const now = Date.now()

  return {
    id: record.id,
    title: typeof record.title === 'string' ? record.title : 'Untitled Song',
    artist: typeof record.artist === 'string' ? record.artist : '',
    copyright: typeof record.copyright === 'string' ? record.copyright : '',
    language: sanitizeSongLanguage(record.language),
    sections,
    presentationOrder,
    ...(record.style && typeof record.style === 'object'
      ? { style: record.style as Song['style'] }
      : {}),
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : now,
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : now
  }
}

/**
 * Manages persistent local song storage in Electron's userData/songs directory.
 * Protects against empty-state overwrites, maintains songs.bak.json backups,
 * serializes concurrent writes, and records sanitized persistence diagnostics.
 */
export class SongManager {
  private songsDir = ''
  private songsPath = ''
  private backupPath = ''
  private songs: Song[] = []
  private storageStatus: SongStorageStatus = 'loading'
  private loadError: string | null = null
  private lastLoadAt: number | null = null
  private lastSaveAt: number | null = null
  private lastError: string | null = null
  private backupAvailable = false
  private events: SongDiagnosticEvent[] = []
  private writeQueue: Promise<void> = Promise.resolve()
  private initialized = false

  public async initialize(userDataDirOverride?: string): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.songsDir = join(userDataDirOverride ?? app.getPath('userData'), 'songs')
    this.songsPath = join(this.songsDir, 'songs.json')
    this.backupPath = join(this.songsDir, 'songs.bak.json')

    try {
      await mkdir(this.songsDir, { recursive: true })
      this.recordEvent('init', 'ok', 'Initialized song storage directory.')
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      this.storageStatus = 'load-failed'
      this.loadError = 'Unable to create or access song storage directory.'
      this.lastError = msg
      this.recordEvent('init', 'error', msg)
      return
    }

    await this.loadSongs()
  }

  public getLoadResult(): SongLibraryLoadResult {
    return {
      status: this.storageStatus,
      songs: [...this.songs],
      error: this.loadError,
      backupAvailable: this.backupAvailable
    }
  }

  public getDiagnostics(): SongPersistenceDiagnostics {
    return {
      storageStatus: this.storageStatus,
      storagePath: '<userData>/songs/songs.json',
      songCount: this.songs.length,
      backupAvailable: this.backupAvailable,
      lastLoadAt: this.lastLoadAt,
      lastSaveAt: this.lastSaveAt,
      lastError: this.lastError,
      events: [...this.events]
    }
  }

  public async saveSong(rawSong: Song): Promise<SaveSongResult> {
    if (!this.initialized || this.storageStatus === 'loading') {
      return { ok: false, error: 'Song storage is still initializing.' }
    }

    if (this.storageStatus === 'load-failed' || this.storageStatus === 'corrupted') {
      return {
        ok: false,
        error:
          'Song storage failed to load safely. Writes are blocked to protect existing song data on disk.'
      }
    }

    const sanitized = sanitizeSong(rawSong)
    if (!sanitized) {
      return { ok: false, error: 'Invalid song data could not be saved.' }
    }

    const updated: Song = {
      ...sanitized,
      title: sanitized.title.trim().length > 0 ? sanitized.title : 'Untitled Song',
      updatedAt: Date.now()
    }

    return this.enqueueWrite(async () => {
      const previous = [...this.songs]
      const existingIndex = this.songs.findIndex((s) => s.id === updated.id)
      if (existingIndex >= 0) {
        this.songs[existingIndex] = updated
      } else {
        this.songs.unshift(updated)
      }

      try {
        await this.persistSongs()
        this.storageStatus = this.songs.length > 0 ? 'loaded' : 'loaded-empty'
        this.lastSaveAt = Date.now()
        this.lastError = null
        this.recordEvent('save', 'ok', `Saved song (${this.songs.length} total).`)
        return { ok: true, song: updated }
      } catch (error) {
        this.songs = previous
        const msg = error instanceof Error ? error.message : String(error)
        this.lastError = msg
        this.recordEvent('save', 'error', msg)
        return {
          ok: false,
          error: 'Failed to write song library to disk. Previous data preserved.'
        }
      }
    })
  }

  public async deleteSong(songId: string): Promise<DeleteSongResult> {
    if (!this.initialized || this.storageStatus === 'loading') {
      return { ok: false, error: 'Song storage is still initializing.' }
    }

    if (this.storageStatus === 'load-failed' || this.storageStatus === 'corrupted') {
      return {
        ok: false,
        error: 'Song storage failed to load safely. Deletions are blocked to protect existing data.'
      }
    }

    return this.enqueueWrite(async () => {
      const nextSongs = this.songs.filter((s) => s.id !== songId)
      if (nextSongs.length === this.songs.length) {
        return { ok: false, error: 'Song not found.' }
      }

      const previous = [...this.songs]
      this.songs = nextSongs

      try {
        await this.persistSongs()
        this.storageStatus = this.songs.length > 0 ? 'loaded' : 'loaded-empty'
        this.lastSaveAt = Date.now()
        this.lastError = null
        this.recordEvent('delete', 'ok', `Deleted song (${this.songs.length} remaining).`)
        return { ok: true, songs: [...this.songs] }
      } catch (error) {
        this.songs = previous
        const msg = error instanceof Error ? error.message : String(error)
        this.lastError = msg
        this.recordEvent('delete', 'error', msg)
        return {
          ok: false,
          error: 'Failed to update song library on disk. Previous data preserved.'
        }
      }
    })
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task)
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async checkBackupExists(): Promise<boolean> {
    try {
      const st = await stat(this.backupPath)
      return st.isFile() && st.size > 0
    } catch {
      return false
    }
  }

  private async loadSongs(): Promise<void> {
    this.backupAvailable = await this.checkBackupExists()

    let raw: string
    try {
      raw = await readFile(this.songsPath, 'utf-8')
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'ENOENT') {
        this.songs = []
        this.storageStatus = 'loaded-empty'
        this.loadError = null
        this.lastLoadAt = Date.now()
        this.recordEvent('load', 'ok', 'No existing songs.json found; initialized empty library.')
        return
      }
      const msg = error instanceof Error ? error.message : String(error)
      this.songs = []
      this.storageStatus = 'load-failed'
      this.loadError = 'Unable to read song library file. Original file preserved.'
      this.lastError = msg
      this.recordEvent('load', 'error', msg)
      return
    }

    try {
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { songs?: unknown[] }).songs)
          ? (parsed as { songs: unknown[] }).songs
          : null

      if (!list) {
        this.songs = []
        this.storageStatus = 'corrupted'
        this.loadError =
          'Song library file has an unrecognized structure. Original file preserved without overwriting.'
        this.lastError = 'Invalid JSON root structure'
        this.recordEvent('load', 'error', 'Invalid JSON root structure in songs.json')
        return
      }

      const validSongs = list.map(sanitizeSong).filter((s): s is Song => s !== null)
      this.songs = validSongs
      this.storageStatus = validSongs.length > 0 ? 'loaded' : 'loaded-empty'
      this.loadError = null
      this.lastLoadAt = Date.now()
      this.recordEvent('load', 'ok', `Loaded ${validSongs.length} song(s) from disk.`)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      this.songs = []
      this.storageStatus = 'corrupted'
      this.loadError =
        'Song library file is corrupted and could not be parsed. Original file preserved.'
      this.lastError = msg
      this.recordEvent('load', 'error', msg)
    }
  }

  private async persistSongs(): Promise<void> {
    // Back up existing valid songs.json before replacing it
    try {
      const st = await stat(this.songsPath)
      if (st.isFile() && st.size > 0) {
        await copyFile(this.songsPath, this.backupPath)
        this.backupAvailable = true
      }
    } catch {
      // songs.json may not exist on first save
    }

    const serialized = JSON.stringify(this.songs, null, 2)
    const tempPath = `${this.songsPath}.tmp`
    await writeFile(tempPath, serialized, 'utf-8')
    try {
      await rename(tempPath, this.songsPath)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'EPERM' || code === 'EBUSY') {
        await writeFile(this.songsPath, serialized, 'utf-8')
        await unlink(tempPath).catch(() => undefined)
      } else {
        await unlink(tempPath).catch(() => undefined)
        throw error
      }
    }
  }

  private recordEvent(operation: string, status: 'ok' | 'error', detail: string): void {
    this.events.unshift({
      timestamp: Date.now(),
      operation,
      status,
      detail
    })
    if (this.events.length > MAX_DIAGNOSTIC_EVENTS) {
      this.events.length = MAX_DIAGNOSTIC_EVENTS
    }
  }
}
