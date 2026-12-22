import { app } from 'electron'
import { mkdir, readFile, rename, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import type { AppSettings, ShortcutAction, ShortcutMap } from '../shared/types'

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  nextSlide: 'ArrowRight',
  previousSlide: 'ArrowLeft',
  advanceSlide: 'Space',
  toggleBlack: 'KeyB',
  toggleClear: 'KeyC',
  toggleFreeze: 'KeyF',
  goLive: 'Enter',
  escapeMode: 'Escape'
}

const SHORTCUT_ACTIONS = Object.keys(DEFAULT_SHORTCUTS) as ShortcutAction[]

function createDefaultSettings(): AppSettings {
  return {
    shortcuts: { ...DEFAULT_SHORTCUTS },
    preferredDisplayId: null,
    preferredDisplayLabel: null,
    clearBackgroundColor: '#000000'
  }
}

function sanitizeShortcuts(raw: unknown): ShortcutMap {
  const result: ShortcutMap = { ...DEFAULT_SHORTCUTS }
  if (!raw || typeof raw !== 'object') return result

  const obj = raw as Record<string, unknown>
  const used = new Set<string>()
  for (const action of SHORTCUT_ACTIONS) {
    const val = obj[action]
    if (typeof val === 'string' && val.trim().length > 0 && !used.has(val)) {
      result[action] = val
      used.add(val)
    } else {
      used.add(result[action])
    }
  }
  return result
}

/**
 * Persists operator keyboard shortcuts, preferred output monitor,
 * and Clear Output background color in userData/settings/settings.json.
 */
export class SettingsManager {
  private settingsDir = ''
  private settingsPath = ''
  private settings: AppSettings = createDefaultSettings()
  private initialized = false

  public async initialize(): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.settingsDir = join(app.getPath('userData'), 'settings')
    this.settingsPath = join(this.settingsDir, 'settings.json')

    await mkdir(this.settingsDir, { recursive: true })
    await this.loadSettings()
  }

  public getSettings(): AppSettings {
    return {
      ...this.settings,
      shortcuts: { ...this.settings.shortcuts }
    }
  }

  public async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    const next: AppSettings = {
      shortcuts: patch.shortcuts
        ? sanitizeShortcuts(patch.shortcuts)
        : { ...this.settings.shortcuts },
      preferredDisplayId:
        patch.preferredDisplayId !== undefined
          ? patch.preferredDisplayId
          : this.settings.preferredDisplayId,
      preferredDisplayLabel:
        patch.preferredDisplayLabel !== undefined
          ? patch.preferredDisplayLabel
          : this.settings.preferredDisplayLabel,
      clearBackgroundColor:
        typeof patch.clearBackgroundColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(patch.clearBackgroundColor)
          ? patch.clearBackgroundColor.toLowerCase()
          : this.settings.clearBackgroundColor
    }

    this.settings = next
    await this.saveSettings()
    return this.getSettings()
  }

  public async resetShortcuts(): Promise<AppSettings> {
    return this.updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } })
  }

  private async loadSettings(): Promise<void> {
    try {
      const raw = await readFile(this.settingsPath, 'utf-8')
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object') return

      this.settings = {
        shortcuts: sanitizeShortcuts(parsed.shortcuts),
        preferredDisplayId:
          typeof parsed.preferredDisplayId === 'number' ? parsed.preferredDisplayId : null,
        preferredDisplayLabel:
          typeof parsed.preferredDisplayLabel === 'string' ? parsed.preferredDisplayLabel : null,
        clearBackgroundColor:
          typeof parsed.clearBackgroundColor === 'string' &&
          /^#[0-9a-fA-F]{6}$/.test(parsed.clearBackgroundColor)
            ? parsed.clearBackgroundColor.toLowerCase()
            : '#000000'
      }
    } catch {
      this.settings = createDefaultSettings()
    }
  }

  private async saveSettings(): Promise<void> {
    const serialized = JSON.stringify(this.settings, null, 2)
    const tempPath = `${this.settingsPath}.tmp`
    await writeFile(tempPath, serialized, 'utf-8')
    try {
      await rename(tempPath, this.settingsPath)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      if (code === 'EPERM' || code === 'EBUSY') {
        await writeFile(this.settingsPath, serialized, 'utf-8')
        await unlink(tempPath).catch(() => undefined)
      } else {
        await unlink(tempPath).catch(() => undefined)
        throw error
      }
    }
  }
}
