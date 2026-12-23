import { app, BrowserWindow, dialog } from 'electron'
import { randomUUID } from 'crypto'
import { copyFile, mkdir, rename, rm, stat, statfs } from 'fs/promises'
import { join } from 'path'
import { FORMAT_BY_MIME } from '../shared/mediaFormats'
import type {
  DeckArchivePreview,
  DeckExportResult,
  DeckImportResult,
  DeckTransferProgress,
  MediaAsset,
  SavedPresentationRecord,
  Slide,
  SlideStyle
} from '../shared/types'
import type { MediaManager } from './MediaManager'
import {
  extractEntryToFileAndHash,
  readZipDirectory,
  readZipEntryBuffer,
  StreamingZipWriter,
  type ChecksumEntry
} from './MediaTransferManager'
import type { PptxImportManager } from './PptxImportManager'
import type { PresentationLibraryManager } from './PresentationLibraryManager'

const DECK_FORMAT_VERSION = 1

interface DeckManifest {
  formatVersion: number
  appVersion: string
  exportedAt: number
  name: string
  description: string
  category: string
  slideCount: number
  songCount: number
  imageCount: number
  videoCount: number
  totalBytes: number
}

interface DeckArchivePayload {
  presentation: SavedPresentationRecord
  referencedAssets: MediaAsset[]
}

function sanitizeFileBaseName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return cleaned || 'SELAH-Presentation'
}

function collectReferencedAssetIds(slides: Slide[], style?: SlideStyle): string[] {
  const ids = new Set<string>()
  for (const slide of slides) {
    if (
      (slide.background.type === 'image' || slide.background.type === 'video') &&
      slide.background.imageAssetId
    ) {
      ids.add(slide.background.imageAssetId)
    }
    if (Array.isArray(slide.elements)) {
      for (const el of slide.elements) {
        if (el.type === 'image' && el.imageAssetId) {
          ids.add(el.imageAssetId)
        }
      }
    }
  }
  if (
    style?.background &&
    (style.background.type === 'image' || style.background.type === 'video') &&
    style.background.imageAssetId
  ) {
    ids.add(style.background.imageAssetId)
  }
  return Array.from(ids)
}

function countDistinctSongs(slides: Slide[]): number {
  const songIds = new Set<string>()
  for (const slide of slides) {
    if (slide.type === 'text' && slide.source?.songId) {
      songIds.add(slide.source.songId)
    }
  }
  return songIds.size
}

/**
 * Handles portable individual presentation export and import (.selahdeck).
 * Packages presentation metadata, slides, formatting, transitions, and only
 * the media assets referenced by that presentation.
 */
export class PresentationDeckTransferManager {
  private isTransferring = false
  private canceled = false

  constructor(
    private readonly libraryManager: PresentationLibraryManager,
    private readonly mediaManager: MediaManager,
    private readonly pptxImportManager: PptxImportManager
  ) {}

  public cancelActiveTransfer(): void {
    this.canceled = true
  }

