import { app, BrowserWindow, dialog } from 'electron'
import { createHash, randomUUID } from 'crypto'
import { rm, stat } from 'fs/promises'
import type {
  Song,
  SongArchivePreview,
  SongArchiveSongItem,
  SongExportResult,
  SongImportOptions,
  SongImportResult,
  SongLanguage
} from '../shared/types'
import {
  readZipDirectory,
  readZipEntryBuffer,
  StreamingZipWriter,
  type ChecksumEntry
} from './MediaTransferManager'
import type { SongManager } from './SongManager'

const SONG_ARCHIVE_FORMAT_VERSION = 1
const SONG_ARCHIVE_TYPE = 'selahsongs'
const MAX_SONGS_PER_ARCHIVE = 10000

const VALID_SONG_LANGUAGES = new Set<SongLanguage>(['english', 'tagalog', 'uncategorized'])

interface SongArchiveManifest {
  packageType: 'selahsongs'
  formatVersion: number
  appVersion: string
  exportedAt: number
  songCount: number
  englishCount: number
  tagalogCount: number
  uncategorizedCount: number
}

function normalizeLanguage(raw: unknown): SongLanguage {
  return typeof raw === 'string' && VALID_SONG_LANGUAGES.has(raw as SongLanguage)
    ? (raw as SongLanguage)
    : 'uncategorized'
}

function normalizeTitleArtistKey(title: string, artist: string): string {
  return `${title.trim().toLowerCase()}||${artist.trim().toLowerCase()}`
}

function sha256Buffer(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex')
}

function sanitizeIncomingSong(raw: unknown): Song | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || r.id.trim().length === 0) return null
  const sections = Array.isArray(r.sections) ? r.sections : []
  const now = Date.now()
  return {
    id: r.id,
    title: typeof r.title === 'string' ? r.title : 'Untitled Song',
    artist: typeof r.artist === 'string' ? r.artist : '',
    copyright: typeof r.copyright === 'string' ? r.copyright : '',
    language: normalizeLanguage(r.language),
    sections: sections
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s) => ({
        id: typeof s.id === 'string' && s.id.trim() ? s.id : randomUUID(),
        type: (typeof s.type === 'string' ? s.type : 'verse') as Song['sections'][number]['type'],
        label: typeof s.label === 'string' ? s.label : 'Section',
        lyrics: typeof s.lyrics === 'string' ? s.lyrics : ''
      })),
    presentationOrder: Array.isArray(r.presentationOrder)
      ? r.presentationOrder.filter((id): id is string => typeof id === 'string')
      : [],
    ...(r.style && typeof r.style === 'object' ? { style: r.style as Song['style'] } : {}),
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now
  }
}

/**
 * Handles portable Song Library export and import (.selahsongs).
 * Reuses StreamingZipWriter and safe ZIP validation from MediaTransferManager.
 */
export class SongTransferManager {
  constructor(private readonly songManager: SongManager) {}

