import type {
  BibleBookSummary,
  BibleChapterData,
  BiblePassageResult,
  BibleProviderKind,
  BibleSearchHit,
  BibleTranslationMeta
} from '../../shared/types'

/**
 * Common interface implemented by offline, online, and downloadable Bible providers.
 * Renderer components interact strictly through BibleManager IPC and never depend on
 * provider-specific storage or API details.
 */
export interface BibleProvider {
  readonly id: string
  readonly name: string
  readonly kind: BibleProviderKind
  listTranslations(): Promise<BibleTranslationMeta[]> | BibleTranslationMeta[]
  getBooks(translationId: string): Promise<BibleBookSummary[]> | BibleBookSummary[]
  getChapter(
    translationId: string,
    bookId: string,
    chapter: number
  ): Promise<BibleChapterData | null> | BibleChapterData | null
  lookupReference(
    translationId: string,
    rawQuery: string
  ): Promise<BiblePassageResult> | BiblePassageResult
  searchKeywords(
    translationId: string,
    rawQuery: string,
    limit?: number
  ): Promise<BibleSearchHit[]> | BibleSearchHit[]
  isTranslationAvailable(translationId: string): Promise<boolean> | boolean
  isOfflineAvailable(translationId: string): Promise<boolean> | boolean
}

/**
 * Interface reserved for future offline Bible package downloading (Phase 2.2+).
 * Kept decoupled from converter dependencies and media library storage.
 */
export interface BiblePackageDownloadService {
  downloadTranslation(
    translationId: string,
    onProgress?: (percent: number, downloadedBytes: number, totalBytes: number) => void
  ): Promise<{ ok: boolean; error?: string }>
  cancelDownload(translationId: string): void
  validatePackage(packagePath: string): Promise<{ valid: boolean; reason?: string }>
  checkForUpdate(translationId: string): Promise<{ updateAvailable: boolean; version?: string }>
  removeTranslation(translationId: string): Promise<{ ok: boolean; error?: string }>
  getStorageUsageBytes(): Promise<number>
}

/**
 * Safely validates raw translation metadata without assuming redistribution rights
 * or public-domain status.
 */
export function validateTranslationMetadata(
  raw: unknown,
  providerId: string,
  defaults?: { offlineAvailable?: boolean; onlineAvailable?: boolean }
): BibleTranslationMeta | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  if (typeof m.id !== 'string' || !m.id.trim()) return null
  if (typeof m.name !== 'string' || !m.name.trim()) return null

  const offlineAvailable =
    typeof m.offlineAvailable === 'boolean'
      ? m.offlineAvailable
      : (defaults?.offlineAvailable ?? false)
  const onlineAvailable =
    typeof m.onlineAvailable === 'boolean'
      ? m.onlineAvailable
      : (defaults?.onlineAvailable ?? false)

  return {
    id: m.id.trim(),
    name: m.name.trim(),
    abbreviation:
      typeof m.abbreviation === 'string' && m.abbreviation.trim()
        ? m.abbreviation.trim()
        : m.id.trim().toUpperCase(),
    language: typeof m.language === 'string' && m.language.trim() ? m.language.trim() : 'Unknown',
    edition: typeof m.edition === 'string' ? m.edition.trim() : '',
    source: typeof m.source === 'string' ? m.source.trim() : '',
    // Never assume public domain if license is omitted
    license:
      typeof m.license === 'string' && m.license.trim()
        ? m.license.trim()
        : 'Unspecified license — verify rights before redistribution',
    description: typeof m.description === 'string' ? m.description.trim() : undefined,
    attribution: typeof m.attribution === 'string' ? m.attribution.trim() : undefined,
    providerId,
    availabilityStatus: offlineAvailable ? 'installed' : onlineAvailable ? 'online' : 'unavailable',
    onlineAvailable,
    offlineAvailable,
    downloadStatus: offlineAvailable ? 'installed' : 'not-downloaded',
    downloadSizeBytes:
      typeof m.downloadSizeBytes === 'number' && m.downloadSizeBytes >= 0
        ? m.downloadSizeBytes
        : null,
    installedVersion:
      typeof m.installedVersion === 'string' && m.installedVersion.trim()
        ? m.installedVersion.trim()
        : offlineAvailable
          ? '1.0.0'
          : null
  }
}
