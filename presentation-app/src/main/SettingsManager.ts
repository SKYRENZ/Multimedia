import { app } from 'electron'
import { copyFile, mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises'
import { join } from 'path'
import type {
  AppSettings,
  SettingsTabId,
  ShortcutAction,
  ShortcutMap,
  SongFolderState,
  UpdatePreferences,
  WorkspacePreferences
} from '../shared/types'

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

export const DEFAULT_UPDATE_PREFERENCES: UpdatePreferences = {
  autoCheck: true,
  autoDownload: false,
  autoInstall: false
}

export const DEFAULT_SONG_FOLDERS_EXPANDED: SongFolderState = {
  english: true,
  tagalog: true,
  uncategorized: true
}

export const DEFAULT_WORKSPACE_PREFERENCES: WorkspacePreferences = {
  presentationMode: 'editor',
  leftSidebarCollapsed: false,
  rightSidebarCollapsed: false,
  leftSidebarWidth: 240,
  rightSidebarWidth: 300,
  lastSettingsTab: 'general',
  editorZoom: 'fit',
  slideViewMode: 'editor',
  sorterThumbnailSize: 'medium',
  songFoldersExpanded: { ...DEFAULT_SONG_FOLDERS_EXPANDED }
}

const VALID_SETTINGS_TABS = new Set<SettingsTabId>([
  'general',
  'presentation',
  'display',
  'shortcuts',
  'storage',
  'updates',
  'diagnostics'
])

function createDefaultSettings(): AppSettings {
  return {
    shortcuts: { ...DEFAULT_SHORTCUTS },
    preferredDisplayId: null,
    preferredDisplayLabel: null,
    clearBackgroundColor: '#000000',
    updates: { ...DEFAULT_UPDATE_PREFERENCES },
    workspace: { ...DEFAULT_WORKSPACE_PREFERENCES }
  }
}

function sanitizeSongFoldersExpanded(raw: unknown): SongFolderState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SONG_FOLDERS_EXPANDED }
  }
  const r = raw as Record<string, unknown>
  return {
    english: typeof r.english === 'boolean' ? r.english : true,
    tagalog: typeof r.tagalog === 'boolean' ? r.tagalog : true,
    uncategorized: typeof r.uncategorized === 'boolean' ? r.uncategorized : true
  }
}

function sanitizeWorkspacePreferences(raw: unknown): WorkspacePreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WORKSPACE_PREFERENCES }
  const r = raw as Record<string, unknown>
  return {
    presentationMode: r.presentationMode === 'live' ? 'live' : 'editor',
    leftSidebarCollapsed: Boolean(r.leftSidebarCollapsed),
    rightSidebarCollapsed: Boolean(r.rightSidebarCollapsed),
    leftSidebarWidth:
      typeof r.leftSidebarWidth === 'number'
        ? Math.min(360, Math.max(180, Math.round(r.leftSidebarWidth)))
        : DEFAULT_WORKSPACE_PREFERENCES.leftSidebarWidth,
    rightSidebarWidth:
      typeof r.rightSidebarWidth === 'number'
        ? Math.min(420, Math.max(260, Math.round(r.rightSidebarWidth)))
        : DEFAULT_WORKSPACE_PREFERENCES.rightSidebarWidth,
    lastSettingsTab: VALID_SETTINGS_TABS.has(r.lastSettingsTab as SettingsTabId)
      ? (r.lastSettingsTab as SettingsTabId)
      : 'general',
    editorZoom:
      r.editorZoom === 'fit' ||
      (typeof r.editorZoom === 'number' && r.editorZoom >= 0.25 && r.editorZoom <= 1.5)
        ? r.editorZoom
        : 'fit',
    slideViewMode:
      r.slideViewMode === 'sorter' || r.slideViewMode === 'list' ? r.slideViewMode : 'editor',
    sorterThumbnailSize:
      r.sorterThumbnailSize === 'small' || r.sorterThumbnailSize === 'large'
        ? r.sorterThumbnailSize
        : 'medium',
    songFoldersExpanded: sanitizeSongFoldersExpanded(r.songFoldersExpanded)
  }
}

function sanitizeUpdatePreferences(raw: unknown): UpdatePreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_UPDATE_PREFERENCES }
  const r = raw as Record<string, unknown>
  return {
    autoCheck:
      typeof r.autoCheck === 'boolean' ? r.autoCheck : DEFAULT_UPDATE_PREFERENCES.autoCheck,
    autoDownload:
      typeof r.autoDownload === 'boolean'
        ? r.autoDownload
        : DEFAULT_UPDATE_PREFERENCES.autoDownload,
    autoInstall:
      typeof r.autoInstall === 'boolean' ? r.autoInstall : DEFAULT_UPDATE_PREFERENCES.autoInstall,
    lastInstallPath: typeof r.lastInstallPath === 'string' ? r.lastInstallPath : null,
    lastInstalledVersion: typeof r.lastInstalledVersion === 'string' ? r.lastInstalledVersion : null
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
  private backupPath = ''
  private settings: AppSettings = createDefaultSettings()
  private writeQueue: Promise<void> = Promise.resolve()
  private initialized = false

  public async initialize(userDataDirOverride?: string): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    this.settingsDir = join(userDataDirOverride ?? app.getPath('userData'), 'settings')
    this.settingsPath = join(this.settingsDir, 'settings.json')
    this.backupPath = join(this.settingsDir, 'settings.bak.json')

    await mkdir(this.settingsDir, { recursive: true })
    await this.loadSettings()
  }

  public getSettings(): AppSettings {
    return {
      ...this.settings,
      shortcuts: { ...this.settings.shortcuts },
      updates: sanitizeUpdatePreferences(this.settings.updates),
      workspace: sanitizeWorkspacePreferences(this.settings.workspace)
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
          : this.settings.clearBackgroundColor,
      updates: patch.updates
        ? sanitizeUpdatePreferences({ ...this.settings.updates, ...patch.updates })
        : sanitizeUpdatePreferences(this.settings.updates),
      workspace: patch.workspace
        ? sanitizeWorkspacePreferences({ ...this.settings.workspace, ...patch.workspace })
        : sanitizeWorkspacePreferences(this.settings.workspace)
    }

    this.settings = next
    await this.saveSettings()
    return this.getSettings()
  }

  public async resetShortcuts(): Promise<AppSettings> {
    return this.updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } })
  }

  private applyParsedSettings(parsed: Record<string, unknown>): void {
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
          : '#000000',
      updates: sanitizeUpdatePreferences(parsed.updates),
      workspace: sanitizeWorkspacePreferences(parsed.workspace)
    }
  }

  private async loadSettings(): Promise<void> {
    try {
      const raw = await readFile(this.settingsPath, 'utf-8')
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (parsed && typeof parsed === 'object') {
        this.applyParsedSettings(parsed)
        return
      }
    } catch {
      // Try backup below
    }

    try {
      const bakRaw = await readFile(this.backupPath, 'utf-8')
      const parsedBak = JSON.parse(bakRaw) as Record<string, unknown>
      if (parsedBak && typeof parsedBak === 'object') {
        this.applyParsedSettings(parsedBak)
        return
      }
    } catch {
      // Fall back to defaults in memory
    }

    this.settings = createDefaultSettings()
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(task, task)
    this.writeQueue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  private async saveSettings(): Promise<void> {
    return this.enqueueWrite(async () => {
      try {
        const st = await stat(this.settingsPath)
        if (st.isFile() && st.size > 0) {
          await copyFile(this.settingsPath, this.backupPath)
        }
      } catch {
        // First save
      }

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
    })
  }
}
