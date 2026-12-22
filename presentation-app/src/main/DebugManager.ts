import { app } from 'electron'
import { randomUUID } from 'crypto'
import type {
  DebugEventEntry,
  DebugIpcInfo,
  DebugLogLevel,
  DebugOperationState,
  MainDebugSnapshot
} from '../shared/types'

const MAX_EVENTS = 100

export function sanitizeDiagnosticText(input: string): string {
  return input
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/g, '<userHome>')
    .replace(/\/Users\/[^/\s]+/g, '<userHome>')
    .replace(/\/home\/[^/\s]+/g, '<userHome>')
}

/**
 * Temporary development-only main-process diagnostics buffer.
 * Inactive in packaged production builds.
 */
export class DebugManager {
  private events: DebugEventEntry[] = []
  private currentOperation: DebugOperationState = {
    operation: 'None',
    status: 'idle',
    startedAt: null,
    failedStage: null,
    detail: null
  }
  private lastIpc: DebugIpcInfo = {
    channel: 'None',
    requestStatus: 'Idle',
    responseStatus: 'Idle',
    responseStructure: 'None'
  }

  public isEnabled(): boolean {
    return !app.isPackaged
  }

  public record(params: {
    level: DebugLogLevel
    source: string
    functionName?: string
    operation: string
    stage: string
    message: string
    error?: unknown
  }): void {
    if (!this.isEnabled()) return

    const err = params.error instanceof Error ? params.error : null
    const cleanMessage = sanitizeDiagnosticText(params.message)
    const cleanStack = err?.stack ? sanitizeDiagnosticText(err.stack) : undefined

    // Deduplicate consecutive identical errors
    const latest = this.events[this.events.length - 1]
    if (
      latest &&
      latest.level === params.level &&
      latest.source === params.source &&
      latest.stage === params.stage &&
      latest.message === cleanMessage
    ) {
      return
    }

    this.events.push({
      id: randomUUID(),
      timestamp: Date.now(),
      level: params.level,
      source: params.source,
      functionName: params.functionName,
      operation: params.operation,
      stage: params.stage,
      message: cleanMessage,
      errorType: err ? err.name : undefined,
      stack: cleanStack
    })

    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS)
    }
  }

  public setOperation(state: Partial<DebugOperationState>): void {
    if (!this.isEnabled()) return
    this.currentOperation = {
      ...this.currentOperation,
      ...state,
      detail: state.detail ? sanitizeDiagnosticText(state.detail) : this.currentOperation.detail
    }
  }

  public setIpc(info: Partial<DebugIpcInfo>): void {
    if (!this.isEnabled()) return
    this.lastIpc = { ...this.lastIpc, ...info }
  }

  public getSnapshot(): MainDebugSnapshot {
    return {
      appVersion: app.getVersion(),
      platform: `${process.platform} (${process.arch})`,
      electronVersion: process.versions.electron,
      events: [...this.events],
      currentOperation: { ...this.currentOperation },
      lastIpc: { ...this.lastIpc }
    }
  }

  public clear(): void {
    this.events = []
    this.currentOperation = {
      operation: 'None',
      status: 'idle',
      startedAt: null,
      failedStage: null,
      detail: null
    }
  }
}

export const debugManager = new DebugManager()
