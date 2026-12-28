import { randomUUID } from 'crypto'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { extname, join, posix } from 'path'
import { inflateRaw } from 'zlib'
import { promisify } from 'util'
import type {
  BlankSlide,
  FontFamily,
  HorizontalAlign,
  TextSlideElement,
  VerticalAlign
} from '../shared/types'

const inflateRawAsync = promisify(inflateRaw)
const LOGICAL_W = 1920
const LOGICAL_H = 1080
const MAX_ZIP_ENTRIES = 5000
const MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024

interface ZipEntry {
  name: string
  compressionMethod: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}

function parseCentralDirectory(buf: Buffer): ZipEntry[] {
  let eocdOffset = -1
  const minOffset = Math.max(0, buf.length - 65557)
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw new Error('Corrupted PPTX archive: missing ZIP directory.')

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
    entries.push({ name, compressionMethod, compressedSize, uncompressedSize, localHeaderOffset })
    offset += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

async function extractEntryBuffer(buf: Buffer, entry: ZipEntry): Promise<Buffer> {
  const lh = entry.localHeaderOffset
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new Error(`Corrupted ZIP local header for ${entry.name}`)
  }
  const nameLen = buf.readUInt16LE(lh + 26)
  const extraLen = buf.readUInt16LE(lh + 28)
  const dataStart = lh + 30 + nameLen + extraLen
  const compressed = buf.subarray(dataStart, dataStart + entry.compressedSize)
  if (entry.compressionMethod === 0) return Buffer.from(compressed)
  if (entry.compressionMethod === 8) {
    return (await inflateRawAsync(compressed, { maxOutputLength: 32 * 1024 * 1024 })) as Buffer
  }
  throw new Error(`Unsupported ZIP compression method in ${entry.name}`)
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
}

function mapFontFamily(typeface: string | null): FontFamily {
  if (!typeface) return 'Arial'
  const lower = typeface.toLowerCase()
  if (lower.includes('georgia')) return 'Georgia'
  if (lower.includes('times')) return 'Times New Roman'
  if (lower.includes('verdana')) return 'Verdana'
  if (lower.includes('tahoma')) return 'Tahoma'
  return 'Arial'
}

function mapHorizontalAlign(algn: string | null): HorizontalAlign {
  if (algn === 'ctr') return 'center'
  if (algn === 'r') return 'right'
  return 'left'
}

function mapVerticalAlign(anchor: string | null): VerticalAlign {
  if (anchor === 'ctr') return 'center'
  if (anchor === 'b') return 'bottom'
  return 'top'
}

function extractSolidHex(xmlFragment: string): string | null {
  const srgb = xmlFragment.match(/<a:srgbClr\b[^>]*\bval="([0-9A-Fa-f]{6})"/)
  if (srgb) return `#${srgb[1].toUpperCase()}`
  return null
}

function extractColorLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return 0.299 * r + 0.587 * g + 0.114 * b
}

function parseRels(relsXml: string): Map<string, string> {
  const map = new Map<string, string>()
  const re = /<Relationship\b[^>]*>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(relsXml)) !== null) {
    const tag = m[0]
    const id = tag.match(/\bId="([^"]+)"/)?.[1]
    const target = tag.match(/\bTarget="([^"]+)"/)?.[1]
    if (id && target) map.set(id, target)
  }
  return map
}

export interface EditablePptxExtraction {
  slides: BlankSlide[]
  aspectRatio: string
  warnings: string[]
  extractedTextCount: number
  extractedBackgroundCount: number
}

/**
 * Extracts native editable SELAH TextSlideElements and supported background images
 * directly from PPTX OOXML without overlaying text on flattened slide screenshots.
 */
