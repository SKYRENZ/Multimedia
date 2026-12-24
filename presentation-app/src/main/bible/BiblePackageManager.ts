import { app, dialog, type BrowserWindow } from 'electron'
import { createHash } from 'crypto'
import { existsSync } from 'fs'
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  statfs,
  writeFile
} from 'fs/promises'
import { join, resolve } from 'path'
import { IPC_CHANNELS } from '../../shared/ipc'
import type {
  BibleDownloadProgress,
  BibleInstalledPackageInfo,
  BiblePackageActionResult,
  BibleStorageInfo
} from '../../shared/types'
import {
  validateTranslationMetadata,
  type BiblePackageDownloadService,
  type BibleProvider
} from './BibleProvider'

const PACKAGE_FORMAT_VERSION = 1
const MAX_PACKAGE_BYTES = 100 * 1024 * 1024 // 100 MB safety ceiling for JSON Bible package
const MIN_FREE_DISK_BYTES = 50 * 1024 * 1024 // 50 MB headroom

interface ManifestEntry {
  translationId: string
  fileName: string
  version: string
  sha256: string
  sizeBytes: number
  installedAt: number
}

interface BiblePackageManifest {
  schemaVersion: number
  packages: Record<string, ManifestEntry>
}

export function sanitizePackageFileName(translationId: string): string {
  const safe = translationId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  if (!safe || safe.length > 80) {
    throw new Error('Invalid Bible translation ID for local package storage.')
  }
  return `${safe}.json`
}

export interface ValidatedBiblePackage {
  valid: true
  translationId: string
  version: string
  sha256: string
  sizeBytes: number
  rawBuffer: Buffer
}

export type BiblePackageValidationResult = ValidatedBiblePackage | { valid: false; reason: string }

export function validateBiblePackageBuffer(rawBuffer: Buffer): BiblePackageValidationResult {
  if (rawBuffer.length === 0) {
    return { valid: false, reason: 'Bible package file is empty.' }
  }
  if (rawBuffer.length > MAX_PACKAGE_BYTES) {
    return { valid: false, reason: 'Bible package exceeds the 100 MB safety limit.' }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawBuffer.toString('utf-8'))
  } catch {
    return { valid: false, reason: 'Bible package is not valid JSON.' }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, reason: 'Bible package root must be a JSON object.' }
  }

  const obj = parsed as Record<string, unknown>
  if (
    obj.formatVersion !== undefined &&
    (typeof obj.formatVersion !== 'number' || obj.formatVersion > PACKAGE_FORMAT_VERSION)
  ) {
    return {
      valid: false,
      reason: `Unsupported Bible package format version: ${String(obj.formatVersion)}.`
    }
  }

  const meta = validateTranslationMetadata(obj.metadata, 'offline-local', {
    offlineAvailable: true,
    onlineAvailable: false
  })
  if (!meta) {
    return {
      valid: false,
      reason: 'Bible package is missing valid metadata (id and name are required).'
    }
  }

  if (!Array.isArray(obj.books) || obj.books.length === 0) {
    return { valid: false, reason: 'Bible package contains no books.' }
  }

  let validVerseCount = 0
  for (const bRaw of obj.books) {
    if (!bRaw || typeof bRaw !== 'object') continue
    const b = bRaw as Record<string, unknown>
    if (typeof b.id !== 'string' || typeof b.name !== 'string' || !Array.isArray(b.chapters)) {
      continue
    }
    for (const cRaw of b.chapters) {
      if (!cRaw || typeof cRaw !== 'object') continue
      const c = cRaw as Record<string, unknown>
      if (typeof c.number !== 'number' || !Array.isArray(c.verses)) continue
      for (const vRaw of c.verses) {
        if (!vRaw || typeof vRaw !== 'object') continue
        const v = vRaw as Record<string, unknown>
        if (typeof v.number === 'number' && typeof v.text === 'string') {
          validVerseCount += 1
        }
      }
    }
  }

  if (validVerseCount === 0) {
    return { valid: false, reason: 'Bible package contains no valid verses.' }
  }

  const sha256 = createHash('sha256').update(rawBuffer).digest('hex').toLowerCase()
  return {
    valid: true,
    translationId: meta.id,
    version: meta.installedVersion ?? '1.0.0',
    sha256,
    sizeBytes: rawBuffer.length,
    rawBuffer
  }
}

/**
 * Manages user-installed offline Bible translation packages under `<userData>/bibles/`.
 * Kept completely separate from Media Library, PPTX assets, and converter dependencies.
 */
