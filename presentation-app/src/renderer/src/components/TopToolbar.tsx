import { useEffect, useRef, useState } from 'react'
import type {
  DisplayInfo,
  OutputMode,
  PresentationSaveStatus,
  SettingsTabId,
  ShortcutMap,
  SlideType
} from '@shared/types'
import { formatShortcutCode } from '../hooks/useKeyboardShortcuts'
import selahLogo from '../assets/selah-logo.png'

export type AppView = 'presentation' | 'library' | 'songs' | 'bible' | 'media' | 'displays'

interface TopToolbarProps {
  activeView: AppView
  onChangeView: (view: AppView) => void
  presentationMode: 'editor' | 'live'
  onChangePresentationMode: (mode: 'editor' | 'live') => void
  activePresentationName: string | null
  saveStatus: PresentationSaveStatus
  onSavePresentation: () => void
  onSaveAsPresentation: () => void
  onRetrySavePresentation: () => void
  displays: DisplayInfo[]
  selectedDisplayId: number | null
  hasSelectedSlide: boolean
  isLive: boolean
  outputMode: OutputMode
  shortcuts: ShortcutMap
  canGoPrevious: boolean
  canGoNext: boolean
  canGoLive: boolean
  onNewSlide: (type: SlideType) => void
  onOpenImportPresentation: () => void
  onSelectDisplay: (displayId: number) => void
  onPrevious: () => void
  onNext: () => void
  onGoLive: () => void
  onToggleOutputMode: (mode: OutputMode) => void
  onOpenStageDisplay: () => void
  onOpenSettingsTab: (tab: SettingsTabId) => void
  onOpenHelp: () => void
  onOpenThemeEditor: () => void
  onPresent: () => void
  onStop: () => void
}

