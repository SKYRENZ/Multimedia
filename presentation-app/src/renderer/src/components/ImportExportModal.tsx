import { useEffect, useMemo, useState } from 'react'
import type {
  BackupArchivePreview,
  BackupExportSummary,
  BackupRestoreMode,
  DeckArchivePreview,
  LibraryArchivePreview,
  LibraryExportSummary,
  LibraryImportMode,
  SongArchivePreview,
  SongDuplicateResolution,
  TransferCategory,
  TransferTab
} from '@shared/types'
import { useSongStore } from '../store/songStore'
import { useMediaStore } from '../store/mediaStore'
import { usePresentationLibraryStore } from '../store/presentationLibraryStore'

interface ImportExportModalProps {
  isOpen: boolean
  initialTab?: TransferTab
  initialCategory?: TransferCategory
  onClose: () => void
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${val.toFixed(val >= 100 || idx === 0 ? 0 : 1)} ${units[idx]}`
}

const CATEGORIES: {
  id: TransferCategory
  label: string
  ext: string
  description: string
}[] = [
  {
    id: 'songs',
    label: 'Songs',
    ext: '.selahsongs',
    description: 'Titles, artists, languages, lyrics sections, order, and styling.'
  },
  {
    id: 'media',
    label: 'Media Library',
    ext: '.selah',
    description: 'Images, videos, collections, favorites, tags, and metadata.'
  },
  {
    id: 'presentations',
    label: 'Presentations',
    ext: '.selahdeck',
    description: 'Individual saved decks with slides, themes, and referenced media.'
  },
  {
    id: 'backup',
    label: 'Complete Backup',
    ext: '.selahbackup',
    description: 'Songs, Media Library, saved presentations, and safe preferences.'
  }
]

export function ImportExportModal({
  isOpen,
  initialTab = 'export',
  initialCategory = 'songs',
  onClose
}: ImportExportModalProps): React.JSX.Element | null {
  const [tab, setTab] = useState<TransferTab>(initialTab)
  const [category, setCategory] = useState<TransferCategory>(initialCategory)
  const [busy, setBusy] = useState(false)
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const songs = useSongStore((s) => s.songs)
  const loadSongs = useSongStore((s) => s.loadSongs)
  const loadMediaCatalog = useMediaStore((s) => s.loadCatalog)
  const presentations = usePresentationLibraryStore((s) => s.presentations)
  const loadLibrary = usePresentationLibraryStore((s) => s.loadLibrary)

  // Song export selection
  const [selectedSongIds, setSelectedSongIds] = useState<string[]>([])
  const [songExportScope, setSongExportScope] = useState<'all' | 'selected'>('all')

  // Song import state
  const [songPreview, setSongPreview] = useState<SongArchivePreview | null>(null)
  const [songImportResolution, setSongImportResolution] = useState<SongDuplicateResolution>('skip')
  const [confirmSongReplace, setConfirmSongReplace] = useState(false)

  // Media transfer state
  const [mediaSummary, setMediaSummary] = useState<LibraryExportSummary | null>(null)
  const [mediaPreview, setMediaPreview] = useState<LibraryArchivePreview | null>(null)
  const [mediaImportMode, setMediaImportMode] = useState<LibraryImportMode>('merge')

  // Presentation deck transfer state
  const [selectedDeckId, setSelectedDeckId] = useState<string>('')
  const [deckPreview, setDeckPreview] = useState<DeckArchivePreview | null>(null)
  const [deckImportName, setDeckImportName] = useState<string>('')

  // Complete backup state
  const [backupSummary, setBackupSummary] = useState<BackupExportSummary | null>(null)
  const [backupPreview, setBackupPreview] = useState<BackupArchivePreview | null>(null)
  const [backupRestoreMode, setBackupRestoreMode] = useState<BackupRestoreMode>('merge')
  const [confirmBackupReplace, setConfirmBackupReplace] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    if (category === 'media') {
      void window.api
        .getLibraryExportSummary()
        .then(setMediaSummary)
        .catch(() => undefined)
    } else if (category === 'backup') {
      void window.api
        .getBackupSummary()
        .then(setBackupSummary)
        .catch(() => undefined)
    }
  }, [isOpen, category])

  const effectiveSelectedDeckId =
    selectedDeckId && presentations.some((p) => p.id === selectedDeckId)
      ? selectedDeckId
      : (presentations[0]?.id ?? '')

  const selectedSongsCount = useMemo(
    () => (songExportScope === 'all' ? songs.length : selectedSongIds.length),
    [songExportScope, songs.length, selectedSongIds.length]
  )

  if (!isOpen) return null

  const toggleSongId = (id: string): void => {
    setSelectedSongIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleExportSongs = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const ids = songExportScope === 'selected' ? selectedSongIds : undefined
      const res = await window.api.exportSongsArchive(ids)
      if (res.canceled) return
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `Exported ${res.songCount} song(s) (${formatBytes(res.totalBytes)}).`
        })
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Song export failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleInspectSongs = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const preview = await window.api.inspectSongsArchive()
      if (preview.canceled) return
      setSongPreview(preview)
      setConfirmSongReplace(false)
      if (!preview.valid) {
        setStatusMessage({ type: 'error', text: preview.error ?? 'Invalid song package.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleImportSongs = async (): Promise<void> => {
    if (!songPreview?.filePath) return
    if (songImportResolution === 'replace' && !confirmSongReplace) {
      setStatusMessage({
        type: 'error',
        text: 'Please confirm that you want to replace existing matching songs.'
      })
      return
    }
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.importSongsArchive({
        filePath: songPreview.filePath,
        resolution: songImportResolution,
        confirmReplace: confirmSongReplace
      })
      if (res.success) {
        await loadSongs()
        setStatusMessage({
          type: 'success',
          text: `Done: ${res.importedCount} imported, ${res.copiedCount} copied, ${res.replacedCount} replaced, ${res.skippedCount} skipped.`
        })
        setSongPreview(null)
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Song import failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleExportMedia = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.exportMediaLibrary()
      if (res.canceled) return
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: `Exported Media Library (.selah) successfully.`
        })
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Media Library export failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleInspectMedia = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const preview = await window.api.inspectMediaArchive()
      if (preview.canceled) return
      setMediaPreview(preview)
      if (!preview.ok) {
        setStatusMessage({ type: 'error', text: preview.error ?? 'Invalid .selah archive.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleImportMedia = async (): Promise<void> => {
    if (!mediaPreview?.filePath) return
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.importMediaLibrary(mediaPreview.filePath, mediaImportMode)
      if (res.ok) {
        await loadMediaCatalog()
        setStatusMessage({
          type: 'success',
          text: `Media Library imported successfully (${mediaImportMode} mode).`
        })
        setMediaPreview(null)
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Media Library import failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleExportPresentation = async (): Promise<void> => {
    if (!effectiveSelectedDeckId) return
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.exportPresentationDeck(effectiveSelectedDeckId)
      if (res.canceled) return
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: `Exported presentation (.selahdeck) successfully.`
        })
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Presentation export failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleInspectPresentation = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const preview = await window.api.inspectDeckArchive()
      if (preview.canceled) return
      setDeckPreview(preview)
      setDeckImportName(preview.suggestedName ?? preview.name ?? '')
      if (!preview.ok) {
        setStatusMessage({ type: 'error', text: preview.error ?? 'Invalid .selahdeck archive.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleImportPresentation = async (): Promise<void> => {
    if (!deckPreview?.filePath) return
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.importDeckArchive(
        deckPreview.filePath,
        deckImportName.trim() || deckPreview.name || 'Imported Presentation'
      )
      if (res.ok) {
        await loadLibrary()
        await loadMediaCatalog()
        setStatusMessage({
          type: 'success',
          text: `Presentation imported successfully.`
        })
        setDeckPreview(null)
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Presentation import failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleExportBackup = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.exportBackupArchive()
      if (res.canceled) return
      if (res.success) {
        setStatusMessage({
          type: 'success',
          text: `Backup saved: ${res.songCount} song(s), ${res.mediaCount} media item(s), ${res.presentationCount} presentation(s).`
        })
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Backup export failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleInspectBackup = async (): Promise<void> => {
    setBusy(true)
    setStatusMessage(null)
    try {
      const preview = await window.api.inspectBackupArchive()
      if (preview.canceled) return
      setBackupPreview(preview)
      setConfirmBackupReplace(false)
      if (!preview.valid) {
        setStatusMessage({ type: 'error', text: preview.error ?? 'Invalid .selahbackup file.' })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRestoreBackup = async (): Promise<void> => {
    if (!backupPreview?.filePath) return
    if (backupRestoreMode === 'replace' && !confirmBackupReplace) {
      setStatusMessage({
        type: 'error',
        text: 'Please confirm replacement before continuing.'
      })
      return
    }
    setBusy(true)
    setStatusMessage(null)
    try {
      const res = await window.api.restoreBackupArchive(
        backupPreview.filePath,
        backupRestoreMode,
        confirmBackupReplace
      )
      if (res.success) {
        await Promise.all([loadSongs(), loadMediaCatalog(), loadLibrary()])
        setStatusMessage({
          type: 'success',
          text: `Restore complete: ${res.songsRestored} song(s), ${res.mediaRestored} media item(s), ${res.presentationsRestored} presentation(s).`
        })
        setBackupPreview(null)
      } else {
        setStatusMessage({ type: 'error', text: res.error ?? 'Backup restore failed.' })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-manager-title"
        className="flex h-[560px] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h2 id="transfer-manager-title" className="text-sm font-semibold text-zinc-100">
              Import &amp; Export
            </h2>
            <p className="text-[11px] text-zinc-400">
              Transfer songs, media, presentations, and full offline backups between computers.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 p-0.5">
            {(['import', 'export'] as TransferTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t)
                  setStatusMessage(null)
                }}
                className={`cursor-pointer rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  tab === t
                    ? 'bg-sky-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Category list */}
          <aside className="w-56 shrink-0 space-y-1 border-r border-zinc-800 bg-zinc-950/50 p-3">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategory(cat.id)
                  setStatusMessage(null)
                }}
                className={`w-full cursor-pointer rounded-md border p-2.5 text-left transition-colors ${
                  category === cat.id
                    ? 'border-sky-500/60 bg-sky-500/10 text-zinc-100'
                    : 'border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium">{cat.label}</span>
                  <span className="text-[10px] text-zinc-500">{cat.ext}</span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-zinc-500">{cat.description}</p>
              </button>
            ))}
          </aside>

          {/* Detail Panel */}
          <section className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5 text-xs text-zinc-200">
            {statusMessage && (
              <div
                className={`mb-4 rounded-md border px-3 py-2 text-xs ${
                  statusMessage.type === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {statusMessage.text}
              </div>
            )}

            {/* SONGS */}
            {category === 'songs' && tab === 'export' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Export Songs (.selahsongs)</h3>
                  <p className="mt-1 text-zinc-400">
                    Exports lyrics, sections, presentation order, language categories, and song
                    styling without modifying your local library.
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      checked={songExportScope === 'all'}
                      onChange={() => setSongExportScope('all')}
                      className="accent-sky-500"
                    />
                    All Songs ({songs.length})
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      checked={songExportScope === 'selected'}
                      onChange={() => setSongExportScope('selected')}
                      className="accent-sky-500"
                    />
                    Selected Songs ({selectedSongIds.length})
                  </label>
                </div>
                {songExportScope === 'selected' && (
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950 p-2">
                    {songs.map((song) => (
                      <label
                        key={song.id}
                        className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-zinc-900"
                      >
                        <input
                          type="checkbox"
                          checked={selectedSongIds.includes(song.id)}
                          onChange={() => toggleSongId(song.id)}
                          className="accent-sky-500"
                        />
                        <span className="truncate font-medium text-zinc-200">
                          {song.title || 'Untitled Song'}
                        </span>
                        {song.artist && (
                          <span className="truncate text-[11px] text-zinc-500">— {song.artist}</span>
                        )}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            {category === 'songs' && tab === 'import' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Import Songs (.selahsongs)
                    </h3>
                    <p className="mt-1 text-zinc-400">
                      Validates package contents and detects duplicate songs before importing.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleInspectSongs()}
                    className="selah-btn"
                  >
                    Select Package...
                  </button>
                </div>

                {songPreview && songPreview.valid && (
                  <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-3">
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-zinc-500">Songs:</span>{' '}
                        <strong>{songPreview.songCount}</strong>
                      </div>
                      <div>
                        <span className="text-zinc-500">English / Tagalog:</span>{' '}
                        <strong>
                          {songPreview.englishCount} / {songPreview.tagalogCount}
                        </strong>
                      </div>
                      <div>
                        <span className="text-zinc-500">Duplicates:</span>{' '}
                        <strong
                          className={
                            songPreview.duplicateCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                          }
                        >
                          {songPreview.duplicateCount}
                        </strong>
                      </div>
                    </div>

                    {songPreview.duplicateCount > 0 && (
                      <div className="space-y-2 border-t border-zinc-800 pt-2">
                        <span className="block text-[11px] font-medium text-zinc-300">
                          When a duplicate song is found:
                        </span>
                        <div className="flex flex-wrap gap-3">
                          {(
                            [
                              ['skip', 'Skip Existing'],
                              ['copy', 'Import as Copy'],
                              ['replace', 'Replace Existing']
                            ] as [SongDuplicateResolution, string][]
                          ).map(([val, label]) => (
                            <label key={val} className="flex cursor-pointer items-center gap-1.5">
                              <input
                                type="radio"
                                checked={songImportResolution === val}
                                onChange={() => {
                                  setSongImportResolution(val)
                                  setConfirmSongReplace(false)
                                }}
                                className="accent-sky-500"
                              />
                              {label}
                            </label>
                          ))}
                        </div>
                        {songImportResolution === 'replace' && (
                          <label className="flex cursor-pointer items-center gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                            <input
                              type="checkbox"
                              checked={confirmSongReplace}
                              onChange={(e) => setConfirmSongReplace(e.target.checked)}
                              className="accent-amber-500"
                            />
                            I confirm replacing existing matching songs in my library.
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* MEDIA */}
            {category === 'media' && tab === 'export' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Export Media Library (.selah)
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Reuses SELAH&apos;s existing streaming .selah exporter with SHA-256 checksums.
                  </p>
                </div>
                {mediaSummary && (
                  <div className="grid grid-cols-2 gap-3 rounded-md border border-zinc-800 bg-zinc-950 p-3">
                    <div>
                      <div className="text-[11px] text-zinc-500">Images</div>
                      <div className="text-sm font-semibold">{mediaSummary.imageCount}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500">Videos</div>
                      <div className="text-sm font-semibold">{mediaSummary.videoCount}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500">Collections</div>
                      <div className="text-sm font-semibold">{mediaSummary.collectionCount}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500">Estimated Size</div>
                      <div className="text-sm font-semibold">
                        {formatBytes(mediaSummary.estimatedBytes)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {category === 'media' && tab === 'import' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Import Media Library (.selah)
                    </h3>
                    <p className="mt-1 text-zinc-400">
                      Preserves full compatibility with existing .selah archives.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleInspectMedia()}
                    className="selah-btn"
                  >
                    Select Archive...
                  </button>
                </div>
                {mediaPreview && mediaPreview.ok && (
                  <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-3">
                    <div className="text-[11px] text-zinc-300">
                      {mediaPreview.imageCount ?? 0} images · {mediaPreview.videoCount ?? 0}{' '}
                      videos · {formatBytes(mediaPreview.estimatedBytes ?? 0)}
                    </div>
                    <div className="flex gap-4">
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          checked={mediaImportMode === 'merge'}
                          onChange={() => setMediaImportMode('merge')}
                          className="accent-sky-500"
                        />
                        Merge with existing library
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          checked={mediaImportMode === 'replace'}
                          onChange={() => setMediaImportMode('replace')}
                          className="accent-sky-500"
                        />
                        Replace existing library
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* PRESENTATIONS */}
            {category === 'presentations' && tab === 'export' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Export Presentation (.selahdeck)
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Exports a saved presentation with its slides, themes, and referenced media.
                  </p>
                </div>
                {presentations.length === 0 ? (
                  <div className="rounded-md border border-dashed border-zinc-800 p-4 text-zinc-500">
                    No saved presentations found in your Presentation Library.
                  </div>
                ) : (
                  <select
                    value={effectiveSelectedDeckId}
                    onChange={(e) => setSelectedDeckId(e.target.value)}
                    className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
                  >
                    {presentations.map((deck) => (
                      <option key={deck.id} value={deck.id}>
                        {deck.name} ({deck.slideCount} slides)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {category === 'presentations' && tab === 'import' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Import Presentation (.selahdeck)
                    </h3>
                    <p className="mt-1 text-zinc-400">
                      Restores slides, themes, transitions, and referenced media assets.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleInspectPresentation()}
                    className="selah-btn"
                  >
                    Select Deck...
                  </button>
                </div>
                {deckPreview && deckPreview.ok && (
                  <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-3">
                    <div className="text-[11px] text-zinc-300">
                      {deckPreview.slideCount ?? 0} slides · {deckPreview.imageCount ?? 0} images ·{' '}
                      {deckPreview.videoCount ?? 0} videos
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400">Presentation Name</label>
                      <input
                        type="text"
                        value={deckImportName}
                        onChange={(e) => setDeckImportName(e.target.value)}
                        className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* COMPLETE BACKUP */}
            {category === 'backup' && tab === 'export' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Complete SELAH Backup (.selahbackup)
                  </h3>
                  <p className="mt-1 text-zinc-400">
                    Packages Songs, Media Library, Saved Presentations, and safe preferences into
                    one offline archive. Excludes temporary caches, debug logs, and secrets.
                  </p>
                </div>
                {backupSummary && (
                  <div className="grid grid-cols-2 gap-3 rounded-md border border-zinc-800 bg-zinc-950 p-3">
                    <div>
                      <div className="text-[11px] text-zinc-500">Songs</div>
                      <div className="text-sm font-semibold">{backupSummary.songCount}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500">Media Assets</div>
                      <div className="text-sm font-semibold">
                        {backupSummary.imageCount + backupSummary.videoCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500">Saved Presentations</div>
                      <div className="text-sm font-semibold">{backupSummary.presentationCount}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-zinc-500">Estimated Size</div>
                      <div className="text-sm font-semibold">
                        {formatBytes(backupSummary.totalBytes)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {category === 'backup' && tab === 'import' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100">
                      Restore Complete Backup (.selahbackup)
                    </h3>
                    <p className="mt-1 text-zinc-400">
                      Replace mode automatically creates a verified safety backup before modifying
                      your existing libraries.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleInspectBackup()}
                    className="selah-btn"
                  >
                    Select Backup...
                  </button>
                </div>
                {backupPreview && backupPreview.valid && (
                  <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-3">
                    <div className="text-[11px] text-zinc-300">
                      {backupPreview.songCount} songs · {backupPreview.mediaCount} media ·{' '}
                      {backupPreview.presentationCount} presentations ·{' '}
                      {formatBytes(backupPreview.totalBytes)}
                    </div>
                    <div className="flex gap-4">
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          checked={backupRestoreMode === 'merge'}
                          onChange={() => {
                            setBackupRestoreMode('merge')
                            setConfirmBackupReplace(false)
                          }}
                          className="accent-sky-500"
                        />
                        Merge (preserve existing data)
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          checked={backupRestoreMode === 'replace'}
                          onChange={() => setBackupRestoreMode('replace')}
                          className="accent-sky-500"
                        />
                        Replace existing libraries
                      </label>
                    </div>
                    {backupRestoreMode === 'replace' && (
                      <label className="flex cursor-pointer items-center gap-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                        <input
                          type="checkbox"
                          checked={confirmBackupReplace}
                          onChange={(e) => setConfirmBackupReplace(e.target.checked)}
                          className="accent-amber-500"
                        />
                        I understand Replace overwrites existing library data (a safety backup will
                        be created first).
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-zinc-800 px-5 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="selah-btn"
          >
            {statusMessage?.type === 'success' ? 'Close' : 'Cancel'}
          </button>

          {tab === 'export' && category === 'songs' && (
            <button
              type="button"
              disabled={busy || selectedSongsCount === 0}
              onClick={() => void handleExportSongs()}
              className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {busy ? 'Exporting...' : `Export ${selectedSongsCount} Song(s)`}
            </button>
          )}
          {tab === 'import' && category === 'songs' && (
            <button
              type="button"
              disabled={busy || !songPreview?.valid}
              onClick={() => void handleImportSongs()}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              {busy ? 'Importing...' : 'Import Songs'}
            </button>
          )}
          {tab === 'export' && category === 'media' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportMedia()}
              className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {busy ? 'Exporting...' : 'Export Media Library'}
            </button>
          )}
          {tab === 'import' && category === 'media' && (
            <button
              type="button"
              disabled={busy || !mediaPreview?.ok}
              onClick={() => void handleImportMedia()}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              {busy ? 'Importing...' : 'Import Media Library'}
            </button>
          )}
          {tab === 'export' && category === 'presentations' && (
            <button
              type="button"
              disabled={busy || !effectiveSelectedDeckId}
              onClick={() => void handleExportPresentation()}
              className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {busy ? 'Exporting...' : 'Export Presentation'}
            </button>
          )}
          {tab === 'import' && category === 'presentations' && (
            <button
              type="button"
              disabled={busy || !deckPreview?.ok}
              onClick={() => void handleImportPresentation()}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              {busy ? 'Importing...' : 'Import Presentation'}
            </button>
          )}
          {tab === 'export' && category === 'backup' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportBackup()}
              className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {busy ? 'Creating Backup...' : 'Export Complete Backup'}
            </button>
          )}
          {tab === 'import' && category === 'backup' && (
            <button
              type="button"
              disabled={busy || !backupPreview?.valid}
              onClick={() => void handleRestoreBackup()}
              className="cursor-pointer rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              {busy ? 'Restoring...' : 'Restore Backup'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
