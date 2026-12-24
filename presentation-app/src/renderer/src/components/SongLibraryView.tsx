import { useEffect, useMemo, useState } from 'react'
import type {
  LyricsSplitOptions,
  SectionSplitMode,
  Song,
  SongFolderState,
  SongLanguage,
  SongSectionType
} from '@shared/types'
import { useSongStore } from '../store/songStore'
import { useSlideStore } from '../store/slideStore'
import { DEFAULT_LYRICS_SPLIT_OPTIONS, isSectionLyricsLong } from '../utils/songSlides'
import { StyleEditorModal } from './StyleEditorModal'

const DEFAULT_FOLDERS_EXPANDED: SongFolderState = {
  english: true,
  tagalog: true,
  uncategorized: true
}

const SONG_LANGUAGE_OPTIONS: { value: SongLanguage; label: string }[] = [
  { value: 'english', label: 'English' },
  { value: 'tagalog', label: 'Tagalog' },
  { value: 'uncategorized', label: 'Uncategorized' }
]

function getSongLanguage(song: Song): SongLanguage {
  if (song.language === 'english' || song.language === 'tagalog') {
    return song.language
  }
  return 'uncategorized'
}

const SECTION_TYPES: { value: SongSectionType; label: string }[] = [
  { value: 'verse', label: 'Verse' },
  { value: 'chorus', label: 'Chorus' },
  { value: 'bridge', label: 'Bridge' },
  { value: 'pre-chorus', label: 'Pre-Chorus' },
  { value: 'intro', label: 'Intro' },
  { value: 'outro', label: 'Outro' },
  { value: 'instrumental', label: 'Instrumental' },
  { value: 'custom', label: 'Custom' }
]

interface HighlightTextProps {
  text: string
  query: string
}

function HighlightText({ text, query }: HighlightTextProps): React.JSX.Element {
  const trimmed = query.trim()
  if (!trimmed) return <>{text}</>

  const lowerText = text.toLowerCase()
  const lowerQuery = trimmed.toLowerCase()
  const idx = lowerText.indexOf(lowerQuery)
  if (idx === -1) return <>{text}</>

  const before = text.slice(0, idx)
  const match = text.slice(idx, idx + trimmed.length)
  const after = text.slice(idx + trimmed.length)

  return (
    <>
      {before}
      <mark className="rounded-xs bg-sky-500/30 px-0.5 text-sky-200">{match}</mark>
      {after}
    </>
  )
}

interface SongLibraryViewProps {
  hasGeneratedSlidesForSong: (songId: string) => boolean
  onAddToPresentation: (song: Song, splitOptions?: LyricsSplitOptions) => void
  onRefreshSongSlides: (song: Song) => number
  onRegenerateSongSlides?: (
    song: Song,
    splitOptions: LyricsSplitOptions,
    sectionId?: string
  ) => number
  onPopOut?: () => void
  isPopout?: boolean
}