  public async exportDeckWithDialog(
    presentationId: string,
    parentWindow: BrowserWindow | null,
    onProgress: (progress: DeckTransferProgress) => void
  ): Promise<DeckExportResult> {
    if (this.isTransferring) {
      return { ok: false, error: 'A presentation transfer is already in progress.' }
    }

    const loaded = await this.libraryManager.loadPresentation(presentationId)
    if (!loaded.ok || !loaded.record) {
      return { ok: false, error: loaded.error ?? 'Failed to load presentation for export.' }
    }
    const record = loaded.record

    const defaultName = `${sanitizeFileBaseName(record.name)}.selahdeck`
    const dialogOpts: Electron.SaveDialogOptions = {
      title: `Export "${record.name}"`,
      defaultPath: join(app.getPath('documents'), defaultName),
      filters: [{ name: 'SELAH Presentation Deck', extensions: ['selahdeck'] }]
    }
    const saveRes = parentWindow
      ? await dialog.showSaveDialog(parentWindow, dialogOpts)
      : await dialog.showSaveDialog(dialogOpts)

    if (saveRes.canceled || !saveRes.filePath) {
      return { ok: false, canceled: true }
    }

    const outPath = saveRes.filePath.toLowerCase().endsWith('.selahdeck')
      ? saveRes.filePath
      : `${saveRes.filePath}.selahdeck`
    const tmpPath = `${outPath}.tmp`

    this.isTransferring = true
    this.canceled = false
    const writer = new StreamingZipWriter(tmpPath)

    try {
      const catalog = this.mediaManager.getCatalog()
      const assetById = new Map(catalog.assets.map((a) => [a.id, a]))
      const refIds = collectReferencedAssetIds(record.slides, record.presentationStyle)
      const referencedAssets = refIds
        .map((id) => assetById.get(id))
        .filter((a): a is MediaAsset => Boolean(a))

      const pptxSlides = record.slides.filter(
        (s): s is Extract<Slide, { type: 'blank' }> => s.type === 'blank' && Boolean(s.pptxSource)
      )

      const totalSteps = referencedAssets.length + pptxSlides.length + 1
      let step = 0
      const checksums: Record<string, ChecksumEntry> = {}
      let mediaBytes = 0

      const exportedAssets: MediaAsset[] = []
      for (const asset of referencedAssets) {
        if (this.canceled) throw new Error('Export canceled by user.')

        const ext = FORMAT_BY_MIME[asset.mimeType].canonicalExtension
        const folder = asset.kind === 'video' ? 'videos' : 'images'
        const relPath = `assets/${folder}/${asset.id}.${ext}`
        const sourcePath = this.mediaManager.resolveMediaAssetPath(asset)

        onProgress({
          operation: 'export',
          stage: `Packaging ${asset.displayName}...`,
          current: step,
          total: totalSteps,
          percent: Math.min(85, Math.round((step / totalSteps) * 80) + 5)
        })

        const info = await writer.addFile(relPath, sourcePath, () => this.canceled)
        checksums[relPath] = info
        mediaBytes += info.size
        exportedAssets.push({ ...asset, sha256: asset.sha256 || info.sha256 })
        step += 1
      }

      for (const slide of pptxSlides) {
        if (this.canceled) throw new Error('Export canceled by user.')
        const src = slide.pptxSource!
        const pngPath = this.pptxImportManager.resolveSlideFilePath(
          'pptx',
          src.presentationId,
          String(src.slideNumber)
        )
        if (pngPath) {
          try {
            await stat(pngPath)
            const relPath = `assets/pptx/${src.presentationId}/slide-${src.slideNumber}.png`
            const info = await writer.addFile(relPath, pngPath, () => this.canceled)
            checksums[relPath] = info
            mediaBytes += info.size
          } catch {
            // Skip missing PPTX file
          }
        }
        step += 1
      }

      const thumbPath = this.libraryManager.resolveThumbnailPath(record.id)
      if (thumbPath) {
        try {
          await stat(thumbPath)
          checksums['thumbnail.png'] = await writer.addFile(
            'thumbnail.png',
            thumbPath,
            () => this.canceled
          )
        } catch {
          // Thumbnail optional
        }
      }

      const imageCount = exportedAssets.filter((a) => a.kind === 'image').length
      const videoCount = exportedAssets.filter((a) => a.kind === 'video').length
      const payload: DeckArchivePayload = {
        presentation: record,
        referencedAssets: exportedAssets
      }

      const manifest: DeckManifest = {
        formatVersion: DECK_FORMAT_VERSION,
        appVersion: app.getVersion(),
        exportedAt: Date.now(),
        name: record.name,
        description: record.description,
        category: record.category,
        slideCount: record.slides.length,
        songCount: countDistinctSongs(record.slides),
        imageCount,
        videoCount,
        totalBytes: mediaBytes
      }

      checksums['manifest.json'] = await writer.addBuffer(
        'manifest.json',
        Buffer.from(JSON.stringify(manifest, null, 2), 'utf8')
      )
      checksums['presentation.json'] = await writer.addBuffer(
        'presentation.json',
        Buffer.from(JSON.stringify(payload, null, 2), 'utf8')
      )
      await writer.addBuffer(
        'integrity/checksums.json',
        Buffer.from(JSON.stringify(checksums, null, 2), 'utf8')
      )

      const totalBytes = await writer.finalize()
      await rename(tmpPath, outPath)

      onProgress({
        operation: 'export',
        stage: 'Export completed',
        current: totalSteps,
        total: totalSteps,
        percent: 100
      })

      return {
        ok: true,
        filePath: outPath,
        slideCount: record.slides.length,
        assetCount: exportedAssets.length,
        totalBytes
      }
    } catch (error) {
      writer.destroy()
      await rm(tmpPath, { force: true }).catch(() => undefined)
      return {
        ok: false,
        canceled: this.canceled,
        error: error instanceof Error ? error.message : 'Failed to export presentation.'
      }
    } finally {
      this.isTransferring = false
      this.canceled = false
    }
  }

