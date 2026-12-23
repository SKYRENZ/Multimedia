import { app } from 'electron'
import { randomUUID } from 'crypto'
import { copyFile, mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import type { SlideStyle, StylePreset, ThemeCatalogSnapshot } from '../shared/types'

export function createDefaultSlideStyle(): SlideStyle {
  return {
    fontFamily: 'Arial',
    fontSize: 72,
    fontWeight: 'normal',
    textColor: '#ffffff',
    horizontalAlign: 'center',
    verticalAlign: 'center',
    lineHeight: 1.25,
    textShadow: true,
    marginX: 96,
    marginY: 80,
    maxWidthPercent: 100,
    background: {
      type: 'solid',
      color: '#000000',
      imageAssetId: null,
      fit: 'cover',
      imageOpacity: 100,
      overlay: {
        enabled: false,
        color: '#000000',
        opacity: 0
      }
    }
  }
}

function createStarterPresets(): StylePreset[] {
  const now = Date.now()
  const base = createDefaultSlideStyle()
  return [
    {
      id: 'preset-classic-worship',
      name: 'Classic Worship',
      isDefault: true,
      createdAt: now,
      updatedAt: now,
      style: {
        ...base,
        fontFamily: 'Georgia',
        fontSize: 72,
        fontWeight: 'normal',
        textColor: '#ffffff',
        textShadow: true,
        background: { ...base.background, color: '#0f172a' }
      }
    },
    {
      id: 'preset-dark-worship',
      name: 'Dark Worship',
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      style: {
        ...base,
        fontFamily: 'Arial',
        fontSize: 76,
        fontWeight: 'bold',
        textColor: '#f8fafc',
        textShadow: true,
        background: { ...base.background, color: '#000000' }
      }
    },
    {
      id: 'preset-youth-service',
      name: 'Youth Service',
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      style: {
        ...base,
        fontFamily: 'Verdana',
        fontSize: 80,
        fontWeight: 'bold',
        textColor: '#ffffff',
        textShadow: true,
        background: { ...base.background, color: '#1e1b4b' }
      }
    },
    {
      id: 'preset-minimal-scripture',
      name: 'Minimal Scripture',
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      style: {
        ...base,
        fontFamily: 'Georgia',
        fontSize: 56,
        fontWeight: 'normal',
        textColor: '#e4e4e7',
        lineHeight: 1.35,
        textShadow: false,
        maxWidthPercent: 90,
        background: { ...base.background, color: '#09090b' }
      }
    }
  ]
}

/**
 * Persists global default SlideStyle and reusable StylePresets in userData/themes/themes.json.
 */
export class ThemeManager {
  private themesDir = ''
  private themesPath = ''
  private backupPath = ''
  private presets: StylePreset[] = []
  private defaultStyle: SlideStyle = createDefaultSlideStyle()
  private writeBlocked = false
  private writeQueue: Promise<void> = Promise.resolve()
  private initialized = false

  public async initialize(userDataDirOverride?: string): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.themesDir = join(userDataDirOverride ?? app.getPath('userData'), 'themes')
    this.themesPath = join(this.themesDir, 'themes.json')
    this.backupPath = join(this.themesDir, 'themes.bak.json')

    await mkdir(this.themesDir, { recursive: true })
    await this.loadThemes()
  }

  public getCatalog(): ThemeCatalogSnapshot {
    return {
      presets: this.presets.map((p) => ({
        ...p,
        style: {
          ...p.style,
          background: { ...p.style.background, overlay: { ...p.style.background.overlay } }
        }
      })),
      defaultStyle: {
        ...this.defaultStyle,
        background: {
          ...this.defaultStyle.background,
          overlay: { ...this.defaultStyle.background.overlay }
        }
      }
    }
  }

  public async savePreset(name: string, style: SlideStyle): Promise<ThemeCatalogSnapshot> {
    const trimmed = name.trim() || 'Custom Preset'
    const now = Date.now()
    const preset: StylePreset = {
      id: randomUUID(),
      name: trimmed,
      style: {
        ...style,
        background: { ...style.background, overlay: { ...style.background.overlay } }
      },
      isDefault: false,
      createdAt: now,
      updatedAt: now
    }
    this.presets.unshift(preset)
    await this.persistThemes()
    return this.getCatalog()
  }

  public async renamePreset(presetId: string, name: string): Promise<ThemeCatalogSnapshot> {
    const trimmed = name.trim()
    if (!trimmed) return this.getCatalog()
    const target = this.presets.find((p) => p.id === presetId)
    if (target) {
      target.name = trimmed
      target.updatedAt = Date.now()
      await this.persistThemes()
    }
    return this.getCatalog()
  }

  public async deletePreset(presetId: string): Promise<ThemeCatalogSnapshot> {
    this.presets = this.presets.filter((p) => p.id !== presetId)
    await this.persistThemes()
    return this.getCatalog()
  }

  public async setDefaultPreset(presetId: string): Promise<ThemeCatalogSnapshot> {
    const target = this.presets.find((p) => p.id === presetId)
    if (!target) return this.getCatalog()

    for (const p of this.presets) {
      p.isDefault = p.id === presetId
    }
    this.defaultStyle = {
      ...target.style,
      background: {
        ...target.style.background,
        overlay: { ...target.style.background.overlay }
      }
    }
    await this.persistThemes()
    return this.getCatalog()
  }

  public async setDefaultStyle(style: SlideStyle): Promise<ThemeCatalogSnapshot> {
    this.defaultStyle = {
      ...style,
      background: { ...style.background, overlay: { ...style.background.overlay } }
    }
    await this.persistThemes()
    return this.getCatalog()
  }

  private applyParsedCatalog(parsed: Partial<ThemeCatalogSnapshot>): boolean {
    if (!parsed || typeof parsed !== 'object') return false
    if (Array.isArray(parsed.presets)) {
      this.presets = parsed.presets
    } else {
      return false
    }
    if (parsed.defaultStyle && typeof parsed.defaultStyle === 'object') {
      this.defaultStyle = { ...createDefaultSlideStyle(), ...parsed.defaultStyle }
    } else {
      const def = this.presets.find((p) => p.isDefault) ?? this.presets[0]
      this.defaultStyle = def ? def.style : createDefaultSlideStyle()
    }
    return true
  }

  private async loadThemes(): Promise<void> {
    let primaryErr: unknown = null
    try {
      const raw = await readFile(this.themesPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<ThemeCatalogSnapshot>
      if (this.applyParsedCatalog(parsed)) {
        this.writeBlocked = false
        return
      }
      primaryErr = new Error('Invalid themes.json structure')
    } catch (error) {
      primaryErr = error
    }

    const isMissing = (primaryErr as NodeJS.ErrnoException | undefined)?.code === 'ENOENT'

    // Attempt recovery from themes.bak.json before falling back
    try {
      const bakRaw = await readFile(this.backupPath, 'utf-8')
      const parsedBak = JSON.parse(bakRaw) as Partial<ThemeCatalogSnapshot>
      if (this.applyParsedCatalog(parsedBak)) {
        this.writeBlocked = false
        return
      }
    } catch {
      // No valid backup available
    }

    if (isMissing) {
      this.presets = createStarterPresets()
      this.defaultStyle = this.presets[0].style
      this.writeBlocked = false
      await this.persistThemes()
      return
    }

    // Preserve corrupted/unreadable themes.json on disk and block destructive writes
    this.presets = createStarterPresets()
    this.defaultStyle = this.presets[0].style
    this.writeBlocked = true
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task)
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async persistThemes(): Promise<void> {
    return this.enqueueWrite(async () => {
      if (this.writeBlocked) {
        throw new Error(
          'Theme storage failed to load safely. Writes are blocked to protect existing themes.json.'
        )
      }

      try {
        const st = await stat(this.themesPath)
        if (st.isFile() && st.size > 0) {
          await copyFile(this.themesPath, this.backupPath)
        }
      } catch {
        // First save
      }

      const serialized = JSON.stringify(
        { presets: this.presets, defaultStyle: this.defaultStyle },
        null,
        2
      )
      const tmp = `${this.themesPath}.tmp`
      await writeFile(tmp, serialized, 'utf-8')
      try {
        await rename(tmp, this.themesPath)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code
        if (code === 'EPERM' || code === 'EBUSY') {
          await writeFile(this.themesPath, serialized, 'utf-8')
          await unlink(tmp).catch(() => undefined)
        } else {
          await unlink(tmp).catch(() => undefined)
          throw error
        }
      }
    })
  }
}
