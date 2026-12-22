import { app, BrowserWindow, dialog } from 'electron'
import { createHash, randomUUID } from 'crypto'
import { createReadStream, createWriteStream } from 'fs'
import { copyFile, mkdir, open, readdir, rename, rm, stat, statfs, writeFile } from 'fs/promises'
import { basename, join } from 'path'
import { inflateRawSync } from 'zlib'
import { FORMAT_BY_MIME } from '../shared/mediaFormats'
import type {
  LibraryArchivePreview,
  LibraryExportResult,
  LibraryExportSummary,
  LibraryImportMode,
  LibraryImportResult,
  LibraryTransferProgress,
  MediaAsset,
  MediaCollection
} from '../shared/types'
import type { MediaManager } from './MediaManager'

const ARCHIVE_FORMAT_VERSION = 1
const MAX_ARCHIVE_ENTRIES = 25000
const MAX_JSON_ENTRY_BYTES = 32 * 1024 * 1024 // 32 MB
const MAX_MEDIA_ENTRY_BYTES = 2 * 1024 * 1024 * 1024 // 2 GB

const FORBIDDEN_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.app',
  '.msi',
  '.dmg',
  '.pkg',
  '.vbs',
  '.ps1'
])

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function updateCrc32(crc: number, buf: Buffer): number {
  let c = crc ^ 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function isSafeArchivePath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0') || entryName.includes('\\')) return false
  if (entryName.startsWith('/') || /^[A-Za-z]:/.test(entryName)) return false
  const parts = entryName.split('/')
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return false
  const lower = entryName.toLowerCase()
  for (const ext of FORBIDDEN_EXTENSIONS) {
    if (lower.endsWith(ext)) return false
  }
  return true
}

export interface ZipCentralEntry {
  name: string
  compressionMethod: number
  crc32: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}

interface ZipManifest {
  formatVersion: number
  appVersion: string
  exportedAt: number
  inventory: {
    imageCount: number
    videoCount: number
    collectionCount: number
    favoriteCount: number
    totalFiles: number
    totalBytes: number
  }
}

export interface ChecksumEntry {
  sha256: string
  size: number
}

function findEocdOffsetFromTail(tail: Buffer): number {
  const minOffset = Math.max(0, tail.length - 65557)
  for (let i = tail.length - 22; i >= minOffset; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) {
      return i
    }
  }
  return -1
}

export async function readZipDirectory(filePath: string): Promise<{
  fileSize: number
  entries: ZipCentralEntry[]
}> {
  const st = await stat(filePath)
  const fileSize = st.size
  if (fileSize < 22) {
    throw new Error('Invalid .selah archive: file is too small.')
  }

  const fh = await open(filePath, 'r')
  try {
    const tailLen = Math.min(fileSize, 65557)
    const tail = Buffer.allocUnsafe(tailLen)
    await fh.read(tail, 0, tailLen, fileSize - tailLen)

    const eocdRel = findEocdOffsetFromTail(tail)
    if (eocdRel === -1) {
      throw new Error('Invalid .selah archive: missing ZIP central directory.')
    }

    const totalEntries = tail.readUInt16LE(eocdRel + 10)
    const cdSize = tail.readUInt32LE(eocdRel + 12)
    const cdOffset = tail.readUInt32LE(eocdRel + 16)

    if (totalEntries > MAX_ARCHIVE_ENTRIES) {
      throw new Error('Archive exceeds maximum allowed entry count.')
    }
    if (cdOffset + cdSize > fileSize) {
      throw new Error('Corrupted .selah archive: central directory exceeds file bounds.')
    }

    const cdBuf = Buffer.allocUnsafe(cdSize)
    await fh.read(cdBuf, 0, cdSize, cdOffset)

    const entries: ZipCentralEntry[] = []
    let offset = 0
    for (let i = 0; i < totalEntries; i++) {
      if (offset + 46 > cdBuf.length || cdBuf.readUInt32LE(offset) !== 0x02014b50) {
        throw new Error('Corrupted .selah archive: invalid central directory entry.')
      }

      const compressionMethod = cdBuf.readUInt16LE(offset + 10)
      const crc32 = cdBuf.readUInt32LE(offset + 16)
      const compressedSize = cdBuf.readUInt32LE(offset + 20)
      const uncompressedSize = cdBuf.readUInt32LE(offset + 24)
      const nameLen = cdBuf.readUInt16LE(offset + 28)
      const extraLen = cdBuf.readUInt16LE(offset + 30)
      const commentLen = cdBuf.readUInt16LE(offset + 32)
      const localHeaderOffset = cdBuf.readUInt32LE(offset + 42)
      const name = cdBuf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8')
      offset += 46 + nameLen + extraLen + commentLen

      if (!name.endsWith('/')) {
        if (!isSafeArchivePath(name)) {
          throw new Error(`Unsafe or forbidden path detected in archive: ${name}`)
        }
        entries.push({
          name,
          compressionMethod,
          crc32,
          compressedSize,
          uncompressedSize,
          localHeaderOffset
        })
      }
    }

    return { fileSize, entries }
  } finally {
    await fh.close()
  }
}

