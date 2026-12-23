import { app, BrowserWindow, dialog, nativeImage } from 'electron'
import { execFile, type ChildProcess } from 'child_process'
import { randomUUID } from 'crypto'
import {
  copyFile,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  unlink,
  writeFile
} from 'fs/promises'
import { basename, extname, join } from 'path'
import { pathToFileURL } from 'url'
import { promisify } from 'util'
import { inflateRaw } from 'zlib'
import { debugManager } from './DebugManager'
import type {
  ImportedPresentationMeta,
  PptxConverterStatus,
  PptxImportPreviewResult,
  PptxImportProgress,
  PptxPreviewSlide,
  Slide
} from '../shared/types'

const execFileAsync = promisify(execFile)
const inflateRawAsync = promisify(inflateRaw)

const MAX_PPTX_BYTES = 200 * 1024 * 1024 // 200 MB
const MAX_ZIP_ENTRIES = 5000
const MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024 // 500 MB
const THUMB_WIDTH = 320

interface ZipEntry {
  name: string
  compressionMethod: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}

interface PptxInspection {
  aspectRatio: string
  widthRatio: number
  heightRatio: number
  slideCount: number
  warnings: string[]
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557)
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
      return i
    }
  }
  return -1
}

function parseZipDirectory(buf: Buffer): ZipEntry[] {
  const eocdOffset = findEocdOffset(buf)
  if (eocdOffset === -1) {
    throw new Error('Corrupted PPTX archive: missing ZIP directory.')
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error('PPTX archive exceeds maximum allowed entry count.')
  }

  const entries: ZipEntry[] = []
  let offset = cdOffset
  let totalUncompressed = 0

  for (let i = 0; i < totalEntries; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Corrupted PPTX archive: invalid ZIP entry header.')
    }

    const compressionMethod = buf.readUInt16LE(offset + 10)
    const compressedSize = buf.readUInt32LE(offset + 20)
    const uncompressedSize = buf.readUInt32LE(offset + 24)
    const nameLen = buf.readUInt16LE(offset + 28)
    const extraLen = buf.readUInt16LE(offset + 30)
    const commentLen = buf.readUInt16LE(offset + 32)
    const localHeaderOffset = buf.readUInt32LE(offset + 42)
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8')

    totalUncompressed += uncompressedSize
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('PPTX archive exceeds safe decompression size limit.')
    }

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset
    })

    offset += 46 + nameLen + extraLen + commentLen
  }

  return entries
}

async function extractZipEntryText(buf: Buffer, entry: ZipEntry): Promise<string> {
  const lh = entry.localHeaderOffset
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new Error(`Corrupted ZIP local header for ${entry.name}`)
  }
  const nameLen = buf.readUInt16LE(lh + 26)
  const extraLen = buf.readUInt16LE(lh + 28)
  const dataStart = lh + 30 + nameLen + extraLen
  const compressed = buf.subarray(dataStart, dataStart + entry.compressedSize)

  if (entry.compressionMethod === 0) {
    return compressed.toString('utf8')
  }
  if (entry.compressionMethod === 8) {
    const out = await inflateRawAsync(compressed, { maxOutputLength: 32 * 1024 * 1024 })
    return out.toString('utf8')
  }
  throw new Error(`Unsupported ZIP compression method in ${entry.name}`)
}

function classifyAspectRatio(
  cx: number,
  cy: number
): {
  label: string
  w: number
  h: number
} {
  if (!cx || !cy) return { label: '16:9', w: 16, h: 9 }
  const ratio = cx / cy
  if (Math.abs(ratio - 16 / 9) < 0.08) return { label: '16:9', w: 16, h: 9 }
  if (Math.abs(ratio - 4 / 3) < 0.08) return { label: '4:3', w: 4, h: 3 }
  if (Math.abs(ratio - 16 / 10) < 0.08) return { label: '16:10', w: 16, h: 10 }
  return { label: `${ratio.toFixed(2)}:1`, w: ratio, h: 1 }
}

