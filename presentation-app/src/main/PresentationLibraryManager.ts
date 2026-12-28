import { app } from 'electron'
import { randomUUID } from 'crypto'
import { copyFile, mkdir, readFile, rename, rm, stat, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import {
  DEFAULT_PRESENTATION_CATEGORIES,
  type LoadSavedPresentationResult,
  type PresentationLibraryActionResult,
  type PresentationLibrarySnapshot,
  type PresentationStorageStatus,
  type SavePresentationInput,
  type SavedPresentationMeta,
  type SavedPresentationRecord,
  type Slide,
  type SlideStyle,
  type UpdatePresentationMetaPatch
} from '../shared/types'

const SCHEMA_VERSION = 1

interface LibraryCatalogFile {
  schemaVersion: number
  categories: string[]
  presentations: SavedPresentationMeta[]
}

async function atomicWriteBuffer(targetPath: string, data: string | Buffer): Promise<void> {
  const tmpPath = `${targetPath}.tmp`
  await writeFile(tmpPath, data)
  try {
    await rename(tmpPath, targetPath)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code
    if (code === 'EPERM' || code === 'EBUSY') {
      await writeFile(targetPath, data)
      await unlink(tmpPath).catch(() => undefined)
    } else {
      await unlink(tmpPath).catch(() => undefined)
      throw error
    }
  }
}

function isSafePresentationId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{8,64}$/.test(id)
}

function sanitizeMeta(raw: unknown): SavedPresentationMeta | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !isSafePresentationId(r.id)) return null

  const now = Date.now()
  return {
    id: r.id,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'Untitled Presentation',
    description: typeof r.description === 'string' ? r.description : '',
    category: typeof r.category === 'string' && r.category.trim() ? r.category.trim() : 'General',
    tags: Array.isArray(r.tags)
      ? r.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [],
    favorite: Boolean(r.favorite),
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now,
    slideCount: typeof r.slideCount === 'number' ? Math.max(0, r.slideCount) : 0,
    hasThumbnail: Boolean(r.hasThumbnail),
    schemaVersion: typeof r.schemaVersion === 'number' ? r.schemaVersion : SCHEMA_VERSION
  }
}

function mergeCategories(rawCategories: unknown, presentations: SavedPresentationMeta[]): string[] {
  const seen = new Set<string>(DEFAULT_PRESENTATION_CATEGORIES)
  if (Array.isArray(rawCategories)) {
    for (const item of rawCategories) {
      if (typeof item === 'string' && item.trim()) {
        seen.add(item.trim())
      }
    }
  }
  for (const p of presentations) {
    if (p.category.trim()) {
      seen.add(p.category.trim())
    }
  }
  return Array.from(seen)
}

function extractMediaIdsFromSlides(slides: Slide[]): string[] {
  const ids: string[] = []
  for (const slide of slides) {
    if (
      (slide.background.type === 'image' || slide.background.type === 'video') &&
      slide.background.imageAssetId
    ) {
      ids.push(slide.background.imageAssetId)
    }
    if (Array.isArray(slide.elements)) {
      for (const el of slide.elements) {
        if (el.type === 'image' && el.imageAssetId) {
          ids.push(el.imageAssetId)
        }
      }
    }
  }
  return ids
}

/**
 * Manages persistent saved presentation decks in userData/presentations/library/.
 * Kept separate from PptxImportManager's userData/presentations/{assets,thumbs,catalog.json}
 * so imported PPTX assets and active-deck storage never conflict.
 */
export class PresentationLibraryManager {
  private libraryDir = ''
  private decksDir = ''
  private catalogPath = ''
  private backupPath = ''
  private presentations: SavedPresentationMeta[] = []
  private categories: string[] = [...DEFAULT_PRESENTATION_CATEGORIES]
  private storageStatus: PresentationStorageStatus = 'loading'
  private loadError: string | null = null
  private backupAvailable = false
  private writeQueue: Promise<void> = Promise.resolve()
  private initialized = false

  public async initialize(userDataDirOverride?: string): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.libraryDir = join(
      userDataDirOverride ?? app.getPath('userData'),
      'presentations',
      'library'
    )
    this.decksDir = join(this.libraryDir, 'decks')
    this.catalogPath = join(this.libraryDir, 'catalog.json')
    this.backupPath = join(this.libraryDir, 'catalog.bak.json')

    try {
      await mkdir(this.decksDir, { recursive: true })
    } catch {
      this.storageStatus = 'load-failed'
      this.loadError = 'Unable to create or access presentation library storage directory.'
      return
    }