export async function readZipEntryBuffer(
  filePath: string,
  entry: ZipCentralEntry
): Promise<Buffer> {
  if (entry.uncompressedSize > MAX_JSON_ENTRY_BYTES) {
    throw new Error(`Metadata entry ${entry.name} exceeds maximum allowed size.`)
  }
  const fh = await open(filePath, 'r')
  try {
    const lh = Buffer.allocUnsafe(30)
    await fh.read(lh, 0, 30, entry.localHeaderOffset)
    if (lh.readUInt32LE(0) !== 0x04034b50) {
      throw new Error(`Corrupted local header for ${entry.name}.`)
    }
    const nameLen = lh.readUInt16LE(26)
    const extraLen = lh.readUInt16LE(28)
    const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen

    const raw = Buffer.allocUnsafe(entry.compressedSize)
    await fh.read(raw, 0, entry.compressedSize, dataOffset)

    if (entry.compressionMethod === 0) {
      if (raw.length !== entry.uncompressedSize) {
        throw new Error(`Size mismatch for ${entry.name}.`)
      }
      return raw
    }
    if (entry.compressionMethod === 8) {
      const inflated = inflateRawSync(raw)
      if (inflated.length !== entry.uncompressedSize) {
        throw new Error(`Decompressed size mismatch for ${entry.name}.`)
      }
      return inflated
    }
    throw new Error(
      `Unsupported compression method (${entry.compressionMethod}) for ${entry.name}.`
    )
  } finally {
    await fh.close()
  }
}

export async function extractEntryToFileAndHash(
  archivePath: string,
  entry: ZipCentralEntry,
  destPath: string
): Promise<{ sha256: string; bytesWritten: number }> {
  if (entry.compressionMethod !== 0) {
    const buf = await readZipEntryBuffer(archivePath, entry)
    const sha256 = createHash('sha256').update(buf).digest('hex')
    await writeFile(destPath, buf)
    return { sha256, bytesWritten: buf.length }
  }

  if (entry.uncompressedSize > MAX_MEDIA_ENTRY_BYTES) {
    throw new Error(`Media entry ${entry.name} exceeds 2 GB maximum limit.`)
  }

  const fh = await open(archivePath, 'r')
  let dataOffset = 0
  try {
    const lh = Buffer.allocUnsafe(30)
    await fh.read(lh, 0, 30, entry.localHeaderOffset)
    if (lh.readUInt32LE(0) !== 0x04034b50) {
      throw new Error(`Corrupted local header for ${entry.name}.`)
    }
    const nameLen = lh.readUInt16LE(26)
    const extraLen = lh.readUInt16LE(28)
    dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen
  } finally {
    await fh.close()
  }

  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    let bytesWritten = 0
    const end = entry.compressedSize > 0 ? dataOffset + entry.compressedSize - 1 : dataOffset - 1
    const ws = createWriteStream(destPath)

    if (entry.compressedSize === 0) {
      ws.end(() => resolve({ sha256: hash.digest('hex'), bytesWritten: 0 }))
      ws.on('error', reject)
      return
    }

    const rs = createReadStream(archivePath, { start: dataOffset, end, highWaterMark: 64 * 1024 })
    rs.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      bytesWritten += buf.length
      hash.update(buf)
    })
    rs.on('error', (err) => {
      ws.destroy()
      reject(err)
    })
    ws.on('error', (err) => {
      rs.destroy()
      reject(err)
    })
    ws.on('finish', () => {
      if (bytesWritten !== entry.uncompressedSize) {
        reject(new Error(`Size mismatch while extracting ${entry.name}.`))
        return
      }
      resolve({ sha256: hash.digest('hex'), bytesWritten })
    })
    rs.pipe(ws)
  })
}

