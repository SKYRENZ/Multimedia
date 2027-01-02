import { app, BrowserWindow, dialog, nativeImage, protocol } from 'electron'
import { createHash, randomUUID } from 'crypto'
import { debugManager } from './DebugManager'
import { createReadStream } from 'fs'
import {
  copyFile,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile
} from 'fs/promises'
import { basename, extname, join } from 'path'
import { Readable } from 'stream'
import {
  ALL_MEDIA_EXTENSIONS,
  FORMAT_BY_MIME,
  IMAGE_EXTENSIONS,
  isSupportedExtension,
  VIDEO_EXTENSIONS
} from '../shared/mediaFormats'
import type {
  FailedMediaItem,
  ImportMediaResult,
  MediaAsset,
  MediaAssetPatch,
  MediaCatalogResult,
  MediaCatalogSnapshot,
  MediaCollection,
  MediaKind,
  MediaStorageStats,
  SkippedMediaItem,
  Slide,
  SupportedImageMime,
  SupportedMediaMime
} from '../shared/types'

const THUMBNAIL_WIDTH = 320
const PROBE_TIMEOUT_MS = 10_000

interface CatalogFileV2 {
  version: 2
  assets: MediaAsset[]
  collections: MediaCollection[]
}

interface ProbeResult {
  ok: boolean
  width: number | null
  height: number | null
  duration: number | null
  thumbnailDataUrl: string | null
  error?: string
}

interface StagingEntry {
  filePath: string
  mimeType: SupportedMediaMime
}

function logDevError(operation: string, stage: string, identifier: string, error: unknown): void {
  if (app.isPackaged) return
  const err = error as NodeJS.ErrnoException | undefined
  debugManager.record({
    level: 'error',
    source: 'MediaManager',
    functionName: operation,
    operation,
    stage,
    message: `${identifier}: ${err?.message ?? String(error)}`,
    error
  })
  console.error('[MediaManager]', {
    operation,
    stage,
    identifier,
    code: err?.code ?? 'UNKNOWN',
    message: err?.message ?? String(error)
  })
}

function formatUserFsError(fileName: string, error: unknown, defaultMessage: string): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  switch (code) {
    case 'ENOSPC':
      return `Insufficient disk space while importing "${fileName}".`
    case 'EACCES':
    case 'EPERM':
      return `Unable to access "${fileName}" due to file permissions.`
    case 'ENOENT':
      return `"${fileName}" could not be found.`
    case 'EBUSY':
      return `"${fileName}" is currently in use by another program.`
    default:
      return defaultMessage
  }
}

function detectMediaHeader(
  header: Buffer
): { kind: MediaKind; mimeType: SupportedMediaMime } | null {
  if (header.length < 12) return null

  // Reject common executable signatures explicitly (MZ, ELF, Mach-O, Shebang)
  if (
    (header[0] === 0x4d && header[1] === 0x5a) ||
    (header[0] === 0x7f && header[1] === 0x45 && header[2] === 0x4c && header[3] === 0x46) ||
    (header[0] === 0x23 && header[1] === 0x21)
  ) {
    return null
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return { kind: 'image', mimeType: 'image/png' }
  }

  // JPEG: FF D8 FF
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return { kind: 'image', mimeType: 'image/jpeg' }
  }

  // WebP: RIFF....WEBP
  if (
    header.subarray(0, 4).toString('ascii') === 'RIFF' &&
    header.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { kind: 'image', mimeType: 'image/webp' }
  }

  // GIF: GIF87a or GIF89a
  const gifSig = header.subarray(0, 6).toString('ascii')
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { kind: 'image', mimeType: 'image/gif' }
  }

  // BMP: 42 4D ("BM")
  if (header[0] === 0x42 && header[1] === 0x4d) {
    return { kind: 'image', mimeType: 'image/bmp' }
  }

  // ISO BMFF (AVIF, MP4, MOV): ....ftyp<brand>
  if (header.subarray(4, 8).toString('ascii') === 'ftyp') {
    const majorBrand = header.subarray(8, 12).toString('ascii')
    const brandsWindow = header.subarray(8, Math.min(header.length, 32)).toString('ascii')

    if (majorBrand === 'avif' || majorBrand === 'avis' || brandsWindow.includes('avif')) {
      return { kind: 'image', mimeType: 'image/avif' }
    }
    if (majorBrand === 'qt  ') {
      return { kind: 'video', mimeType: 'video/quicktime' }
    }
    return { kind: 'video', mimeType: 'video/mp4' }
  }

  // WebM / EBML: 1A 45 DF A3
  if (header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3) {
    return { kind: 'video', mimeType: 'video/webm' }
  }

  return null
}

async function readHeaderBytes(filePath: string, length = 32): Promise<Buffer> {
  const fh = await open(filePath, 'r')
  try {
    const buf = Buffer.alloc(length)
    const { bytesRead } = await fh.read(buf, 0, length, 0)
    return buf.subarray(0, bytesRead)
  } finally {
    await fh.close()
  }
}

async function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

function isValidUuidLike(id: string): boolean {
  return /^[a-zA-Z0-9_-]{8,64}$/.test(id)
}

function buildFileReference(kind: MediaKind, id: string, mimeType: SupportedMediaMime): string {
  const folder = kind === 'video' ? 'videos' : 'images'
  return `${folder}/${id}.${FORMAT_BY_MIME[mimeType].canonicalExtension}`
}

async function measureDirectoryBytes(dirPath: string): Promise<number> {
  try {
    const entries = await readdir(dirPath)
    let total = 0
    for (const entry of entries) {
      try {
        const st = await stat(join(dirPath, entry))
        if (st.isFile()) {
          total += st.size
        }
      } catch {
        // Ignore transient file stat error
      }
    }
    return total
  } catch {
    return 0
  }
}