    await this.loadCatalog()
  }

  public getSnapshot(): PresentationLibrarySnapshot {
    return {
      status: this.storageStatus,
      presentations: this.presentations.map((p) => ({ ...p, tags: [...p.tags] })),
      categories: [...this.categories],
      error: this.loadError,
      backupAvailable: this.backupAvailable
    }
  }

  public resolveThumbnailPath(presentationId: string): string | null {
    if (!isSafePresentationId(presentationId)) return null
    return join(this.decksDir, presentationId, 'thumbnail.png')
  }

  public async loadPresentation(presentationId: string): Promise<LoadSavedPresentationResult> {
    if (!this.initialized || this.storageStatus === 'loading') {
      return { ok: false, error: 'Presentation library is still initializing.' }
    }
    if (!isSafePresentationId(presentationId)) {
      return { ok: false, error: 'Invalid presentation identifier.' }
    }

    const meta = this.presentations.find((p) => p.id === presentationId)
    if (!meta) {
      return { ok: false, error: 'Presentation not found in library.' }
    }

    const deckPath = join(this.decksDir, presentationId, 'presentation.json')
    try {
      const raw = await readFile(deckPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<SavedPresentationRecord>
      if (!parsed || !Array.isArray(parsed.slides)) {
        return { ok: false, error: 'Saved presentation data is invalid or corrupted.' }
      }
      return {
        ok: true,
        record: {
          ...meta,
          tags: [...meta.tags],
          slides: structuredClone(parsed.slides),
          ...(parsed.presentationStyle
            ? { presentationStyle: structuredClone(parsed.presentationStyle) }
            : {})
        }
      }
    } catch {
      return { ok: false, error: 'Unable to read saved presentation file.' }
    }
  }

  public async savePresentation(
    input: SavePresentationInput
  ): Promise<PresentationLibraryActionResult> {
    if (!this.initialized || this.storageStatus === 'loading') {
      return { ok: false, error: 'Presentation library is still initializing.' }
    }
    if (this.storageStatus === 'load-failed' || this.storageStatus === 'corrupted') {
      return {
        ok: false,
        error:
          'Presentation library could not be loaded safely. Destructive writes are disabled to protect existing data.'
      }
    }

    const trimmedName = input.name.trim()
    if (!trimmedName) {
      return { ok: false, error: 'Presentation name cannot be empty.' }
    }

    const category = input.category.trim() || 'General'
    const tags = Array.isArray(input.tags)
      ? Array.from(new Set(input.tags.map((t) => t.trim()).filter(Boolean)))
      : []

    return this.enqueueWrite(async () => {
      const now = Date.now()
      const existing =
        input.id && isSafePresentationId(input.id)
          ? this.presentations.find((p) => p.id === input.id)
          : undefined

      const id = existing ? existing.id : randomUUID()
      const deckDir = join(this.decksDir, id)
      await mkdir(deckDir, { recursive: true })

      let hasThumbnail = existing?.hasThumbnail ?? false
      if (input.thumbnailDataUrl) {
        const base64 = input.thumbnailDataUrl.split(',')[1]
        if (base64) {
          const thumbBuf = Buffer.from(base64, 'base64')
          const thumbPath = join(deckDir, 'thumbnail.png')
          await atomicWriteBuffer(thumbPath, thumbBuf)
          hasThumbnail = true
        }
      }

      const meta: SavedPresentationMeta = {
        id,
        name: trimmedName,
        description: (input.description ?? existing?.description ?? '').trim(),
        category,
        tags,
        favorite: input.favorite ?? existing?.favorite ?? false,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        slideCount: input.slides.length,
        hasThumbnail,
        schemaVersion: SCHEMA_VERSION
      }

      const record: SavedPresentationRecord = {
        ...meta,
        slides: structuredClone(input.slides),
        ...(input.presentationStyle
          ? { presentationStyle: structuredClone(input.presentationStyle) }
          : {})
      }

      const deckPath = join(deckDir, 'presentation.json')
      await atomicWriteBuffer(deckPath, Buffer.from(JSON.stringify(record, null, 2), 'utf-8'))

      const prevPresentations = [...this.presentations]
      const prevCategories = [...this.categories]

      if (existing) {
        this.presentations = this.presentations.map((p) => (p.id === id ? meta : p))
      } else {
        this.presentations = [meta, ...this.presentations]
      }
      this.categories = mergeCategories(this.categories, this.presentations)

      try {
        await this.persistCatalog()
      } catch {
        this.presentations = prevPresentations
        this.categories = prevCategories
        if (!existing) {
          await rm(deckDir, { recursive: true, force: true }).catch(() => undefined)
        }
        return { ok: false, error: 'Failed to update presentation library catalog.' }
      }

      return { ok: true, presentation: meta, snapshot: this.getSnapshot() }
    })
  }

  public async updateMeta(
    presentationId: string,
    patch: UpdatePresentationMetaPatch
  ): Promise<PresentationLibraryActionResult> {
    if (this.storageStatus !== 'ready') {
      return { ok: false, error: 'Presentation library is not ready.' }
    }
    const existing = this.presentations.find((p) => p.id === presentationId)
    if (!existing) {
      return { ok: false, error: 'Presentation not found.' }
    }

    return this.enqueueWrite(async () => {
      const updated: SavedPresentationMeta = {
        ...existing,
        name: patch.name !== undefined && patch.name.trim() ? patch.name.trim() : existing.name,
        description:
          patch.description !== undefined ? patch.description.trim() : existing.description,
        category:
          patch.category !== undefined && patch.category.trim()
            ? patch.category.trim()
            : existing.category,
        tags:
          patch.tags !== undefined
            ? Array.from(new Set(patch.tags.map((t) => t.trim()).filter(Boolean)))
            : existing.tags,
        favorite: patch.favorite !== undefined ? patch.favorite : existing.favorite,
        updatedAt: Date.now()
      }

      const prevPresentations = [...this.presentations]
      const prevCategories = [...this.categories]
      this.presentations = this.presentations.map((p) => (p.id === presentationId ? updated : p))
      this.categories = mergeCategories(this.categories, this.presentations)

      try {
        await this.persistCatalog()
      } catch {
        this.presentations = prevPresentations
        this.categories = prevCategories
        return { ok: false, error: 'Failed to update presentation metadata.' }
      }

      return { ok: true, presentation: updated, snapshot: this.getSnapshot() }
    })
  }

  public async duplicatePresentation(
    presentationId: string
  ): Promise<PresentationLibraryActionResult> {
    if (this.storageStatus !== 'ready') {
      return { ok: false, error: 'Presentation library is not ready.' }
    }
    const loaded = await this.loadPresentation(presentationId)
    if (!loaded.ok || !loaded.record) {
      return { ok: false, error: loaded.error ?? 'Failed to load presentation to duplicate.' }
    }

    return this.enqueueWrite(async () => {
      const source = loaded.record!
      const newId = randomUUID()
      const now = Date.now()
      const deckDir = join(this.decksDir, newId)
      await mkdir(deckDir, { recursive: true })

      let hasThumbnail = false
      if (source.hasThumbnail) {
        const srcThumb = join(this.decksDir, source.id, 'thumbnail.png')
        const dstThumb = join(deckDir, 'thumbnail.png')
        try {
          await copyFile(srcThumb, dstThumb)
          hasThumbnail = true
        } catch {
          hasThumbnail = false
        }
      }

      const copyMeta: SavedPresentationMeta = {
        ...source,
        id: newId,
        name: `${source.name} (Copy)`,
        favorite: false,
        createdAt: now,
        updatedAt: now,
        hasThumbnail,
        schemaVersion: SCHEMA_VERSION
      }

      const copyRecord: SavedPresentationRecord = {
        ...copyMeta,
        slides: structuredClone(source.slides),
        ...(source.presentationStyle
          ? { presentationStyle: structuredClone(source.presentationStyle) }
          : {})
      }

      const deckPath = join(deckDir, 'presentation.json')
      await atomicWriteBuffer(deckPath, Buffer.from(JSON.stringify(copyRecord, null, 2), 'utf-8'))

      const prevPresentations = [...this.presentations]
      this.presentations = [copyMeta, ...this.presentations]

      try {
        await this.persistCatalog()
      } catch {
        this.presentations = prevPresentations
        await rm(deckDir, { recursive: true, force: true }).catch(() => undefined)
        return { ok: false, error: 'Failed to save duplicated presentation.' }
      }

      return { ok: true, presentation: copyMeta, snapshot: this.getSnapshot() }
    })
  }

  public async deletePresentation(
    presentationId: string
  ): Promise<PresentationLibraryActionResult> {
    if (this.storageStatus !== 'ready') {
      return { ok: false, error: 'Presentation library is not ready.' }
    }
    if (!isSafePresentationId(presentationId)) {
      return { ok: false, error: 'Invalid presentation identifier.' }
    }
    const existing = this.presentations.find((p) => p.id === presentationId)
    if (!existing) {
      return { ok: false, error: 'Presentation not found.' }
    }

    return this.enqueueWrite(async () => {
      const prevPresentations = [...this.presentations]
      this.presentations = this.presentations.filter((p) => p.id !== presentationId)

      try {
        await this.persistCatalog()
      } catch {
        this.presentations = prevPresentations
        return { ok: false, error: 'Failed to remove presentation from catalog.' }
      }

      // Only remove the owned deck folder; never touch shared Media Library or PPTX assets.
      await rm(join(this.decksDir, presentationId), { recursive: true, force: true }).catch(
        () => undefined
      )

      return { ok: true, snapshot: this.getSnapshot() }
    })
  }

  public async createCategory(name: string): Promise<PresentationLibraryActionResult> {
    if (this.storageStatus !== 'ready') {
      return { ok: false, error: 'Presentation library is not ready.' }
    }
    const trimmed = name.trim()
    if (!trimmed) {
      return { ok: false, error: 'Category name cannot be empty.' }
    }
    if (this.categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      return { ok: true, snapshot: this.getSnapshot() }
    }

    return this.enqueueWrite(async () => {
      const prevCategories = [...this.categories]
      this.categories = [...this.categories, trimmed]
      try {
        await this.persistCatalog()
      } catch {
        this.categories = prevCategories
        return { ok: false, error: 'Failed to save new category.' }
      }
      return { ok: true, snapshot: this.getSnapshot() }
    })
  }

  public async getAllReferencedPptxIds(): Promise<string[]> {
    const referenced = new Set<string>()
    for (const meta of this.presentations) {
      try {
        const raw = await readFile(join(this.decksDir, meta.id, 'presentation.json'), 'utf-8')
        const parsed = JSON.parse(raw) as { slides?: Slide[] }
        if (Array.isArray(parsed.slides)) {
          for (const slide of parsed.slides) {
            if (slide.type === 'blank' && slide.pptxSource?.presentationId) {
              referenced.add(slide.pptxSource.presentationId)
            }
          }
        }
      } catch {
        // Ignore unreadable deck files
      }
    }
    return Array.from(referenced)
  }

  public async getAllReferencedMediaIds(): Promise<string[]> {
    const referenced = new Set<string>()
    for (const meta of this.presentations) {
      try {
        const raw = await readFile(join(this.decksDir, meta.id, 'presentation.json'), 'utf-8')
        const parsed = JSON.parse(raw) as { slides?: Slide[]; presentationStyle?: SlideStyle }
        if (Array.isArray(parsed.slides)) {
          for (const id of extractMediaIdsFromSlides(parsed.slides)) {
            referenced.add(id)
          }
        }
        if (
          parsed.presentationStyle?.background &&
          (parsed.presentationStyle.background.type === 'image' ||
            parsed.presentationStyle.background.type === 'video') &&
          parsed.presentationStyle.background.imageAssetId
        ) {
          referenced.add(parsed.presentationStyle.background.imageAssetId)
        }
      } catch {
        // Skip unreadable deck
      }
    }
    return Array.from(referenced)
  }

  private async loadCatalog(): Promise<void> {
    try {
      await stat(this.backupPath)
      this.backupAvailable = true
    } catch {
      this.backupAvailable = false
    }

    try {
      const raw = await readFile(this.catalogPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<LibraryCatalogFile>
      const presentations = Array.isArray(parsed.presentations)
        ? parsed.presentations
            .map(sanitizeMeta)
            .filter((p): p is SavedPresentationMeta => p !== null)
        : []
      this.presentations = presentations
      this.categories = mergeCategories(parsed.categories, presentations)
      this.storageStatus = 'ready'
      this.loadError = null
      return
    } catch (error) {
      const isMissing = (error as NodeJS.ErrnoException)?.code === 'ENOENT'
      if (isMissing && !this.backupAvailable) {
        this.presentations = []
        this.categories = [...DEFAULT_PRESENTATION_CATEGORIES]
        this.storageStatus = 'ready'
        this.loadError = null
        return
      }

      if (this.backupAvailable) {
        try {
          const bakRaw = await readFile(this.backupPath, 'utf-8')
          const parsedBak = JSON.parse(bakRaw) as Partial<LibraryCatalogFile>
          const presentations = Array.isArray(parsedBak.presentations)
            ? parsedBak.presentations
                .map(sanitizeMeta)
                .filter((p): p is SavedPresentationMeta => p !== null)
            : []
          this.presentations = presentations
          this.categories = mergeCategories(parsedBak.categories, presentations)
          this.storageStatus = 'ready'
          this.loadError = 'Recovered presentation library catalog from backup.'
          return
        } catch {
          // Both primary and backup failed
        }
      }

      this.storageStatus = 'corrupted'
      this.loadError =
        'Presentation library catalog is corrupted. Existing files were preserved and writes are paused.'
    }
  }

  private async persistCatalog(): Promise<void> {
    const payload: LibraryCatalogFile = {
      schemaVersion: SCHEMA_VERSION,
      categories: this.categories,
      presentations: this.presentations
    }

    try {
      await stat(this.catalogPath)
      await copyFile(this.catalogPath, this.backupPath)
      this.backupAvailable = true
    } catch {
      // No existing catalog yet
    }

    await atomicWriteBuffer(
      this.catalogPath,
      Buffer.from(JSON.stringify(payload, null, 2), 'utf-8')
    )
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task)
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }
}