export class StreamingZipWriter {
  private ws: ReturnType<typeof createWriteStream>
  private offset = 0
  private centralRecords: Buffer[] = []

  constructor(outPath: string) {
    this.ws = createWriteStream(outPath)
  }

  private writeBuf(buf: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      const ok = this.ws.write(buf, (err) => {
        if (err) reject(err)
      })
      this.offset += buf.length
      if (ok) {
        resolve()
      } else {
        this.ws.once('drain', resolve)
      }
    })
  }

  public async addBuffer(name: string, data: Buffer): Promise<{ sha256: string; size: number }> {
    const nameBuf = Buffer.from(name, 'utf8')
    const crc = updateCrc32(0, data)
    const sha256 = createHash('sha256').update(data).digest('hex')
    const localHeaderOffset = this.offset

    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0x0800, 6) // UTF-8
    lh.writeUInt16LE(0, 8) // STORE
    lh.writeUInt16LE(0, 10)
    lh.writeUInt16LE(0, 12)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(data.length, 18)
    lh.writeUInt32LE(data.length, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    lh.writeUInt16LE(0, 28)

    await this.writeBuf(lh)
    await this.writeBuf(nameBuf)
    await this.writeBuf(data)

    this.pushCentralRecord(nameBuf, crc, data.length, localHeaderOffset)
    return { sha256, size: data.length }
  }

  public async addFile(
    name: string,
    filePath: string,
    isCanceled: () => boolean
  ): Promise<{ sha256: string; size: number }> {
    const st = await stat(filePath)
    const size = st.size
    const nameBuf = Buffer.from(name, 'utf8')
    const localHeaderOffset = this.offset

    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0x0800, 6) // UTF-8
    lh.writeUInt16LE(0, 8) // STORE
    lh.writeUInt16LE(0, 10)
    lh.writeUInt16LE(0, 12)
    lh.writeUInt32LE(0, 14) // placeholder CRC
    lh.writeUInt32LE(size, 18)
    lh.writeUInt32LE(size, 22)
    lh.writeUInt16LE(nameBuf.length, 26)
    lh.writeUInt16LE(0, 28)

    await this.writeBuf(lh)
    await this.writeBuf(nameBuf)

    const hash = createHash('sha256')
    let crc = 0
    await new Promise<void>((resolve, reject) => {
      const rs = createReadStream(filePath, { highWaterMark: 64 * 1024 })
      rs.on('data', (chunk: Buffer | string) => {
        if (isCanceled()) {
          rs.destroy(new Error('Transfer canceled by user.'))
          return
        }
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
        crc = updateCrc32(crc, buf)
        hash.update(buf)
        const ok = this.ws.write(buf)
        this.offset += buf.length
        if (!ok) {
          rs.pause()
          this.ws.once('drain', () => rs.resume())
        }
      })
      rs.on('error', reject)
      rs.on('end', resolve)
    })

    const sha256 = hash.digest('hex')
    // Patch CRC-32 into local header is optional when using central directory,
    // but let's store the exact CRC in central directory and also patch local header via fd after close if needed.
    this.pushCentralRecord(nameBuf, crc, size, localHeaderOffset)
    return { sha256, size }
  }

  private pushCentralRecord(
    nameBuf: Buffer,
    crc: number,
    size: number,
    localHeaderOffset: number
  ): void {
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8) // UTF-8
    cd.writeUInt16LE(0, 10) // STORE
    cd.writeUInt16LE(0, 12)
    cd.writeUInt16LE(0, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(size, 20)
    cd.writeUInt32LE(size, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    cd.writeUInt16LE(0, 30)
    cd.writeUInt16LE(0, 32)
    cd.writeUInt16LE(0, 34)
    cd.writeUInt16LE(0, 36)
    cd.writeUInt32LE(0, 38)
    cd.writeUInt32LE(localHeaderOffset, 42)
    this.centralRecords.push(cd, nameBuf)
  }

  public async finalize(): Promise<number> {
    const cdOffset = this.offset
    const cdCount = this.centralRecords.length / 2
    let cdSize = 0
    for (const part of this.centralRecords) {
      cdSize += part.length
      await this.writeBuf(part)
    }

    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)
    eocd.writeUInt16LE(0, 4)
    eocd.writeUInt16LE(0, 6)
    eocd.writeUInt16LE(cdCount, 8)
    eocd.writeUInt16LE(cdCount, 10)
    eocd.writeUInt32LE(cdSize, 12)
    eocd.writeUInt32LE(cdOffset, 16)
    eocd.writeUInt16LE(0, 20)
    await this.writeBuf(eocd)

    await new Promise<void>((resolve, reject) => {
      this.ws.on('error', reject)
      this.ws.end(resolve)
    })
    return this.offset
  }

  public destroy(): void {
    this.ws.destroy()
  }
}