  public async exportSongs(
    songIds?: string[],
    parentWindow?: BrowserWindow | null
  ): Promise<SongExportResult> {
    const loadResult = this.songManager.getLoadResult()
    const allSongs = loadResult.songs
    const targetSongs =
      songIds && songIds.length > 0
        ? allSongs.filter((song) => songIds.includes(song.id))
        : allSongs

    if (targetSongs.length === 0) {
      return {
        canceled: false,
        success: false,
        filePath: null,
        songCount: 0,
        totalBytes: 0,
        error: 'No songs available to export.'
      }
    }

    const defaultName =
      targetSongs.length === 1
        ? `${targetSongs[0].title.replace(/[<>:"/\\|?*]+/g, '-').trim() || 'SELAH-Song'}.selahsongs`
        : `SELAH-Songs-${new Date().toISOString().slice(0, 10)}.selahsongs`

    const saveOpts: Electron.SaveDialogOptions = {
      title: 'Export Songs (.selahsongs)',
      defaultPath: defaultName,
      filters: [{ name: 'SELAH Song Package', extensions: ['selahsongs'] }]
    }
    const dialogResult = parentWindow
      ? await dialog.showSaveDialog(parentWindow, saveOpts)
      : await dialog.showSaveDialog(saveOpts)

    if (dialogResult.canceled || !dialogResult.filePath) {
      return {
        canceled: true,
        success: false,
        filePath: null,
        songCount: 0,
        totalBytes: 0,
        error: null
      }
    }

    const filePath = dialogResult.filePath.toLowerCase().endsWith('.selahsongs')
      ? dialogResult.filePath
      : `${dialogResult.filePath}.selahsongs`

    const writer = new StreamingZipWriter(filePath)
    try {
      const normalizedSongs: Song[] = targetSongs.map((song) => ({
        ...song,
        language: normalizeLanguage(song.language)
      }))

      const englishCount = normalizedSongs.filter((s) => s.language === 'english').length
      const tagalogCount = normalizedSongs.filter((s) => s.language === 'tagalog').length
      const uncategorizedCount = normalizedSongs.filter(
        (s) => s.language === 'uncategorized'
      ).length

      const manifest: SongArchiveManifest = {
        packageType: SONG_ARCHIVE_TYPE,
        formatVersion: SONG_ARCHIVE_FORMAT_VERSION,
        appVersion: app.getVersion(),
        exportedAt: Date.now(),
        songCount: normalizedSongs.length,
        englishCount,
        tagalogCount,
        uncategorizedCount
      }

      const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8')
      const songsBuf = Buffer.from(JSON.stringify(normalizedSongs, null, 2), 'utf8')

      const checksums: Record<string, ChecksumEntry> = {}
      checksums['manifest.json'] = await writer.addBuffer('manifest.json', manifestBuf)
      checksums['songs.json'] = await writer.addBuffer('songs.json', songsBuf)
      await writer.addBuffer(
        'integrity/checksums.json',
        Buffer.from(JSON.stringify(checksums, null, 2), 'utf8')
      )

      const totalBytes = await writer.finalize()
      return {
        canceled: false,
        success: true,
        filePath,
        songCount: normalizedSongs.length,
        totalBytes,
        error: null
      }
    } catch (error) {
      writer.destroy()
      await rm(filePath, { force: true }).catch(() => undefined)
      return {
        canceled: false,
        success: false,
        filePath: null,
        songCount: 0,
        totalBytes: 0,
        error: error instanceof Error ? error.message : 'Failed to export songs.'
      }
    }
  }

