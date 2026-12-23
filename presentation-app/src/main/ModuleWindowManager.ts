import { BrowserWindow, nativeImage, screen, shell } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  ModuleWindowAction,
  ModuleWindowId,
  ModuleWindowsState,
  SavedWindowBounds,
  WorkspacePreferences
} from '../shared/types'
import type { SettingsManager } from './SettingsManager'

const DEFAULT_BOUNDS: Record<ModuleWindowId, { width: number; height: number }> = {
  songs: { width: 1080, height: 740 },
  bible: { width: 1120, height: 760 }
}

const DEFAULT_WORKSPACE: WorkspacePreferences = {
  presentationMode: 'editor',
  leftSidebarCollapsed: false,
  rightSidebarCollapsed: false,
  leftSidebarWidth: 240,
  rightSidebarWidth: 300,
  lastSettingsTab: 'general',
  editorZoom: 'fit'
}

/**
 * Centralized manager for optional operator pop-out windows (Songs & Bible).
 *
 * Strictly isolated from PresentationManager: opening, focusing, moving,
 * or closing these windows never interrupts Live Mode or changes live output.
 */
export class ModuleWindowManager {
  private windows: Record<ModuleWindowId, BrowserWindow | null> = {
    songs: null,
    bible: null
  }
  private boundsTimers: Record<ModuleWindowId, ReturnType<typeof setTimeout> | null> = {
    songs: null,
    bible: null
  }
  private isShuttingDown = false

  constructor(
    private readonly getMainWindow: () => BrowserWindow | null,
    private readonly settingsManager: SettingsManager,
    private readonly iconPath: string
  ) {}

  getState(): ModuleWindowsState {
    return {
      songs: this.isWindowAlive('songs'),
      bible: this.isWindowAlive('bible')
    }
  }

  open(id: ModuleWindowId): ModuleWindowsState {
    const existing = this.windows[id]
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore()
      existing.show()
      existing.focus()
      return this.getState()
    }

    const bounds = this.resolveSafeBounds(id)
    const appIcon = nativeImage.createFromPath(this.iconPath)

    const win = new BrowserWindow({
      width: bounds.width,
      height: bounds.height,
      ...(bounds.x !== undefined && bounds.y !== undefined ? { x: bounds.x, y: bounds.y } : {}),
      minWidth: 720,
      minHeight: 520,
      show: false,
      title: id === 'songs' ? 'SELAH — Songs' : 'SELAH — Bible',
      autoHideMenuBar: true,
      backgroundColor: '#09090b',
      ...(process.platform === 'linux' ? { icon: appIcon } : {}),
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })

    if (process.platform === 'win32' && !appIcon.isEmpty()) {
      win.setIcon(appIcon)
    }

    this.windows[id] = win