export async function extractEditablePptxSlides(
  filePath: string,
  tempDir: string,
  importBackgroundImages: (paths: string[]) => Promise<Map<string, string>>
): Promise<EditablePptxExtraction> {
  const buf = await readFile(filePath)
  const entries = parseCentralDirectory(buf)
  const entryMap = new Map(entries.map((e) => [e.name, e]))

  // Read slide dimensions
  const presEntry = entryMap.get('ppt/presentation.xml')
  let cx = 12192000
  let cy = 6858000
  if (presEntry) {
    const presXml = (await extractEntryBuffer(buf, presEntry)).toString('utf8')
    const sldSzTag = presXml.match(/<p:sldSz\b[^>]*>/)?.[0] ?? ''
    const cxVal = sldSzTag.match(/\bcx="(\d+)"/)?.[1]
    const cyVal = sldSzTag.match(/\bcy="(\d+)"/)?.[1]
    if (cxVal) cx = Number(cxVal)
    if (cyVal) cy = Number(cyVal)
  }

  const ratio = cy > 0 ? cx / cy : 16 / 9
  const aspectRatio =
    Math.abs(ratio - 16 / 9) < 0.05
      ? '16:9'
      : Math.abs(ratio - 4 / 3) < 0.05
        ? '4:3'
        : `${ratio.toFixed(2)}:1`

  // Scale EMU coordinates into logical 1920x1080 canvas preserving aspect ratio
  const scale = Math.min(LOGICAL_W / cx, LOGICAL_H / cy)
  const offsetX = Math.round((LOGICAL_W - cx * scale) / 2)
  const offsetY = Math.round((LOGICAL_H - cy * scale) / 2)
  // 1 pt = 12700 EMU; PPTX sz is in 1/100 pt
  const ptToPxScale = 12700 * scale

  const slideEntries = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  if (slideEntries.length === 0) {
    throw new Error('No slides found in this PPTX archive.')
  }

  await mkdir(tempDir, { recursive: true })
  const warnings = new Set<string>()
  const bgTempPaths = new Map<string, string>() // zipEntryName -> tempFilePath
  const rawSlides: Array<{
    slideNumber: number
    bgColor: string
    bgZipPath: string | null
    elements: TextSlideElement[]
  }> = []

  let extractedTextCount = 0

  try {
    for (let i = 0; i < slideEntries.length; i++) {
      const entry = slideEntries[i]
      const slideNumber = Number(entry.name.match(/slide(\d+)\.xml$/)?.[1] ?? i + 1)
      const xml = (await extractEntryBuffer(buf, entry)).toString('utf8')

      // Load relationships for background image lookup
      const relsName = `ppt/slides/_rels/slide${slideNumber}.xml.rels`
      const relsEntry = entryMap.get(relsName)
      const rels = relsEntry
        ? parseRels((await extractEntryBuffer(buf, relsEntry)).toString('utf8'))
        : new Map<string, string>()

      // Background color & optional background image
      const bgBlock = xml.match(/<p:bg\b[\s\S]*?<\/p:bg>/)?.[0] ?? ''
      let bgColor = '#000000'
      let bgZipPath: string | null = null
      if (bgBlock) {
        const foundColor = extractSolidHex(bgBlock)
        if (foundColor) bgColor = foundColor
        const embedId = bgBlock.match(/<a:blip\b[^>]*\br:embed="([^"]+)"/)?.[1]
        if (embedId && rels.has(embedId)) {
          const target = rels.get(embedId)!
          const normalized = posix.normalize(posix.join('ppt/slides', target))
          const imgEntry = entryMap.get(normalized)
          const ext = extname(normalized).toLowerCase()
          if (imgEntry && ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(ext)) {
            if (!bgTempPaths.has(normalized)) {
              const outFile = join(tempDir, `bg-${bgTempPaths.size + 1}${ext}`)
              await writeFile(outFile, await extractEntryBuffer(buf, imgEntry))
              bgTempPaths.set(normalized, outFile)
            }
            bgZipPath = normalized
          } else {
            warnings.add('Some background media formats could not be extracted in Editable Mode.')
          }
        } else if (bgBlock.includes('<a:gradFill')) {
          warnings.add('Gradient backgrounds are approximated with a solid color in Editable Mode.')
        }
      }

      if (xml.includes('<p:graphicFrame')) {
        warnings.add('Tables or charts detected — use Original Appearance mode for exact layout.')
      }
      if (xml.includes('<p:pic')) {
        warnings.add(
          'Embedded slide pictures were skipped in Editable Mode — use Original Appearance mode if needed.'
        )
      }

      const defaultTextColor = extractColorLuminance(bgColor) > 150 ? '#111827' : '#FFFFFF'
      const elements: TextSlideElement[] = []

      const shapeRegex = /<p:sp\b[\s\S]*?<\/p:sp>/g
      let sm: RegExpExecArray | null
      let zIdx = 1
      while ((sm = shapeRegex.exec(xml)) !== null) {
        const sp = sm[0]
        const txBody = sp.match(/<p:txBody\b[\s\S]*?<\/p:txBody>/)?.[0]
        if (!txBody) continue

        // Extract paragraphs
        const paragraphs: string[] = []
        const pRegex = /<a:p\b[\s\S]*?<\/a:p>/g
        let pm: RegExpExecArray | null
        let firstAlign: HorizontalAlign = 'left'
        let firstFontSize: number | null = null
        let firstBold = false
        let firstColor: string | null = null
        let firstFont: string | null = null

        while ((pm = pRegex.exec(txBody)) !== null) {
          const pXml = pm[0]
          if (paragraphs.length === 0) {
            const algn = pXml.match(/<a:pPr\b[^>]*\balgn="([^"]+)"/)?.[1] ?? null
            firstAlign = mapHorizontalAlign(algn)
          }
          const tMatches = pXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g) ?? []
          const line = tMatches
            .map((t) => decodeXmlEntities(t.replace(/^<a:t\b[^>]*>/, '').replace(/<\/a:t>$/, '')))
            .join('')
          paragraphs.push(line)

          if (firstFontSize === null) {
            const sz = pXml.match(/<a:rPr\b[^>]*\bsz="(\d+)"/)?.[1]
            if (sz) firstFontSize = Number(sz) / 100
          }
          if (!firstBold && /<a:rPr\b[^>]*\bb="1"/.test(pXml)) {
            firstBold = true
          }
          if (!firstColor) {
            const rPr = pXml.match(/<a:rPr\b[\s\S]*?<\/a:rPr>/)?.[0]
            if (rPr) firstColor = extractSolidHex(rPr)
          }
          if (!firstFont) {
            const latin = pXml.match(/<a:latin\b[^>]*\btypeface="([^"]+)"/)?.[1]
            if (latin) firstFont = latin
          }
        }

        const text = paragraphs.join('\n').trim()
        if (!text) continue

        // Extract transform (position, size, rotation)
        const xfrm = sp.match(/<a:xfrm\b[^>]*>[\s\S]*?<\/a:xfrm>/)?.[0] ?? ''
        const rotRaw = xfrm.match(/<a:xfrm\b[^>]*\brot="(-?\d+)"/)?.[1]
        const rotation = rotRaw ? Math.round((Number(rotRaw) / 60000) * 10) / 10 : 0

        const offTag = xfrm.match(/<a:off\b[^>]*>/)?.[0] ?? ''
        const extTag = xfrm.match(/<a:ext\b[^>]*>/)?.[0] ?? ''
        const offX = Number(offTag.match(/\bx="(-?\d+)"/)?.[1] ?? 0)
        const offY = Number(offTag.match(/\by="(-?\d+)"/)?.[1] ?? 0)
        const extCx = Number(extTag.match(/\bcx="(\d+)"/)?.[1] ?? cx * 0.7)
        const extCy = Number(extTag.match(/\bcy="(\d+)"/)?.[1] ?? cy * 0.25)

        const x = Math.round(offsetX + offX * scale)
        const y = Math.round(offsetY + offY * scale)
        const width = Math.max(80, Math.round(extCx * scale))
        const height = Math.max(40, Math.round(extCy * scale))
        const anchor = txBody.match(/<a:bodyPr\b[^>]*\banchor="([^"]+)"/)?.[1] ?? null
        const computedFontSize = firstFontSize
          ? Math.max(16, Math.min(180, Math.round(firstFontSize * ptToPxScale)))
          : 44

        elements.push({
          id: randomUUID(),
          type: 'text',
          name: text.slice(0, 28) || `Text ${zIdx}`,
          x,
          y,
          width,
          height,
          rotation,
          zIndex: zIdx++,
          locked: false,
          visible: true,
          opacity: 100,
          text,
          fontFamily: mapFontFamily(firstFont),
          fontSize: computedFontSize,
          fontWeight: firstBold ? 'bold' : 'normal',
          textColor: firstColor ?? defaultTextColor,
          horizontalAlign: firstAlign,
          verticalAlign: mapVerticalAlign(anchor),
          lineHeight: 1.2,
          textShadow: false
        })
        extractedTextCount += 1
      }

      rawSlides.push({ slideNumber, bgColor, bgZipPath, elements })
    }

    // Import extracted background images into SELAH Media Library (deduplicated via SHA-256)
    const uniquePaths = Array.from(bgTempPaths.values())
    const pathToAssetId =
      uniquePaths.length > 0 ? await importBackgroundImages(uniquePaths) : new Map<string, string>()

    let extractedBackgroundCount = 0
    const slides: BlankSlide[] = rawSlides.map((rs) => {
      const tempPath = rs.bgZipPath ? bgTempPaths.get(rs.bgZipPath) : undefined
      const imageAssetId = tempPath ? (pathToAssetId.get(tempPath) ?? null) : null
      if (imageAssetId) extractedBackgroundCount += 1
      return {
        id: randomUUID(),
        type: 'blank',
        label: `Slide ${rs.slideNumber}`,
        background: {
          type: imageAssetId ? 'image' : 'solid',
          color: rs.bgColor,
          imageAssetId,
          fit: 'contain',
          imageOpacity: 100,
          overlay: {
            enabled: false,
            color: '#000000',
            opacity: 0
          }
        },
        elements: rs.elements
      }
    })

    if (extractedTextCount === 0) {
      warnings.add(
        'No editable text boxes were found in this PPTX (slides may be image-based). Consider Original Appearance mode.'
      )
    }

    return {
      slides,
      aspectRatio,
      warnings: Array.from(warnings),
      extractedTextCount,
      extractedBackgroundCount
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => undefined)
  }
}
