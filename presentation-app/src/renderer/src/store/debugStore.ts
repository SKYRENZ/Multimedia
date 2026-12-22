import { create } from 'zustand'
import type {
  DebugEventEntry,
  DebugIpcInfo,
  DebugLogLevel,
  DebugOperationState,
  MainDebugSnapshot
} from '@shared/types'

const MAX_EVENTS = 100

export function sanitizeRendererText(input: string): string {
  return input
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/g, '<userHome>')
    .replace(/\/Users\/[^/\s]+/g, '<userHome>')
    .replace(/\/home\/[^/\s]+/g, '<userHome>')
}

interface DebugStoreState {
  isOpen: boolean
  events: DebugEventEntry[]
  currentOperation: DebugOperationState
  lastIpc: DebugIpcInfo
  mainSnapshot: MainDebugSnapshot | null
  listenersAttached: boolean
  setOpen: (open: boolean) => void
  attachGlobalListeners: () => void
  record: (params: {
    level: DebugLogLevel
    source: string
    functionName?: string
    operation: string
    stage: string
    message: string
    error?: unknown
  }) => void
  setOperation: (state: Partial<DebugOperationState>) => void
  setIpc: (info: Partial<DebugIpcInfo>) => void
  refreshMainSnapshot: () => Promise<void>
  clearAll: () => Promise<void>
  triggerTestError: () => void
}

export const useDebugStore = create<DebugStoreState>((set, get) => ({
  isOpen: false,
  events: [],
  currentOperation: {
    operation: 'None',
    status: 'idle',
    startedAt: null,
    failedStage: null,
    detail: null
  },
  lastIpc: {
    channel: 'None',
    requestStatus: 'Idle',
    responseStatus: 'Idle',
    responseStructure: 'None'
  },
  mainSnapshot: null,
  listenersAttached: false,

  setOpen: (open: boolean) => {
    set({ isOpen: open })
    if (open) {
      void get().refreshMainSnapshot()
    }
  },

  attachGlobalListeners: () => {
    if (!import.meta.env.DEV || get().listenersAttached) return
    set({ listenersAttached: true })

    window.addEventListener('error', (event) => {
      get().record({
        level: 'error',
        source: event.filename ? sanitizeRendererText(event.filename) : 'Renderer',
        functionName: 'window.onerror',
        operation: get().currentOperation.operation,
        stage: 'Runtime',
        message: event.message || 'Uncaught renderer error',
        error: event.error
      })
    })

    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason
      get().record({
        level: 'error',
        source: 'Renderer',
        functionName: 'unhandledrejection',
        operation: get().currentOperation.operation,
        stage: 'Promise',
        message: reason instanceof Error ? reason.message : String(reason),
        error: reason
      })
    })
  },

  record: (params) => {
    if (!import.meta.env.DEV) return

    const err = params.error instanceof Error ? params.error : null
    const cleanMessage = sanitizeRendererText(params.message)
    const cleanStack = err?.stack ? sanitizeRendererText(err.stack) : undefined

    set((state) => {
      const latest = state.events[state.events.length - 1]
      if (
        latest &&
        latest.level === params.level &&
        latest.source === params.source &&
        latest.stage === params.stage &&
        latest.message === cleanMessage
      ) {
        return state
      }

      const nextEvents = [
        ...state.events,
        {
          id: crypto.randomUUID(),
          timestamp: Date.now(),
          level: params.level,
          source: params.source,
          functionName: params.functionName,
          operation: params.operation,
          stage: params.stage,
          message: cleanMessage,
          errorType: err ? err.name : undefined,
          stack: cleanStack
        }
      ]

      if (nextEvents.length > MAX_EVENTS) {
        nextEvents.splice(0, nextEvents.length - MAX_EVENTS)
      }

      return { events: nextEvents }
    })
  },

  setOperation: (next) => {
    if (!import.meta.env.DEV) return
    set((state) => ({
      currentOperation: {
        ...state.currentOperation,
        ...next,
        detail: next.detail ? sanitizeRendererText(next.detail) : state.currentOperation.detail
      }
    }))
  },

  setIpc: (info) => {
    if (!import.meta.env.DEV) return
    set((state) => ({
      lastIpc: { ...state.lastIpc, ...info }
    }))
  },

  refreshMainSnapshot: async () => {
    if (!import.meta.env.DEV || !window.api.getDebugSnapshot) return
    try {
      const snapshot = await window.api.getDebugSnapshot()
      set({ mainSnapshot: snapshot })
    } catch {
      // Ignore snapshot fetch failure
    }
  },

  clearAll: async () => {
    if (!import.meta.env.DEV) return
    set({
      events: [],
      currentOperation: {
        operation: 'None',
        status: 'idle',
        startedAt: null,
        failedStage: null,
        detail: null
      }
    })
    if (window.api.clearDebugEvents) {
      await window.api.clearDebugEvents()
      await get().refreshMainSnapshot()
    }
  },

  triggerTestError: () => {
    if (!import.meta.env.DEV) return
    const testErr = new Error('Controlled developer test error')
    get().record({
      level: 'error',
      source: 'DebugPanel',
      functionName: 'triggerTestError',
      operation: 'Diagnostic Self-Test',
      stage: 'Test Error Capture',
      message: testErr.message,
      error: testErr
    })
    get().setOperation({
      operation: 'Diagnostic Self-Test',
      status: 'failed',
      startedAt: Date.now(),
      failedStage: 'Test Error Capture',
      detail: 'Simulated error captured successfully'
    })
  }
}))