function migrateLegacyAsset(raw: Record<string, unknown>): MediaAsset | null {
  if (typeof raw.id !== 'string' || !isValidUuidLike(raw.id)) return null
  const mimeType = raw.mimeType as SupportedImageMime
  const spec = FORMAT_BY_MIME[mimeType]
  if (!spec) return null
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Imported Image'

  return {
    id: raw.id,
    kind: 'image',
    storageMode: 'managed',
    fileReference: buildFileReference('image', raw.id, mimeType),
    originalFilename: name,
    displayName: name,
    format: spec.formatLabel,
    mimeType,
    width: typeof raw.width === 'number' ? raw.width : null,
    height: typeof raw.height === 'number' ? raw.height : null,
    duration: null,
    byteSize: typeof raw.byteSize === 'number' ? raw.byteSize : 0,
    sha256: typeof raw.sha256 === 'string' ? raw.sha256 : '',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    tags: [],
    collectionIds: [],
    isFavorite: false
  }
}

function sanitizeV2Asset(raw: unknown, validCollectionIds: Set<string>): MediaAsset | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || !isValidUuidLike(obj.id)) return null
  const mimeType = obj.mimeType as SupportedMediaMime
  const spec = FORMAT_BY_MIME[mimeType]
  if (!spec) return null

  const kind: MediaKind = spec.kind
  const originalFilename =
    typeof obj.originalFilename === 'string' && obj.originalFilename.trim()
      ? obj.originalFilename
      : 'Media Asset'
  const displayName =
    typeof obj.displayName === 'string' && obj.displayName.trim()
      ? obj.displayName
      : originalFilename

  return {
    id: obj.id,
    kind,
    storageMode: obj.storageMode === 'linked' ? 'linked' : 'managed',
    fileReference:
      typeof obj.fileReference === 'string' && obj.fileReference.trim()
        ? obj.fileReference
        : buildFileReference(kind, obj.id, mimeType),
    originalFilename,
    displayName,
    format: typeof obj.format === 'string' ? obj.format : spec.formatLabel,
    mimeType,
    width: typeof obj.width === 'number' ? obj.width : null,
    height: typeof obj.height === 'number' ? obj.height : null,
    duration: typeof obj.duration === 'number' ? obj.duration : null,
    byteSize: typeof obj.byteSize === 'number' ? obj.byteSize : 0,
    sha256: typeof obj.sha256 === 'string' ? obj.sha256 : '',
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    tags: Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [],
    collectionIds: Array.isArray(obj.collectionIds)
      ? obj.collectionIds.filter(
          (id): id is string => typeof id === 'string' && validCollectionIds.has(id)
        )
      : [],
    isFavorite: Boolean(obj.isFavorite)
  }
}

/**
 * Manages imported images & videos in Electron's userData/media directory:
 * - media/images/     (permanent managed images)
 * - media/videos/     (permanent managed videos)
 * - media/thumbnails/ (temporary rebuildable static thumbnail cache)
 * - media/catalog.json
 */
export class MediaManager {
  private baseDir = ''
  private imagesDir = ''
  private videosDir = ''
  private thumbnailsDir = ''
  private legacyAssetsDir = ''
  private legacyThumbsDir = ''
  private catalogPath = ''
  private backupPath = ''
  private assets: MediaAsset[] = []
  private collections: MediaCollection[] = []
  private writeBlocked = false
  private writeQueue: Promise<void> = Promise.resolve()
  private stagingMap = new Map<string, StagingEntry>()
  private pendingVideoThumbs = new Map<string, Promise<Buffer | null>>()
  private probeWindow: BrowserWindow | null = null
  private pptxResolver:
    ((kind: 'pptx' | 'pptx-thumb', id: string, slideNum: string) => string | null) | null = null
  private libraryThumbResolver: ((id: string) => string | null) | null = null
  private storageStats: MediaStorageStats = {
    totalMediaBytes: 0,
    imageBytes: 0,
    videoBytes: 0,
    cacheBytes: 0,
    imageCount: 0,
    videoCount: 0
  }
  private initialized = false

  public static registerScheme(): void {
    protocol.registerSchemesAsPrivileged([
      {
        scheme: 'stage-media',
        privileges: {
          standard: true,
          secure: true,
          supportFetchAPI: true,
          corsEnabled: true,
          stream: true,
          bypassCSP: false
        }
      }
    ])
  }

  public async initialize(userDataDirOverride?: string, registerProtocol = true): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.baseDir = join(userDataDirOverride ?? app.getPath('userData'), 'media')
    this.imagesDir = join(this.baseDir, 'images')
    this.videosDir = join(this.baseDir, 'videos')
    this.thumbnailsDir = join(this.baseDir, 'thumbnails')
    this.legacyAssetsDir = join(this.baseDir, 'assets')
    this.legacyThumbsDir = join(this.baseDir, 'thumbs')
    this.catalogPath = join(this.baseDir, 'catalog.json')
    this.backupPath = join(this.baseDir, 'catalog.bak.json')

    await this.ensureDirectories()
    await this.loadAndMigrateCatalog()
    await this.migrateLegacyDirectories()
    await this.refreshStorageStats()

