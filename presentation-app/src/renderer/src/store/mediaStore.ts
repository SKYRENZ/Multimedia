import { create } from 'zustand'
import { useDebugStore } from './debugStore'
import type {
  ImportMediaResult,
  MediaAsset,
  MediaAssetPatch,
  MediaCatalogSnapshot,
  MediaCollection,
  MediaStorageStats
} from '@shared/types'

const EMPTY_STORAGE: MediaStorageStats = {
  totalMediaBytes: 0,
  imageBytes: 0,
  videoBytes: 0,
  cacheBytes: 0,
  imageCount: 0,
  videoCount: 0
}

function isValidCatalog(catalog: unknown): catalog is MediaCatalogSnapshot {
  if (!catalog || typeof catalog !== 'object') return false
  const obj = catalog as Record<string, unknown>
  return Array.isArray(obj.assets) && Array.isArray(obj.collections) && Boolean(obj.storage)
}

function isValidImportResult(result: unknown): result is ImportMediaResult {
  if (!result || typeof result !== 'object') return false
  const obj = result as Record<string, unknown>
  return (
    typeof obj.success === 'boolean' &&
    typeof obj.canceled === 'boolean' &&
    typeof obj.totalSelected === 'number' &&
    Array.isArray(obj.importedAssets) &&
    Array.isArray(obj.skippedAssets) &&
    Array.isArray(obj.failedFiles) &&
    Array.isArray(obj.errors) &&
    isValidCatalog(obj.catalog)
  )
}

function formatImportSummary(result: ImportMediaResult): string | null {
  if (result.canceled) return null

  const parts: string[] = []
  if (result.importedAssets.length > 0) {
    parts.push(`${result.importedAssets.length} imported`)
  }
  if (result.skippedAssets.length > 0) {
    parts.push(`${result.skippedAssets.length} duplicate skipped`)
  }
  if (result.failedFiles.length > 0) {
    parts.push(`${result.failedFiles.length} failed`)
  }

  const summary =
    result.totalSelected > 1 && parts.length > 0
      ? `${result.totalSelected} files selected: ${parts.join(', ')}.`
      : parts.length > 0
        ? `${parts.join(', ')}.`
        : null

  if (result.errors.length > 0) {
    const errorDetail = result.errors.slice(0, 3).join(' ')
    return summary ? `${summary} ${errorDetail}` : errorDetail
  }

  return summary
}

interface MediaStoreState {
  assets: MediaAsset[]
  collections: MediaCollection[]
  storage: MediaStorageStats
  isLoading: boolean
  isImporting: boolean
  notice: string | null
  loadCatalog: () => Promise<void>
  importMedia: (collectionId?: string | null) => Promise<ImportMediaResult | null>
  importMediaPaths: (
    filePaths: string[],
    collectionId?: string | null
  ) => Promise<ImportMediaResult | null>
  updateAsset: (assetId: string, patch: MediaAssetPatch) => Promise<void>
  deleteAsset: (assetId: string, referencedIds: string[]) => Promise<boolean>
  createCollection: (name: string) => Promise<void>
  renameCollection: (collectionId: string, name: string) => Promise<void>
  deleteCollection: (collectionId: string) => Promise<void>
  clearCache: (activeAssetIds: string[]) => Promise<void>
  clearNotice: () => void
}