export function TopToolbar({
  activeView,
  onChangeView,
  presentationMode,
  onChangePresentationMode,
  activePresentationName,
  saveStatus,
  onSavePresentation,
  onSaveAsPresentation,
  onRetrySavePresentation,
  displays,
  selectedDisplayId,
  hasSelectedSlide,
  isLive,
  outputMode,
  shortcuts,
  canGoPrevious,
  canGoNext,
  canGoLive,
  onNewSlide,
  onOpenImportPresentation,
  onSelectDisplay,
  onPrevious,
  onNext,
  onGoLive,
  onToggleOutputMode,
  onOpenStageDisplay,
  onOpenSettingsTab,
  onOpenHelp,
  onOpenThemeEditor,
  onPresent,
  onStop
}: TopToolbarProps): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)
  const [utilityMenuOpen, setUtilityMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const utilityRef = useRef<HTMLDivElement | null>(null)
  const canPresent = hasSelectedSlide && selectedDisplayId !== null

  useEffect(() => {
    if (!menuOpen && !utilityMenuOpen) return

    const handleMouseDown = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
      if (utilityRef.current && !utilityRef.current.contains(e.target as Node)) {
        setUtilityMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setUtilityMenuOpen(false)
      }
    }

    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, utilityMenuOpen])

  const handleCreate = (type: SlideType): void => {
    setMenuOpen(false)
    onNewSlide(type)
  }

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-3">
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-2">
          <img src={selahLogo} alt="SELAH" className="h-7 w-7 rounded object-cover" />
          <span className="hidden text-sm font-semibold tracking-widest text-zinc-100 xl:inline">
            SELAH
          </span>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex items-center gap-0.5 rounded-md border border-zinc-800 bg-zinc-950 p-0.5"
        >
          {(
            [
              { id: 'presentation', label: 'Presentation' },
              { id: 'songs', label: 'Songs' },
              { id: 'bible', label: 'Bible' },
              { id: 'media', label: 'Media' },
              { id: 'library', label: 'Library' },
              { id: 'displays', label: 'Displays' }
            ] as { id: AppView; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium ${
                activeView === item.id
                  ? 'bg-sky-600/90 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {activeView === 'presentation' && (
          <div className="flex items-center gap-1.5">
            <div
              role="group"
              aria-label="Workspace mode"
              className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => onChangePresentationMode('editor')}
                className={`cursor-pointer rounded px-2 py-1 font-medium ${
                  presentationMode === 'editor'
                    ? 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Editor
              </button>
              <button
                type="button"
                onClick={() => onChangePresentationMode('live')}
                className={`cursor-pointer rounded px-2 py-1 font-medium ${
                  presentationMode === 'live'
                    ? 'bg-emerald-600/90 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Live Mode
              </button>
            </div>
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="shrink-0 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-zinc-100 hover:bg-zinc-700"
              >
                + Slide ▾
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute top-full left-0 z-50 mt-1.5 w-48 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleCreate('blank')}
                    className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    Blank Slide
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleCreate('text')}
                    className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    Text Slide
                  </button>
                  <div className="my-1 border-t border-zinc-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onSaveAsPresentation()
                    }}
                    className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    Save Presentation As...
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenImportPresentation()
                    }}
                    className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-sky-300 hover:bg-zinc-800"
                  >
                    Import Presentation (.pptx)
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onSavePresentation}
              title={
                activePresentationName
                  ? `Save "${activePresentationName}"`
                  : 'Save Presentation to Library'
              }
              className="shrink-0 cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-zinc-100 hover:bg-zinc-700"
            >
              Save
            </button>
            {activePresentationName && (
              <span
                className={`hidden items-center gap-1.5 rounded px-2 py-1 text-[11px] 2xl:inline-flex ${
                  saveStatus === 'failed'
                    ? 'bg-rose-950/60 text-rose-300'
                    : saveStatus === 'unsaved'
                      ? 'bg-amber-950/50 text-amber-300'
                      : 'bg-zinc-800/80 text-zinc-300'
                }`}
              >
                <span className="max-w-[130px] truncate font-medium">{activePresentationName}</span>
                <span className="text-zinc-500">·</span>
                <span>
                  {saveStatus === 'saving'
                    ? 'Saving...'
                    : saveStatus === 'unsaved'
                      ? 'Unsaved'
                      : saveStatus === 'failed'
                        ? 'Failed'
                        : 'Saved'}
                </span>
                {saveStatus === 'failed' && (
                  <button
                    type="button"
                    onClick={onRetrySavePresentation}
                    className="cursor-pointer underline hover:text-white"
                  >
                    Retry
                  </button>
                )}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <select
          id="output-monitor-select"
          aria-label="Output Monitor"
          value={selectedDisplayId ?? ''}
          onChange={(e) => {
            const id = Number(e.target.value)
            if (!Number.isNaN(id)) {
              onSelectDisplay(id)
            }
          }}
          disabled={displays.length === 0}
          className="max-w-44 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none disabled:opacity-50"
        >
          {displays.length === 0 ? (
            <option value="">No displays</option>
          ) : (
            displays.map((display) => (
              <option key={display.id} value={display.id}>
                {display.label} ({display.bounds.width}x{display.bounds.height})
                {display.isPrimary ? ' [Primary]' : ''}
              </option>
            ))
          )}
        </select>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevious}
            disabled={!canGoPrevious}
            title={`Previous (${formatShortcutCode(shortcuts.previousSlide)})`}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!canGoNext}
            title={`Next (${formatShortcutCode(shortcuts.nextSlide)})`}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </div>

        <button
          type="button"
          onClick={onGoLive}
          disabled={!canGoLive}
          title={`Go Live (${formatShortcutCode(shortcuts.goLive)})`}
          className="shrink-0 cursor-pointer rounded-md border border-sky-500/40 bg-sky-600/90 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          Go Live
        </button>

        {/* Emergency Output Controls */}
        <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
          <button
            type="button"
            disabled={!isLive}
            onClick={() => onToggleOutputMode('black')}
            title={`Black Screen (${formatShortcutCode(shortcuts.toggleBlack)})`}
            className={`cursor-pointer rounded px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              isLive && outputMode === 'black'
                ? 'bg-zinc-100 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Black
          </button>
          <button
            type="button"
            disabled={!isLive}
            onClick={() => onToggleOutputMode('clear')}
            title={`Clear Output (${formatShortcutCode(shortcuts.toggleClear)})`}
            className={`cursor-pointer rounded px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              isLive && outputMode === 'clear'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Clear
          </button>
          <button
            type="button"
            disabled={!isLive}
            onClick={() => onToggleOutputMode('frozen')}
            title={`Freeze Output (${formatShortcutCode(shortcuts.toggleFreeze)})`}
            className={`cursor-pointer rounded px-2 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              isLive && outputMode === 'frozen'
                ? 'bg-sky-500 text-white'
                : 'text-zinc-300 hover:bg-zinc-800'
            }`}
          >
            Freeze
          </button>
        </div>

        <button
          type="button"
          onClick={onPresent}
          disabled={!canPresent}
          className="cursor-pointer rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          Present
        </button>

        <button
          type="button"
          onClick={onStop}
          disabled={!isLive}
          title={`Stop Presentation (${formatShortcutCode(shortcuts.escapeMode)})`}
          className="cursor-pointer rounded-md border border-rose-500/40 bg-rose-600/90 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          Stop
        </button>

        <div ref={utilityRef} className="relative">
          <button
            type="button"
            onClick={() => setUtilityMenuOpen((prev) => !prev)}
            aria-expanded={utilityMenuOpen}
            aria-haspopup="menu"
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Utilities ▾
          </button>

          {utilityMenuOpen && (
            <div
              role="menu"
              className="absolute top-full right-0 z-50 mt-1.5 w-52 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-2xl"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenThemeEditor()
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-sky-300 hover:bg-zinc-800"
              >
                Themes &amp; Presets
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenStageDisplay()
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Stage Display Window
              </button>
              <div className="my-1 border-t border-zinc-800" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenSettingsTab('general')
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Settings
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenSettingsTab('shortcuts')
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Keyboard Shortcuts
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenSettingsTab('diagnostics')
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
              >
                System Diagnostics
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenSettingsTab('updates')
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Application Updates
              </button>
              <div className="my-1 border-t border-zinc-800" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUtilityMenuOpen(false)
                  onOpenHelp()
                }}
                className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Help &amp; Quick Guide
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