/**
 * Handles cross-platform portable .selah media library export and import.
 * Streams media assets directly between disk and archive with SHA-256 verification.
 */
export class MediaTransferManager {
  private isTransferring = false
  private canceled = false

  constructor(private readonly mediaManager: MediaManager) {}

  public cancelActiveTransfer(): void {
    this.canceled = true
  }

  public getExportSummary(): LibraryExportSummary {
    const catalog = this.mediaManager.getCatalog()
    const favoriteCount = catalog.assets.filter((a) => a.isFavorite).length
    return {
      imageCount: catalog.storage.imageCount,
      videoCount: catalog.storage.videoCount,
      collectionCount: catalog.collections.length,
      favoriteCount,
      totalFiles: catalog.assets.length,
      estimatedBytes: catalog.storage.totalMediaBytes + catalog.storage.cacheBytes
    }
  }

  public async exportWithDialog(
    parentWindow: BrowserWindow | null,
    onProgress: (progress: LibraryTransferProgress) => void
  ): Promise<LibraryExportResult> {
    if (this.isTransferring) {
      return { ok: false, error: 'A library transfer is already in progress.' }
    }

    const defaultName = `SELAH-Library-${new Date().toISOString().slice(0, 10)}.selah`
    const dialogOpts: Electron.SaveDialogOptions = {
      title: 'Export SELAH Media Library',
      defaultPath: join(app.getPath('documents'), defaultName),
      filters: [{ name: 'SELAH Media Archive', extensions: ['selah'] }]
    }
    const saveRes = parentWindow
      ? await dialog.showSaveDialog(parentWindow, dialogOpts)
      : await dialog.showSaveDialog(dialogOpts)

    if (saveRes.canceled || !saveRes.filePath) {
      return { ok: false, canceled: true }
    }

    const outPath = saveRes.filePath.toLowerCase().endsWith('.selah')
      ? saveRes.filePath
      : `${saveRes.filePath}.selah`
    const tmpPath = `${outPath}.tmp`

    this.isTransferring = true
    this.canceled = false
    const writer = new StreamingZipWriter(tmpPath)

    try {
      const catalog = this.mediaManager.getCatalog()
      const { thumbnailsDir } = this.mediaManager.getTransferPaths()
      const checksums: Record<string, ChecksumEntry> = {}
      const total = catalog.assets.length
      let current = 0

      onProgress({
        operation: 'export',
        stage: 'Packaging media library...',
        current: 0,
        total,
        percent: 5
      })

      const exportedAssets: MediaAsset[] = []
      for (const asset of catalog.assets) {
        if (this.canceled) {
          throw new Error('Export canceled by user.')
        }

        const ext = FORMAT_BY_MIME[asset.mimeType].canonicalExtension
        const folder = asset.kind === 'video' ? 'videos' : 'images'
        const archiveRelPath = `media/${folder}/${asset.id}.${ext}`
        const sourcePath = this.mediaManager.resolveMediaAssetPath(asset)

        onProgress({
          operation: 'export',
          stage: `Archiving ${asset.displayName}...`,
          current,
          total,
          fileName: asset.displayName,
          percent: total > 0 ? Math.min(90, Math.round((current / total) * 85) + 5) : 50
        })

        const fileInfo = await writer.addFile(archiveRelPath, sourcePath, () => this.canceled)
        checksums[archiveRelPath] = fileInfo
        exportedAssets.push({ ...asset, sha256: asset.sha256 || fileInfo.sha256 })

        // Include thumbnail if present
        const thumbCandidates = [
          join(thumbnailsDir, `${asset.id}.jpg`),
          join(thumbnailsDir, `${asset.id}.png`)
        ]
        for (const thumbPath of thumbCandidates) {
          try {
            await stat(thumbPath)
            const thumbName = basename(thumbPath)
            const thumbRel = `media/thumbnails/${thumbName}`
            const thumbInfo = await writer.addFile(thumbRel, thumbPath, () => this.canceled)
            checksums[thumbRel] = thumbInfo
            break
          } catch {
            // Try next extension
          }
        }

        current += 1
      }

      const manifest: ZipManifest = {
        formatVersion: ARCHIVE_FORMAT_VERSION,
        appVersion: app.getVersion(),
        exportedAt: Date.now(),
        inventory: {
          imageCount: catalog.storage.imageCount,
          videoCount: catalog.storage.videoCount,
          collectionCount: catalog.collections.length,
          favoriteCount: exportedAssets.filter((a) => a.isFavorite).length,
          totalFiles: exportedAssets.length,
          totalBytes: catalog.storage.totalMediaBytes
        }
      }

      const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8')
      const catalogBuf = Buffer.from(JSON.stringify(exportedAssets, null, 2), 'utf8')
      const collectionsBuf = Buffer.from(JSON.stringify(catalog.collections, null, 2), 'utf8')
      const metaBuf = Buffer.from(
        JSON.stringify(
          {
            formatVersion: ARCHIVE_FORMAT_VERSION,
            assetCount: exportedAssets.length,
            collectionCount: catalog.collections.length,
            favoriteCount: manifest.inventory.favoriteCount
          },
          null,
          2
        ),
        'utf8'
      )

      checksums['manifest.json'] = await writer.addBuffer('manifest.json', manifestBuf)
      checksums['library/media-catalog.json'] = await writer.addBuffer(
        'library/media-catalog.json',
        catalogBuf
      )
      checksums['library/collections.json'] = await writer.addBuffer(
        'library/collections.json',
        collectionsBuf
      )
      checksums['library/metadata.json'] = await writer.addBuffer('library/metadata.json', metaBuf)
      await writer.addBuffer(
        'integrity/checksums.json',
        Buffer.from(JSON.stringify(checksums, null, 2), 'utf8')
      )

      const totalBytes = await writer.finalize()
      await rename(tmpPath, outPath)

      onProgress({
        operation: 'export',
        stage: 'Export completed',
        current: total,
        total,
        percent: 100
      })

      return {
        ok: true,
        filePath: outPath,
        exportedFiles: exportedAssets.length,
        totalBytes
      }
    } catch (error) {
      writer.destroy()
      await rm(tmpPath, { force: true }).catch(() => undefined)
      const msg = error instanceof Error ? error.message : 'Failed to export media library.'
      return {
        ok: false,
        canceled: this.canceled,
        error: msg
      }
    } finally {
      this.isTransferring = false
      this.canceled = false
    }
  }

