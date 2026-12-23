import { useEffect } from 'react'
import type { ModuleWindowId } from '@shared/types'
import { useSongStore } from '../store/songStore'
import { useThemeStore } from '../store/themeStore'
import { SongLibraryView } from './SongLibraryView'
import { BibleView } from './BibleView'

interface PopoutModuleWindowProps {
  moduleId: ModuleWindowId
}

/**
 * Lightweight operator window host for detached Songs or Bible modules.
 *
 * Reuses the exact existing SongLibraryView / BibleView components and routes
 * presentation actions back to MainWindow via authorized typed IPC channels.
 * Never creates a second presentation controller or output window.
 */
export function PopoutModuleWindow({ moduleId }: PopoutModuleWindowProps): React.JSX.Element {
  const loadThemes = useThemeStore((s) => s.loadThemes)
  const loadSongs = useSongStore((s) => s.loadSongs)

  useEffect(() => {
    void loadThemes()
    if (moduleId === 'songs') {
      void loadSongs()
    }
  }, [moduleId, loadThemes, loadSongs])

  const title = moduleId === 'songs' ? 'Songs' : 'Bible'

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <header className="flex h-10 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold tracking-wider text-sky-400">SELAH</span>
          <span className="text-zinc-700">|</span>
          <span className="text-xs font-semibold text-zinc-200">{title} Window</span>
          <span className="hidden rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400 sm:inline">
            Operator Window
          </span>
        </div>

        <button
          type="button"
          onClick={() => void window.api.closeModuleWindow(moduleId)}
          title={`Close this window and return ${title} to the main SELAH window`}
          className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700"
        >
          Open in Main Window
        </button>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {moduleId === 'songs' ? (
          <SongLibraryView
            hasGeneratedSlidesForSong={() => false}
            onAddToPresentation={(song, splitOptions) => {
              void window.api.sendModuleWindowAction({
                type: 'song:add-to-presentation',
                song,
                splitOptions
              })
            }}
            onRefreshSongSlides={(song) => {
              void window.api.sendModuleWindowAction({
                type: 'song:refresh-slides',
                song
              })
              return 1
            }}
            onRegenerateSongSlides={(song, splitOptions, sectionId) => {
              void window.api.sendModuleWindowAction({
                type: 'song:regenerate-slides',
                song,
                splitOptions,
                sectionId
              })
              return 1
            }}
            isPopout
          />
        ) : (
          <BibleView
            onAddToPresentation={(slides) => {
              void window.api.sendModuleWindowAction({
                type: 'bible:add-to-presentation',
                slides
              })
            }}
            onQuickGoLive={(slide) => {
              void window.api.sendModuleWindowAction({
                type: 'bible:quick-go-live',
                slide
              })
            }}
            isPopout
          />
        )}
      </div>
    </div>
  )
}
