import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import type { DisplayManager } from './DisplayManager'
import { debugManager } from './DebugManager'
import type {
  DisplayInfo,
  OutputMode,
  PresentationActionResult,
  PresentationState,
  Slide,
  StageDisplayState,
  StageDisplaySyncPayload
} from '../shared/types'
import { IPC_CHANNELS } from '../shared/ipc'

/**
 * Manages the dedicated fullscreen presentation BrowserWindow,
 * centralized outputMode (normal | black | clear | frozen),
 * monitor disconnection recovery, and optional Stage Display window.
 */
export class PresentationManager {
  private presentationWindow: BrowserWindow | null = null
  private stageDisplayWindow: BrowserWindow | null = null
  private revision = 0
  private nextSlide: Slide | null = null
  private currentReference: string | null = null
  private state: PresentationState = {
    isLive: false,
    displayId: null,
    activeSlide: null,
    frozenSlide: null,
    outputMode: 'normal',
    lastOutputMode: 'normal',
    connectionStatus: 'offline',
    disconnectedWarning: null,
    clearBackgroundColor: '#000000',
    revision: 0
  }
  private unsubscribeDisplays: (() => void) | null = null

  constructor(
    private readonly displayManager: DisplayManager,
    private readonly getMainWindow: () => BrowserWindow | null
  ) {
    this.unsubscribeDisplays = this.displayManager.onDisplaysChanged((displays) => {
      this.handleDisplaysChanged(displays)
    })
  }

  public getState(): PresentationState {
    return { ...this.state }
  }

  public getStageDisplayState(): StageDisplayState {
    return {
      presentation: this.getState(),
      nextSlide: this.nextSlide,
      currentReference: this.currentReference,
      clearBackgroundColor: this.state.clearBackgroundColor
    }
  }

  public setClearBackgroundColor(color: string): void {
    if (this.state.clearBackgroundColor === color) return
    this.revision += 1
    this.state = {
      ...this.state,
      clearBackgroundColor: color,
      revision: this.revision
    }
    this.broadcastState()
  }

  public startPresentation(displayId: number, slide: Slide | null): PresentationActionResult {
    const targetSlide = slide ?? this.state.activeSlide
    if (!targetSlide) {
      return {
        ok: false,
        error: 'Select a slide before starting the presentation.',
        state: this.getState()
      }
    }

    const targetDisplay = this.displayManager.getDisplayById(displayId)
    if (!targetDisplay) {
      debugManager.record({
        level: 'error',
        source: 'PresentationManager',
        functionName: 'startPresentation',
        operation: 'Start Presentation',
        stage: 'Display lookup',
        message: `Target display ${displayId} unavailable`
      })
      return {
        ok: false,
        error: 'Selected output display is not available.',
        state: this.getState()
      }
    }

    this.revision += 1
    this.state = {
      ...this.state,
      isLive: true,
      displayId: targetDisplay.id,
      activeSlide: targetSlide,
      frozenSlide: null,
      outputMode: 'normal',
      lastOutputMode: this.state.outputMode,
      connectionStatus: 'connected',
      disconnectedWarning: null,
      revision: this.revision
    }

    debugManager.record({
      level: 'event',
      source: 'PresentationManager',
      functionName: 'startPresentation',
      operation: 'Presentation',
      stage: 'Go Live / Present',
      message: `Started live output on display ${targetDisplay.id} (${targetDisplay.label})`
    })

    if (this.presentationWindow && !this.presentationWindow.isDestroyed()) {
      this.positionWindowOnDisplay(this.presentationWindow, targetDisplay)
      this.broadcastState()
      return { ok: true, state: this.getState() }
    }

    try {
      this.createPresentationWindow(targetDisplay)
      this.broadcastState()
      return { ok: true, state: this.getState() }
    } catch (error) {
      debugManager.record({
        level: 'error',
        source: 'PresentationManager',
        functionName: 'startPresentation',
        operation: 'Presentation',
        stage: 'Create output window',
        message: 'Failed to create presentation output window',
        error
      })
      return {
        ok: false,
        error: 'Failed to create presentation output window.',
        state: this.getState()
      }
    }
  }