  public async inspectDeckArchive(
    parentWindow: BrowserWindow | null,
    providedPath?: string | null
  ): Promise<DeckArchivePreview> {
    let filePath = providedPath ?? null
    if (!filePath) {
      const dialogOpts: Electron.OpenDialogOptions = {
        title: 'Select SELAH Presentation (.selahdeck)',
        properties: ['openFile'],
        filters: [{ name: 'SELAH Presentation Deck', extensions: ['selahdeck'] }]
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
      const presEntry = byName.get('presentation.json')
      const checksumsEntry = byName.get('integrity/checksums.json')
      if (!manifestEntry || !presEntry || !checksumsEntry) {
        return {
          ok: false,
          error: 'Invalid .selahdeck file: missing manifest, presentation data, or checksums.'
        }
      }

      const manifest = JSON.parse(
        (await readZipEntryBuffer(filePath, manifestEntry)).toString('utf8')
      ) as DeckManifest

      if (manifest.formatVersion !== DECK_FORMAT_VERSION) {
        return {
          ok: false,
          error: `Unsupported .selahdeck version (${manifest.formatVersion}).`
        }
      }

      const snapshot = this.libraryManager.getSnapshot()
      const nameConflict = snapshot.presentations.some(
        (p) => p.name.trim().toLowerCase() === manifest.name.trim().toLowerCase()
      )
      const suggestedName = nameConflict ? `${manifest.name} (Imported)` : manifest.name

      let availableDiskBytes: number | undefined
      try {
        const fsInfo = await statfs(this.mediaManager.getTransferPaths().baseDir)
        availableDiskBytes = Number(fsInfo.bavail) * Number(fsInfo.bsize)
      } catch {
        availableDiskBytes = undefined
      }

      const warnings: string[] = []
      if (availableDiskBytes !== undefined && manifest.totalBytes > availableDiskBytes * 0.9) {
        warnings.push('Available disk space is low for this presentation.')
      }

      return {
        ok: true,
        filePath,
        formatVersion: manifest.formatVersion,
        appVersion: manifest.appVersion,
        exportedAt: manifest.exportedAt,
        name: manifest.name,
        description: manifest.description,
        category: manifest.category,
        slideCount: manifest.slideCount,
        songCount: manifest.songCount,
        imageCount: manifest.imageCount,
        videoCount: manifest.videoCount,
        estimatedBytes: manifest.totalBytes,
        availableDiskBytes,
        nameConflict,
        suggestedName,
        warnings
      }
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Unable to read .selahdeck file.'
      }
    }
  }