  public async inspectArchive(
    filePathOverride?: string | null,
    parentWindow?: BrowserWindow | null
  ): Promise<SongArchivePreview> {
    let filePath = filePathOverride ?? null
    if (!filePath) {
      const openOpts: Electron.OpenDialogOptions = {
        title: 'Select SELAH Song Package (.selahsongs)',
        properties: ['openFile'],
        filters: [{ name: 'SELAH Song Package', extensions: ['selahsongs'] }]
      }
      const result = parentWindow
        ? await dialog.showOpenDialog(parentWindow, openOpts)
        : await dialog.showOpenDialog(openOpts)
      if (result.canceled || result.filePaths.length === 0) {
        return {
          canceled: true,
          valid: false,
          filePath: null,
          formatVersion: null,
          appVersion: null,
          exportedAt: null,
          songCount: 0,
          englishCount: 0,
          tagalogCount: 0,
          uncategorizedCount: 0,
          duplicateCount: 0,
          totalBytes: 0,
          songs: [],
          warnings: [],
          error: null
        }
      }
      filePath = result.filePaths[0]
    }

    try {
      const parsed = await this.readAndValidateArchive(filePath)
      const existingSongs = this.songManager.getLoadResult().songs
      const existingById = new Map(existingSongs.map((s) => [s.id, s]))
      const existingByTitleArtist = new Map(
        existingSongs.map((s) => [normalizeTitleArtistKey(s.title, s.artist), s])
      )

      const warnings: string[] = []
      let englishCount = 0
      let tagalogCount = 0
      let uncategorizedCount = 0
      let duplicateCount = 0

      const items: SongArchiveSongItem[] = parsed.songs.map((song) => {
        const lang = normalizeLanguage(song.language)
        if (lang === 'english') englishCount += 1
        else if (lang === 'tagalog') tagalogCount += 1
        else uncategorizedCount += 1

        const byId = existingById.get(song.id)
        const byTitleArtist = existingByTitleArtist.get(
          normalizeTitleArtistKey(song.title, song.artist)
        )
        const match = byId ?? byTitleArtist ?? null
        const duplicateReason = byId ? 'id' : byTitleArtist ? 'title-artist' : null
        if (match) duplicateCount += 1

        return {
          id: song.id,
          title: song.title,
          artist: song.artist,
          language: lang,
          sectionCount: song.sections.length,
          isDuplicate: match !== null,
          duplicateReason,
          existingSongId: match?.id ?? null,
          existingTitle: match?.title ?? null
        }
      })

      if (duplicateCount > 0) {
        warnings.push(
          `${duplicateCount} duplicate song(s) detected. Choose Skip, Import as Copy, or Replace.`
        )
      }

      const st = await stat(filePath)
      return {
        canceled: false,
        valid: true,
        filePath,
        formatVersion: parsed.manifest.formatVersion,
        appVersion: parsed.manifest.appVersion,
        exportedAt: parsed.manifest.exportedAt,
        songCount: items.length,
        englishCount,
        tagalogCount,
        uncategorizedCount,
        duplicateCount,
        totalBytes: st.size,
        songs: items,
        warnings,
        error: null
      }
    } catch (error) {
      return {
        canceled: false,
        valid: false,
        filePath,
        formatVersion: null,
        appVersion: null,
        exportedAt: null,
        songCount: 0,
        englishCount: 0,
        tagalogCount: 0,
        uncategorizedCount: 0,
        duplicateCount: 0,
        totalBytes: 0,
        songs: [],
        warnings: [],
        error: error instanceof Error ? error.message : 'Invalid .selahsongs package.'
      }
    }
  }

  public async importSongs(options: SongImportOptions): Promise<SongImportResult> {
    if (options.resolution === 'replace' && !options.confirmReplace) {
      return {
        canceled: false,
        success: false,
        importedCount: 0,
        copiedCount: 0,
        replacedCount: 0,
        skippedCount: 0,
        failedCount: 0,
        errors: [],
        error: 'Explicit confirmation is required before replacing existing songs.'
      }
    }

    try {
      const parsed = await this.readAndValidateArchive(options.filePath)
      const existingSongs = this.songManager.getLoadResult().songs
      const existingById = new Map(existingSongs.map((s) => [s.id, s]))
      const existingByTitleArtist = new Map(
        existingSongs.map((s) => [normalizeTitleArtistKey(s.title, s.artist), s])
      )

      const selectedIdSet =
        options.songIds && options.songIds.length > 0 ? new Set(options.songIds) : null
      const targets = selectedIdSet
        ? parsed.songs.filter((song) => selectedIdSet.has(song.id))
        : parsed.songs

      let importedCount = 0
      let copiedCount = 0
      let replacedCount = 0
      let skippedCount = 0
      let failedCount = 0
      const errors: string[] = []

      for (const incoming of targets) {
        const match =
          existingById.get(incoming.id) ??
          existingByTitleArtist.get(normalizeTitleArtistKey(incoming.title, incoming.artist)) ??
          null

        let songToSave: Song
        if (match) {
          if (options.resolution === 'skip') {
            skippedCount += 1
            continue
          }
          if (options.resolution === 'copy') {
            const newSectionIdMap = new Map<string, string>()
            const copiedSections = incoming.sections.map((sec) => {
              const newId = randomUUID()
              newSectionIdMap.set(sec.id, newId)
              return { ...sec, id: newId }
            })
            songToSave = {
              ...incoming,
              id: randomUUID(),
              title: `${incoming.title} (Copy)`,
              language: normalizeLanguage(incoming.language),
              sections: copiedSections,
              presentationOrder: incoming.presentationOrder
                .map((oldId) => newSectionIdMap.get(oldId))
                .filter((id): id is string => Boolean(id)),
              createdAt: Date.now(),
              updatedAt: Date.now()
            }
          } else {
            // replace existing
            songToSave = {
              ...incoming,
              id: match.id,
              language: normalizeLanguage(incoming.language),
              updatedAt: Date.now()
            }
          }
        } else {
          songToSave = {
            ...incoming,
            language: normalizeLanguage(incoming.language),
            updatedAt: Date.now()
          }
        }

        const saveResult = await this.songManager.saveSong(songToSave)
        if (!saveResult.ok) {
          failedCount += 1
          errors.push(`"${incoming.title}": ${saveResult.error}`)
          continue
        }

        if (match) {
          if (options.resolution === 'copy') copiedCount += 1
          else replacedCount += 1
        } else {
          importedCount += 1
        }
        existingById.set(saveResult.song.id, saveResult.song)
        existingByTitleArtist.set(
          normalizeTitleArtistKey(saveResult.song.title, saveResult.song.artist),
          saveResult.song
        )
      }

      return {
        canceled: false,
        success: failedCount === 0,
        importedCount,
        copiedCount,
        replacedCount,
        skippedCount,
        failedCount,
        errors,
        error: failedCount > 0 ? `${failedCount} song(s) failed to import.` : null
      }
    } catch (error) {
      return {
        canceled: false,
        success: false,
        importedCount: 0,
        copiedCount: 0,
        replacedCount: 0,
        skippedCount: 0,
        failedCount: 0,
        errors: [],
        error: error instanceof Error ? error.message : 'Failed to import .selahsongs package.'
      }
    }
  }