/**
 * Inspects and converts offline .pptx files into high-resolution static slide images
 * using local LibreOffice (when installed) and stores them under userData/presentations.
 */
import type { OptionalDependencyManager } from './OptionalDependencyManager'

export class PptxImportManager {
  private dependencyManager: OptionalDependencyManager | null = null
  private baseDir = ''
  private assetsDir = ''
  private thumbsDir = ''
  private catalogPath = ''
  private catalogBackupPath = ''
  private deckPath = ''
  private deckBackupPath = ''
  private catalog: ImportedPresentationMeta[] = []
  private catalogWriteBlocked = false
  private activeChild: ChildProcess | null = null
  private isImporting = false
  private canceled = false
  private initialized = false

  public async initialize(userDataDirOverride?: string): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.baseDir = join(userDataDirOverride ?? app.getPath('userData'), 'presentations')
    this.assetsDir = join(this.baseDir, 'assets')
    this.thumbsDir = join(this.baseDir, 'thumbs')
    this.catalogPath = join(this.baseDir, 'catalog.json')
    this.catalogBackupPath = join(this.baseDir, 'catalog.bak.json')
    this.deckPath = join(this.baseDir, 'active-deck.json')
    this.deckBackupPath = join(this.baseDir, 'active-deck.bak.json')

