import { screen, type Display } from 'electron'
import type { DisplayInfo } from '../shared/types'

export type DisplaysChangedListener = (displays: DisplayInfo[]) => void

/**
 * Manages monitor detection and display hot-plug events using Electron's screen API.
 * Uses actual display IDs and bounds without assuming monitor arrangement.
 */
export class DisplayManager {
  private listeners = new Set<DisplaysChangedListener>()
  private initialized = false

  private readonly handleDisplayChange = (): void => {
    const displays = this.getDisplays()
    for (const listener of this.listeners) {
      listener(displays)
    }
  }

  public initialize(): void {
    if (this.initialized) return
    this.initialized = true

    screen.on('display-added', this.handleDisplayChange)
    screen.on('display-removed', this.handleDisplayChange)
    screen.on('display-metrics-changed', this.handleDisplayChange)
  }

  public getDisplays(): DisplayInfo[] {
    const primaryDisplay = screen.getPrimaryDisplay()
    const allDisplays = screen.getAllDisplays()

    return allDisplays.map((display, index) => this.mapDisplay(display, primaryDisplay.id, index))
  }

  public getDisplayById(displayId: number): DisplayInfo | undefined {
    return this.getDisplays().find((display) => display.id === displayId)
  }

  public onDisplaysChanged(listener: DisplaysChangedListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  public dispose(): void {
    if (!this.initialized) return
    screen.removeListener('display-added', this.handleDisplayChange)
    screen.removeListener('display-removed', this.handleDisplayChange)
    screen.removeListener('display-metrics-changed', this.handleDisplayChange)
    this.listeners.clear()
    this.initialized = false
  }

  private mapDisplay(display: Display, primaryId: number, index: number): DisplayInfo {
    const isPrimary = display.id === primaryId
    const rawLabel = display.label?.trim()
    const label = rawLabel && rawLabel.length > 0 ? rawLabel : `Display ${index + 1}`
    const frequency =
      typeof display.displayFrequency === 'number' && display.displayFrequency > 0
        ? Math.round(display.displayFrequency)
        : undefined
    const stableKey =
      rawLabel && rawLabel.length > 0
        ? `label:${rawLabel.toLowerCase()}|${display.bounds.width}x${display.bounds.height}@${display.scaleFactor}`
        : `id:${display.id}|${display.bounds.width}x${display.bounds.height}`

    return {
      id: display.id,
      key: stableKey,
      label,
      isPrimary,
      bounds: { ...display.bounds },
      workArea: { ...display.workArea },
      scaleFactor: display.scaleFactor,
      ...(frequency !== undefined ? { displayFrequency: frequency } : {}),
      ...(typeof display.rotation === 'number' ? { rotation: display.rotation } : {})
    }
  }
}