export function SongLibraryView({
  hasGeneratedSlidesForSong,
  onAddToPresentation,
  onRefreshSongSlides,
  onRegenerateSongSlides,
  onPopOut,
  isPopout = false
}: SongLibraryViewProps): React.JSX.Element {
  const songs = useSongStore((s) => s.songs)
  const selectedSongId = useSongStore((s) => s.selectedSongId)
  const selectedSectionId = useSongStore((s) => s.selectedSectionId)
  const dirtySongIds = useSongStore((s) => s.dirtySongIds)
  const storageStatus = useSongStore((s) => s.storageStatus)
  const saveStatus = useSongStore((s) => s.saveStatus)
  const isSaving = useSongStore((s) => s.isSaving)
  const storageError = useSongStore((s) => s.storageError)
  const diagnostics = useSongStore((s) => s.diagnostics)

  const selectSong = useSongStore((s) => s.selectSong)
  const selectSection = useSongStore((s) => s.selectSection)
  const createSong = useSongStore((s) => s.createSong)
  const updateSongMetadata = useSongStore((s) => s.updateSongMetadata)
  const saveSong = useSongStore((s) => s.saveSong)
  const deleteSong = useSongStore((s) => s.deleteSong)
  const refreshDiagnostics = useSongStore((s) => s.refreshDiagnostics)
  const addSection = useSongStore((s) => s.addSection)
  const updateSection = useSongStore((s) => s.updateSection)
  const duplicateSection = useSongStore((s) => s.duplicateSection)
  const deleteSection = useSongStore((s) => s.deleteSection)
  const reorderSections = useSongStore((s) => s.reorderSections)
  const splitSection = useSongStore((s) => s.splitSection)
  const addToPresentationOrder = useSongStore((s) => s.addToPresentationOrder)
  const removeFromPresentationOrder = useSongStore((s) => s.removeFromPresentationOrder)
  const reorderPresentationOrder = useSongStore((s) => s.reorderPresentationOrder)
  const clearStorageError = useSongStore((s) => s.clearStorageError)

  const [searchQuery, setSearchQuery] = useState('')
  const [foldersExpanded, setFoldersExpanded] =
    useState<SongFolderState>(DEFAULT_FOLDERS_EXPANDED)
  const [newSectionType, setNewSectionType] = useState<SongSectionType>('verse')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [pendingDeleteSongId, setPendingDeleteSongId] = useState<string | null>(null)
  const [styleModalOpen, setStyleModalOpen] = useState(false)
  const [splitOptionsOpen, setSplitOptionsOpen] = useState(false)
  const [splitOptions, setSplitOptions] = useState<LyricsSplitOptions>(DEFAULT_LYRICS_SPLIT_OPTIONS)
  const [pendingRegenerateScope, setPendingRegenerateScope] = useState<'all' | 'section' | null>(
    null
  )
  const [showDiagnostics, setShowDiagnostics] = useState(false)
  const [copiedReport, setCopiedReport] = useState(false)
  const slides = useSlideStore((s) => s.slides)

  useEffect(() => {
    let active = true
    window.api
      .getSettings()
      .then((settings) => {
        if (!active) return
        const saved = settings.workspace?.songFoldersExpanded
        if (saved) {
          setFoldersExpanded({
            english: typeof saved.english === 'boolean' ? saved.english : true,
            tagalog: typeof saved.tagalog === 'boolean' ? saved.tagalog : true,
            uncategorized: typeof saved.uncategorized === 'boolean' ? saved.uncategorized : true
          })
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const toggleFolder = (lang: SongLanguage): void => {
    setFoldersExpanded((prev) => {
      const next: SongFolderState = { ...prev, [lang]: !prev[lang] }
      window.api
        .getSettings()
        .then((settings) =>
          window.api.updateSettings({
            workspace: {
              ...(settings.workspace ?? {
                presentationMode: 'editor',
                leftSidebarCollapsed: false,
                rightSidebarCollapsed: false,
                leftSidebarWidth: 240,
                rightSidebarWidth: 300,
                lastSettingsTab: 'general',
                editorZoom: 'fit'
              }),
              songFoldersExpanded: next
            }
          })
        )
        .catch(() => undefined)
      return next
    })
  }

  const isSearching = searchQuery.trim().length > 0

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return songs
    return songs.filter((song) => {
      if (song.title.toLowerCase().includes(q)) return true
      if (song.artist.toLowerCase().includes(q)) return true
      return song.sections.some((sec) => sec.lyrics.toLowerCase().includes(q))
    })
  }, [songs, searchQuery])

  const groupedSongs = useMemo(() => {
    const groups: Record<SongLanguage, Song[]> = {
      english: [],
      tagalog: [],
      uncategorized: []
    }
    for (const song of filteredSongs) {
      groups[getSongLanguage(song)].push(song)
    }
    return groups
  }, [filteredSongs])

  const hasAnyUncategorized = useMemo(
    () => songs.some((song) => getSongLanguage(song) === 'uncategorized'),
    [songs]
  )

  const selectedSong = useMemo(
    () => songs.find((s) => s.id === selectedSongId) ?? null,
    [songs, selectedSongId]
  )

  const selectedSection = useMemo(
    () => selectedSong?.sections.find((sec) => sec.id === selectedSectionId) ?? null,
    [selectedSong, selectedSectionId]
  )

  const sectionMap = useMemo(() => {
    const map = new Map<string, { label: string; lyrics: string }>()
    if (selectedSong) {
      for (const sec of selectedSong.sections) {
        map.set(sec.id, { label: sec.label, lyrics: sec.lyrics })
      }
    }
    return map
  }, [selectedSong])

  const isDirty = selectedSong ? Boolean(dirtySongIds[selectedSong.id]) : false
  const isStorageBlocked = storageStatus === 'load-failed' || storageStatus === 'corrupted'
  const isLongLyrics = selectedSection ? isSectionLyricsLong(selectedSection.lyrics) : false
  const hasExistingSlides = selectedSong ? hasGeneratedSlidesForSong(selectedSong.id) : false

  const handleCopyDiagnostics = (): void => {
    if (!diagnostics) return
    const report = JSON.stringify(
      {
        storageStatus: diagnostics.storageStatus,
        storagePath: diagnostics.storagePath,
        songCount: diagnostics.songCount,
        backupAvailable: diagnostics.backupAvailable,
        lastLoadAt: diagnostics.lastLoadAt,
        lastSaveAt: diagnostics.lastSaveAt,
        lastError: diagnostics.lastError,
        recentEvents: diagnostics.events.slice(0, 15)
      },
      null,
      2
    )
    void navigator.clipboard.writeText(report).then(() => {
      setCopiedReport(true)
      setTimeout(() => setCopiedReport(false), 2000)
    })
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-zinc-950 text-zinc-100">
      {/* LEFT: Song List & Search */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-800 bg-zinc-900/70">
        <div className="space-y-2.5 border-b border-zinc-800 p-3">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Songs ({songs.length})
            </span>
            <div className="flex items-center gap-1">
              {!isPopout && onPopOut && (
                <button
                  type="button"
                  onClick={onPopOut}
                  title="Open Songs in a separate window"
                  className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  ↗ Pop out
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStatusMessage(null)
                  void createSong()
                }}
                className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
              >
                + New Song
              </button>
            </div>
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, artist, or lyrics..."
            className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {songs.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
              No songs saved yet. Click + New Song to create one.
            </div>
          ) : filteredSongs.length === 0 ? (
            <div className="rounded-md border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
              No songs match &ldquo;{searchQuery.trim()}&rdquo;.
            </div>
          ) : (
            SONG_LANGUAGE_OPTIONS.filter(({ value }) =>
              value === 'uncategorized'
                ? isSearching
                  ? groupedSongs.uncategorized.length > 0
                  : hasAnyUncategorized
                : isSearching
                  ? groupedSongs[value].length > 0
                  : true
            ).map(({ value: lang, label }) => {
              const items = groupedSongs[lang]
              const isExpanded = isSearching ? true : foldersExpanded[lang]
              return (
                <div key={lang} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => toggleFolder(lang)}
                    aria-expanded={isExpanded}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        className={`h-3 w-3 shrink-0 text-zinc-500 transition-transform duration-150 ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                        aria-hidden="true"
                      >
                        <path
                          d="M6 4l4 4-4 4"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        className="h-3.5 w-3.5 shrink-0 text-sky-400/80"
                        aria-hidden="true"
                      >
                        <path
                          d="M2 4.5A1.5 1.5 0 013.5 3h2.672a1.5 1.5 0 011.06.44l.829.828A1.5 1.5 0 009.12 4.7H12.5A1.5 1.5 0 0114 6.2v5.3a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 012 11.5v-7z"
                          stroke="currentColor"
                          strokeWidth="1.35"
                        />
                      </svg>
                      <span className="truncate">{label}</span>
                    </span>
                    <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                      {items.length}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="space-y-1 pl-3">
                      {items.length === 0 ? (
                        <div className="px-2 py-1.5 text-[11px] text-zinc-600">
                          No songs in {label}
                        </div>
                      ) : (
                        items.map((song) => {
                          const isSelected = song.id === selectedSongId
                          return (
                            <div
                              key={song.id}
                              className={`group flex items-start justify-between gap-2 rounded-md border p-2 transition-colors ${
                                isSelected
                                  ? 'border-sky-500 bg-sky-500/10'
                                  : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700 hover:bg-zinc-900'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setStatusMessage(null)
                                  selectSong(song.id)
                                }}
                                className="min-w-0 flex-1 cursor-pointer text-left"
                              >
                                <div className="truncate text-xs font-medium text-zinc-100">
                                  <HighlightText
                                    text={song.title || 'Untitled Song'}
                                    query={searchQuery}
                                  />
                                </div>
                                <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                                  {song.artist ? (
                                    <HighlightText text={song.artist} query={searchQuery} />
                                  ) : (
                                    <span className="text-zinc-600">No artist</span>
                                  )}
                                  <span className="mx-1.5 text-zinc-700">·</span>
                                  <span>{song.sections.length} sec</span>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => setPendingDeleteSongId(song.id)}
                                title={`Delete ${song.title || 'Untitled Song'}`}
                                aria-label={`Delete ${song.title || 'Untitled Song'}`}
                                className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-xs text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-rose-600/20 hover:text-rose-400"
                              >
                                ×
                              </button>
                            </div>
                          )
                        })
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}

          {pendingDeleteSongId && (
            <div className="mt-2 space-y-2 rounded-md border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              <p>Delete this song permanently from the Song Library?</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = pendingDeleteSongId
                    setPendingDeleteSongId(null)
                    void deleteSong(id)
                  }}
                  className="cursor-pointer rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteSongId(null)}
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Persistence Diagnostics Drawer */}
        <div className="border-t border-zinc-800 bg-zinc-900 p-2.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              const next = !showDiagnostics
              setShowDiagnostics(next)
              if (next) void refreshDiagnostics()
            }}
            className="flex w-full cursor-pointer items-center justify-between text-left font-medium text-zinc-400 hover:text-zinc-200"
          >
            <span>Storage Diagnostics ({storageStatus})</span>
            <span>{showDiagnostics ? '▾' : '▸'}</span>
          </button>

          {showDiagnostics && diagnostics && (
            <div className="mt-2 space-y-1.5 border-t border-zinc-800 pt-2 text-[10px] text-zinc-400">
              <div className="flex justify-between">
                <span>Path</span>
                <span className="font-mono text-zinc-200">{diagnostics.storagePath}</span>
              </div>
              <div className="flex justify-between">
                <span>Backup</span>
                <span className="text-zinc-200">
                  {diagnostics.backupAvailable ? 'songs.bak.json ready' : 'None yet'}
                </span>
              </div>
              {diagnostics.lastError && (
                <div className="rounded bg-rose-500/10 p-1.5 text-rose-300">
                  {diagnostics.lastError}
                </div>
              )}
              <button
                type="button"
                onClick={handleCopyDiagnostics}
                className="w-full cursor-pointer rounded border border-zinc-700 bg-zinc-800 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
              >
                {copiedReport ? 'Copied Diagnostic Report' : 'Copy Diagnostic Report'}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* CENTER: Song Metadata, Sections, Presentation Order */}
      {selectedSong ? (
        <>
          <section className="flex min-w-0 flex-1 flex-col overflow-hidden border-r border-zinc-800">
            {storageError && (
              <div className="flex items-center justify-between border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
                <span>{storageError}</span>
                <button
                  type="button"
                  onClick={clearStorageError}
                  className="cursor-pointer font-medium text-rose-300 hover:text-rose-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {statusMessage && (
              <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
                <span>{statusMessage}</span>
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  className="cursor-pointer font-medium text-emerald-300 hover:text-emerald-100"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Song Header & Metadata */}
            <div className="space-y-3 border-b border-zinc-800 bg-zinc-900/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Song Details
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      saveStatus === 'save-failed' || isStorageBlocked
                        ? 'bg-rose-500/20 text-rose-300'
                        : saveStatus === 'saving' || isSaving
                          ? 'bg-sky-500/20 text-sky-300'
                          : isDirty || saveStatus === 'unsaved'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {isStorageBlocked
                      ? 'Read-Only (Load Error)'
                      : saveStatus === 'save-failed'
                        ? 'Save Failed'
                        : isSaving || saveStatus === 'saving'
                          ? 'Saving...'
                          : isDirty || saveStatus === 'unsaved'
                            ? 'Unsaved Changes'
                            : 'Saved'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void saveSong(selectedSong.id)}
                    disabled={
                      (!isDirty && saveStatus !== 'save-failed') || isSaving || isStorageBlocked
                    }
                    className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {saveStatus === 'save-failed' ? 'Retry Save' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStyleModalOpen(true)}
                    className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-zinc-700"
                  >
                    Style
                  </button>
                  {hasExistingSlides && (
                    <button
                      type="button"
                      onClick={() => {
                        const count = onRefreshSongSlides(selectedSong)
                        setStatusMessage(
                          count > 0
                            ? `Updated ${count} existing slide(s) from "${selectedSong.title}".`
                            : 'Existing slides are already up to date.'
                        )
                      }}
                      className="cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/20 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-600/30"
                    >
                      Refresh Existing Slides
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSplitOptionsOpen((v) => !v)}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium ${
                      splitOptionsOpen
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                        : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                    }`}
                  >
                    Smart Split
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToPresentation(selectedSong, splitOptions)}
                    disabled={selectedSong.sections.length === 0}
                    className="cursor-pointer rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                  >
                    Add to Presentation
                  </button>
                </div>
              </div>

              {splitOptionsOpen && (
                <div className="mt-3 space-y-2.5 rounded-md border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2 font-medium text-zinc-200">
                      <input
                        type="checkbox"
                        checked={splitOptions.enabled}
                        onChange={(e) =>
                          setSplitOptions((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="accent-sky-500"
                      />
                      Auto-Split Long Lyrics into Readable Slides
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-zinc-300">
                      <input
                        type="checkbox"
                        checked={splitOptions.preserveSectionBoundaries}
                        onChange={(e) =>
                          setSplitOptions((prev) => ({
                            ...prev,
                            preserveSectionBoundaries: e.target.checked
                          }))
                        }
                        className="accent-sky-500"
                      />
                      Preserve Section Boundaries
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="block text-[11px] text-zinc-400">
                      Max Lines / Slide
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={splitOptions.maxLinesPerSlide}
                        onChange={(e) => {
                          const v = Number(e.target.value)
                          if (!Number.isNaN(v)) {
                            setSplitOptions((prev) => ({
                              ...prev,
                              maxLinesPerSlide: Math.min(12, Math.max(1, Math.round(v)))
                            }))
                          }
                        }}
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                      />
                    </label>
                    <label className="block text-[11px] text-zinc-400">
                      Max Chars / Slide
                      <input
                        type="number"
                        min={40}
                        max={500}
                        step={10}
                        value={splitOptions.maxCharsPerSlide}
                        onChange={(e) => {
                          const v = Number(e.target.value)
                          if (!Number.isNaN(v)) {
                            setSplitOptions((prev) => ({
                              ...prev,
                              maxCharsPerSlide: Math.min(500, Math.max(40, Math.round(v)))
                            }))
                          }
                        }}
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                      />
                    </label>
                    <label className="block text-[11px] text-zinc-400">
                      Section Handling
                      <select
                        value={splitOptions.sectionMode}
                        onChange={(e) =>
                          setSplitOptions((prev) => ({
                            ...prev,
                            sectionMode: e.target.value as SectionSplitMode
                          }))
                        }
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100"
                      >
                        <option value="new-slide">Start each section on a new slide</option>
                        <option value="continue-if-fits">Continue on previous slide if fits</option>
                        <option value="keep-whole">Keep entire section together</option>
                      </select>
                    </label>
                  </div>

                  {hasExistingSlides && onRegenerateSongSlides && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2">
                      <span className="text-[11px] text-zinc-400">
                        Regenerate slides in current presentation:
                      </span>
                      <div className="flex items-center gap-2">
                        {selectedSectionId && (
                          <button
                            type="button"
                            onClick={() => {
                              const hasEdits = slides.some(
                                (s) =>
                                  s.type === 'text' &&
                                  s.source?.songId === selectedSong.id &&
                                  s.source?.sectionId === selectedSectionId &&
                                  (s.hasCustomStyleOverride ||
                                    (s.elements && s.elements.length > 0))
                              )
                              if (hasEdits) {
                                setPendingRegenerateScope('section')
                              } else {
                                const count = onRegenerateSongSlides(
                                  selectedSong,
                                  splitOptions,
                                  selectedSectionId
                                )
                                setStatusMessage(
                                  `Regenerated ${count} slide(s) for selected section.`
                                )
                              }
                            }}
                            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                          >
                            Regenerate Selected Section
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const hasEdits = slides.some(
                              (s) =>
                                s.type === 'text' &&
                                s.source?.songId === selectedSong.id &&
                                (s.hasCustomStyleOverride || (s.elements && s.elements.length > 0))
                            )
                            if (hasEdits) {
                              setPendingRegenerateScope('all')
                            } else {
                              const count = onRegenerateSongSlides(selectedSong, splitOptions)
                              setStatusMessage(
                                `Regenerated ${count} slide(s) for "${selectedSong.title}".`
                              )
                            }
                          }}
                          className="cursor-pointer rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-sky-500/25"
                        >
                          Regenerate All Song Slides
                        </button>
                      </div>
                    </div>
                  )}

                  {pendingRegenerateScope && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                      <span>
                        Some slides for this song have manual style or element edits. Regenerating
                        will replace them.
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const scope = pendingRegenerateScope
                            setPendingRegenerateScope(null)
                            const count = onRegenerateSongSlides!(
                              selectedSong,
                              splitOptions,
                              scope === 'section' ? (selectedSectionId ?? undefined) : undefined
                            )
                            setStatusMessage(`Regenerated ${count} slide(s).`)
                          }}
                          className="cursor-pointer rounded bg-amber-600 px-2 py-0.5 font-medium text-white hover:bg-amber-500"
                        >
                          Confirm Regenerate
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingRegenerateScope(null)}
                          className="cursor-pointer rounded border border-zinc-700 px-2 py-0.5 text-zinc-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
                <div>
                  <label htmlFor="song-title-input" className="block text-[11px] text-zinc-400">
                    Title
                  </label>
                  <input
                    id="song-title-input"
                    type="text"
                    value={selectedSong.title}
                    onChange={(e) => updateSongMetadata(selectedSong.id, { title: e.target.value })}
                    placeholder="Song title"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="song-artist-input" className="block text-[11px] text-zinc-400">
                    Artist (optional)
                  </label>
                  <input
                    id="song-artist-input"
                    type="text"
                    value={selectedSong.artist}
                    onChange={(e) =>
                      updateSongMetadata(selectedSong.id, { artist: e.target.value })
                    }
                    placeholder="Artist or author"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="song-language-select" className="block text-[11px] text-zinc-400">
                    Language
                  </label>
                  <select
                    id="song-language-select"
                    value={getSongLanguage(selectedSong)}
                    onChange={(e) =>
                      updateSongMetadata(selectedSong.id, {
                        language: e.target.value as SongLanguage
                      })
                    }
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  >
                    {SONG_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="song-copyright-input" className="block text-[11px] text-zinc-400">
                    Copyright (optional)
                  </label>
                  <input
                    id="song-copyright-input"
                    type="text"
                    value={selectedSong.copyright}
                    onChange={(e) =>
                      updateSongMetadata(selectedSong.id, { copyright: e.target.value })
                    }
                    placeholder="CCLI / Copyright info"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Sections & Presentation Order */}
            <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-800 overflow-hidden lg:grid-cols-2 lg:divide-x lg:divide-y-0">
              {/* Sections List */}
              <div className="flex min-h-0 flex-col overflow-hidden">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Sections ({selectedSong.sections.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="New section type"
                      value={newSectionType}
                      onChange={(e) => setNewSectionType(e.target.value as SongSectionType)}
                      className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-sky-500 focus:outline-none"
                    >
                      {SECTION_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => addSection(selectedSong.id, newSectionType, true)}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                    >
                      + Add
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto p-3">
                  {selectedSong.sections.length === 0 ? (
                    <div className="rounded-md border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                      No sections yet. Add a Verse, Chorus, or Bridge above.
                    </div>
                  ) : (
                    selectedSong.sections.map((section, idx) => {
                      const isSelected = section.id === selectedSectionId
                      return (
                        <div
                          key={section.id}
                          className={`rounded-md border p-2.5 transition-colors ${
                            isSelected
                              ? 'border-sky-500 bg-sky-500/10'
                              : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => selectSection(section.id)}
                              className="min-w-0 flex-1 cursor-pointer text-left"
                            >
                              <span className="text-xs font-semibold text-zinc-100">
                                {section.label}
                              </span>
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => addToPresentationOrder(selectedSong.id, section.id)}
                                title="Append to presentation order"
                                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 hover:bg-zinc-700"
                              >
                                + Order
                              </button>
                              <button
                                type="button"
                                onClick={() => reorderSections(selectedSong.id, idx, idx - 1)}
                                disabled={idx === 0}
                                title="Move section up"
                                className="cursor-pointer rounded px-1 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                onClick={() => reorderSections(selectedSong.id, idx, idx + 1)}
                                disabled={idx === selectedSong.sections.length - 1}
                                title="Move section down"
                                className="cursor-pointer rounded px-1 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicateSection(selectedSong.id, section.id)}
                                title="Duplicate section"
                                className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                              >
                                Dup
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSection(selectedSong.id, section.id)}
                                title="Delete section"
                                className="cursor-pointer rounded px-1.5 py-0.5 text-xs text-rose-400 hover:bg-rose-500/15"
                              >
                                ×
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => selectSection(section.id)}
                            className="mt-1.5 block w-full cursor-pointer text-left"
                          >
                            <p className="line-clamp-2 whitespace-pre-wrap text-[11px] text-zinc-400">
                              {section.lyrics.trim() || (
                                <span className="italic text-zinc-600">Empty lyrics</span>
                              )}
                            </p>
                          </button>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>

              {/* Presentation Order */}
              <div className="flex min-h-0 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Presentation Order ({selectedSong.presentationOrder.length})
                  </span>
                </div>

                <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
                  {selectedSong.presentationOrder.length === 0 ? (
                    <div className="rounded-md border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                      Order is empty. Click <span className="text-zinc-300">+ Order</span> on any
                      section to arrange or repeat sections.
                    </div>
                  ) : (
                    selectedSong.presentationOrder.map((secId, orderIdx) => {
                      const sec = sectionMap.get(secId)
                      return (
                        <div
                          key={`${secId}-${orderIdx}`}
                          className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-900/50 px-2.5 py-2"
                        >
                          <button
                            type="button"
                            onClick={() => selectSection(secId)}
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <span className="mr-2 font-mono text-[11px] text-zinc-500">
                              {orderIdx + 1}.
                            </span>
                            <span className="text-xs font-medium text-zinc-200">
                              {sec ? sec.label : 'Missing Section'}
                            </span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                reorderPresentationOrder(selectedSong.id, orderIdx, orderIdx - 1)
                              }
                              disabled={orderIdx === 0}
                              title="Move up"
                              className="cursor-pointer rounded px-1 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                reorderPresentationOrder(selectedSong.id, orderIdx, orderIdx + 1)
                              }
                              disabled={orderIdx === selectedSong.presentationOrder.length - 1}
                              title="Move down"
                              className="cursor-pointer rounded px-1 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 disabled:opacity-30"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFromPresentationOrder(selectedSong.id, orderIdx)}
                              title="Remove occurrence"
                              className="cursor-pointer rounded px-1.5 py-0.5 text-xs text-rose-400 hover:bg-rose-500/15"
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT: Selected Section Editor */}
          <aside className="flex w-80 shrink-0 flex-col bg-zinc-900/70">
            <div className="border-b border-zinc-800 px-3.5 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Section Editor
              </span>
            </div>

            {selectedSection ? (
              <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="section-type-select"
                      className="block text-[11px] font-medium text-zinc-400"
                    >
                      Type
                    </label>
                    <select
                      id="section-type-select"
                      value={selectedSection.type}
                      onChange={(e) =>
                        updateSection(selectedSong.id, selectedSection.id, {
                          type: e.target.value as SongSectionType
                        })
                      }
                      className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                    >
                      {SECTION_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="section-label-input"
                      className="block text-[11px] font-medium text-zinc-400"
                    >
                      Label (Operator Only)
                    </label>
                    <input
                      id="section-label-input"
                      type="text"
                      value={selectedSection.label}
                      onChange={(e) =>
                        updateSection(selectedSong.id, selectedSection.id, {
                          label: e.target.value
                        })
                      }
                      className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="section-lyrics-input"
                    className="block text-[11px] font-medium text-zinc-400"
                  >
                    Lyrics
                  </label>
                  <textarea
                    id="section-lyrics-input"
                    rows={12}
                    value={selectedSection.lyrics}
                    onChange={(e) =>
                      updateSection(selectedSong.id, selectedSection.id, {
                        lyrics: e.target.value
                      })
                    }
                    placeholder="Enter lyrics for this section..."
                    className="w-full resize-y rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                {isLongLyrics && (
                  <div
                    role="alert"
                    className="space-y-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200"
                  >
                    <p>
                      This section has long lyrics and may overflow a standard slide. Split it into
                      multiple sections for better readability.
                    </p>
                    <button
                      type="button"
                      onClick={() => splitSection(selectedSong.id, selectedSection.id)}
                      className="cursor-pointer rounded border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30"
                    >
                      Split into Two Sections
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 text-xs text-zinc-500">
                Select a section to edit its label and lyrics.
              </div>
            )}
          </aside>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-zinc-300">No Song Selected</p>
          <p className="mt-1 text-xs text-zinc-500">
            Select a song from the library or create a new worship song.
          </p>
          <button
            type="button"
            onClick={() => void createSong()}
            className="mt-4 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
          >
            + Create New Song
          </button>
        </div>
      )}

      {selectedSong && (
        <StyleEditorModal
          key={selectedSong.id}
          isOpen={styleModalOpen}
          initialScope="song"
          song={selectedSong}
          onClose={() => setStyleModalOpen(false)}
        />
      )}
    </div>
  )
}