  private async readAndValidateArchive(filePath: string): Promise<{
    manifest: SongArchiveManifest
    songs: Song[]
  }> {
    const { entries } = await readZipDirectory(filePath)
    if (entries.length === 0 || entries.length > MAX_SONGS_PER_ARCHIVE) {
      throw new Error('Invalid .selahsongs archive: unexpected entry count.')
    }

    const entryMap = new Map(entries.map((e) => [e.name, e]))
    const manifestEntry = entryMap.get('manifest.json')
    const songsEntry = entryMap.get('songs.json')
    const checksumEntry = entryMap.get('integrity/checksums.json')

    if (!manifestEntry || !songsEntry) {
      throw new Error('Invalid .selahsongs archive: missing manifest.json or songs.json.')
    }

    const manifestBuf = await readZipEntryBuffer(filePath, manifestEntry)
    const songsBuf = await readZipEntryBuffer(filePath, songsEntry)

    const manifest = JSON.parse(manifestBuf.toString('utf8')) as Partial<SongArchiveManifest>
    if (manifest.packageType !== SONG_ARCHIVE_TYPE) {
      throw new Error('Selected file is not a valid SELAH song package (.selahsongs).')
    }
    if (manifest.formatVersion !== SONG_ARCHIVE_FORMAT_VERSION) {
      throw new Error(`Unsupported .selahsongs format version: ${String(manifest.formatVersion)}.`)
    }

    if (checksumEntry) {
      const checksumBuf = await readZipEntryBuffer(filePath, checksumEntry)
      const checksums = JSON.parse(checksumBuf.toString('utf8')) as Record<string, ChecksumEntry>
      if (checksums['songs.json'] && sha256Buffer(songsBuf) !== checksums['songs.json'].sha256) {
        throw new Error('Archive integrity check failed for songs.json.')
      }
      if (
        checksums['manifest.json'] &&
        sha256Buffer(manifestBuf) !== checksums['manifest.json'].sha256
      ) {
        throw new Error('Archive integrity check failed for manifest.json.')
      }
    }

    const rawSongs = JSON.parse(songsBuf.toString('utf8'))
    if (!Array.isArray(rawSongs)) {
      throw new Error('Invalid .selahsongs archive: songs.json must be an array.')
    }
    if (rawSongs.length > MAX_SONGS_PER_ARCHIVE) {
      throw new Error('Invalid .selahsongs archive: exceeds maximum song limit.')
    }

    const songs = rawSongs.map(sanitizeIncomingSong).filter((s): s is Song => s !== null)
    return { manifest: manifest as SongArchiveManifest, songs }
  }
}
