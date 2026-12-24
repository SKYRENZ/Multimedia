import { create } from 'zustand'
import type {
  SlideStyle,
  Song,
  SongLanguage,
  SongPersistenceDiagnostics,
  SongSaveStatus,
  SongSection,
  SongSectionType,
  SongStorageStatus
} from '@shared/types'

const AUTOSAVE_DELAY_MS = 600
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()

const SECTION_TYPE_TITLES: Record<SongSectionType, string> = {
  verse: 'Verse',
  chorus: 'Chorus',
  bridge: 'Bridge',
  intro: 'Intro',
  outro: 'Outro',
  'pre-chorus': 'Pre-Chorus',
  instrumental: 'Instrumental',
  custom: 'Custom'
}

function buildDefaultSectionLabel(type: SongSectionType, existing: SongSection[]): string {
  const base = SECTION_TYPE_TITLES[type]
  const count = existing.filter((s) => s.type === type).length
  if (type === 'verse') {
    return `${base} ${count + 1}`
  }
  return count === 0 ? base : `${base} ${count + 1}`
}

function getNearestSongId(remaining: Song[], deletedIndex: number): string | null {
  if (remaining.length === 0) return null
  const nearestIndex = Math.min(deletedIndex, remaining.length - 1)
  return remaining[nearestIndex].id
}

export type SongMetadataPatch = Partial<Pick<Song, 'title' | 'artist' | 'copyright' | 'language'>>
export type SongSectionPatch = Partial<Pick<SongSection, 'type' | 'label' | 'lyrics'>>

interface SongStoreState {
  songs: Song[]
  selectedSongId: string | null
  selectedSectionId: string | null
  dirtySongIds: Record<string, boolean>
  storageStatus: SongStorageStatus
  saveStatus: SongSaveStatus
  isSaving: boolean
  storageError: string | null
  diagnostics: SongPersistenceDiagnostics | null
  loadSongs: () => Promise<void>
  refreshDiagnostics: () => Promise<void>
  flushPendingSaves: () => Promise<void>
  selectSong: (songId: string | null) => void
  selectSection: (sectionId: string | null) => void
  createSong: (language?: SongLanguage) => Promise<Song | null>
  updateSongMetadata: (songId: string, patch: SongMetadataPatch) => void
  updateSongStyle: (songId: string, style: SlideStyle) => void
  saveSong: (songId: string) => Promise<boolean>
  deleteSong: (songId: string) => Promise<void>
  addSection: (songId: string, type: SongSectionType, appendToOrder?: boolean) => SongSection | null
  updateSection: (songId: string, sectionId: string, patch: SongSectionPatch) => void
  duplicateSection: (songId: string, sectionId: string) => SongSection | null
  deleteSection: (songId: string, sectionId: string) => void
  reorderSections: (songId: string, fromIndex: number, toIndex: number) => void
  splitSection: (songId: string, sectionId: string) => SongSection | null
  addToPresentationOrder: (songId: string, sectionId: string) => void
  removeFromPresentationOrder: (songId: string, orderIndex: number) => void
  reorderPresentationOrder: (songId: string, fromIndex: number, toIndex: number) => void
  clearStorageError: () => void
}

function scheduleAutosave(songId: string, saveFn: (id: string) => Promise<boolean>): void {
  const existingTimer = saveTimers.get(songId)
  if (existingTimer) {
    clearTimeout(existingTimer)
  }
  const timer = setTimeout(() => {
    saveTimers.delete(songId)
    void saveFn(songId)
  }, AUTOSAVE_DELAY_MS)
  saveTimers.set(songId, timer)
}

function clearAutosave(songId: string): void {
  const existingTimer = saveTimers.get(songId)
  if (existingTimer) {
    clearTimeout(existingTimer)
    saveTimers.delete(songId)
  }
}

