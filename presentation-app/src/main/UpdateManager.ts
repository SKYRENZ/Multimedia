import { app, BrowserWindow, shell } from 'electron'
import { autoUpdater, type UpdateInfo } from 'electron-updater'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  UpdateActionResult,
  UpdateInfoSummary,
  UpdateRuntimeTarget,
  UpdateStateSnapshot
} from '../shared/types'
import type { PresentationManager } from './PresentationManager'
import type { SettingsManager } from './SettingsManager'

const GITHUB_RELEASES_URL = 'https://github.com/SKYRENZ/Multimedia/releases'
const PROVIDER_LABEL = 'GitHub Releases (SKYRENZ/Multimedia)'

function detectRuntimeTarget(): UpdateRuntimeTarget {
  if (!app.isPackaged) return 'development'
  if (process.platform === 'win32') {
    if (process.env.PORTABLE_EXECUTABLE_FILE || process.env.PORTABLE_EXECUTABLE_DIR) {
      return 'portable'
    }
    return 'nsis'
  }
  if (process.platform === 'darwin') return 'mac'
  return 'linux'
}

function formatReleaseNotes(raw: UpdateInfo['releaseNotes']): string | null {
  if (!raw) return null
  if (typeof raw === 'string') {
    return raw
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }
  if (Array.isArray(raw)) {
    const parts = raw
      .map((entry) => {
        const note = typeof entry.note === 'string' ? entry.note.replace(/<[^>]+>/g, '').trim() : ''
        return entry.version ? `v${entry.version}\n${note}` : note
      })
      .filter(Boolean)
    return parts.length > 0 ? parts.join('\n\n') : null
  }
  return null
}

function formatUpdaterError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const lower = msg.toLowerCase()
  if (
    lower.includes('err_internet_disconnected') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('net::')
  ) {
    return 'Unable to reach GitHub Releases. Check your internet connection and try again.'
  }
  if (lower.includes('404') || lower.includes('cannot find latest')) {
    return 'No published release metadata (latest.yml) was found on GitHub Releases yet.'
  }
  if (lower.includes('enospc')) {
    return 'Insufficient disk space to download or stage the update.'
  }
  if (lower.includes('sha512') || lower.includes('checksum') || lower.includes('signature')) {
    return 'Update integrity or signature verification failed. The download was rejected for safety.'
  }
  return msg
}

/**
 * Manages application updates via electron-updater (GitHub Releases provider)
 * with differential blockmap support on NSIS, safe portable handling, and
 * strict protection against interrupting active live presentations.
 */
export class UpdateManager {
  private state: UpdateStateSnapshot
  private startupTimer: ReturnType<typeof setTimeout> | null = null
  private initialized = false

  constructor(
    private readonly settingsManager: SettingsManager,
    private readonly presentationManager: PresentationManager,
    private readonly getMainWindow: () => BrowserWindow | null
  ) {
    const target = detectRuntimeTarget()
    this.state = {
      status: target === 'development' ? 'dev-mode' : 'idle',
      runtimeTarget: target,
      currentVersion: app.getVersion(),
      availableUpdate: null,
      progress: null,
      lastCheckedAt: null,
      error: null,
      lastFailedAttempt: null,
      providerLabel: PROVIDER_LABEL,
      differentialSupported: target === 'nsis' || target === 'mac',
      dismissedVersion: null
    }
  }

  public initialize(): void {
    if (this.initialized) return
    this.initialized = true

    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.allowDowngrade = false

    autoUpdater.on('checking-for-update', () => {
      this.updateState({ status: 'checking', error: null })
    })

    autoUpdater.on('update-available', (info) => {
      const summary: UpdateInfoSummary = {
        version: info.version,
        releaseDate: info.releaseDate ?? null,
        releaseNotes: formatReleaseNotes(info.releaseNotes),
        releaseUrl: `${GITHUB_RELEASES_URL}/tag/v${info.version}`
      }

      if (this.state.runtimeTarget === 'portable') {
        this.updateState({
          status: 'unsupported-portable',
          availableUpdate: summary,
          lastCheckedAt: Date.now(),
          error: null
        })
        return
      }

      this.updateState({
        status: 'available',
        availableUpdate: summary,
        lastCheckedAt: Date.now(),
        error: null
      })

      const prefs = this.settingsManager.getSettings().updates
      if (prefs?.autoDownload) {
        void this.downloadUpdate()
      }
    })

    autoUpdater.on('update-not-available', () => {
      this.updateState({
        status: 'up-to-date',
        availableUpdate: null,
        progress: null,
        lastCheckedAt: Date.now(),
        error: null
      })
    })

    autoUpdater.on('download-progress', (prog) => {
      this.updateState({
        status: 'downloading',
        progress: {
          percent: Math.min(100, Math.max(0, prog.percent)),
          bytesPerSecond: prog.bytesPerSecond,
          transferred: prog.transferred,
          total: prog.total
        }
      })
    })

    autoUpdater.on('update-downloaded', (info) => {
      const prefs = this.settingsManager.getSettings().updates
      const canAutoInstallOnQuit =
        Boolean(prefs?.autoInstall) &&
        !this.presentationManager.getState().isLive &&
        this.state.runtimeTarget !== 'portable'
      autoUpdater.autoInstallOnAppQuit = canAutoInstallOnQuit

      this.updateState({
        status: 'ready-to-install',
        availableUpdate: {
          version: info.version,
          releaseDate: info.releaseDate ?? null,
          releaseNotes: formatReleaseNotes(info.releaseNotes),
          releaseUrl: `${GITHUB_RELEASES_URL}/tag/v${info.version}`
        },
        progress: this.state.progress
          ? { ...this.state.progress, percent: 100 }
          : { percent: 100, bytesPerSecond: 0, transferred: 0, total: 0 },
        error: null
      })
    })

    autoUpdater.on('error', (err) => {
      const message = formatUpdaterError(err)
      const stage = this.state.status === 'downloading' ? 'download' : 'check'
      this.updateState({
        status: 'failed',
        error: message,
        lastCheckedAt: Date.now(),
        lastFailedAttempt: {
          timestamp: Date.now(),
          stage,
          message
        }
      })
    })
  }