  public async importDeckArchive(
    filePath: string,
    targetName: string,
    onProgress: (progress: DeckTransferProgress) => void
  ): Promise<DeckImportResult> {
    if (this.isTransferring) {
      return { ok: false, error: 'A presentation transfer is already in progress.' }
    }

    const trimmedName = targetName.trim()
    if (!trimmedName) {
      return { ok: false, error: 'Presentation name cannot be empty.' }
    }

    this.isTransferring = true
    this.canceled = false
    const { baseDir, imagesDir, videosDir } = this.mediaManager.getTransferPaths()
    const stagingDir = join(baseDir, `.deck-import-${randomUUID().slice(0, 8)}`)

    try {
      await mkdir(stagingDir, { recursive: true })
      const { entries } = await readZipDirectory(filePath)
      const byName = new Map(entries.map((e) => [e.name, e]))

      const manifestEntry = byName.get('manifest.json')
      const presEntry = byName.get('presentation.json')
      const checksumsEntry = byName.get('integrity/checksums.json')
      if (!manifestEntry || !presEntry || !checksumsEntry) {
        throw new Error('Invalid .selahdeck file: required entries are missing.')
      }

      const manifest = JSON.parse(
        (await readZipEntryBuffer(filePath, manifestEntry)).toString('utf8')
      ) as DeckManifest
      if (manifest.formatVersion !== DECK_FORMAT_VERSION) {
        throw new Error(`Unsupported .selahdeck version: ${manifest.formatVersion}`)
      }

      const checksums = JSON.parse(
        (await readZipEntryBuffer(filePath, checksumsEntry)).toString('utf8')
      ) as Record<string, ChecksumEntry>

      const payload = JSON.parse(
        (await readZipEntryBuffer(filePath, presEntry)).toString('utf8')
      ) as DeckArchivePayload

      if (!payload?.presentation || !Array.isArray(payload.presentation.slides)) {
        throw new Error('Corrupted presentation data inside .selahdeck archive.')
      }

      const warnings: string[] = []
      const existingCatalog = this.mediaManager.getCatalog()
      const existingBySha = new Map(existingCatalog.assets.map((a) => [a.sha256, a]))
      const existingIds = new Set(existingCatalog.assets.map((a) => a.id))

      const assetIdMap = new Map<string, string>()
      const newMediaAssets: MediaAsset[] = []
      const stagedMoves: { src: string; dst: string }[] = []
      let mediaAssetsImported = 0
      let mediaAssetsReused = 0

      const assetsToProcess = Array.isArray(payload.referencedAssets)
        ? payload.referencedAssets
        : []
      const total = assetsToProcess.length

      for (let i = 0; i < assetsToProcess.length; i++) {
        if (this.canceled) throw new Error('Import canceled by user.')

        const asset = assetsToProcess[i]
        const format = FORMAT_BY_MIME[asset.mimeType]
        if (!format) {
          warnings.push(
            `Skipped unsupported media format (${asset.mimeType}) for ${asset.displayName}.`
          )
          continue
        }

        const folder = asset.kind === 'video' ? 'videos' : 'images'
        const relPath = `assets/${folder}/${asset.id}.${format.canonicalExtension}`
        const entry = byName.get(relPath)
        const expected = checksums[relPath]

        if (!entry || !expected) {
          warnings.push(`Missing media asset "${asset.displayName}" in archive.`)
          continue
        }

        onProgress({
          operation: 'import',
          stage: `Restoring ${asset.displayName}...`,
          current: i,
          total,
          percent: total > 0 ? Math.min(85, Math.round((i / total) * 80) + 5) : 50
        })

        const stagedFile = join(stagingDir, `${asset.id}.${format.canonicalExtension}`)
        const extracted = await extractEntryToFileAndHash(filePath, entry, stagedFile)
        if (extracted.sha256 !== expected.sha256) {
          throw new Error(`Integrity check failed (SHA-256 mismatch) for ${asset.displayName}.`)
        }

        const existingMatch = existingBySha.get(extracted.sha256)
        if (existingMatch) {
          assetIdMap.set(asset.id, existingMatch.id)
          mediaAssetsReused += 1
          await rm(stagedFile, { force: true }).catch(() => undefined)
          continue
        }

        const restoredId = existingIds.has(asset.id) ? randomUUID() : asset.id
        existingIds.add(restoredId)
        assetIdMap.set(asset.id, restoredId)

        const targetDir = asset.kind === 'video' ? videosDir : imagesDir
        stagedMoves.push({
          src: stagedFile,
          dst: join(targetDir, `${restoredId}.${format.canonicalExtension}`)
        })
        newMediaAssets.push({
          ...asset,
          id: restoredId,
          sha256: extracted.sha256,
          collectionIds: []
        })
        mediaAssetsImported += 1
      }

      // Restore any PPTX slide images referenced in the deck
      const pptxPresDir = join(app.getPath('userData'), 'presentations', 'assets')
      for (const entry of entries) {
        const match = entry.name.match(/^assets\/pptx\/([a-zA-Z0-9_-]{8,64})\/(slide-\d+\.png)$/)
        if (match) {
          const targetPptxDir = join(pptxPresDir, match[1])
          await mkdir(targetPptxDir, { recursive: true })
          const targetPng = join(targetPptxDir, match[2])
          try {
            await stat(targetPng)
          } catch {
            const stagedPng = join(stagingDir, `${match[1]}-${match[2]}`)
            const extracted = await extractEntryToFileAndHash(filePath, entry, stagedPng)
            const expected = checksums[entry.name]
            if (expected && extracted.sha256 !== expected.sha256) {
              throw new Error(`Integrity check failed for ${entry.name}.`)
            }
            stagedMoves.push({ src: stagedPng, dst: targetPng })
          }
        }
      }

      for (const move of stagedMoves) {
        await rename(move.src, move.dst).catch(async () => {
          await copyFile(move.src, move.dst)
        })
      }

      if (newMediaAssets.length > 0) {
        await this.mediaManager.applyTransferredLibrary({
          mode: 'merge',
          assets: newMediaAssets,
          collections: []
        })
      }

      // Remap slide and style asset IDs to restored local IDs
      const remappedSlides = payload.presentation.slides.map((slide) => {
        let nextSlide = slide
        const assetId = slide.background.imageAssetId
        if (
          (slide.background.type === 'image' || slide.background.type === 'video') &&
          assetId &&
          assetIdMap.has(assetId)
        ) {
          nextSlide = {
            ...nextSlide,
            background: {
              ...nextSlide.background,
              imageAssetId: assetIdMap.get(assetId)!
            }
          }
        }
        if (Array.isArray(nextSlide.elements)) {
          nextSlide = {
            ...nextSlide,
            elements: nextSlide.elements.map((el) => {
              if (el.type === 'image' && el.imageAssetId && assetIdMap.has(el.imageAssetId)) {
                return {
                  ...el,
                  imageAssetId: assetIdMap.get(el.imageAssetId)!
                }
              }
              return el
            })
          }
        }
        return nextSlide
      })

      let remappedStyle = payload.presentation.presentationStyle
      if (
        remappedStyle?.background &&
        (remappedStyle.background.type === 'image' || remappedStyle.background.type === 'video') &&
        remappedStyle.background.imageAssetId &&
        assetIdMap.has(remappedStyle.background.imageAssetId)
      ) {
        remappedStyle = {
          ...remappedStyle,
          background: {
            ...remappedStyle.background,
            imageAssetId: assetIdMap.get(remappedStyle.background.imageAssetId)!
          }
        }
      }

      let thumbnailDataUrl: string | null = null
      const thumbEntry = byName.get('thumbnail.png')
      if (thumbEntry) {
        try {
          const buf = await readZipEntryBuffer(filePath, thumbEntry)
          thumbnailDataUrl = `data:image/png;base64,${buf.toString('base64')}`
        } catch {
          thumbnailDataUrl = null
        }
      }

      const saveRes = await this.libraryManager.savePresentation({
        name: trimmedName,
        description: payload.presentation.description,
        category: payload.presentation.category,
        tags: payload.presentation.tags,
        favorite: payload.presentation.favorite,
        slides: remappedSlides,
        presentationStyle: remappedStyle,
        thumbnailDataUrl
      })

      if (!saveRes.ok) {
        throw new Error(saveRes.error ?? 'Failed to save imported presentation into library.')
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
        presentation: saveRes.presentation,
        snapshot: saveRes.snapshot,
        mediaAssetsImported,
        mediaAssetsReused,
        warnings
      }
    } catch (error) {
      return {
        ok: false,
        canceled: this.canceled,
        error: error instanceof Error ? error.message : 'Failed to import .selahdeck file.'
      }
    } finally {
      await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined)
      this.isTransferring = false
      this.canceled = false
    }
  }
}