export class BiblePackageManager implements BiblePackageDownloadService {
  private readonly baseDir: string
  private readonly packagesDir: string
  private readonly downloadsDir: string
  private readonly backupsDir: string
  private readonly manifestPath: string
  private manifest: BiblePackageManifest = { schemaVersion: 1, packages: {} }
  private activeControllers = new Map<string, AbortController>()
  private initialized = false

  constructor(
    private readonly getMainWindow: () => BrowserWindow | null,
    private readonly bundledIds: () => Set<string>,
    private readonly onLibraryChanged: () => Promise<void>,
    private readonly getOnlineProvider?: () => BibleProvider | undefined,
    baseDirOverride?: string
  ) {
    this.baseDir = baseDirOverride ?? join(app.getPath('userData'), 'bibles')
    this.packagesDir = this.baseDir
    this.downloadsDir = join(this.baseDir, 'downloads')
    this.backupsDir = join(this.baseDir, 'backups')
    this.manifestPath = join(this.baseDir, 'manifest.json')
  }

  public getPackagesDir(): string {
    return this.packagesDir
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return
    this.initialized = true
    await mkdir(this.packagesDir, { recursive: true })
    await mkdir(this.downloadsDir, { recursive: true })
    await mkdir(this.backupsDir, { recursive: true })
    await this.loadManifest()
  }

  public async getStorageInfo(): Promise<BibleStorageInfo> {
    await this.initialize()
    const bundled = this.bundledIds()
    const installedPackages: BibleInstalledPackageInfo[] = []
    let totalInstalledBytes = 0

    for (const [id, entry] of Object.entries(this.manifest.packages)) {
      const targetPath = join(this.packagesDir, entry.fileName)
      let sizeBytes = entry.sizeBytes
      try {
        const st = await stat(targetPath)
        if (st.isFile()) sizeBytes = st.size
      } catch {
        // Missing on disk — leave reported size as 0 so UI can flag if needed
        sizeBytes = 0
      }
      totalInstalledBytes += sizeBytes
      installedPackages.push({
        translationId: id,
        version: entry.version,
        sizeBytes,
        sha256: entry.sha256,
        installedAt: entry.installedAt,
        source: bundled.has(id) ? 'bundled' : 'user',
        removable: !bundled.has(id)
      })
    }

    let tempDownloadsBytes = 0
    try {
      const tempFiles = await readdir(this.downloadsDir)
      for (const f of tempFiles) {
        const st = await stat(join(this.downloadsDir, f)).catch(() => null)
        if (st?.isFile()) tempDownloadsBytes += st.size
      }
    } catch {
      tempDownloadsBytes = 0
    }

    let availableDiskBytes: number | null = null
    try {
      const info = await statfs(this.baseDir)
      availableDiskBytes = Number(info.bavail) * Number(info.bsize)
    } catch {
      availableDiskBytes = null
    }

    return {
      packagesDir: this.packagesDir,
      totalInstalledBytes,
      tempDownloadsBytes,
      availableDiskBytes,
      installedPackages
    }
  }

  public async importFromDialog(
    parentWindow: BrowserWindow | null
  ): Promise<BiblePackageActionResult> {
    await this.initialize()
    const validWindow = parentWindow && !parentWindow.isDestroyed() ? parentWindow : null
    const options: Electron.OpenDialogOptions = {
      title: 'Import Verified Offline Bible Package (.json)',
      filters: [{ name: 'Bible Package (*.json)', extensions: ['json'] }],
      properties: ['openFile']
    }
    const result = validWindow
      ? await dialog.showOpenDialog(validWindow, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true, storage: await this.getStorageInfo() }
    }