export const useSongStore = create<SongStoreState>((set, get) => {
  const canWrite = (): boolean => {
    const status = get().storageStatus
    return status === 'loaded' || status === 'loaded-empty'
  }

  const mutateSong = (songId: string, updater: (song: Song) => Song): void => {
    const now = Date.now()
    set((state) => ({
      songs: state.songs.map((song) =>
        song.id === songId ? { ...updater(song), updatedAt: now } : song
      ),
      dirtySongIds: { ...state.dirtySongIds, [songId]: true },
      saveStatus: 'unsaved'
    }))
    scheduleAutosave(songId, get().saveSong)
  }

  return {
    songs: [],
    selectedSongId: null,
    selectedSectionId: null,
    dirtySongIds: {},
    storageStatus: 'loading',
    saveStatus: 'idle',
    isSaving: false,
    storageError: null,
    diagnostics: null,

    loadSongs: async () => {
      set({ storageStatus: 'loading' })
      try {
        const result = await window.api.listSongs()
        const songs = Array.isArray(result.songs) ? result.songs : []
        const isReadable = result.status === 'loaded' || result.status === 'loaded-empty'

        set((state) => {
          const selectedSong = songs.find((s) => s.id === state.selectedSongId) ?? songs[0] ?? null
          return {
            songs,
            selectedSongId: selectedSong?.id ?? null,
            selectedSectionId: selectedSong?.sections[0]?.id ?? null,
            storageStatus: result.status,
            storageError: isReadable ? null : result.error,
            saveStatus: songs.length > 0 ? 'saved' : 'idle'
          }
        })
        void get().refreshDiagnostics()
      } catch {
        set({
          storageStatus: 'load-failed',
          storageError: 'Failed to load songs from local storage. Existing files were not modified.'
        })
      }
    },

    refreshDiagnostics: async () => {
      try {
        const diagnostics = await window.api.getSongDiagnostics()
        set({ diagnostics })
      } catch {
        // Ignore diagnostics fetch errors
      }
    },

    flushPendingSaves: async () => {
      const pendingIds = Object.keys(get().dirtySongIds)
      for (const id of pendingIds) {
        clearAutosave(id)
        await get().saveSong(id)
      }
    },

    selectSong: (songId: string | null) => {
      const { selectedSongId, dirtySongIds, saveSong, songs } = get()
      if (selectedSongId && selectedSongId !== songId && dirtySongIds[selectedSongId]) {
        clearAutosave(selectedSongId)
        void saveSong(selectedSongId)
      }
      const nextSong = songs.find((s) => s.id === songId) ?? null
      set({
        selectedSongId: nextSong?.id ?? null,
        selectedSectionId: nextSong?.sections[0]?.id ?? null
      })
    },

    selectSection: (sectionId: string | null) => {
      set({ selectedSectionId: sectionId })
    },

    createSong: async (language: SongLanguage = 'uncategorized') => {
      if (!canWrite()) {
        set({
          storageError:
            'Cannot create a new song while song storage is not safely loaded. Resolve the storage error first.'
        })
        return null
      }

      const now = Date.now()
      const firstSection: SongSection = {
        id: crypto.randomUUID(),
        type: 'verse',
        label: 'Verse 1',
        lyrics: ''
      }
      const newSong: Song = {
        id: crypto.randomUUID(),
        title: 'Untitled Song',
        artist: '',
        copyright: '',
        language,
        sections: [firstSection],
        presentationOrder: [firstSection.id],
        createdAt: now,
        updatedAt: now
      }

      set((state) => ({
        songs: [newSong, ...state.songs],
        selectedSongId: newSong.id,
        selectedSectionId: firstSection.id,
        dirtySongIds: { ...state.dirtySongIds, [newSong.id]: true },
        saveStatus: 'saving',
        storageError: null
      }))

      await get().saveSong(newSong.id)
      return newSong
    },

    updateSongMetadata: (songId: string, patch: SongMetadataPatch) => {
      mutateSong(songId, (song) => ({ ...song, ...patch }))
    },

    updateSongStyle: (songId: string, style: SlideStyle) => {
      mutateSong(songId, (song) => ({
        ...song,
        style: {
          ...style,
          background: { ...style.background, overlay: { ...style.background.overlay } }
        }
      }))
    },

    saveSong: async (songId: string) => {
      clearAutosave(songId)
      if (!canWrite()) {
        set({
          saveStatus: 'save-failed',
          storageError: 'Save blocked because song storage did not load safely.'
        })
        return false
      }

      const song = get().songs.find((s) => s.id === songId)
      if (!song) return false

      set({ isSaving: true, saveStatus: 'saving', storageError: null })
      const result = await window.api.saveSong(song)
      if (result.ok) {
        set((state) => {
          const nextDirty = { ...state.dirtySongIds }
          delete nextDirty[songId]
          const anyDirty = Object.keys(nextDirty).length > 0
          return {
            songs: state.songs.map((s) => (s.id === songId ? result.song : s)),
            dirtySongIds: nextDirty,
            isSaving: false,
            saveStatus: anyDirty ? 'unsaved' : 'saved'
          }
        })
        void get().refreshDiagnostics()
        return true
      }

      set({
        isSaving: false,
        saveStatus: 'save-failed',
        storageError: result.error
      })
      void get().refreshDiagnostics()
      return false
    },

    deleteSong: async (songId: string) => {
      clearAutosave(songId)
      if (!canWrite()) {
        set({ storageError: 'Deletion blocked because song storage did not load safely.' })
        return
      }

      const { songs, selectedSongId } = get()
      const deletedIndex = songs.findIndex((s) => s.id === songId)
      if (deletedIndex === -1) return

      const result = await window.api.deleteSong(songId)
      if (!result.ok) {
        set({ storageError: result.error })
        void get().refreshDiagnostics()
        return
      }

      const remaining = result.songs
      const nextSongId =
        selectedSongId === songId ? getNearestSongId(remaining, deletedIndex) : selectedSongId
      const nextSong = remaining.find((s) => s.id === nextSongId) ?? null

      set((state) => {
        const nextDirty = { ...state.dirtySongIds }
        delete nextDirty[songId]
        return {
          songs: remaining,
          selectedSongId: nextSongId,
          selectedSectionId: nextSong?.sections[0]?.id ?? null,
          dirtySongIds: nextDirty,
          storageStatus: remaining.length > 0 ? 'loaded' : 'loaded-empty',
          saveStatus: remaining.length > 0 ? 'saved' : 'idle',
          storageError: null
        }
      })
      void get().refreshDiagnostics()
    },

    addSection: (songId: string, type: SongSectionType, appendToOrder = true) => {
      const song = get().songs.find((s) => s.id === songId)
      if (!song) return null

      const newSection: SongSection = {
        id: crypto.randomUUID(),
        type,
        label: buildDefaultSectionLabel(type, song.sections),
        lyrics: ''
      }

      mutateSong(songId, (current) => ({
        ...current,
        sections: [...current.sections, newSection],
        presentationOrder: appendToOrder
          ? [...current.presentationOrder, newSection.id]
          : current.presentationOrder
      }))

      set({ selectedSectionId: newSection.id })
      return newSection
    },

    updateSection: (songId: string, sectionId: string, patch: SongSectionPatch) => {
      mutateSong(songId, (song) => ({
        ...song,
        sections: song.sections.map((section) =>
          section.id === sectionId ? { ...section, ...patch } : section
        )
      }))
    },

    duplicateSection: (songId: string, sectionId: string) => {
      const song = get().songs.find((s) => s.id === songId)
      if (!song) return null
      const index = song.sections.findIndex((s) => s.id === sectionId)
      if (index === -1) return null

      const original = song.sections[index]
      const copy: SongSection = {
        id: crypto.randomUUID(),
        type: original.type,
        label: `${original.label} (Copy)`,
        lyrics: original.lyrics
      }

      mutateSong(songId, (current) => {
        const nextSections = [...current.sections]
        nextSections.splice(index + 1, 0, copy)
        return {
          ...current,
          sections: nextSections
        }
      })

      set({ selectedSectionId: copy.id })
      return copy
    },

    deleteSection: (songId: string, sectionId: string) => {
      const song = get().songs.find((s) => s.id === songId)
      if (!song) return
      const index = song.sections.findIndex((s) => s.id === sectionId)
      if (index === -1) return

      const remaining = song.sections.filter((s) => s.id !== sectionId)
      const nextSectionId =
        get().selectedSectionId === sectionId
          ? (remaining[Math.min(index, remaining.length - 1)]?.id ?? null)
          : get().selectedSectionId

      mutateSong(songId, (current) => ({
        ...current,
        sections: current.sections.filter((s) => s.id !== sectionId),
        presentationOrder: current.presentationOrder.filter((id) => id !== sectionId)
      }))

      set({ selectedSectionId: nextSectionId })
    },

    reorderSections: (songId: string, fromIndex: number, toIndex: number) => {
      const song = get().songs.find((s) => s.id === songId)
      if (
        !song ||
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= song.sections.length ||
        toIndex >= song.sections.length
      ) {
        return
      }

      mutateSong(songId, (current) => {
        const nextSections = [...current.sections]
        const [moved] = nextSections.splice(fromIndex, 1)
        nextSections.splice(toIndex, 0, moved)
        return { ...current, sections: nextSections }
      })
    },

    splitSection: (songId: string, sectionId: string) => {
      const song = get().songs.find((s) => s.id === songId)
      if (!song) return null
      const index = song.sections.findIndex((s) => s.id === sectionId)
      if (index === -1) return null

      const original = song.sections[index]
      const lines = original.lyrics.split('\n')
      if (lines.length < 2) return null

      const mid = Math.ceil(lines.length / 2)
      let splitAt = mid
      for (let offset = 0; offset < mid; offset++) {
        if (mid + offset < lines.length && lines[mid + offset].trim() === '') {
          splitAt = mid + offset + 1
          break
        }
        if (mid - offset > 0 && lines[mid - offset].trim() === '') {
          splitAt = mid - offset + 1
          break
        }
      }

      const part1Lyrics = lines.slice(0, splitAt).join('\n').trimEnd()
      const part2Lyrics = lines.slice(splitAt).join('\n').trimStart()
      if (!part2Lyrics) return null

      const part2: SongSection = {
        id: crypto.randomUUID(),
        type: original.type,
        label: `${original.label} (Part 2)`,
        lyrics: part2Lyrics
      }

      mutateSong(songId, (current) => {
        const nextSections = [...current.sections]
        nextSections[index] = { ...original, lyrics: part1Lyrics }
        nextSections.splice(index + 1, 0, part2)

        const nextOrder: string[] = []
        for (const id of current.presentationOrder) {
          nextOrder.push(id)
          if (id === original.id) {
            nextOrder.push(part2.id)
          }
        }

        return {
          ...current,
          sections: nextSections,
          presentationOrder: nextOrder
        }
      })

      return part2
    },

    addToPresentationOrder: (songId: string, sectionId: string) => {
      mutateSong(songId, (current) => ({
        ...current,
        presentationOrder: [...current.presentationOrder, sectionId]
      }))
    },

    removeFromPresentationOrder: (songId: string, orderIndex: number) => {
      mutateSong(songId, (current) => ({
        ...current,
        presentationOrder: current.presentationOrder.filter((_, idx) => idx !== orderIndex)
      }))
    },

    reorderPresentationOrder: (songId: string, fromIndex: number, toIndex: number) => {
      const song = get().songs.find((s) => s.id === songId)
      if (
        !song ||
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= song.presentationOrder.length ||
        toIndex >= song.presentationOrder.length
      ) {
        return
      }

      mutateSong(songId, (current) => {
        const nextOrder = [...current.presentationOrder]
        const [moved] = nextOrder.splice(fromIndex, 1)
        nextOrder.splice(toIndex, 0, moved)
        return { ...current, presentationOrder: nextOrder }
      })
    },

    clearStorageError: () => set({ storageError: null })
  }
})