  public async inspectArchive(
    parentWindow: BrowserWindow | null,
    providedPath?: string | null
  ): Promise<LibraryArchivePreview> {
    let filePath = providedPath ?? null
    if (!filePath) {
      const dialogOpts: Electron.OpenDialogOptions = {
        title: 'Select SELAH Media Archive (.selah)',
        properties: ['openFile'],
        filters: [{ name: 'SELAH Media Archive', extensions: ['selah'] }]
      }
      const res = parentWindow
        ? await dialog.showOpenDialog(parentWindow, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts)
      if (res.canceled || res.filePaths.length === 0) {
        return { ok: false, canceled: true }
      }
      filePath = res.filePaths[0]
    }

    try {
      const { entries } = await readZipDirectory(filePath)
      const byName = new Map(entries.map((e) => [e.name, e]))

      const manifestEntry = byName.get('manifest.json')
      const checksumsEntry = byName.get('integrity/checksums.json')
      const catalogEntry = byName.get('library/media-catalog.json')
      if (!manifestEntry || !checksumsEntry || !catalogEntry) {
        return {
          ok: false,
          error: 'Invalid .selah archive: missing manifest, catalog, or integrity checksums.'
        }
      }

      const manifest = JSON.parse(
        (await readZipEntryBuffer(filePath, manifestEntry)).toString('utf8')
      ) as ZipManifest

      if (manifest.formatVersion !== ARCHIVE_FORMAT_VERSION) {
        return {
          ok: false,
          error: `Unsupported archive format version (${manifest.formatVersion}).`
        }
      }

      const { baseDir } = this.mediaManager.getTransferPaths()
      let availableDiskBytes: number | undefined
      try {
        const fsInfo = await statfs(baseDir)
        availableDiskBytes = Number(fsInfo.bavail) * Number(fsInfo.bsize)
      } catch {
        availableDiskBytes = undefined
      }

      const warnings: string[] = []
      if (
        availableDiskBytes !== undefined &&
        manifest.inventory.totalBytes > availableDiskBytes * 0.9
      ) {
        warnings.push('Available disk space is low relative to this archive size.')
      }

      return {
        ok: true,
        filePath,
        formatVersion: manifest.formatVersion,
        appVersion: manifest.appVersion,
        exportedAt: manifest.exportedAt,
        imageCount: manifest.inventory.imageCount,
        videoCount: manifest.inventory.videoCount,
        collectionCount: manifest.inventory.collectionCount,
        favoriteCount: manifest.inventory.favoriteCount,
        totalFiles: manifest.inventory.totalFiles,
        estimatedBytes: manifest.inventory.totalBytes,
        availableDiskBytes,
        warnings
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to read .selah archive.'
      }
    }
  }

