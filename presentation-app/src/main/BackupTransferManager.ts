import { app, BrowserWindow, dialog } from 'electron'
import { createHash, randomUUID } from 'crypto'
import { copyFile, mkdir, rm, stat } from 'fs/promises'
import { join } from 'path'
import type {
  BackupArchivePreview,
  BackupExportResult,
  BackupExportSummary,
  BackupRestoreMode,
  BackupRestoreResult,
  MediaAsset,
  MediaCollection,
  SavedPresentationRecord,
  Song
} from '../shared/types'
import type { MediaManager } from './MediaManager'
import {
  extractEntryToFileAndHash,
  readZipDirectory,
  readZipEntryBuffer,
  StreamingZipWriter,
  type ChecksumEntry
} from './MediaTransferManager'
import type { PresentationLibraryManager } from './PresentationLibraryManager'
import type { SettingsManager } from './SettingsManager'
import type { SongManager } from './SongManager'

const BACKUP_FORMAT_VERSION = 1
const BACKUP_PACKAGE_TYPE = 'selahbackup'

interface BackupManifest {
  packageType: 'selahbackup'
  formatVersion: number
  appVersion: string
  exportedAt: number
  songCount: number
  mediaCount: number
  presentationCount: number
  totalBytes: number
}

function sha256Buffer(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex')
}

/**
 * Creates and restores complete offline SELAH backups (.selahbackup) containing
 * Songs, Media Library assets/metadata, Saved Presentations, and safe user preferences.
 * Never includes auth tokens, private keys, temp caches, or debug logs.
 */
export class BackupTransferManager {
  constructor(
    private readonly songManager: SongManager,
    private readonly mediaManager: MediaManager,
    private readonly presentationLibraryManager: PresentationLibraryManager,
    private readonly settingsManager: SettingsManager
  ) {}

  public getSummary(): BackupExportSummary {
    const songs = this.songManager.getLoadResult().songs
    const mediaCatalog = this.mediaManager.getCatalog()
    const presentations = this.presentationLibraryManager.getSnapshot().presentations

    const imageCount = mediaCatalog.assets.filter((a) => a.kind === 'image').length
    const videoCount = mediaCatalog.assets.filter((a) => a.kind === 'video').length
    const mediaBytes = mediaCatalog.assets.reduce((acc, a) => acc + (a.byteSize || 0), 0)

    return {
      songCount: songs.length,
      imageCount,
      videoCount,
      presentationCount: presentations.length,
      totalBytes: mediaBytes
    }
  }

  public async exportBackup(parentWindow?: BrowserWindow | null): Promise<BackupExportResult> {
    const defaultName = `SELAH-Backup-${new Date().toISOString().slice(0, 10)}.selahbackup`
    const saveOpts: Electron.SaveDialogOptions = {
      title: 'Export Complete SELAH Backup (.selahbackup)',
      defaultPath: defaultName,
      filters: [{ name: 'SELAH Complete Backup', extensions: ['selahbackup'] }]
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
        mediaCount: 0,
        presentationCount: 0,
        totalBytes: 0,
        error: null
      }
    }

    const filePath = dialogResult.filePath.toLowerCase().endsWith('.selahbackup')
      ? dialogResult.filePath
      : `${dialogResult.filePath}.selahbackup`