  public updateLiveSlide(slide: Slide | null): PresentationState {
    if (!this.state.isLive || !this.presentationWindow || this.presentationWindow.isDestroyed()) {
      return this.getState()
    }

    const current = this.state.activeSlide
    if (JSON.stringify(current) === JSON.stringify(slide)) {
      return this.getState()
    }

    // While frozen, activeSlide updates for operator/Stage Display,
    // while frozenSlide preserves the exact frame on the projector.
    this.revision += 1
    this.state = {
      ...this.state,
      activeSlide: slide,
      revision: this.revision
    }
    this.broadcastState()
    return this.getState()
  }

  public setOutputMode(mode: OutputMode): PresentationState {
    if (!this.state.isLive) {
      return this.getState()
    }

    const nextMode: OutputMode =
      this.state.outputMode === mode && mode !== 'normal' ? 'normal' : mode
    if (nextMode === this.state.outputMode) {
      return this.getState()
    }

    const nextFrozenSlide =
      nextMode === 'frozen' ? (this.state.frozenSlide ?? this.state.activeSlide) : null

    this.revision += 1
    this.state = {
      ...this.state,
      lastOutputMode: this.state.outputMode,
      outputMode: nextMode,
      frozenSlide: nextFrozenSlide,
      revision: this.revision
    }

    debugManager.record({
      level: 'event',
      source: 'PresentationManager',
      functionName: 'setOutputMode',
      operation: 'Output Mode',
      stage: `Transition ${this.state.lastOutputMode} -> ${nextMode}`,
      message: `Output mode changed to ${nextMode.toUpperCase()}`
    })

    this.broadcastState()
    return this.getState()
  }

  public syncStageDisplay(payload: StageDisplaySyncPayload): void {
    this.nextSlide = payload.nextSlide
    this.currentReference = payload.currentReference
    this.broadcastStageDisplay()
  }

  public openStageDisplayWindow(): void {
    if (this.stageDisplayWindow && !this.stageDisplayWindow.isDestroyed()) {
      this.stageDisplayWindow.focus()
      return
    }

    const win = new BrowserWindow({
      width: 960,
      height: 600,
      minWidth: 640,
      minHeight: 420,
      title: 'SELAH — Stage Display',
      backgroundColor: '#09090b',
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false
      }
    })

    this.stageDisplayWindow = win

    win.webContents.on('did-finish-load', () => {
      if (win.isDestroyed()) return
      win.webContents.send(IPC_CHANNELS.STAGE_DISPLAY_STATE_CHANGED, this.getStageDisplayState())
    })

    win.on('closed', () => {
      if (this.stageDisplayWindow === win) {
        this.stageDisplayWindow = null
      }
    })