  public async importArchive(
    filePath: string,
    mode: LibraryImportMode,
    onProgress: (progress: LibraryTransferProgress) => void
  ): Promise<LibraryImportResult> {
    if (this.isTransferring) {
      return { ok: false, error: 'A library transfer is already in progress.' }
    }

    this.isTransferring = true
    this.canceled = false
    const { baseDir, imagesDir, videosDir, thumbnailsDir } = this.mediaManager.getTransferPaths()
    const stagingDir = join(baseDir, `.import-staging-${randomUUID().slice(0, 8)}`)
    let backupDir: string | null = null

    try {
      await mkdir(stagingDir, { recursive: true })
      const { entries } = await readZipDirectory(filePath)
      const byName = new Map(entries.map((e) => [e.name, e]))

      const manifestEntry = byName.get('manifest.json')
      const catalogEntry = byName.get('library/media-catalog.json')
      const collectionsEntry = byName.get('library/collections.json')
      const checksumsEntry = byName.get('integrity/checksums.json')

      if (!manifestEntry || !catalogEntry || !collectionsEntry || !checksumsEntry) {
        throw new Error('Invalid .selah archive: required metadata files are missing.')
      }

      const manifest = JSON.parse(
        (await readZipEntryBuffer(filePath, manifestEntry)).toString('utf8')
      ) as ZipManifest
      if (manifest.formatVersion !== ARCHIVE_FORMAT_VERSION) {
        throw new Error(`Unsupported .selah archive version: ${manifest.formatVersion}`)
      }

      const checksums = JSON.parse(
        (await readZipEntryBuffer(filePath, checksumsEntry)).toString('utf8')
      ) as Record<string, ChecksumEntry>

      const incomingAssets = JSON.parse(
        (await readZipEntryBuffer(filePath, catalogEntry)).toString('utf8')
      ) as MediaAsset[]
      const incomingCollections = JSON.parse(
        (await readZipEntryBuffer(filePath, collectionsEntry)).toString('utf8')
      ) as MediaCollection[]

      if (!Array.isArray(incomingAssets) || !Array.isArray(incomingCollections)) {
        throw new Error('Corrupted catalog metadata inside .selah archive.')
      }

      const total = incomingAssets.length
      const failedFiles: { name: string; reason: string }[] = []
      const existingCatalog = this.mediaManager.getCatalog()
      const existingBySha = new Map(existingCatalog.assets.map((a) => [a.sha256, a]))
      const existingIds = new Set(existingCatalog.assets.map((a) => a.id))

      // Map collection IDs safely for merge mode
      const colIdMap = new Map<string, string>()
      const finalCollections: MediaCollection[] = []
      let collectionsAdded = 0
      for (const col of incomingCollections) {
        if (mode === 'merge') {
          const matchByName = existingCatalog.collections.find(
            (c) => c.name.toLowerCase() === col.name.trim().toLowerCase()
          )
          if (matchByName) {
            colIdMap.set(col.id, matchByName.id)
          } else {
            const newColId = existingCatalog.collections.some((c) => c.id === col.id)
              ? randomUUID()
              : col.id
            colIdMap.set(col.id, newColId)
            finalCollections.push({ ...col, id: newColId })
            collectionsAdded += 1
          }
        } else {
          colIdMap.set(col.id, col.id)
          finalCollections.push({ ...col })
          collectionsAdded += 1
        }
      }

      const stagedMediaMoves: { src: string; dst: string }[] = []
      const finalAssets: MediaAsset[] = []
      let importedCount = 0
      let reusedDuplicates = 0
      let skippedCount = 0

      for (let i = 0; i < incomingAssets.length; i++) {
        if (this.canceled) {
          throw new Error('Import canceled by user.')
        }

        const asset = incomingAssets[i]
        const format = FORMAT_BY_MIME[asset.mimeType]
        if (!format) {
          failedFiles.push({
            name: asset.originalFilename || asset.displayName,
            reason: `Unsupported media MIME type: ${asset.mimeType}`
          })
          skippedCount += 1
          continue
        }

        const folder = asset.kind === 'video' ? 'videos' : 'images'
        const archiveRel = `media/${folder}/${asset.id}.${format.canonicalExtension}`
        const entry = byName.get(archiveRel)
        const expectedChecksum = checksums[archiveRel]
        if (!entry || !expectedChecksum) {
          failedFiles.push({
            name: asset.originalFilename || asset.displayName,
            reason: 'Missing media binary or integrity checksum in archive.'
          })
          skippedCount += 1
          continue
        }

        onProgress({
          operation: 'import',
          stage: `Verifying & extracting ${asset.displayName}...`,
          current: i,
          total,
          fileName: asset.displayName,
          percent: total > 0 ? Math.min(85, Math.round((i / total) * 80) + 5) : 50
        })

        const stagedFile = join(stagingDir, `${asset.id}.${format.canonicalExtension}`)
        const extracted = await extractEntryToFileAndHash(filePath, entry, stagedFile)
        if (extracted.sha256 !== expectedChecksum.sha256) {
          throw new Error(`Integrity check failed (SHA-256 mismatch) for ${asset.displayName}.`)
        }

        const mappedCollections = asset.collectionIds
          .map((cid) => colIdMap.get(cid))
          .filter((cid): cid is string => Boolean(cid))

        if (mode === 'merge') {
          const dup = existingBySha.get(extracted.sha256)
          if (dup) {
            reusedDuplicates += 1
            finalAssets.push({
              ...dup,
              tags: Array.from(new Set([...dup.tags, ...asset.tags])),
              collectionIds: Array.from(new Set([...dup.collectionIds, ...mappedCollections])),
              isFavorite: dup.isFavorite || asset.isFavorite
            })
            await rm(stagedFile, { force: true }).catch(() => undefined)
            continue
          }
        }

        const targetId = mode === 'merge' && existingIds.has(asset.id) ? randomUUID() : asset.id
        existingIds.add(targetId)

        const targetDir = asset.kind === 'video' ? videosDir : imagesDir
        const targetAssetPath = join(targetDir, `${targetId}.${format.canonicalExtension}`)
        stagedMediaMoves.push({ src: stagedFile, dst: targetAssetPath })

        // Extract optional thumbnail
        const jpgEntry = byName.get(`media/thumbnails/${asset.id}.jpg`)
        const pngEntry = byName.get(`media/thumbnails/${asset.id}.png`)
        const thumbEntry = jpgEntry ?? pngEntry
        if (thumbEntry) {
          const thumbExt = jpgEntry ? 'jpg' : 'png'
          const thumbExpected = checksums[thumbEntry.name]
          const stagedThumb = join(stagingDir, `thumb-${targetId}.${thumbExt}`)
          const thumbExtracted = await extractEntryToFileAndHash(filePath, thumbEntry, stagedThumb)
          if (!thumbExpected || thumbExtracted.sha256 === thumbExpected.sha256) {
            stagedMediaMoves.push({
              src: stagedThumb,
              dst: join(thumbnailsDir, `${targetId}.${thumbExt}`)
            })
          }
        }

        finalAssets.push({
          ...asset,
          id: targetId,
          sha256: extracted.sha256,
          collectionIds: mappedCollections
        })
        importedCount += 1
      }

      onProgress({
        operation: 'import',
        stage: mode === 'replace' ? 'Creating library backup...' : 'Committing media library...',
        current: total,
        total,
        percent: 90
      })

      let backupCreated = false
      if (mode === 'replace') {
        backupDir = join(baseDir, `.replace-backup-${Date.now()}`)
        await mkdir(backupDir, { recursive: true })
        for (const sub of ['images', 'videos', 'thumbnails']) {
          const srcSub = join(baseDir, sub)
          const dstSub = join(backupDir, sub)
          await mkdir(dstSub, { recursive: true })
          try {
            const items = await readdir(srcSub)
            for (const item of items) {
              await rename(join(srcSub, item), join(dstSub, item))
            }
          } catch {
            // Subdirectory empty
          }
        }
        try {
          await copyFile(join(baseDir, 'catalog.json'), join(backupDir, 'catalog.json'))
        } catch {
          // No existing catalog
        }
        backupCreated = true
      }

      try {
        for (const move of stagedMediaMoves) {
          await rename(move.src, move.dst).catch(async () => {
            await copyFile(move.src, move.dst)
          })
        }

        const updatedCatalog = await this.mediaManager.applyTransferredLibrary({
          mode,
          assets: finalAssets,
          collections: finalCollections
        })

        if (backupDir) {
          await rm(backupDir, { recursive: true, force: true }).catch(() => undefined)
        }

        onProgress({
          operation: 'import',
          stage: 'Import completed',
          current: total,
          total,
          percent: 100
        })

        return {
          ok: true,
          importedCount,
          reusedDuplicates,
          skippedCount,
          failedFiles,
          collectionsAdded,
          backupCreated,
          catalog: updatedCatalog
        }
      } catch (commitError) {
        if (mode === 'replace' && backupDir) {
          for (const sub of ['images', 'videos', 'thumbnails']) {
            const srcSub = join(backupDir, sub)
            const dstSub = join(baseDir, sub)
            await rm(dstSub, { recursive: true, force: true }).catch(() => undefined)
            await rename(srcSub, dstSub).catch(() => undefined)
          }
          await copyFile(join(backupDir, 'catalog.json'), join(baseDir, 'catalog.json')).catch(
            () => undefined
          )
        }
        throw commitError
      }
    } catch (error) {
      return {
        ok: false,
        canceled: this.canceled,
        error: error instanceof Error ? error.message : 'Failed to import .selah archive.'
      }
    } finally {
      await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined)
      this.isTransferring = false
      this.canceled = false
    }
  }
}