    return this.writeBackupToFile(filePath)
  }

  public async writeBackupToFile(filePath: string): Promise<BackupExportResult> {
    const writer = new StreamingZipWriter(filePath)
    try {
      const songs = this.songManager.getLoadResult().songs
      const mediaCatalog = this.mediaManager.getCatalog()
      const presSnapshot = this.presentationLibraryManager.getSnapshot()
      const settings = this.settingsManager.getSettings()

      const safePreferences = {
        shortcuts: settings.shortcuts,
        clearBackgroundColor: settings.clearBackgroundColor,
        workspace: settings.workspace
      }

      const presentations: SavedPresentationRecord[] = []
      for (const meta of presSnapshot.presentations) {
        const loaded = await this.presentationLibraryManager.loadPresentation(meta.id)
        if (loaded.ok && loaded.record) {
          presentations.push(loaded.record)
        }
      }

      const checksums: Record<string, ChecksumEntry> = {}
      const songsBuf = Buffer.from(JSON.stringify(songs, null, 2), 'utf8')
      const mediaCatalogBuf = Buffer.from(JSON.stringify(mediaCatalog, null, 2), 'utf8')
      const presentationsBuf = Buffer.from(JSON.stringify(presentations, null, 2), 'utf8')
      const prefsBuf = Buffer.from(JSON.stringify(safePreferences, null, 2), 'utf8')

      checksums['songs/songs.json'] = await writer.addBuffer('songs/songs.json', songsBuf)
      checksums['media/catalog.json'] = await writer.addBuffer(
        'media/catalog.json',
        mediaCatalogBuf
      )
      checksums['presentations/decks.json'] = await writer.addBuffer(
        'presentations/decks.json',
        presentationsBuf
      )
      checksums['settings/preferences.json'] = await writer.addBuffer(
        'settings/preferences.json',
        prefsBuf
      )

      let mediaAddedCount = 0
      for (const asset of mediaCatalog.assets) {
        const assetPath = this.mediaManager.resolveMediaAssetPath(asset)
        try {
          const st = await stat(assetPath)
          if (!st.isFile()) continue
          const entryName = `media/${asset.kind === 'video' ? 'videos' : 'images'}/${asset.id}`
          checksums[entryName] = await writer.addFile(entryName, assetPath, () => false)
          mediaAddedCount += 1
        } catch {
          // Skip missing source file gracefully
        }
      }

      const manifest: BackupManifest = {
        packageType: BACKUP_PACKAGE_TYPE,
        formatVersion: BACKUP_FORMAT_VERSION,
        appVersion: app.getVersion(),
        exportedAt: Date.now(),
        songCount: songs.length,
        mediaCount: mediaAddedCount,
        presentationCount: presentations.length,
        totalBytes: mediaCatalog.assets.reduce((sum, a) => sum + (a.byteSize || 0), 0)
      }

      checksums['manifest.json'] = await writer.addBuffer(
        'manifest.json',
        Buffer.from(JSON.stringify(manifest, null, 2), 'utf8')
      )
      await writer.addBuffer(
        'integrity/checksums.json',
        Buffer.from(JSON.stringify(checksums, null, 2), 'utf8')
      )

      const totalBytes = await writer.finalize()
      return {
        canceled: false,
        success: true,
        filePath,
        songCount: songs.length,
        mediaCount: mediaAddedCount,
        presentationCount: presentations.length,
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
        mediaCount: 0,
        presentationCount: 0,
        totalBytes: 0,
        error: error instanceof Error ? error.message : 'Failed to create SELAH backup.'
      }
    }
  }

  public async inspectBackup(
    filePathOverride?: string | null,
    parentWindow?: BrowserWindow | null
  ): Promise<BackupArchivePreview> {
    let filePath = filePathOverride ?? null
    if (!filePath) {
      const openOpts: Electron.OpenDialogOptions = {
        title: 'Select SELAH Complete Backup (.selahbackup)',
        properties: ['openFile'],
        filters: [{ name: 'SELAH Complete Backup', extensions: ['selahbackup'] }]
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
          mediaCount: 0,
          presentationCount: 0,
          totalBytes: 0,
          warnings: [],
          error: null
        }
      }
      filePath = result.filePaths[0]
    }

    try {
      const { entries } = await readZipDirectory(filePath)
      const entryMap = new Map(entries.map((e) => [e.name, e]))
      const manifestEntry = entryMap.get('manifest.json')
      if (!manifestEntry) {
        throw new Error('Invalid .selahbackup archive: missing manifest.json.')
      }

      const manifestBuf = await readZipEntryBuffer(filePath, manifestEntry)
      const manifest = JSON.parse(manifestBuf.toString('utf8')) as Partial<BackupManifest>
      if (manifest.packageType !== BACKUP_PACKAGE_TYPE) {
        throw new Error('Selected file is not a valid SELAH backup (.selahbackup).')
      }
      if (manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
        throw new Error(
          `Unsupported .selahbackup format version: ${String(manifest.formatVersion)}.`
        )
      }

      const st = await stat(filePath)
      const warnings: string[] = []
      if (!entryMap.has('songs/songs.json')) warnings.push('Backup does not contain songs data.')
      if (!entryMap.has('media/catalog.json')) warnings.push('Backup does not contain media data.')
      if (!entryMap.has('presentations/decks.json')) {
        warnings.push('Backup does not contain saved presentations.')
      }

      return {
        canceled: false,
        valid: true,
        filePath,
        formatVersion: manifest.formatVersion,
        appVersion: manifest.appVersion ?? null,
        exportedAt: manifest.exportedAt ?? null,
        songCount: typeof manifest.songCount === 'number' ? manifest.songCount : 0,
        mediaCount: typeof manifest.mediaCount === 'number' ? manifest.mediaCount : 0,
        presentationCount:
          typeof manifest.presentationCount === 'number' ? manifest.presentationCount : 0,
        totalBytes: st.size,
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
        mediaCount: 0,
        presentationCount: 0,
        totalBytes: 0,
        warnings: [],
        error: error instanceof Error ? error.message : 'Invalid .selahbackup archive.'
      }
    }
  }

  public async restoreBackup(
    filePath: string,
    mode: BackupRestoreMode,
    confirmReplace = false
  ): Promise<BackupRestoreResult> {
    if (mode === 'replace' && !confirmReplace) {
      return {
        canceled: false,
        success: false,
        mode,
        safetyBackupPath: null,
        songsRestored: 0,
        mediaRestored: 0,
        presentationsRestored: 0,
        errors: [],
        error: 'Explicit confirmation is required before replacing existing libraries.'
      }
    }

    let safetyBackupPath: string | null = null
    const stagingDir = join(app.getPath('temp'), `selah-restore-${randomUUID()}`)
    const errors: string[] = []
    let songsRestored = 0
    let mediaRestored = 0
    let presentationsRestored = 0

    try {
      // 1. Validate archive BEFORE touching any user data
      const { entries } = await readZipDirectory(filePath)
      const entryMap = new Map(entries.map((e) => [e.name, e]))
      const manifestEntry = entryMap.get('manifest.json')
      if (!manifestEntry) {
        throw new Error('Invalid .selahbackup archive: missing manifest.json.')
      }
      const manifest = JSON.parse(
        (await readZipEntryBuffer(filePath, manifestEntry)).toString('utf8')
      ) as Partial<BackupManifest>
      if (
        manifest.packageType !== BACKUP_PACKAGE_TYPE ||
        manifest.formatVersion !== BACKUP_FORMAT_VERSION
      ) {
        throw new Error('Unsupported or invalid .selahbackup archive.')
      }

      const checksumEntry = entryMap.get('integrity/checksums.json')
      const checksums: Record<string, ChecksumEntry> = checksumEntry
        ? (JSON.parse(
            (await readZipEntryBuffer(filePath, checksumEntry)).toString('utf8')
          ) as Record<string, ChecksumEntry>)
        : {}

      // 2. For destructive REPLACE, create a verified safety backup first
      if (mode === 'replace') {
        const backupsDir = join(app.getPath('userData'), 'backups')
        await mkdir(backupsDir, { recursive: true })
        safetyBackupPath = join(
          backupsDir,
          `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.selahbackup`
        )
        const safetyResult = await this.writeBackupToFile(safetyBackupPath)
        if (!safetyResult.success) {
          throw new Error(
            `Safety backup failed (${safetyResult.error ?? 'unknown error'}). Replacement aborted.`
          )
        }
      }

      // 3. Stage extracted data
      await mkdir(stagingDir, { recursive: true })

      // Restore Songs
      const songsEntry = entryMap.get('songs/songs.json')
      if (songsEntry) {
        const songsBuf = await readZipEntryBuffer(filePath, songsEntry)
        if (
          checksums['songs/songs.json'] &&
          sha256Buffer(songsBuf) !== checksums['songs/songs.json'].sha256
        ) {
          throw new Error('Integrity verification failed for songs/songs.json.')
        }
        const incomingSongs = JSON.parse(songsBuf.toString('utf8')) as Song[]
        if (Array.isArray(incomingSongs)) {
          if (mode === 'replace') {
            const existingIds = this.songManager.getLoadResult().songs.map((s) => s.id)
            for (const id of existingIds) {
              await this.songManager.deleteSong(id)
            }
          }
          const existingIdSet = new Set(this.songManager.getLoadResult().songs.map((s) => s.id))
          for (const song of incomingSongs) {
            if (mode === 'merge' && existingIdSet.has(song.id)) continue
            const saved = await this.songManager.saveSong(song)
            if (saved.ok) songsRestored += 1
            else errors.push(`Song "${song.title}": ${saved.error}`)
          }
        }
      }

      // Restore Media Library
      const mediaCatalogEntry = entryMap.get('media/catalog.json')
      if (mediaCatalogEntry) {
        const mediaBuf = await readZipEntryBuffer(filePath, mediaCatalogEntry)
        if (
          checksums['media/catalog.json'] &&
          sha256Buffer(mediaBuf) !== checksums['media/catalog.json'].sha256
        ) {
          throw new Error('Integrity verification failed for media/catalog.json.')
        }
        const incomingCatalog = JSON.parse(mediaBuf.toString('utf8')) as {
          assets?: MediaAsset[]
          collections?: MediaCollection[]
        }
        const mediaStageImages = join(stagingDir, 'images')
        const mediaStageVideos = join(stagingDir, 'videos')
        await mkdir(mediaStageImages, { recursive: true })
        await mkdir(mediaStageVideos, { recursive: true })

        const extractedAssets: MediaAsset[] = []
        for (const asset of incomingCatalog.assets ?? []) {
          const entryName = `media/${asset.kind === 'video' ? 'videos' : 'images'}/${asset.id}`
          const zipEntry = entryMap.get(entryName)
          if (!zipEntry) continue
          const destPath = join(
            asset.kind === 'video' ? mediaStageVideos : mediaStageImages,
            asset.id
          )
          const hash = await extractEntryToFileAndHash(filePath, zipEntry, destPath)
          if (checksums[entryName] && hash.sha256 !== checksums[entryName].sha256) {
            throw new Error(`Integrity verification failed for media asset ${asset.id}.`)
          }
          extractedAssets.push(asset)
        }

        const transferPaths = this.mediaManager.getTransferPaths()
        await mkdir(transferPaths.imagesDir, { recursive: true })
        await mkdir(transferPaths.videosDir, { recursive: true })

        for (const asset of extractedAssets) {
          const srcPath = join(
            asset.kind === 'video' ? mediaStageVideos : mediaStageImages,
            asset.id
          )
          const destPath = this.mediaManager.resolveMediaAssetPath(asset)
          await copyFile(srcPath, destPath)
        }

        const currentCatalog = this.mediaManager.getCatalog()
        const existingShaSet = new Set(currentCatalog.assets.map((a) => a.sha256))
        const existingColIds = new Set(currentCatalog.collections.map((c) => c.id))
        const mergedAssets =
          mode === 'replace'
            ? extractedAssets
            : [
                ...currentCatalog.assets,
                ...extractedAssets.filter((a) => !existingShaSet.has(a.sha256))
              ]
        const mergedCollections =
          mode === 'replace'
            ? (incomingCatalog.collections ?? [])
            : [
                ...currentCatalog.collections,
                ...(incomingCatalog.collections ?? []).filter((c) => !existingColIds.has(c.id))
              ]

        await this.mediaManager.applyTransferredLibrary({
          mode: mode === 'replace' ? 'replace' : 'merge',
          assets: mergedAssets,
          collections: mergedCollections
        })
        mediaRestored = extractedAssets.length
      }

      // Restore Saved Presentations
      const decksEntry = entryMap.get('presentations/decks.json')
      if (decksEntry) {
        const decksBuf = await readZipEntryBuffer(filePath, decksEntry)
        if (
          checksums['presentations/decks.json'] &&
          sha256Buffer(decksBuf) !== checksums['presentations/decks.json'].sha256
        ) {
          throw new Error('Integrity verification failed for presentations/decks.json.')
        }
        const incomingDecks = JSON.parse(decksBuf.toString('utf8')) as SavedPresentationRecord[]
        if (Array.isArray(incomingDecks)) {
          const existingIds = new Set(
            this.presentationLibraryManager.getSnapshot().presentations.map((p) => p.id)
          )
          for (const deck of incomingDecks) {
            if (mode === 'merge' && existingIds.has(deck.id)) continue
            const saveRes = await this.presentationLibraryManager.savePresentation({
              id: mode === 'merge' ? undefined : deck.id,
              name: deck.name,
              description: deck.description,
              category: deck.category,
              tags: deck.tags,
              favorite: deck.favorite,
              slides: deck.slides,
              presentationStyle: deck.presentationStyle
            })
            if (saveRes.ok) presentationsRestored += 1
            else errors.push(`Presentation "${deck.name}": ${saveRes.error}`)
          }
        }
      }

      // Restore Safe Preferences
      const prefsEntry = entryMap.get('settings/preferences.json')
      if (prefsEntry) {
        const prefsBuf = await readZipEntryBuffer(filePath, prefsEntry)
        if (
          checksums['settings/preferences.json'] &&
          sha256Buffer(prefsBuf) !== checksums['settings/preferences.json'].sha256
        ) {
          throw new Error('Integrity verification failed for settings/preferences.json.')
        }
        const prefs = JSON.parse(prefsBuf.toString('utf8')) as Record<string, unknown>
        if (prefs && typeof prefs === 'object' && mode === 'replace') {
          await this.settingsManager.updateSettings({
            clearBackgroundColor:
              typeof prefs.clearBackgroundColor === 'string'
                ? prefs.clearBackgroundColor
                : undefined,
            workspace: prefs.workspace as ReturnType<SettingsManager['getSettings']>['workspace']
          })
        }
      }

      return {
        canceled: false,
        success: errors.length === 0,
        mode,
        safetyBackupPath,
        songsRestored,
        mediaRestored,
        presentationsRestored,
        errors,
        error: errors.length > 0 ? `${errors.length} item(s) had warnings during restore.` : null
      }
    } catch (error) {
      return {
        canceled: false,
        success: false,
        mode,
        safetyBackupPath,
        songsRestored,
        mediaRestored,
        presentationsRestored,
        errors,
        error: error instanceof Error ? error.message : 'Failed to restore SELAH backup.'
      }
    } finally {
      await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
}