    if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
      const url = new URL(process.env['ELECTRON_RENDERER_URL'])
      url.searchParams.set('mode', 'stage-display')
      win.loadURL(url.toString())
    } else {
      win.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { mode: 'stage-display' }
      })
    }
  }

  public closeStageDisplayWindow(): void {
    if (this.stageDisplayWindow && !this.stageDisplayWindow.isDestroyed()) {
      const win = this.stageDisplayWindow
      this.stageDisplayWindow = null
      win.destroy()
    }
  }

  public stopPresentation(): PresentationState {
    if (this.presentationWindow && !this.presentationWindow.isDestroyed()) {
      const win = this.presentationWindow
      this.presentationWindow = null
      win.destroy()
    } else {
      this.presentationWindow = null
    }

    if (
      !this.state.isLive &&
      this.state.displayId === null &&
      this.state.activeSlide === null &&
      this.state.connectionStatus === 'offline'
    ) {
      return this.getState()
    }

    this.revision += 1
    this.state = {
      ...this.state,
      isLive: false,
      displayId: null,
      activeSlide: null,
      frozenSlide: null,
      outputMode: 'normal',
      lastOutputMode: this.state.outputMode,
      connectionStatus: 'offline',
      disconnectedWarning: null,
      revision: this.revision
    }
    this.broadcastState()
    return this.getState()
  }

  public dispose(): void {
    if (this.unsubscribeDisplays) {
      this.unsubscribeDisplays()
      this.unsubscribeDisplays = null
    }
    this.closeStageDisplayWindow()
    this.stopPresentation()
  }

  private createPresentationWindow(display: DisplayInfo): void {
    const win = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      show: false,
      backgroundColor: '#000000',
      autoHideMenuBar: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: true,
      simpleFullscreen: process.platform === 'darwin',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false
      }
    })

    this.presentationWindow = win

    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return
      this.positionWindowOnDisplay(win, display)
      win.showInactive()
    })

    win.webContents.on('did-finish-load', () => {
      if (win.isDestroyed()) return
      win.webContents.send(IPC_CHANNELS.PRESENTATION_STATE_CHANGED, this.getState())
    })

    win.on('closed', () => {
      if (this.presentationWindow === win) {
        this.presentationWindow = null
        this.revision += 1
        this.state = {
          ...this.state,
          isLive: false,
          displayId: null,
          activeSlide: null,
          frozenSlide: null,
          outputMode: 'normal',
          connectionStatus: 'offline',
          revision: this.revision
        }
        this.broadcastState()
      }
    })

    if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
      const url = new URL(process.env['ELECTRON_RENDERER_URL'])
      url.searchParams.set('mode', 'presentation')
      win.loadURL(url.toString())
    } else {
      win.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { mode: 'presentation' }
      })
    }
  }

  private positionWindowOnDisplay(win: BrowserWindow, display: DisplayInfo): void {
    if (win.isDestroyed()) return
    const current = win.getBounds()
    const sameBounds =
      current.x === display.bounds.x &&
      current.y === display.bounds.y &&
      current.width === display.bounds.width &&
      current.height === display.bounds.height

    if (win.isFullScreen() && sameBounds) {
      return
    }

    if (process.platform === 'darwin') {
      if (win.isSimpleFullScreen()) {
        win.setSimpleFullScreen(false)
      }
      win.setBounds(display.bounds)
      win.setSimpleFullScreen(true)
      return
    }

    if (win.isFullScreen()) {
      win.setFullScreen(false)
    }
    win.setBounds(display.bounds)
    win.setFullScreen(true)
  }

  private handleDisplaysChanged(displays: DisplayInfo[]): void {
    if (!this.state.isLive || this.state.displayId === null) {
      return
    }

    const activeDisplay = displays.find((d) => d.id === this.state.displayId)
    if (!activeDisplay) {
      // Output monitor disconnected: destroy projector window, preserve activeSlide snapshot,
      // never redirect output onto the operator's main screen.
      if (this.presentationWindow && !this.presentationWindow.isDestroyed()) {
        const win = this.presentationWindow
        this.presentationWindow = null
        win.destroy()
      } else {
        this.presentationWindow = null
      }

      this.revision += 1
      this.state = {
        ...this.state,
        isLive: false,
        connectionStatus: 'disconnected',
        disconnectedWarning:
          'Output monitor disconnected. Presentation paused safely; select an available monitor and click Present to resume.',
        revision: this.revision
      }

      debugManager.record({
        level: 'warning',
        source: 'PresentationManager',
        functionName: 'handleDisplaysChanged',
        operation: 'Monitor Disconnect',
        stage: 'Graceful recovery',
        message: 'Output monitor disconnected; preserved Live snapshot and paused output'
      })

      this.broadcastState()
      return
    }

    if (this.presentationWindow && !this.presentationWindow.isDestroyed()) {
      this.positionWindowOnDisplay(this.presentationWindow, activeDisplay)
    }
  }

  private broadcastState(): void {
    const snapshot = this.getState()

    const mainWindow = this.getMainWindow()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.PRESENTATION_STATE_CHANGED, snapshot)
    }

    if (this.presentationWindow && !this.presentationWindow.isDestroyed()) {
      this.presentationWindow.webContents.send(IPC_CHANNELS.PRESENTATION_STATE_CHANGED, snapshot)
    }

    this.broadcastStageDisplay()
  }

  private broadcastStageDisplay(): void {
    if (this.stageDisplayWindow && !this.stageDisplayWindow.isDestroyed()) {
      this.stageDisplayWindow.webContents.send(
        IPC_CHANNELS.STAGE_DISPLAY_STATE_CHANGED,
        this.getStageDisplayState()
      )
    }
  }
}