export const useMediaStore = create<MediaStoreState>((set, get) => ({
  assets: [],
  collections: [],
  storage: EMPTY_STORAGE,
  isLoading: false,
  isImporting: false,
  notice: null,

  loadCatalog: async () => {
    set({ isLoading: true })
    try {
      const catalog = await window.api.getMediaCatalog()
      if (!isValidCatalog(catalog)) {
        throw new Error('Invalid media catalog response received from main process.')
      }
      set({
        assets: catalog.assets,
        collections: catalog.collections,
        storage: catalog.storage,
        isLoading: false
      })
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error('[useMediaStore.loadCatalog]', error)
      }
      set({ isLoading: false, notice: 'Unable to load media library catalog.' })
    }
  },

  importMedia: async (collectionId?: string | null) => {
    if (get().isImporting) return null
    const operationId = crypto.randomUUID().slice(0, 8)
    const debug = import.meta.env.DEV ? useDebugStore.getState() : null

    set({ isImporting: true, notice: null })

    if (debug) {
      debug.setOperation({
        operation: 'Media Import',
        status: 'running',
        startedAt: Date.now(),
        failedStage: null,
        detail: `op=${operationId}`
      })
      debug.record({
        level: 'event',
        source: 'useMediaStore',
        functionName: 'importMedia',
        operation: 'Media Import',
        stage: 'Import button clicked',
        message: `Starting media import (op=${operationId})`
      })
      debug.setIpc({
        channel: 'media:import',
        requestStatus: 'Sent',
        responseStatus: 'Waiting',
        responseStructure: 'Pending'
      })
    }

    try {
      const rawResult = await window.api.importMediaAssets(collectionId)
      const structure =
        rawResult && typeof rawResult === 'object'
          ? `{ ${Object.keys(rawResult).join(', ')} }`
          : typeof rawResult

      if (debug) {
        debug.setIpc({
          channel: 'media:import',
          requestStatus: 'Completed',
          responseStatus: rawResult?.canceled ? 'Canceled' : rawResult?.success ? 'OK' : 'Failed',
          responseStructure: structure
        })
        debug.record({
          level: 'event',
          source: 'useMediaStore',
          functionName: 'importMedia',
          operation: 'Media Import',
          stage: 'IPC response received',
          message: `Received ${structure}`
        })
      }

      if (!isValidImportResult(rawResult)) {
        throw new Error(
          `Media import IPC contract mismatch (${structure}). Restart SELAH to reload the main process.`
        )
      }

      set({
        assets: rawResult.catalog.assets,
        collections: rawResult.catalog.collections,
        storage: rawResult.catalog.storage,
        isImporting: false,
        notice: formatImportSummary(rawResult)
      })

      if (debug) {
        debug.record({
          level: rawResult.failedFiles.length > 0 ? 'warning' : 'event',
          source: 'useMediaStore',
          functionName: 'importMedia',
          operation: 'Media Import',
          stage: 'Zustand state updated',
          message: `Assets=${rawResult.catalog.assets.length}, imported=${rawResult.importedAssets.length}, skipped=${rawResult.skippedAssets.length}, failed=${rawResult.failedFiles.length}`
        })
        debug.setOperation({
          status:
            rawResult.failedFiles.length > 0 && rawResult.importedAssets.length === 0
              ? 'failed'
              : 'success',
          failedStage: rawResult.failedFiles.length > 0 ? 'File validation / decode' : null
        })
        void debug.refreshMainSnapshot()
      }
      return rawResult
    } catch (error) {
      const detail =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to complete media import. Please restart SELAH and try again.'

      if (debug) {
        debug.record({
          level: 'error',
          source: 'useMediaStore',
          functionName: 'importMedia',
          operation: 'Media Import',
          stage: 'IPC response handling',
          message: detail,
          error
        })
        debug.setOperation({
          status: 'failed',
          failedStage: 'IPC response handling',
          detail
        })
        void debug.refreshMainSnapshot()
      }

      set({ isImporting: false, notice: detail })
      return null
    }
  },

  importMediaPaths: async (filePaths: string[], collectionId?: string | null) => {
    if (get().isImporting || filePaths.length === 0) return null
    set({ isImporting: true, notice: null })
    try {
      const rawResult = await window.api.importMediaPaths(filePaths, collectionId)
      if (!isValidImportResult(rawResult)) {
        throw new Error('Invalid media import response received from main process.')
      }
      set({
        assets: rawResult.catalog.assets,
        collections: rawResult.catalog.collections,
        storage: rawResult.catalog.storage,
        isImporting: false,
        notice: formatImportSummary(rawResult)
      })
      return rawResult
    } catch (error) {
      const detail =
        error instanceof Error && error.message
          ? error.message
          : 'Unable to import dropped media file(s).'
      set({ isImporting: false, notice: detail })
      return null
    }
  },

  updateAsset: async (assetId: string, patch: MediaAssetPatch) => {
    const result = await window.api.updateMediaAsset(assetId, patch)
    if (result.ok && isValidCatalog(result.catalog)) {
      set({
        assets: result.catalog.assets,
        collections: result.catalog.collections,
        storage: result.catalog.storage
      })
    } else if (!result.ok) {
      set({ notice: result.error })
    }
  },

  deleteAsset: async (assetId: string, referencedIds: string[]) => {
    set({ notice: null })
    const result = await window.api.deleteMediaAsset(assetId, referencedIds)
    if (result.ok && isValidCatalog(result.catalog)) {
      set({
        assets: result.catalog.assets,
        collections: result.catalog.collections,
        storage: result.catalog.storage
      })
      return true
    }
    if (!result.ok) {
      set({ notice: result.error })
    }
    return false
  },

  createCollection: async (name: string) => {
    const result = await window.api.createMediaCollection(name)
    if (result.ok && isValidCatalog(result.catalog)) {
      set({
        assets: result.catalog.assets,
        collections: result.catalog.collections,
        storage: result.catalog.storage
      })
    } else if (!result.ok) {
      set({ notice: result.error })
    }
  },

  renameCollection: async (collectionId: string, name: string) => {
    const result = await window.api.renameMediaCollection(collectionId, name)
    if (result.ok && isValidCatalog(result.catalog)) {
      set({
        assets: result.catalog.assets,
        collections: result.catalog.collections,
        storage: result.catalog.storage
      })
    } else if (!result.ok) {
      set({ notice: result.error })
    }
  },

  deleteCollection: async (collectionId: string) => {
    const result = await window.api.deleteMediaCollection(collectionId)
    if (result.ok && isValidCatalog(result.catalog)) {
      set({
        assets: result.catalog.assets,
        collections: result.catalog.collections,
        storage: result.catalog.storage
      })
    } else if (!result.ok) {
      set({ notice: result.error })
    }
  },

  clearCache: async (activeAssetIds: string[]) => {
    const result = await window.api.clearMediaCache(activeAssetIds)
    if (result.ok && isValidCatalog(result.catalog)) {
      set({
        assets: result.catalog.assets,
        collections: result.catalog.collections,
        storage: result.catalog.storage,
        notice: 'Cleared temporary thumbnail cache. Original media files were preserved.'
      })
    } else if (!result.ok) {
      set({ notice: result.error })
    }
  },

  clearNotice: () => set({ notice: null })
}))