    await mkdir(this.assetsDir, { recursive: true })
    await mkdir(this.thumbsDir, { recursive: true })
    await this.loadCatalog()
  }

  public listImported(): ImportedPresentationMeta[] {
    return this.catalog.map((p) => ({
      ...p,
      warnings: [...p.warnings],
      slides: p.slides.map((s) => ({ ...s }))
    }))
  }

  public resolveSlideFilePath(
    kind: 'pptx' | 'pptx-thumb',
    presentationId: string,
    slideNumberStr: string
  ): string | null {
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(presentationId)) return null
    const slideNum = Number(slideNumberStr)
    if (!Number.isInteger(slideNum) || slideNum < 1) return null
    const dir = kind === 'pptx-thumb' ? this.thumbsDir : this.assetsDir
    return join(dir, presentationId, `slide-${slideNum}.png`)
  }

  public async loadActiveDeck(): Promise<Slide[]> {
    try {
      const raw = await readFile(this.deckPath, 'utf-8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed as Slide[]
      }
    } catch {
      // Try backup below
    }

    try {
      const bakRaw = await readFile(this.deckBackupPath, 'utf-8')
      const bakParsed = JSON.parse(bakRaw)
      if (Array.isArray(bakParsed)) {
        return bakParsed as Slide[]
      }
    } catch {
      // No valid backup
    }

    return []
  }

  public async saveActiveDeck(slides: Slide[]): Promise<void> {
    try {
      const st = await stat(this.deckPath)
      if (st.isFile() && st.size > 0) {
        await copyFile(this.deckPath, this.deckBackupPath)
      }
    } catch {
      // First write
    }

    const serialized = JSON.stringify(slides, null, 2)
    const tmp = `${this.deckPath}.tmp`
    await writeFile(tmp, serialized, 'utf-8')
    try {
      await rename(tmp, this.deckPath)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'EPERM' || code === 'EBUSY') {
        await writeFile(this.deckPath, serialized, 'utf-8')
        await unlink(tmp).catch(() => undefined)
      } else {
        await unlink(tmp).catch(() => undefined)
        throw error
      }
    }
  }

  public cancelActiveImport(): void {
    this.canceled = true
    if (this.activeChild && !this.activeChild.killed) {
      this.activeChild.kill()
    }
  }

  public async discardPreview(presentationId: string): Promise<void> {
    this.catalog = this.catalog.filter((p) => p.id !== presentationId)
    await this.saveCatalog()
    await Promise.allSettled([
      rm(join(this.assetsDir, presentationId), { recursive: true, force: true }),
      rm(join(this.thumbsDir, presentationId), { recursive: true, force: true })
    ])
  }

  public setDependencyManager(manager: OptionalDependencyManager): void {
    this.dependencyManager = manager
  }

  public async getConverterStatus(): Promise<PptxConverterStatus> {
    const lo = await this.findLibreOffice()
    const poppler = await this.findPoppler()
    if (!lo.path) {
      return {
        available: false,
        source: 'none',
        hasPoppler: poppler !== null,
        message:
          'PowerPoint converter is not installed. Open Settings > Storage > Optional Dependencies to download LibreOffice and Poppler.'
      }
    }
    return {
      available: true,
      source: lo.source,
      hasPoppler: poppler !== null,
      message:
        lo.source === 'managed'
          ? 'Offline PowerPoint converter ready (User-managed LibreOffice).'
          : lo.source === 'bundled'
            ? 'Offline PowerPoint converter ready (Bundled LibreOffice).'
            : 'Offline PowerPoint converter ready (System LibreOffice fallback).'
    }
  }

  public async importWithDialog(
    parentWindow: BrowserWindow | null,
    onProgress: (p: PptxImportProgress) => void
  ): Promise<PptxImportPreviewResult> {
    if (this.isImporting) {
      return {
        success: false,
        canceled: false,
        dependencyMissing: false,
        missingDependencyMessage: null,
        error: 'A PowerPoint import is already in progress. Please wait or cancel it first.',
        preview: null
      }
    }

    this.isImporting = true
    this.canceled = false

    try {
      const validWindow = parentWindow && !parentWindow.isDestroyed() ? parentWindow : null
      const dialogOptions: Electron.OpenDialogOptions = {
        title: 'Import PowerPoint Presentation (.pptx)',
        filters: [{ name: 'PowerPoint Presentation (*.pptx)', extensions: ['pptx'] }],
        properties: ['openFile']
      }

      const dialogResult = validWindow
        ? await dialog.showOpenDialog(validWindow, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions)

      if (dialogResult.canceled || dialogResult.filePaths.length === 0) {
        return {
          success: true,
          canceled: true,
          dependencyMissing: false,
          missingDependencyMessage: null,
          error: null,
          preview: null
        }
      }

      const filePath = dialogResult.filePaths[0]
      const fileName = basename(filePath)
      const ext = extname(filePath).toLowerCase()

      if (ext !== '.pptx') {
        return {
          success: false,
          canceled: false,
          dependencyMissing: false,
          missingDependencyMessage: null,
          error: 'Only .pptx presentations are supported. Legacy .ppt files are not supported.',
          preview: null
        }
      }

      onProgress({
        stage: 'validating',
        message: 'Validating PowerPoint archive...',
        indeterminate: true
      })

      let inspection: PptxInspection
      try {
        inspection = await this.validateAndInspectPptx(filePath)
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Invalid or corrupted PPTX file.'
        debugManager.record({
          level: 'error',
          source: 'PptxImportManager',
          functionName: 'validateAndInspectPptx',
          operation: 'PPTX Import',
          stage: 'Validation',
          message: msg,
          error
        })
        return {
          success: false,
          canceled: false,
          dependencyMissing: false,
          missingDependencyMessage: null,
          error: msg,
          preview: null
        }
      }

      onProgress({
        stage: 'preparing-converter',
        message: 'Preparing offline converter...',
        indeterminate: true
      })

      const lo = await this.findLibreOffice()
      if (!lo.path) {
        return {
          success: false,
          canceled: false,
          dependencyMissing: true,
          missingDependencyMessage:
            'Bundled LibreOffice runtime was not found and no system LibreOffice installation was detected. Ensure the bundled converters folder is intact or install LibreOffice, then click Retry.',
          error: 'Offline PowerPoint converter is unavailable.',
          preview: null
        }
      }

      const presentationId = randomUUID()
      const tempDir = join(app.getPath('temp'), `stagepresenter-pptx-${presentationId}`)
      const profileDir = join(tempDir, 'lo-profile')
      const outAssetsDir = join(this.assetsDir, presentationId)
      const outThumbsDir = join(this.thumbsDir, presentationId)

      try {
        await mkdir(tempDir, { recursive: true })
        await mkdir(profileDir, { recursive: true })
        await mkdir(outAssetsDir, { recursive: true })
        await mkdir(outThumbsDir, { recursive: true })

        onProgress({
          stage: 'converting-pdf',
          message: 'Converting PowerPoint to PDF...',
          indeterminate: true
        })

        const pdfPath = await this.convertPptxToPdf(lo.path, filePath, tempDir, profileDir)
        if (this.canceled) {
          throw new Error('Import canceled by user.')
        }

        onProgress({
          stage: 'rendering-slides',
          message: 'Rendering slide images...',
          indeterminate: true
        })

        const pngPaths = await this.renderPdfToPngs(pdfPath, tempDir, inspection)
        if (this.canceled) {
          throw new Error('Import canceled by user.')
        }
        if (pngPaths.length === 0) {
          throw new Error('No slide images could be generated from this presentation.')
        }

        onProgress({
          stage: 'generating-thumbnails',
          message: `Generating thumbnails (${pngPaths.length} slides)...`,
          indeterminate: true
        })

        const slides: PptxPreviewSlide[] = []
        for (let i = 0; i < pngPaths.length; i++) {
          const slideNumber = i + 1
          const destAsset = join(outAssetsDir, `slide-${slideNumber}.png`)
          const destThumb = join(outThumbsDir, `slide-${slideNumber}.png`)
          await copyFile(pngPaths[i], destAsset)

          const img = nativeImage.createFromPath(destAsset)
          if (!img.isEmpty()) {
            const thumb = img.resize({ width: THUMB_WIDTH, quality: 'good' })
            await writeFile(destThumb, thumb.toPNG())
          } else {
            await copyFile(destAsset, destThumb)
          }

          slides.push({
            slideNumber,
            imageUrl: `stage-media://pptx/${presentationId}/${slideNumber}`,
            thumbUrl: `stage-media://pptx-thumb/${presentationId}/${slideNumber}`
          })
        }

        onProgress({
          stage: 'saving',
          message: 'Saving imported presentation...',
          indeterminate: true
        })

        const meta: ImportedPresentationMeta = {
          id: presentationId,
          filename: fileName,
          importedAt: Date.now(),
          aspectRatio: inspection.aspectRatio,
          slideCount: slides.length,
          warnings: inspection.warnings,
          slides
        }

        this.catalog.unshift(meta)
        await this.saveCatalog()
        onProgress({ stage: 'done', message: 'Import complete.', indeterminate: false })

        return {
          success: true,
          canceled: false,
          dependencyMissing: false,
          missingDependencyMessage: null,
          error: null,
          preview: meta
        }
      } catch (error) {
        await Promise.allSettled([
          rm(outAssetsDir, { recursive: true, force: true }),
          rm(outThumbsDir, { recursive: true, force: true })
        ])
        if (this.canceled) {
          return {
            success: true,
            canceled: true,
            dependencyMissing: false,
            missingDependencyMessage: null,
            error: null,
            preview: null
          }
        }
        const msg = error instanceof Error ? error.message : 'Failed to convert PowerPoint file.'
        debugManager.record({
          level: 'error',
          source: 'PptxImportManager',
          functionName: 'importWithDialog',
          operation: 'PPTX Import',
          stage: 'Conversion',
          message: msg,
          error
        })
        return {
          success: false,
          canceled: false,
          dependencyMissing: false,
          missingDependencyMessage: null,
          error: msg,
          preview: null
        }
      } finally {
        this.activeChild = null
        await rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
      }
    } finally {
      this.isImporting = false
    }
  }

  private async validateAndInspectPptx(filePath: string): Promise<PptxInspection> {
    const st = await stat(filePath)
    if (!st.isFile() || st.size === 0) {
      throw new Error('Selected PowerPoint file is empty or inaccessible.')
    }
    if (st.size > MAX_PPTX_BYTES) {
      throw new Error('PowerPoint file exceeds the 200 MB size limit.')
    }

    const fh = await open(filePath, 'r')
    const header = Buffer.alloc(8)
    try {
      await fh.read(header, 0, 8, 0)
    } finally {
      await fh.close()
    }

    // Check for OLE2 Compound File (encrypted PPTX or legacy .ppt)
    if (header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 && header[3] === 0xe0) {
      throw new Error(
        'This PowerPoint file appears to be password-protected or in legacy .ppt format, which cannot be imported.'
      )
    }

    if (header[0] !== 0x50 || header[1] !== 0x4b) {
      throw new Error('The selected file is not a valid .pptx PowerPoint archive.')
    }

    const buf = await readFile(filePath)
    const entries = parseZipDirectory(buf)

    const hasContentTypes = entries.some((e) => e.name === '[Content_Types].xml')
    const presEntry = entries.find((e) => e.name === 'ppt/presentation.xml')
    if (!hasContentTypes || !presEntry) {
      throw new Error('Invalid PPTX structure: missing presentation metadata.')
    }

    if (entries.some((e) => e.name.toLowerCase().includes('encryptedpackage'))) {
      throw new Error('Password-protected presentations cannot be imported.')
    }

    const presXml = await extractZipEntryText(buf, presEntry)
    const sldSzMatch = presXml.match(/<p:sldSz\b[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/)
    const cx = sldSzMatch ? Number(sldSzMatch[1]) : 12192000
    const cy = sldSzMatch ? Number(sldSzMatch[2]) : 6858000
    const aspect = classifyAspectRatio(cx, cy)

    const slideEntries = entries.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    if (slideEntries.length === 0) {
      throw new Error('This presentation contains no slides.')
    }

    const warnings: string[] = [
      'Imported PowerPoint slides are static images; animations and transitions are not played.'
    ]

    let hasAnimations = false
    let hasTransitions = false
    let hasEmbeddedMedia = entries.some((e) => /\.(mp4|mov|wmv|avi|mp3|wav)$/i.test(e.name))
    const hasMacros = entries.some((e) => e.name.toLowerCase().endsWith('vbaproject.bin'))

    for (const se of slideEntries) {
      const xml = await extractZipEntryText(buf, se)
      if (xml.includes('<p:timing')) hasAnimations = true
      if (xml.includes('<p:transition')) hasTransitions = true
      if (xml.includes('<p:video') || xml.includes('<p:audio')) hasEmbeddedMedia = true
    }

    if (hasAnimations) warnings.push('Animations detected and flattened to static slide frames.')
    if (hasTransitions) warnings.push('Slide transitions detected and omitted.')
    if (hasEmbeddedMedia) warnings.push('Embedded audio/video detected and will not play.')
    if (hasMacros) warnings.push('Embedded macros detected and ignored for security.')

    return {
      aspectRatio: aspect.label,
      widthRatio: aspect.w,
      heightRatio: aspect.h,
      slideCount: slideEntries.length,
      warnings
    }
  }

  private getConvertersRoots(): string[] {
    const platformSubdir =
      process.platform === 'win32'
        ? 'win'
        : process.platform === 'darwin'
          ? 'mac'
          : process.platform
    if (app.isPackaged) {
      return [
        join(process.resourcesPath, 'converters'),
        join(process.resourcesPath, 'converters', platformSubdir)
      ]
    }
    return [
      join(__dirname, '../../resources/converters', platformSubdir),
      join(__dirname, '../../resources/converters')
    ]
  }

  private async findLibreOffice(): Promise<{
    path: string | null
    source: 'managed' | 'bundled' | 'system' | 'none'
  }> {
    if (this.dependencyManager) {
      const resolved = await this.dependencyManager.resolveLibreOffice()
      if (resolved.path) {
        return {
          path: resolved.path,
          source: resolved.source === 'none' ? 'none' : resolved.source
        }
      }
    }
    const converterRoots = this.getConvertersRoots()
    const bundledCandidates = converterRoots.flatMap((convertersRoot) =>
      process.platform === 'win32'
        ? [join(convertersRoot, 'libreoffice', 'program', 'soffice.exe')]
        : process.platform === 'darwin'
          ? [
              join(
                convertersRoot,
                'libreoffice',
                'LibreOffice.app',
                'Contents',
                'MacOS',
                'soffice'
              ),
              join(convertersRoot, 'libreoffice', 'Contents', 'MacOS', 'soffice'),
              join(convertersRoot, 'libreoffice', 'MacOS', 'soffice')
            ]
          : [join(convertersRoot, 'libreoffice', 'program', 'soffice')]
    )

    for (const candidate of bundledCandidates) {
      try {
        const st = await stat(candidate)
        if (st.isFile()) {
          return { path: candidate, source: 'bundled' }
        }
      } catch {
        // Continue to system fallback
      }
    }

    const systemCandidates =
      process.platform === 'win32'
        ? [
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
          ]
        : process.platform === 'darwin'
          ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice']
          : ['/usr/bin/soffice', '/usr/local/bin/soffice']

    for (const candidate of systemCandidates) {
      try {
        const st = await stat(candidate)
        if (st.isFile()) {
          return { path: candidate, source: 'system' }
        }
      } catch {
        // Continue searching
      }
    }

    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which'
      const { stdout } = await execFileAsync(cmd, ['soffice'])
      const firstLine = stdout.split(/\r?\n/)[0]?.trim()
      if (firstLine) {
        return { path: firstLine, source: 'system' }
      }
    } catch {
      // Not on PATH
    }

    return { path: null, source: 'none' }
  }

  private async findPoppler(): Promise<string | null> {
    if (this.dependencyManager) {
      const resolved = await this.dependencyManager.resolvePoppler()
      if (resolved.path) return resolved.path
    }
    const converterRoots = this.getConvertersRoots()
    const bundledCandidates = converterRoots.flatMap((convertersRoot) =>
      process.platform === 'win32'
        ? [join(convertersRoot, 'poppler', 'Library', 'bin', 'pdftoppm.exe')]
        : [
            join(convertersRoot, 'poppler', 'bin', 'pdftoppm'),
            join(convertersRoot, 'poppler', 'pdftoppm')
          ]
    )

    for (const bundled of bundledCandidates) {
      try {
        const st = await stat(bundled)
        if (st.isFile()) return bundled
      } catch {
        // Try next candidate
      }
    }

    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which'
      const { stdout } = await execFileAsync(cmd, ['pdftoppm'])
      const firstLine = stdout.split(/\r?\n/)[0]?.trim()
      return firstLine || null
    } catch {
      return null
    }
  }

  private convertPptxToPdf(
    sofficePath: string,
    pptxPath: string,
    outDir: string,
    profileDir: string
  ): Promise<string> {
    const profileUri = pathToFileURL(profileDir).href
    return new Promise((resolve, reject) => {
      const child = execFile(
        sofficePath,
        [
          '--headless',
          '--norestore',
          '--nolockcheck',
          `-env:UserInstallation=${profileUri}`,
          '--convert-to',
          'pdf',
          '--outdir',
          outDir,
          pptxPath
        ],
        { timeout: 120_000 },
        async (error, _stdout, stderr) => {
          this.activeChild = null
          if (error) {
            debugManager.record({
              level: 'error',
              source: 'PptxImportManager',
              functionName: 'convertPptxToPdf',
              operation: 'PPTX Import',
              stage: 'LibreOffice conversion',
              message: stderr?.trim() || error.message,
              error
            })
            reject(
              new Error(
                error.killed
                  ? 'PowerPoint conversion timed out.'
                  : 'LibreOffice failed to convert this presentation to PDF.'
              )
            )
            return
          }
          try {
            const files = await readdir(outDir)
            const pdfName = files.find((f) => f.toLowerCase().endsWith('.pdf'))
            if (!pdfName) {
              reject(new Error('PDF output was not produced by LibreOffice.'))
              return
            }
            resolve(join(outDir, pdfName))
          } catch (readErr) {
            reject(readErr)
          }
        }
      )
      this.activeChild = child
    })
  }

  private async renderPdfToPngs(
    pdfPath: string,
    tempDir: string,
    inspection: PptxInspection
  ): Promise<string[]> {
    const pdftoppmPath = await this.findPoppler()
    if (pdftoppmPath) {
      try {
        const prefix = join(tempDir, 'page')
        const env =
          process.platform === 'darwin'
            ? {
                ...process.env,
                DYLD_LIBRARY_PATH: [
                  join(pdftoppmPath, '../../lib'),
                  process.env.DYLD_LIBRARY_PATH ?? ''
                ]
                  .filter(Boolean)
                  .join(':')
              }
            : process.env
        await execFileAsync(pdftoppmPath, ['-png', '-r', '150', pdfPath, prefix], {
          timeout: 120_000,
          env
        })
        const files = (await readdir(tempDir))
          .filter((f) => /^page-\d+\.png$/i.test(f))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        if (files.length > 0) {
          return files.map((f) => join(tempDir, f))
        }
      } catch {
        // Fallback to Chromium offscreen PDF rendering
      }
    }

    // Fallback: convert PDF pages via LibreOffice -> HTML/images or soffice per-page?
    // Even cleaner: render each PDF page in a hidden offscreen Chromium BrowserWindow
    const width = Math.round(1080 * (inspection.widthRatio / inspection.heightRatio))
    const height = 1080
    const pngPaths: string[] = []

    const win = new BrowserWindow({
      width,
      height,
      show: false,
      webPreferences: {
        offscreen: true,
        plugins: true
      }
    })

    try {
      for (let page = 1; page <= inspection.slideCount; page++) {
        if (this.canceled) break
        const fileUrl = `${pathToFileURL(pdfPath).href}#page=${page}&toolbar=0&navpanes=0&scrollbar=0&view=Fit`
        await win.loadURL(fileUrl)
        await new Promise((r) => setTimeout(r, 350))
        const img = await win.webContents.capturePage()
        const outPath = join(tempDir, `slide-${page}.png`)
        await writeFile(outPath, img.toPNG())
        pngPaths.push(outPath)
      }
    } finally {
      if (!win.isDestroyed()) win.destroy()
    }

    return pngPaths
  }

  private async loadCatalog(): Promise<void> {
    let primaryErr: unknown = null
    try {
      const raw = await readFile(this.catalogPath, 'utf-8')
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        this.catalog = parsed
        this.catalogWriteBlocked = false
        return
      }
      primaryErr = new Error('Invalid PPTX catalog structure')
    } catch (error) {
      primaryErr = error
    }

    const isMissing = (primaryErr as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

    try {
      const bakRaw = await readFile(this.catalogBackupPath, 'utf-8')
      const bakParsed = JSON.parse(bakRaw)
      if (Array.isArray(bakParsed)) {
        this.catalog = bakParsed
        this.catalogWriteBlocked = false
        return
      }
    } catch {
      // No valid backup
    }

    this.catalog = []
    this.catalogWriteBlocked = !isMissing
  }

  private async saveCatalog(): Promise<void> {
    if (this.catalogWriteBlocked) {
      throw new Error(
        'PPTX catalog failed to load safely. Writes are blocked to protect existing catalog.json.'
      )
    }

    try {
      const st = await stat(this.catalogPath)
      if (st.isFile() && st.size > 0) {
        await copyFile(this.catalogPath, this.catalogBackupPath)
      }
    } catch {
      // First write
    }

    const serialized = JSON.stringify(this.catalog, null, 2)
    const tmp = `${this.catalogPath}.tmp`
    await writeFile(tmp, serialized, 'utf-8')
    try {
      await rename(tmp, this.catalogPath)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'EPERM' || code === 'EBUSY') {
        await writeFile(this.catalogPath, serialized, 'utf-8')
        await unlink(tmp).catch(() => undefined)
      } else {
        await unlink(tmp).catch(() => undefined)
        throw error
      }
    }
  }
}
