import type { MediaKind, SupportedMediaMime } from './types'

export interface MediaFormatSpec {
  mimeType: SupportedMediaMime
  kind: MediaKind
  formatLabel: string
  extensions: readonly string[]
  canonicalExtension: string
  maxBytes: number
}

const MAX_IMAGE_BYTES = 50 * 1024 * 1024 // 50 MB
const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024 // 2 GB

export const SUPPORTED_MEDIA_FORMATS: readonly MediaFormatSpec[] = [
  {
    mimeType: 'image/png',
    kind: 'image',
    formatLabel: 'PNG',
    extensions: ['png'],
    canonicalExtension: 'png',
    maxBytes: MAX_IMAGE_BYTES
  },
  {
    mimeType: 'image/jpeg',
    kind: 'image',
    formatLabel: 'JPEG',
    extensions: ['jpg', 'jpeg'],
    canonicalExtension: 'jpg',
    maxBytes: MAX_IMAGE_BYTES
  },
  {
    mimeType: 'image/webp',
    kind: 'image',
    formatLabel: 'WebP',
    extensions: ['webp'],
    canonicalExtension: 'webp',
    maxBytes: MAX_IMAGE_BYTES
  },
  {
    mimeType: 'image/gif',
    kind: 'image',
    formatLabel: 'GIF',
    extensions: ['gif'],
    canonicalExtension: 'gif',
    maxBytes: MAX_IMAGE_BYTES
  },
  {
    mimeType: 'image/bmp',
    kind: 'image',
    formatLabel: 'BMP',
    extensions: ['bmp'],
    canonicalExtension: 'bmp',
    maxBytes: MAX_IMAGE_BYTES
  },
  {
    mimeType: 'image/avif',
    kind: 'image',
    formatLabel: 'AVIF',
    extensions: ['avif'],
    canonicalExtension: 'avif',
    maxBytes: MAX_IMAGE_BYTES
  },
  {
    mimeType: 'video/mp4',
    kind: 'video',
    formatLabel: 'MP4',
    extensions: ['mp4'],
    canonicalExtension: 'mp4',
    maxBytes: MAX_VIDEO_BYTES
  },
  {
    mimeType: 'video/webm',
    kind: 'video',
    formatLabel: 'WebM',
    extensions: ['webm'],
    canonicalExtension: 'webm',
    maxBytes: MAX_VIDEO_BYTES
  },
  {
    mimeType: 'video/quicktime',
    kind: 'video',
    formatLabel: 'MOV',
    extensions: ['mov'],
    canonicalExtension: 'mov',
    maxBytes: MAX_VIDEO_BYTES
  }
] as const

export const IMAGE_EXTENSIONS: string[] = SUPPORTED_MEDIA_FORMATS.filter(
  (f) => f.kind === 'image'
).flatMap((f) => [...f.extensions])

export const VIDEO_EXTENSIONS: string[] = SUPPORTED_MEDIA_FORMATS.filter(
  (f) => f.kind === 'video'
).flatMap((f) => [...f.extensions])

export const ALL_MEDIA_EXTENSIONS: string[] = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS]

export const FORMAT_BY_MIME: Record<SupportedMediaMime, MediaFormatSpec> = Object.fromEntries(
  SUPPORTED_MEDIA_FORMATS.map((spec) => [spec.mimeType, spec])
) as Record<SupportedMediaMime, MediaFormatSpec>

export function isSupportedExtension(extWithoutDot: string): boolean {
  return ALL_MEDIA_EXTENSIONS.includes(extWithoutDot.toLowerCase())
}