    if (registerProtocol) {
      protocol.handle('stage-media', async (request) => {
        return this.handleMediaRequest(request)
      })
    }
  }

  public setPptxResolver(
    resolver: (kind: 'pptx' | 'pptx-thumb', id: string, slideNum: string) => string | null
  ): void {
    this.pptxResolver = resolver
  }

  public setLibraryThumbResolver(resolver: (id: string) => string | null): void {
    this.libraryThumbResolver = resolver
  }

  public dispose(): void {
    this.stagingMap.clear()
    if (this.probeWindow && !this.probeWindow.isDestroyed()) {
      this.probeWindow.destroy()
    }
    this.probeWindow = null
  }

  public getCatalog(): MediaCatalogSnapshot {
    return {
      assets: this.assets.map((a) => ({
        ...a,
        tags: [...a.tags],
        collectionIds: [...a.collectionIds]
      })),
      collections: this.collections.map((c) => ({ ...c })),
      storage: { ...this.storageStats }
    }
  }

  public async importWithDialog(
    parentWindow: BrowserWindow | null,
    targetCollectionId?: string | null
  ): Promise<ImportMediaResult> {
    const operationId = randomUUID().slice(0, 8)
    debugManager.setOperation({
      operation: 'Media Import',
      status: 'running',
      startedAt: Date.now(),
      failedStage: null,
      detail: `op=${operationId}`
    })
    debugManager.setIpc({
      channel: 'media:import',
      requestStatus: 'Received',
      responseStatus: 'Pending'
    })
    debugManager.record({
      level: 'event',
      source: 'MediaManager',
      functionName: 'importWithDialog',
      operation: 'Media Import',
      stage: 'IPC handler executed',
      message: `Import handler started (op=${operationId})`
    })

    try {
      await this.ensureDirectories()
    } catch (error) {
      logDevError('import', 'ensureDirectories', operationId, error)
      return {
        success: false,
        canceled: false,
        totalSelected: 0,
        importedAssets: [],
        skippedAssets: [],
        failedFiles: [],
        errors: ['Failed to create media storage directory.'],
        catalog: this.getCatalog()
      }
    }

    let dialogResult: Electron.OpenDialogReturnValue
    try {
      const dialogOptions: Electron.OpenDialogOptions = {
        title: 'Import Media',
        filters: [
          { name: 'All Supported Media', extensions: ALL_MEDIA_EXTENSIONS },
          { name: 'Images', extensions: IMAGE_EXTENSIONS },
          { name: 'Videos', extensions: VIDEO_EXTENSIONS }
        ],
        properties: ['openFile', 'multiSelections']
      }
      const validWindow = parentWindow && !parentWindow.isDestroyed() ? parentWindow : null
      debugManager.record({
        level: 'event',
        source: 'MediaManager',
        functionName: 'importWithDialog',
        operation: 'Media Import',
        stage: 'File dialog opened',
        message: 'Opening native file selector'
      })
      dialogResult = validWindow
        ? await dialog.showOpenDialog(validWindow, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions)
    } catch (error) {
      logDevError('import', 'showOpenDialog', operationId, error)
      debugManager.setOperation({ status: 'failed', failedStage: 'File dialog opened' })
      return {
        success: false,
        canceled: false,
        totalSelected: 0,
        importedAssets: [],
        skippedAssets: [],
        failedFiles: [],
        errors: ['Unable to open the file selector dialog.'],
        catalog: this.getCatalog()
      }
    }

    if (
      dialogResult.canceled ||
      !Array.isArray(dialogResult.filePaths) ||
      dialogResult.filePaths.length === 0
    ) {
      debugManager.record({
        level: 'event',
        source: 'MediaManager',
        functionName: 'importWithDialog',
        operation: 'Media Import',
        stage: 'File selection completed',
        message: 'File dialog canceled by user'
      })
      debugManager.setOperation({ status: 'idle', failedStage: null })
      debugManager.setIpc({
        responseStatus: 'Canceled',
        responseStructure: 'ImportMediaResult(canceled)'
      })
      return {
        success: true,
        canceled: true,
        totalSelected: 0,
        importedAssets: [],
        skippedAssets: [],
        failedFiles: [],
        errors: [],
        catalog: this.getCatalog()
      }
    }

    debugManager.record({
      level: 'event',
      source: 'MediaManager',
      functionName: 'importWithDialog',
      operation: 'Media Import',
      stage: 'File selection completed',
      message: `Selected ${dialogResult.filePaths.length} file(s)`
    })
    return this.importFilePaths(dialogResult.filePaths, targetCollectionId, operationId)
  }

  public async importFilePaths(
    filePaths: string[],
    targetCollectionId?: string | null,
    operationId = randomUUID().slice(0, 8)
  ): Promise<ImportMediaResult> {
    const buildResult = (params: {
      success: boolean
      canceled: boolean
      totalSelected: number
      importedAssets: MediaAsset[]
      skippedAssets: SkippedMediaItem[]
      failedFiles: FailedMediaItem[]
      errors: string[]
    }): ImportMediaResult => ({
      ...params,
      catalog: this.getCatalog()
    })

    try {
      await this.ensureDirectories()
    } catch (error) {
      logDevError('import', 'ensureDirectories', operationId, error)
      return buildResult({
        success: false,
        canceled: false,
        totalSelected: filePaths.length,
        importedAssets: [],
        skippedAssets: [],
        failedFiles: [],
        errors: ['Failed to create media storage directory.']
      })
    }

    const validCollectionId =
      targetCollectionId && this.collections.some((c) => c.id === targetCollectionId)
        ? targetCollectionId
        : null

    const importedAssets: MediaAsset[] = []
    const skippedAssets: SkippedMediaItem[] = []
    const failedFiles: FailedMediaItem[] = []
    const errors: string[] = []
    const writtenFilesToRollback: string[] = []

    for (const filePath of filePaths) {
      const fileName = basename(filePath)
      const extWithDot = extname(filePath)
      const ext = extWithDot.replace(/^\./, '').toLowerCase()
      let stage = 'stat'

      try {
        if (!ext || !isSupportedExtension(ext)) {
          const reason = 'Unsupported file extension.'
          failedFiles.push({ filename: fileName, reason })
          errors.push(`"${fileName}": ${reason}`)
          continue
        }

        const fileStats = await stat(filePath)
        if (!fileStats.isFile() || fileStats.size === 0) {
          const reason = 'File is empty or inaccessible.'
          failedFiles.push({ filename: fileName, reason })
          errors.push(`"${fileName}": ${reason}`)
          continue
        }

        stage = 'validate-header'
        const header = await readHeaderBytes(filePath)
        const detected = detectMediaHeader(header)
        if (!detected) {
          const reason = 'Unsupported or disguised media format.'
          failedFiles.push({ filename: fileName, reason })
          errors.push(`"${fileName}": ${reason}`)
          continue
        }

        const spec = FORMAT_BY_MIME[detected.mimeType]
        if (fileStats.size > spec.maxBytes) {
          const limitMb = Math.round(spec.maxBytes / (1024 * 1024))
          const reason = `File exceeds the ${limitMb} MB size limit.`
          failedFiles.push({ filename: fileName, reason })
          errors.push(`"${fileName}": ${reason}`)
          continue
        }

        stage = 'checksum'
        const sha256 = await hashFileSha256(filePath)
        const existing = this.assets.find((item) => item.sha256 === sha256)
        if (existing) {
          if (validCollectionId && !existing.collectionIds.includes(validCollectionId)) {
            existing.collectionIds.push(validCollectionId)
          }
          skippedAssets.push({ filename: fileName, existingAssetId: existing.id })
          continue
        }

        stage = 'decode-validate'
        let width: number | null = null
        let height: number | null = null
        let duration: number | null = null
        let probeThumbBuffer: Buffer | null = null

        if (
          detected.mimeType === 'image/png' ||
          detected.mimeType === 'image/jpeg' ||
          detected.mimeType === 'image/bmp'
        ) {
          const imgBuffer = await readFile(filePath)
          const nativeImg = nativeImage.createFromBuffer(imgBuffer)
          const size = nativeImg.getSize()
          if (nativeImg.isEmpty() || size.width <= 0 || size.height <= 0) {
            const reason = 'Corrupted or unreadable image file.'
            failedFiles.push({ filename: fileName, reason })
            errors.push(`"${fileName}": ${reason}`)
            continue
          }
          width = size.width
          height = size.height
          try {
            const thumb =
              size.width > THUMBNAIL_WIDTH
                ? nativeImg.resize({ width: THUMBNAIL_WIDTH, quality: 'good' })
                : nativeImg
            probeThumbBuffer = detected.mimeType === 'image/png' ? thumb.toPNG() : thumb.toJPEG(80)
          } catch (thumbErr) {
            logDevError('import', 'native-thumbnail', fileName, thumbErr)
          }
        } else {
          // Probe GIF, WebP, AVIF, MP4, WebM, MOV in Chromium runtime to confirm decodability
          const probe = await this.probeMediaInChromium(filePath, detected.mimeType, detected.kind)
          if (!probe.ok) {
            const reason =
              probe.error ??
              (detected.kind === 'video'
                ? 'Unsupported video codec or corrupted video file.'
                : 'Corrupted or undecodable image file.')
            failedFiles.push({ filename: fileName, reason })
            errors.push(`"${fileName}": ${reason}`)
            continue
          }
          width = probe.width
          height = probe.height
          duration = probe.duration
          if (probe.thumbnailDataUrl) {
            const base64 = probe.thumbnailDataUrl.split(',')[1]
            if (base64) {
              probeThumbBuffer = Buffer.from(base64, 'base64')
            }
          }
        }

        const id = randomUUID()
        const targetDir = detected.kind === 'video' ? this.videosDir : this.imagesDir
        const destAssetPath = join(targetDir, `${id}.${spec.canonicalExtension}`)

        stage = 'copy-asset'
        await copyFile(filePath, destAssetPath)
        writtenFilesToRollback.push(destAssetPath)

        if (probeThumbBuffer) {
          try {
            const thumbExt = detected.mimeType === 'image/png' ? 'png' : 'jpg'
            const thumbPath = join(this.thumbnailsDir, `${id}.${thumbExt}`)
            await writeFile(thumbPath, probeThumbBuffer)
            writtenFilesToRollback.push(thumbPath)
          } catch (thumbErr) {
            logDevError('import', 'write-thumbnail', id, thumbErr)
          }
        }

        const asset: MediaAsset = {
          id,
          kind: detected.kind,
          storageMode: 'managed',
          fileReference: buildFileReference(detected.kind, id, detected.mimeType),
          originalFilename: fileName,
          displayName: fileName.replace(/\.[^/.]+$/, '') || fileName,
          format: spec.formatLabel,
          mimeType: detected.mimeType,
          width,
          height,
          duration,
          byteSize: fileStats.size,
          sha256,
          createdAt: Date.now(),
          tags: [],
          collectionIds: validCollectionId ? [validCollectionId] : [],
          isFavorite: false
        }

        this.assets.unshift(asset)
        importedAssets.push(asset)
      } catch (error) {
        logDevError('import', stage, fileName, error)
        const reason = formatUserFsError(fileName, error, 'Unable to access or import file.')
        failedFiles.push({ filename: fileName, reason })
        errors.push(`"${fileName}": ${reason}`)
      }
    }

    if (importedAssets.length > 0 || skippedAssets.length > 0) {
      try {
        await this.saveCatalog()
      } catch (error) {
        logDevError('import', 'saveCatalog', this.catalogPath, error)
        const importedIds = new Set(importedAssets.map((a) => a.id))
        this.assets = this.assets.filter((a) => !importedIds.has(a.id))
        await Promise.allSettled(writtenFilesToRollback.map((p) => unlink(p)))
        errors.push('Unable to save media metadata. Newly imported files were rolled back.')
        return buildResult({
          success: false,
          canceled: false,
          totalSelected: filePaths.length,
          importedAssets: [],
          skippedAssets,
          failedFiles: [
            ...failedFiles,
            ...importedAssets.map((a) => ({
              filename: a.originalFilename,
              reason: 'Metadata save failed.'
            }))
          ],
          errors
        })
      }
      await this.refreshStorageStats()
    }

    const finalResult = buildResult({
      success: importedAssets.length > 0 || skippedAssets.length > 0 || failedFiles.length === 0,
      canceled: false,
      totalSelected: filePaths.length,
      importedAssets,
      skippedAssets,
      failedFiles,
      errors
    })
    if (!app.isPackaged) {
      console.info('[MediaManager]', {
        operation: 'import',
        stage: 'complete',
        operationId,
        totalSelected: finalResult.totalSelected,
        imported: finalResult.importedAssets.length,
        skipped: finalResult.skippedAssets.length,
        failed: finalResult.failedFiles.length
      })
    }
    return finalResult
  }

  public async updateAsset(assetId: string, patch: MediaAssetPatch): Promise<MediaCatalogResult> {
    const index = this.assets.findIndex((a) => a.id === assetId)
    if (index === -1) {
      return { ok: false, error: 'Media asset not found.' }
    }

    const current = this.assets[index]
    const validCollectionIds = new Set(this.collections.map((c) => c.id))

    const updated: MediaAsset = {
      ...current,
      displayName:
        typeof patch.displayName === 'string' && patch.displayName.trim().length > 0
          ? patch.displayName.trim()
          : current.displayName,
      tags: Array.isArray(patch.tags)
        ? Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean)))
        : current.tags,
      collectionIds: Array.isArray(patch.collectionIds)
        ? Array.from(new Set(patch.collectionIds.filter((id) => validCollectionIds.has(id))))
        : current.collectionIds,
      isFavorite: typeof patch.isFavorite === 'boolean' ? patch.isFavorite : current.isFavorite,
      width: patch.width !== undefined ? patch.width : current.width,
      height: patch.height !== undefined ? patch.height : current.height,
      duration: patch.duration !== undefined ? patch.duration : current.duration
    }

    this.assets[index] = updated
    try {
      await this.saveCatalog()
      return { ok: true, catalog: this.getCatalog() }
    } catch (error) {
      logDevError('updateAsset', 'saveCatalog', assetId, error)
      this.assets[index] = current
      return { ok: false, error: 'Unable to save media metadata.' }
    }
  }

  public async deleteAsset(
    assetId: string,
    referencedIds: string[],
    liveSlide: Slide | null
  ): Promise<MediaCatalogResult> {
    const isReferencedBySlides = referencedIds.includes(assetId)
    const isReferencedByLive =
      ((liveSlide?.background.type === 'image' || liveSlide?.background.type === 'video') &&
        liveSlide.background.imageAssetId === assetId) ||
      Boolean(liveSlide?.elements?.some((el) => el.type === 'image' && el.imageAssetId === assetId))

    if (isReferencedBySlides || isReferencedByLive) {
      return {
        ok: false,
        error:
          'This media asset is currently referenced by slides or live output. Remove it from those slides before deleting.'
      }
    }

    const index = this.assets.findIndex((item) => item.id === assetId)
    if (index === -1) {
      return { ok: false, error: 'Media asset not found.' }
    }

    const [removed] = this.assets.splice(index, 1)
    try {
      await this.saveCatalog()
    } catch (error) {
      logDevError('deleteAsset', 'saveCatalog', assetId, error)
      this.assets.splice(index, 0, removed)
      return { ok: false, error: 'Unable to update media metadata.' }
    }

    const assetPath = this.resolveAssetFilePath(removed)
    const thumbExt = removed.mimeType === 'image/png' ? 'png' : 'jpg'
    await Promise.allSettled([
      unlink(assetPath),
      unlink(join(this.thumbnailsDir, `${removed.id}.${thumbExt}`))
    ])
    await this.refreshStorageStats()

    return { ok: true, catalog: this.getCatalog() }
  }

  public async createCollection(name: string): Promise<MediaCatalogResult> {
    const trimmed = name.trim()
    if (!trimmed) {
      return { ok: false, error: 'Collection name cannot be empty.' }
    }
    const collection: MediaCollection = {
      id: randomUUID(),
      name: trimmed,
      createdAt: Date.now()
    }
    this.collections.push(collection)
    try {
      await this.saveCatalog()
      return { ok: true, catalog: this.getCatalog() }
    } catch (error) {
      logDevError('createCollection', 'saveCatalog', collection.id, error)
      this.collections.pop()
      return { ok: false, error: 'Unable to save media metadata.' }
    }
  }

  public async renameCollection(collectionId: string, name: string): Promise<MediaCatalogResult> {
    const trimmed = name.trim()
    if (!trimmed) {
      return { ok: false, error: 'Collection name cannot be empty.' }
    }
    const col = this.collections.find((c) => c.id === collectionId)
    if (!col) {
      return { ok: false, error: 'Collection not found.' }
    }
    const prevName = col.name
    col.name = trimmed
    try {
      await this.saveCatalog()
      return { ok: true, catalog: this.getCatalog() }
    } catch (error) {
      logDevError('renameCollection', 'saveCatalog', collectionId, error)
      col.name = prevName
      return { ok: false, error: 'Unable to save media metadata.' }
    }
  }

  public async deleteCollection(collectionId: string): Promise<MediaCatalogResult> {
    const prevCollections = [...this.collections]
    this.collections = this.collections.filter((c) => c.id !== collectionId)
    if (this.collections.length === prevCollections.length) {
      return { ok: false, error: 'Collection not found.' }
    }
    for (const asset of this.assets) {
      asset.collectionIds = asset.collectionIds.filter((id) => id !== collectionId)
    }
    try {
      await this.saveCatalog()
      return { ok: true, catalog: this.getCatalog() }
    } catch (error) {
      logDevError('deleteCollection', 'saveCatalog', collectionId, error)
      this.collections = prevCollections
      return { ok: false, error: 'Unable to save media metadata.' }
    }
  }

  public getTransferPaths(): {
    baseDir: string
    imagesDir: string
    videosDir: string
    thumbnailsDir: string
    catalogPath: string
  } {
    return {
      baseDir: this.baseDir,
      imagesDir: this.imagesDir,
      videosDir: this.videosDir,
      thumbnailsDir: this.thumbnailsDir,
      catalogPath: this.catalogPath
    }
  }

  public resolveMediaAssetPath(asset: MediaAsset): string {
    return this.resolveAssetFilePath(asset)
  }

  public async applyTransferredLibrary(params: {
    mode: 'merge' | 'replace'
    assets: MediaAsset[]
    collections: MediaCollection[]
  }): Promise<MediaCatalogSnapshot> {
    const prevAssets = [...this.assets]
    const prevCollections = [...this.collections]
    const prevWriteBlocked = this.writeBlocked

    if (params.mode === 'replace') {
      this.writeBlocked = false
      this.assets = params.assets
      this.collections = params.collections
    } else {
      const existingById = new Map(this.assets.map((a) => [a.id, a]))
      for (const incoming of params.assets) {
        const existing = existingById.get(incoming.id)
        if (existing) {
          existing.tags = Array.from(new Set([...existing.tags, ...incoming.tags]))
          existing.collectionIds = Array.from(
            new Set([...existing.collectionIds, ...incoming.collectionIds])
          )
          existing.isFavorite = existing.isFavorite || incoming.isFavorite
        } else {
          this.assets.push(incoming)
          existingById.set(incoming.id, incoming)
        }
      }
      const existingColIds = new Set(this.collections.map((c) => c.id))
      for (const col of params.collections) {
        if (!existingColIds.has(col.id)) {
          this.collections.push(col)
          existingColIds.add(col.id)
        }
      }
    }

    try {
      await this.saveCatalog()
    } catch (error) {
      this.assets = prevAssets
      this.collections = prevCollections
      this.writeBlocked = prevWriteBlocked
      throw error
    }
    await this.refreshStorageStats()
    return this.getCatalog()
  }

  public async clearThumbnailCache(activeAssetIds: string[]): Promise<MediaCatalogResult> {
    const protectedIds = new Set(activeAssetIds)
    try {
      const entries = await readdir(this.thumbnailsDir)
      for (const entry of entries) {
        const idPart = entry.replace(/\.[^/.]+$/, '')
        if (protectedIds.has(idPart)) {
          continue
        }
        await unlink(join(this.thumbnailsDir, entry)).catch(() => undefined)
      }
      await this.refreshStorageStats()
      return { ok: true, catalog: this.getCatalog() }
    } catch (error) {
      logDevError('clearThumbnailCache', 'readdir', this.thumbnailsDir, error)
      return { ok: false, error: 'Failed to clear temporary thumbnail cache.' }
    }
  }

  private async getOrCreateProbeWindow(): Promise<BrowserWindow> {
    if (this.probeWindow && !this.probeWindow.isDestroyed()) {
      return this.probeWindow
    }

    const win = new BrowserWindow({
      width: 320,
      height: 180,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true
      }
    })
    this.probeWindow = win
    win.on('closed', () => {
      if (this.probeWindow === win) {
        this.probeWindow = null
      }
    })
    await win.loadURL('stage-media://probe/index.html')
    return win
  }

  private async probeMediaInChromium(
    filePath: string,
    mimeType: SupportedMediaMime,
    kind: MediaKind
  ): Promise<ProbeResult> {
    const token = randomUUID()
    this.stagingMap.set(token, { filePath, mimeType })

    try {
      const win = await this.getOrCreateProbeWindow()
      const url = `stage-media://probe/staging/${token}`
      const script = `
        new Promise((resolve) => {
          const timer = setTimeout(() => resolve({ ok: false, width: null, height: null, duration: null, thumbnailDataUrl: null, error: 'Media validation timed out.' }), ${PROBE_TIMEOUT_MS});
          const finish = (res) => { clearTimeout(timer); resolve(res); };
          if (${JSON.stringify(kind)} === 'image') {
            const img = new Image();
            img.onload = () => {
              if (!img.naturalWidth || !img.naturalHeight) {
                finish({ ok: false, width: null, height: null, duration: null, thumbnailDataUrl: null, error: 'Image has invalid dimensions.' });
                return;
              }
              try {
                const scale = Math.min(1, ${THUMBNAIL_WIDTH} / img.naturalWidth);
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                const ctx = canvas.getContext('2d');
                if (ctx) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                finish({
                  ok: true,
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                  duration: null,
                  thumbnailDataUrl: ctx ? canvas.toDataURL('image/jpeg', 0.82) : null
                });
              } catch {
                finish({ ok: true, width: img.naturalWidth, height: img.naturalHeight, duration: null, thumbnailDataUrl: null });
              }
            };
            img.onerror = () => finish({ ok: false, width: null, height: null, duration: null, thumbnailDataUrl: null, error: 'Corrupted or undecodable image format.' });
            img.src = ${JSON.stringify(url)};
          } else {
            const video = document.createElement('video');
            video.muted = true;
            video.preload = 'auto';
            const cleanup = () => { video.removeAttribute('src'); video.load(); };
            video.onloadeddata = () => {
              if (!video.videoWidth || !video.videoHeight) {
                cleanup();
                finish({ ok: false, width: null, height: null, duration: null, thumbnailDataUrl: null, error: 'Unsupported video codec or no video stream found.' });
                return;
              }
              const width = video.videoWidth;
              const height = video.videoHeight;
              const duration = Number.isFinite(video.duration) ? video.duration : null;

              const captureFrame = () => {
                let thumbUrl = null;
                try {
                  const scale = Math.min(1, ${THUMBNAIL_WIDTH} / width);
                  const canvas = document.createElement('canvas');
                  canvas.width = Math.max(1, Math.round(width * scale));
                  canvas.height = Math.max(1, Math.round(height * scale));
                  const ctx = canvas.getContext('2d');
                  if (ctx) {
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    thumbUrl = canvas.toDataURL('image/jpeg', 0.8);
                  }
                } catch {}
                cleanup();
                finish({ ok: true, width, height, duration, thumbnailDataUrl: thumbUrl });
              };

              if (duration !== null && duration > 0.5) {
                let captured = false;
                const seekFallback = setTimeout(() => {
                  if (!captured) {
                    captured = true;
                    captureFrame();
                  }
                }, 1200);
                video.onseeked = () => {
                  if (!captured) {
                    captured = true;
                    clearTimeout(seekFallback);
                    captureFrame();
                  }
                };
                try {
                  video.currentTime = Math.min(1.0, duration * 0.15);
                } catch {
                  if (!captured) {
                    captured = true;
                    clearTimeout(seekFallback);
                    captureFrame();
                  }
                }
              } else {
                captureFrame();
              }
            };
            video.onerror = () => {
              cleanup();
              finish({ ok: false, width: null, height: null, duration: null, thumbnailDataUrl: null, error: 'Unsupported video codec or corrupted video file.' });
            };
            video.src = ${JSON.stringify(url)};
          }
        })
      `
      return (await win.webContents.executeJavaScript(script)) as ProbeResult
    } catch (error) {
      logDevError('probe', 'executeJavaScript', filePath, error)
      return {
        ok: false,
        width: null,
        height: null,
        duration: null,
        thumbnailDataUrl: null,
        error: 'Unable to validate media decodability.'
      }
    } finally {
      this.stagingMap.delete(token)
    }
  }

  private async ensureVideoThumbnail(asset: MediaAsset): Promise<Buffer | null> {
    const existing = this.pendingVideoThumbs.get(asset.id)
    if (existing) return existing

    const job = (async () => {
      try {
        let filePath = this.resolveAssetFilePath(asset)
        try {
          await stat(filePath)
        } catch {
          const ext = FORMAT_BY_MIME[asset.mimeType].canonicalExtension
          filePath = join(this.legacyAssetsDir, `${asset.id}.${ext}`)
        }
        const probe = await this.probeMediaInChromium(filePath, asset.mimeType, 'video')
        if (!probe.ok || !probe.thumbnailDataUrl) return null
        const base64 = probe.thumbnailDataUrl.split(',')[1]
        if (!base64) return null
        const buffer = Buffer.from(base64, 'base64')
        await mkdir(this.thumbnailsDir, { recursive: true })
        await writeFile(join(this.thumbnailsDir, `${asset.id}.jpg`), buffer)
        return buffer
      } catch (error) {
        logDevError('thumbnail', 'ensureVideoThumbnail', asset.id, error)
        return null
      } finally {
        this.pendingVideoThumbs.delete(asset.id)
      }
    })()

    this.pendingVideoThumbs.set(asset.id, job)
    return job
  }

  private resolveAssetFilePath(asset: MediaAsset): string {
    const ext = FORMAT_BY_MIME[asset.mimeType].canonicalExtension
    const dir = asset.kind === 'video' ? this.videosDir : this.imagesDir
    return join(dir, `${asset.id}.${ext}`)
  }

  private async serveStreamedFile(
    request: Request,
    filePath: string,
    mimeType: string
  ): Promise<Response> {
    const fileStat = await stat(filePath)
    const totalSize = fileStat.size
    const rangeHeader = request.headers.get('range')

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/)
      if (!match) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` }
        })
      }
      const start = Number(match[1])
      const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1
      if (start >= totalSize || start > end) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${totalSize}` }
        })
      }

      const chunkSize = end - start + 1
      const nodeStream = createReadStream(filePath, { start, end })
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>
      return new Response(webStream, {
        status: 206,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(chunkSize),
          'Content-Range': `bytes ${start}-${end}/${totalSize}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=31536000, immutable'
        }
      })
    }

    const nodeStream = createReadStream(filePath)
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>
    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(totalSize),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    })
  }

  private async handleMediaRequest(request: Request): Promise<Response> {
    try {
      const parsed = new URL(request.url)
      if (parsed.protocol !== 'stage-media:') {
        return new Response('Forbidden', { status: 403 })
      }

      const kind = parsed.hostname
      if (kind === 'probe') {
        const stagingMatch = parsed.pathname.match(/^\/staging\/([^/]+)$/)
        if (stagingMatch && isValidUuidLike(stagingMatch[1])) {
          const entry = this.stagingMap.get(stagingMatch[1])
          if (!entry) return new Response('Not Found', { status: 404 })
          return this.serveStreamedFile(request, entry.filePath, entry.mimeType)
        }
        return new Response('<!doctype html><html><body></body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' }
        })
      }

      if (kind === 'library-thumb' && this.libraryThumbResolver) {
        const id = parsed.pathname.replace(/^\/+/, '')
        const resolved = this.libraryThumbResolver(id)
        if (resolved) {
          return this.serveStreamedFile(request, resolved, 'image/png')
        }
        return new Response('Not Found', { status: 404 })
      }

      if ((kind === 'pptx' || kind === 'pptx-thumb') && this.pptxResolver) {
        const parts = parsed.pathname.replace(/^\/+/, '').split('/')
        if (parts.length === 2) {
          const resolved = this.pptxResolver(kind, parts[0], parts[1])
          if (resolved) {
            return this.serveStreamedFile(request, resolved, 'image/png')
          }
        }
        return new Response('Not Found', { status: 404 })
      }

      const id = parsed.pathname.replace(/^\/+/, '')
      if (!isValidUuidLike(id)) {
        return new Response('Not Found', { status: 404 })
      }

      if (kind === 'staging') {
        const entry = this.stagingMap.get(id)
        if (!entry) return new Response('Not Found', { status: 404 })
        return this.serveStreamedFile(request, entry.filePath, entry.mimeType)
      }

      if (kind !== 'asset' && kind !== 'thumb') {
        return new Response('Not Found', { status: 404 })
      }

      const asset = this.assets.find((item) => item.id === id)
      if (!asset) {
        return new Response('Not Found', { status: 404 })
      }

      if (kind === 'thumb') {
        const thumbCandidates = [
          { path: join(this.thumbnailsDir, `${asset.id}.jpg`), mime: 'image/jpeg' },
          { path: join(this.thumbnailsDir, `${asset.id}.png`), mime: 'image/png' }
        ]
        for (const candidate of thumbCandidates) {
          try {
            const thumbData = await readFile(candidate.path)
            return new Response(thumbData, {
              status: 200,
              headers: {
                'Content-Type': candidate.mime,
                'Cache-Control': 'public, max-age=31536000, immutable'
              }
            })
          } catch {
            // Try next candidate
          }
        }
        if (asset.kind === 'video') {
          const generated = await this.ensureVideoThumbnail(asset)
          if (generated) {
            return new Response(new Uint8Array(generated), {
              status: 200,
              headers: {
                'Content-Type': 'image/jpeg',
                'Cache-Control': 'public, max-age=31536000, immutable'
              }
            })
          }
          return new Response('Not Found', { status: 404 })
        }
      }

      let filePath = this.resolveAssetFilePath(asset)
      try {
        await stat(filePath)
      } catch {
        const ext = FORMAT_BY_MIME[asset.mimeType].canonicalExtension
        filePath = join(this.legacyAssetsDir, `${asset.id}.${ext}`)
      }

      return this.serveStreamedFile(request, filePath, asset.mimeType)
    } catch {
      return new Response('Not Found', { status: 404 })
    }
  }

  private async ensureDirectories(): Promise<void> {
    await mkdir(this.baseDir, { recursive: true })
    await mkdir(this.imagesDir, { recursive: true })
    await mkdir(this.videosDir, { recursive: true })
    await mkdir(this.thumbnailsDir, { recursive: true })
  }

  private async refreshStorageStats(): Promise<void> {
    const [imageBytes, videoBytes, cacheBytes] = await Promise.all([
      measureDirectoryBytes(this.imagesDir),
      measureDirectoryBytes(this.videosDir),
      measureDirectoryBytes(this.thumbnailsDir)
    ])

    let imageCount = 0
    let videoCount = 0
    for (const asset of this.assets) {
      if (asset.kind === 'video') videoCount += 1
      else imageCount += 1
    }

    this.storageStats = {
      totalMediaBytes: imageBytes + videoBytes,
      imageBytes,
      videoBytes,
      cacheBytes,
      imageCount,
      videoCount
    }
  }

  private async migrateLegacyDirectories(): Promise<void> {
    for (const asset of this.assets) {
      const ext = FORMAT_BY_MIME[asset.mimeType].canonicalExtension
      const targetPath = this.resolveAssetFilePath(asset)
      const legacyPath = join(this.legacyAssetsDir, `${asset.id}.${ext}`)
      try {
        await stat(targetPath)
      } catch {
        try {
          await stat(legacyPath)
          await rename(legacyPath, targetPath).catch(() => copyFile(legacyPath, targetPath))
        } catch {
          // Neither exists
        }
      }

      if (asset.kind === 'image') {
        const thumbExt = asset.mimeType === 'image/png' ? 'png' : 'jpg'
        const targetThumb = join(this.thumbnailsDir, `${asset.id}.${thumbExt}`)
        const legacyThumb = join(this.legacyThumbsDir, `${asset.id}.${thumbExt}`)
        try {
          await stat(targetThumb)
        } catch {
          try {
            await stat(legacyThumb)
            await rename(legacyThumb, targetThumb).catch(() => copyFile(legacyThumb, targetThumb))
          } catch {
            // No legacy thumbnail
          }
        }
      }
    }
  }

  private applyV2Catalog(parsed: unknown): boolean {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
    const obj = parsed as Partial<CatalogFileV2>
    if (!Array.isArray(obj.assets) && !Array.isArray(obj.collections)) return false
    const rawCollections = Array.isArray(obj.collections) ? obj.collections : []
    this.collections = rawCollections.filter(
      (c): c is MediaCollection =>
        Boolean(c) && typeof c.id === 'string' && typeof c.name === 'string'
    )
    const validColIds = new Set(this.collections.map((c) => c.id))
    const rawAssets = Array.isArray(obj.assets) ? obj.assets : []
    this.assets = rawAssets
      .map((a) => sanitizeV2Asset(a, validColIds))
      .filter((a): a is MediaAsset => a !== null)
    return true
  }

  private async loadAndMigrateCatalog(): Promise<void> {
    let primaryErr: unknown = null
    try {
      const rawText = await readFile(this.catalogPath, 'utf-8')
      const parsed = JSON.parse(rawText)

      if (Array.isArray(parsed)) {
        const backupPath = join(this.baseDir, 'catalog.v1.bak.json')
        await writeFile(backupPath, rawText, 'utf-8')

        this.collections = []
        this.assets = parsed
          .map((item) =>
            item && typeof item === 'object'
              ? migrateLegacyAsset(item as Record<string, unknown>)
              : null
          )
          .filter((a): a is MediaAsset => a !== null)

        this.writeBlocked = false
        await this.saveCatalog()
        return
      }

      if (this.applyV2Catalog(parsed)) {
        this.writeBlocked = false
        return
      }
      primaryErr = new Error('Invalid media catalog structure')
    } catch (error) {
      primaryErr = error
    }

    const isMissing = (primaryErr as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

    // Attempt recovery from catalog.bak.json
    try {
      const bakText = await readFile(this.backupPath, 'utf-8')
      const bakParsed = JSON.parse(bakText)
      if (this.applyV2Catalog(bakParsed)) {
        this.writeBlocked = false
        return
      }
    } catch {
      // No valid backup available
    }

    this.assets = []
    this.collections = []
    // Only allow writes if catalog.json genuinely does not exist yet;
    // preserve corrupted/unreadable catalog.json on disk without overwriting.
    this.writeBlocked = !isMissing
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task)
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async saveCatalog(): Promise<void> {
    return this.enqueueWrite(async () => {
      if (this.writeBlocked) {
        throw new Error(
          'Media catalog failed to load safely. Writes are blocked to protect existing catalog.json.'
        )
      }

      try {
        const st = await stat(this.catalogPath)
        if (st.isFile() && st.size > 0) {
          await copyFile(this.catalogPath, this.backupPath)
        }
      } catch {
        // First save
      }

      const payload: CatalogFileV2 = {
        version: 2,
        assets: this.assets,
        collections: this.collections
      }
      const serialized = JSON.stringify(payload, null, 2)
      const tempPath = `${this.catalogPath}.tmp`
      await writeFile(tempPath, serialized, 'utf-8')
      try {
        await rename(tempPath, this.catalogPath)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code
        if (code === 'EPERM' || code === 'EBUSY') {
          await writeFile(this.catalogPath, serialized, 'utf-8')
          await unlink(tempPath).catch(() => undefined)
        } else {
          await unlink(tempPath).catch(() => undefined)
          throw error
        }
      }
    })
  }
}