  public scheduleStartupCheck(): void {
    const prefs = this.settingsManager.getSettings().updates
    if (prefs?.autoCheck === false) return
    if (!app.isPackaged && process.env.SELAH_TEST_UPDATER !== '1') return

    if (this.startupTimer) clearTimeout(this.startupTimer)
    this.startupTimer = setTimeout(() => {
      this.startupTimer = null
      if (!this.presentationManager.getState().isLive) {
        void this.checkForUpdates()
      }
    }, 8_000)
  }

  public syncAutoInstallPreference(): void {
    const prefs = this.settingsManager.getSettings().updates
    const isDownloaded =
      this.state.status === 'downloaded' || this.state.status === 'ready-to-install'
    autoUpdater.autoInstallOnAppQuit =
      isDownloaded &&
      Boolean(prefs?.autoInstall) &&
      !this.presentationManager.getState().isLive &&
      this.state.runtimeTarget !== 'portable'
  }

  public getState(): UpdateStateSnapshot {
    return {
      ...this.state,
      availableUpdate: this.state.availableUpdate ? { ...this.state.availableUpdate } : null,
      progress: this.state.progress ? { ...this.state.progress } : null,
      lastFailedAttempt: this.state.lastFailedAttempt ? { ...this.state.lastFailedAttempt } : null
    }
  }

  public async checkForUpdates(): Promise<UpdateActionResult> {
    if (!app.isPackaged && process.env.SELAH_TEST_UPDATER !== '1') {
      this.updateState({
        status: 'dev-mode',
        lastCheckedAt: Date.now(),
        error: null
      })
      return {
        ok: true,
        state: this.getState()
      }
    }

    if (this.state.status === 'checking' || this.state.status === 'downloading') {
      return { ok: true, state: this.getState() }
    }

    try {
      this.updateState({ status: 'checking', error: null })
      await autoUpdater.checkForUpdates()
      return { ok: true, state: this.getState() }
    } catch (err) {
      const message = formatUpdaterError(err)
      this.updateState({
        status: 'failed',
        error: message,
        lastCheckedAt: Date.now(),
        lastFailedAttempt: {
          timestamp: Date.now(),
          stage: 'check',
          message
        }
      })
      return { ok: false, error: message, state: this.getState() }
    }
  }

  public async downloadUpdate(): Promise<UpdateActionResult> {
    if (this.state.runtimeTarget === 'portable') {
      return {
        ok: false,
        error:
          'Windows Portable builds cannot auto-overwrite the running executable. Download the new portable .exe from GitHub Releases and replace it manually.',
        state: this.getState()
      }
    }
    if (!app.isPackaged && process.env.SELAH_TEST_UPDATER !== '1') {
      return {
        ok: false,
        error: 'Update downloads are only available in packaged builds.',
        state: this.getState()
      }
    }
    if (this.state.status === 'downloading') {
      return { ok: true, state: this.getState() }
    }

    try {
      this.updateState({
        status: 'downloading',
        progress: { percent: 0, bytesPerSecond: 0, transferred: 0, total: 0 },
        error: null
      })
      await autoUpdater.downloadUpdate()
      return { ok: true, state: this.getState() }
    } catch (err) {
      const message = formatUpdaterError(err)
      this.updateState({
        status: 'failed',
        error: message,
        lastFailedAttempt: {
          timestamp: Date.now(),
          stage: 'download',
          message
        }
      })
      return { ok: false, error: message, state: this.getState() }
    }
  }

  public installUpdate(): UpdateActionResult {
    if (this.presentationManager.getState().isLive) {
      return {
        ok: false,
        error:
          'A presentation is currently Live. Please stop the presentation or wait until after the service before restarting to update.',
        state: this.getState()
      }
    }
    if (this.state.runtimeTarget === 'portable') {
      return {
        ok: false,
        error: 'Portable builds must be replaced manually after closing StagePresenter.',
        state: this.getState()
      }
    }
    if (this.state.status !== 'ready-to-install' && this.state.status !== 'downloaded') {
      return {
        ok: false,
        error: 'No downloaded update is ready to install.',
        state: this.getState()
      }
    }

    this.updateState({ status: 'installing', error: null })
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true)
    })
    return { ok: true, state: this.getState() }
  }

  public dismissNotification(version: string): UpdateStateSnapshot {
    this.updateState({ dismissedVersion: version })
    return this.getState()
  }

  public async openReleasePage(): Promise<void> {
    const url = this.state.availableUpdate?.releaseUrl ?? GITHUB_RELEASES_URL
    if (url.startsWith('https://')) {
      await shell.openExternal(url)
    }
  }

  public dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer)
      this.startupTimer = null
    }
  }

  private updateState(patch: Partial<UpdateStateSnapshot>): void {
    this.state = { ...this.state, ...patch }
    const win = this.getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.UPDATES_STATE_CHANGED, this.getState())
    }
  }
}