    win.on('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.show()
      }
    })

    const scheduleBoundsSave = (): void => {
      const existingTimer = this.boundsTimers[id]
      if (existingTimer) clearTimeout(existingTimer)
      this.boundsTimers[id] = setTimeout(() => {
        if (!win.isDestroyed() && !win.isMinimized() && !win.isMaximized()) {
          const b = win.getBounds()
          this.saveWorkspacePatch(
            id === 'songs'
              ? { songsWindowBounds: { x: b.x, y: b.y, width: b.width, height: b.height } }
              : { bibleWindowBounds: { x: b.x, y: b.y, width: b.width, height: b.height } }
          )
        }
      }, 350)
    }

    win.on('resize', scheduleBoundsSave)
    win.on('move', scheduleBoundsSave)

    win.on('closed', () => {
      const timer = this.boundsTimers[id]
      if (timer) {
        clearTimeout(timer)
        this.boundsTimers[id] = null
      }
      this.windows[id] = null

      if (!this.isShuttingDown) {
        this.saveWorkspacePatch(
          id === 'songs' ? { songsWindowDetached: false } : { bibleWindowDetached: false }
        )
        this.broadcastState()
      }
    })

    win.webContents.setWindowOpenHandler((details) => {
      shell.openExternal(details.url)
      return { action: 'deny' }
    })

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      const url = new URL(process.env['ELECTRON_RENDERER_URL'])
      url.searchParams.set('mode', id)
      win.loadURL(url.toString())
    } else {
      win.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { mode: id }
      })
    }

    this.saveWorkspacePatch(
      id === 'songs' ? { songsWindowDetached: true } : { bibleWindowDetached: true }
    )
    this.broadcastState()
    return this.getState()
  }

  close(id: ModuleWindowId): ModuleWindowsState {
    const win = this.windows[id]
    if (win && !win.isDestroyed()) {
      win.close()
    } else {
      this.windows[id] = null
      this.saveWorkspacePatch(
        id === 'songs' ? { songsWindowDetached: false } : { bibleWindowDetached: false }
      )
      this.broadcastState()
    }
    return this.getState()
  }

  closeAll(): void {
    this.isShuttingDown = true
    for (const id of ['songs', 'bible'] as ModuleWindowId[]) {
      const timer = this.boundsTimers[id]
      if (timer) {
        clearTimeout(timer)
        this.boundsTimers[id] = null
      }
      const win = this.windows[id]
      if (win && !win.isDestroyed()) {
        win.close()
      }
      this.windows[id] = null
    }
  }

  forwardAction(action: ModuleWindowAction): void {
    const mainWin = this.getMainWindow()
    if (!mainWin || mainWin.isDestroyed()) return
    mainWin.webContents.send(IPC_CHANNELS.MODULE_WINDOW_ACTION_RECEIVED, action)
  }

  restorePreferredWindows(): void {
    const workspace = this.settingsManager.getSettings().workspace
    if (workspace?.songsWindowDetached) {
      this.open('songs')
    }
    if (workspace?.bibleWindowDetached) {
      this.open('bible')
    }
  }

  private isWindowAlive(id: ModuleWindowId): boolean {
    const win = this.windows[id]
    return Boolean(win && !win.isDestroyed())
  }

  private broadcastState(): void {
    const state = this.getState()
    const mainWin = this.getMainWindow()
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send(IPC_CHANNELS.MODULE_WINDOW_STATE_CHANGED, state)
    }
  }

  private saveWorkspacePatch(patch: Partial<WorkspacePreferences>): void {
    try {
      const current = this.settingsManager.getSettings()
      const workspace: WorkspacePreferences = {
        ...DEFAULT_WORKSPACE,
        ...(current.workspace ?? {}),
        ...patch
      }
      this.settingsManager.updateSettings({ workspace })
    } catch {
      // Never block window management on non-critical preference writes
    }
  }

  private resolveSafeBounds(id: ModuleWindowId): SavedWindowBounds {
    const defaults = DEFAULT_BOUNDS[id]
    const workspace = this.settingsManager.getSettings().workspace
    const saved = id === 'songs' ? workspace?.songsWindowBounds : workspace?.bibleWindowBounds

    if (!saved || saved.width < 720 || saved.height < 520) {
      return { width: defaults.width, height: defaults.height }
    }

    if (saved.x === undefined || saved.y === undefined) {
      return { width: saved.width, height: saved.height }
    }

    const visibleOnAnyDisplay = screen.getAllDisplays().some((display) => {
      const area = display.workArea
      const overlapX = Math.max(
        0,
        Math.min(saved.x! + saved.width, area.x + area.width) - Math.max(saved.x!, area.x)
      )
      const overlapY = Math.max(
        0,
        Math.min(saved.y! + saved.height, area.y + area.height) - Math.max(saved.y!, area.y)
      )
      return overlapX >= 100 && overlapY >= 100
    })

    if (!visibleOnAnyDisplay) {
      return { width: saved.width, height: saved.height }
    }

    return {
      x: saved.x,
      y: saved.y,
      width: saved.width,
      height: saved.height
    }
  }
}