    const filePath = result.filePaths[0]
    try {
      const rawBuffer = await readFile(filePath)
      return await this.installFromBuffer(rawBuffer)
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to read selected Bible package.',
        storage: await this.getStorageInfo()
      }
    }
  }

  public async installFromBuffer(
    rawBuffer: Buffer,
    expectedSha256?: string
  ): Promise<BiblePackageActionResult> {
    await this.initialize()
    const validation = validateBiblePackageBuffer(rawBuffer)
    if (!validation.valid) {
      return {
        ok: false,
        error: validation.reason,
        storage: await this.getStorageInfo()
      }
    }

    if (expectedSha256 && validation.sha256 !== expectedSha256.trim().toLowerCase()) {
      return {
        ok: false,
        error: 'Bible package SHA-256 integrity check failed.',
        storage: await this.getStorageInfo()
      }
    }

    // Check free disk space
    try {
      const info = await statfs(this.baseDir)
      const freeBytes = Number(info.bavail) * Number(info.bsize)
      if (freeBytes < validation.sizeBytes + MIN_FREE_DISK_BYTES) {
        return {
          ok: false,
          error: 'Insufficient disk space to install this Bible translation package.',
          storage: await this.getStorageInfo()
        }
      }
    } catch {
      // Proceed if statfs is unsupported
    }

    const fileName = sanitizePackageFileName(validation.translationId)
    const destPath = resolve(this.packagesDir, fileName)
    if (!destPath.startsWith(resolve(this.packagesDir))) {
      return {
        ok: false,
        error: 'Rejected unsafe installation path.',
        storage: await this.getStorageInfo()
      }
    }

    const tmpPath = join(this.downloadsDir, `${fileName}.${Date.now()}.tmp`)
    const backupPath = join(this.backupsDir, `${fileName}.bak`)
    let hadExisting = false

    try {
      await writeFile(tmpPath, validation.rawBuffer)
      if (existsSync(destPath)) {
        hadExisting = true
        await copyFile(destPath, backupPath)
      }
      await rename(tmpPath, destPath)

      this.manifest.packages[validation.translationId] = {
        translationId: validation.translationId,
        fileName,
        version: validation.version,
        sha256: validation.sha256,
        sizeBytes: validation.sizeBytes,
        installedAt: Date.now()
      }
      await this.saveManifest()
      await this.onLibraryChanged()

      this.emitProgress({
        translationId: validation.translationId,
        status: 'installed',
        downloadedBytes: validation.sizeBytes,
        totalBytes: validation.sizeBytes,
        percent: 100
      })

      return {
        ok: true,
        translationId: validation.translationId,
        storage: await this.getStorageInfo()
      }
    } catch (err) {
      await rm(tmpPath, { force: true }).catch(() => undefined)
      if (hadExisting && existsSync(backupPath)) {
        await copyFile(backupPath, destPath).catch(() => undefined)
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to install Bible package.',
        storage: await this.getStorageInfo()
      }
    }
  }

  public async downloadTranslation(translationId: string): Promise<BiblePackageActionResult> {
    await this.initialize()
    if (this.activeControllers.has(translationId)) {
      return {
        ok: false,
        error: 'A download for this translation is already in progress.',
        storage: await this.getStorageInfo()
      }
    }

    if (!translationId.startsWith('helloao:')) {
      return {
        ok: false,
        error:
          'No licensed remote download source is configured for this translation. Import a verified local .json Bible package instead.',
        storage: await this.getStorageInfo()
      }
    }

    const provider = this.getOnlineProvider?.()
    if (!provider) {
      return {
        ok: false,
        error: 'Online Bible provider is unavailable.',
        storage: await this.getStorageInfo()
      }
    }

    const controller = new AbortController()
    this.activeControllers.set(translationId, controller)

    try {
      this.emitProgress({
        translationId,
        status: 'downloading',
        downloadedBytes: 0,
        totalBytes: 0,
        percent: 0
      })

      const allOnline = await provider.listTranslations()
      const meta = allOnline.find((t) => t.id === translationId)
      if (!meta) {
        throw new Error('Selected online translation was not found.')
      }

      const booksMeta = await provider.getBooks(translationId)
      if (booksMeta.length === 0) {
        throw new Error('No books were returned for this translation.')
      }

      const totalChapters = booksMeta.reduce((sum, b) => sum + b.chapters.length, 0)
      let completedChapters = 0
      const booksPayload: {
        id: string
        name: string
        chapters: { number: number; verses: { number: number; text: string }[] }[]
      }[] = []

      for (const book of booksMeta) {
        if (controller.signal.aborted) {
          return {
            ok: false,
            canceled: true,
            storage: await this.getStorageInfo()
          }
        }

        const chaptersPayload: { number: number; verses: { number: number; text: string }[] }[] = []
        const batchSize = 6
        for (let i = 0; i < book.chapters.length; i += batchSize) {
          if (controller.signal.aborted) {
            return {
              ok: false,
              canceled: true,
              storage: await this.getStorageInfo()
            }
          }
          const batch = book.chapters.slice(i, i + batchSize)
          const results = await Promise.all(
            batch.map((chNum) => provider.getChapter(translationId, book.id, chNum))
          )
          for (const ch of results) {
            if (ch && ch.verses.length > 0) {
              chaptersPayload.push({ number: ch.chapter, verses: ch.verses })
            }
          }
          completedChapters += batch.length
          this.emitProgress({
            translationId,
            status: 'downloading',
            downloadedBytes: completedChapters,
            totalBytes: totalChapters,
            percent: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0
          })
        }

        if (chaptersPayload.length > 0) {
          chaptersPayload.sort((a, b) => a.number - b.number)
          booksPayload.push({
            id: book.id,
            name: book.name,
            chapters: chaptersPayload
          })
        }
      }

      if (controller.signal.aborted) {
        return { ok: false, canceled: true, storage: await this.getStorageInfo() }
      }

      this.emitProgress({
        translationId,
        status: 'verifying',
        downloadedBytes: totalChapters,
        totalBytes: totalChapters,
        percent: 100
      })

      const localId = `offline-${translationId.replace(/^helloao:/, '')}`
      const packageObject = {
        formatVersion: PACKAGE_FORMAT_VERSION,
        metadata: {
          id: localId,
          name: meta.name,
          abbreviation: meta.abbreviation,
          language: meta.language,
          edition: meta.edition,
          source: meta.source || 'HelloAO Free Use Bible API',
          license: meta.license || 'Free Use Bible API license',
          description: meta.description,
          attribution: meta.attribution,
          offlineAvailable: true,
          onlineAvailable: false,
          installedVersion: meta.installedVersion ?? '1.0.0'
        },
        books: booksPayload
      }

      const rawBuffer = Buffer.from(JSON.stringify(packageObject), 'utf-8')
      const installRes = await this.installFromBuffer(rawBuffer)
      if (!installRes.ok) {
        this.emitProgress({
          translationId,
          status: 'failed',
          downloadedBytes: completedChapters,
          totalBytes: totalChapters,
          percent: null,
          error: installRes.error
        })
      }
      return installRes
    } catch (err) {
      if (controller.signal.aborted) {
        return { ok: false, canceled: true, storage: await this.getStorageInfo() }
      }
      const message = err instanceof Error ? err.message : 'Failed to download Bible translation.'
      this.emitProgress({
        translationId,
        status: 'failed',
        downloadedBytes: 0,
        totalBytes: 0,
        percent: null,
        error: message
      })
      return {
        ok: false,
        error: message,
        storage: await this.getStorageInfo()
      }
    } finally {
      this.activeControllers.delete(translationId)
    }
  }

  public cancelDownload(translationId: string): void {
    const controller = this.activeControllers.get(translationId)
    if (controller) {
      controller.abort()
      this.activeControllers.delete(translationId)
      this.emitProgress({
        translationId,
        status: 'cancelled',
        downloadedBytes: 0,
        totalBytes: 0,
        percent: null
      })
    }
  }

  public async validatePackage(packagePath: string): Promise<{ valid: boolean; reason?: string }> {
    try {
      const buf = await readFile(packagePath)
      const res = validateBiblePackageBuffer(buf)
      return res.valid ? { valid: true } : { valid: false, reason: res.reason }
    } catch (err) {
      return {
        valid: false,
        reason: err instanceof Error ? err.message : 'Could not read Bible package file.'
      }
    }
  }

  public async checkForUpdate(): Promise<{ updateAvailable: boolean; version?: string }> {
    return { updateAvailable: false }
  }

  public async removeTranslation(translationId: string): Promise<{ ok: boolean; error?: string }> {
    await this.initialize()
    if (this.bundledIds().has(translationId)) {
      return {
        ok: false,
        error: 'The built-in default Bible translation cannot be removed.'
      }
    }
    const entry = this.manifest.packages[translationId]
    if (!entry) {
      return { ok: false, error: 'Translation package is not managed by the installer.' }
    }
    const targetPath = resolve(this.packagesDir, entry.fileName)
    if (!targetPath.startsWith(resolve(this.packagesDir))) {
      return { ok: false, error: 'Rejected unsafe removal path.' }
    }

    await rm(targetPath, { force: true })
    delete this.manifest.packages[translationId]
    await this.saveManifest()
    await this.onLibraryChanged()
    return { ok: true }
  }

  public async getStorageUsageBytes(): Promise<number> {
    const info = await this.getStorageInfo()
    return info.totalInstalledBytes
  }

  private async loadManifest(): Promise<void> {
    try {
      const raw = await readFile(this.manifestPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<BiblePackageManifest>
      if (parsed && typeof parsed === 'object' && parsed.packages) {
        this.manifest = { schemaVersion: 1, packages: parsed.packages }
      }
    } catch {
      this.manifest = { schemaVersion: 1, packages: {} }
    }
  }

  private async saveManifest(): Promise<void> {
    const tmp = `${this.manifestPath}.tmp`
    await writeFile(tmp, JSON.stringify(this.manifest, null, 2), 'utf-8')
    await rename(tmp, this.manifestPath)
  }

  private emitProgress(progress: BibleDownloadProgress): void {
    const win = this.getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.BIBLE_DOWNLOAD_PROGRESS, progress)
    }
  }
}
