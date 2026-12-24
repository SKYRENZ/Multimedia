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

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'presentation', label: 'Presentation' },
  { id: 'songs', label: 'Songs' },
  { id: 'bible', label: 'Bible' },
  { id: 'media', label: 'Media' },
  { id: 'library', label: 'Library' },
  { id: 'displays', label: 'Displays' }
]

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
  onOpenImportExport?: () => void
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
  onOpenImportExport,
  onPresent,
  onStop
}: TopToolbarProps): React.JSX.Element {
  const headerRef = useRef<HTMLElement | null>(null)
  const [headerWidth, setHeaderWidth] = useState<number>(
    typeof window !== 'undefined' ? window.innerWidth : 1280
  )

  const [menuOpen, setMenuOpen] = useState(false)
  const [navOverflowOpen, setNavOverflowOpen] = useState(false)
  const [outputMenuOpen, setOutputMenuOpen] = useState(false)
  const [utilityMenuOpen, setUtilityMenuOpen] = useState(false)

  const menuRef = useRef<HTMLDivElement | null>(null)
  const navOverflowRef = useRef<HTMLDivElement | null>(null)
  const outputMenuRef = useRef<HTMLDivElement | null>(null)
  const utilityRef = useRef<HTMLDivElement | null>(null)

  const canPresent = hasSelectedSlide && selectedDisplayId !== null

  // Measure actual header width with ResizeObserver for adaptive layout tiers
  useEffect(() => {
    const el = headerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setHeaderWidth(Math.round(entry.contentRect.width))
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!menuOpen && !navOverflowOpen && !outputMenuOpen && !utilityMenuOpen) return

    const handleMouseDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false)
      if (navOverflowRef.current && !navOverflowRef.current.contains(target)) {
        setNavOverflowOpen(false)
      }
      if (outputMenuRef.current && !outputMenuRef.current.contains(target)) {
        setOutputMenuOpen(false)
      }
      if (utilityRef.current && !utilityRef.current.contains(target)) setUtilityMenuOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setNavOverflowOpen(false)
        setOutputMenuOpen(false)
        setUtilityMenuOpen(false)
      }
    }

    window.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, navOverflowOpen, outputMenuOpen, utilityMenuOpen])

  const handleCreate = (type: SlideType): void => {
    setMenuOpen(false)
    onNewSlide(type)
  }

  // Adaptive breakpoints derived from actual header container width
  const navMode: 'full' | 'overflow' | 'compact' =
    headerWidth >= 1340 ? 'full' : headerWidth >= 1060 ? 'overflow' : 'compact'
  const showFullNavText = headerWidth >= 1180
  const showInlineOutputModes = headerWidth >= 1120
  const showBrandText = headerWidth >= 1380
  const showSaveBadge = headerWidth >= 1520
  const useCompactButtons = headerWidth < 1160

  const visibleNavItems = navMode === 'full' ? NAV_ITEMS : NAV_ITEMS.slice(0, 4)
  const overflowNavItems = navMode === 'overflow' ? NAV_ITEMS.slice(4) : NAV_ITEMS
  const activeOverflowItem = overflowNavItems.find((item) => item.id === activeView) ?? null
  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeView)?.label ?? 'Navigation'

  const activeEmergencyLabel =
    isLive && outputMode === 'black'
      ? 'Black'
      : isLive && outputMode === 'clear'
        ? 'Clear'
        : isLive && outputMode === 'frozen'
          ? 'Freeze'
          : null

  return (
    <header
      ref={headerRef}
      className="flex h-14 shrink-0 items-center justify-between gap-2 overflow-visible border-b border-zinc-800 bg-zinc-900 px-3"
    >
      {/* LEFT: Brand, Responsive Navigation, Workspace Mode & Slide Actions */}
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex shrink-0 items-center gap-2">
          <img src={selahLogo} alt="SELAH" className="h-7 w-7 rounded object-cover" />
          {showBrandText && (
            <span className="text-sm font-semibold tracking-widest text-zinc-100">SELAH</span>
          )}
        </div>

        {/* Adaptive Main Navigation */}
        {navMode === 'compact' ? (
          <div ref={navOverflowRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNavOverflowOpen((prev) => !prev)}
              aria-expanded={navOverflowOpen}
              aria-haspopup="menu"
              aria-label="Main navigation menu"
              className="selah-btn border-sky-500/40 bg-sky-600/20 text-sky-200 hover:bg-sky-600/30"
            >
              <span>{activeNavLabel}</span>
              <span aria-hidden="true" className="text-[10px] opacity-80">
                ▾
              </span>
            </button>
            {navOverflowOpen && (
              <div
                role="menu"
                className="absolute top-full left-0 z-50 mt-1.5 w-44 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-2xl"
              >
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setNavOverflowOpen(false)
                      onChangeView(item.id)
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-xs ${
                      activeView === item.id
                        ? 'bg-sky-600/25 font-semibold text-sky-200'
                        : 'text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <span>{item.label}</span>
                    {activeView === item.id && <span aria-hidden="true">•</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <nav
            aria-label="Main navigation"
            className="flex shrink-0 items-center gap-0.5 rounded-md border border-zinc-800 bg-zinc-950 p-0.5"
          >
            {visibleNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`cursor-pointer rounded px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeView === item.id
                    ? 'bg-sky-600/90 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {item.label}
              </button>
            ))}

            {navMode === 'overflow' && (
              <div ref={navOverflowRef} className="relative">
                <button
                  type="button"
                  onClick={() => setNavOverflowOpen((prev) => !prev)}
                  aria-expanded={navOverflowOpen}
                  aria-haspopup="menu"
                  title="More workspace views"
                  className={`cursor-pointer rounded px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    activeOverflowItem
                      ? 'bg-sky-600/90 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {activeOverflowItem ? `${activeOverflowItem.label} ▾` : 'More ▾'}
                </button>
                {navOverflowOpen && (
                  <div
                    role="menu"
                    className="absolute top-full left-0 z-50 mt-1.5 w-40 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-2xl"
                  >
                    {overflowNavItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setNavOverflowOpen(false)
                          onChangeView(item.id)
                        }}
                        className={`flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs ${
                          activeView === item.id
                            ? 'bg-sky-600/25 font-semibold text-sky-200'
                            : 'text-zinc-200 hover:bg-zinc-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>
        )}

        {activeView === 'presentation' && (
          <div className="flex shrink-0 items-center gap-1.5">
            <div
              role="group"
              aria-label="Workspace mode"
              className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => onChangePresentationMode('editor')}
                title="Editor Mode"
                className={`cursor-pointer rounded px-2 py-1 font-medium whitespace-nowrap ${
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
                title="Live Operator Mode"
                className={`cursor-pointer rounded px-2 py-1 font-medium whitespace-nowrap ${
                  presentationMode === 'live'
                    ? 'bg-emerald-600/90 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {showFullNavText ? 'Live Mode' : 'Live'}
              </button>
            </div>

            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                title="Add slide or import presentation"
                aria-label="Add slide or import presentation"
                className="selah-btn"
              >
                <span>{useCompactButtons ? '+ Slide' : '+ Slide ▾'}</span>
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
              aria-label="Save presentation"
              className="selah-btn"
            >
              Save
            </button>

            {showSaveBadge && activePresentationName && (
              <span
                className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] ${
                  saveStatus === 'failed'
                    ? 'bg-rose-950/60 text-rose-300'
                    : saveStatus === 'unsaved'
                      ? 'bg-amber-950/50 text-amber-300'
                      : 'bg-zinc-800/80 text-zinc-300'
                }`}
              >
                <span className="max-w-[120px] truncate font-medium">{activePresentationName}</span>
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

      {/* RIGHT: Display Selector, Live Transport Controls & Utilities */}
      <div className="flex shrink-0 items-center gap-1.5">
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
          className={`rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none disabled:opacity-50 ${
            useCompactButtons ? 'max-w-28' : 'max-w-44'
          }`}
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
            aria-label="Previous slide"
            className="selah-btn"
          >
            {useCompactButtons ? '‹' : 'Prev'}
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!canGoNext}
            title={`Next (${formatShortcutCode(shortcuts.nextSlide)})`}
            aria-label="Next slide"
            className="selah-btn"
          >
            {useCompactButtons ? '›' : 'Next'}
          </button>
        </div>

        <button
          type="button"
          onClick={onGoLive}
          disabled={!canGoLive}
          title={`Go Live (${formatShortcutCode(shortcuts.goLive)})`}
          className="selah-btn border-sky-500/40 bg-sky-600/90 font-semibold text-white hover:bg-sky-500 disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:opacity-100"
        >
          Go Live
        </button>

        {/* Adaptive Emergency Output Controls */}
        {showInlineOutputModes ? (
          <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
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
        ) : (
          <div ref={outputMenuRef} className="relative shrink-0">
            <button
              type="button"
              disabled={!isLive}
              onClick={() => setOutputMenuOpen((prev) => !prev)}
              aria-expanded={outputMenuOpen}
              aria-haspopup="menu"
              title="Output mode controls (Black / Clear / Freeze)"
              className={`selah-btn ${
                activeEmergencyLabel
                  ? activeEmergencyLabel === 'Black'
                    ? 'border-zinc-200 bg-zinc-100 text-zinc-950 hover:bg-white'
                    : activeEmergencyLabel === 'Clear'
                      ? 'border-amber-400 bg-amber-500 text-zinc-950 hover:bg-amber-400'
                      : 'border-sky-400 bg-sky-500 text-white hover:bg-sky-400'
                  : ''
              }`}
            >
              <span>{activeEmergencyLabel ?? 'Output'}</span>
              <span aria-hidden="true" className="text-[10px]">
                ▾
              </span>
            </button>

            {outputMenuOpen && isLive && (
              <div
                role="menu"
                className="absolute top-full right-0 z-50 mt-1.5 w-40 rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOutputMenuOpen(false)
                    onToggleOutputMode('black')
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-xs ${
                    outputMode === 'black'
                      ? 'bg-zinc-100 font-semibold text-zinc-950'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span>Black Screen</span>
                  <span className="text-[10px] opacity-60">
                    {formatShortcutCode(shortcuts.toggleBlack)}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOutputMenuOpen(false)
                    onToggleOutputMode('clear')
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-xs ${
                    outputMode === 'clear'
                      ? 'bg-amber-500 font-semibold text-zinc-950'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span>Clear Output</span>
                  <span className="text-[10px] opacity-60">
                    {formatShortcutCode(shortcuts.toggleClear)}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOutputMenuOpen(false)
                    onToggleOutputMode('frozen')
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-xs ${
                    outputMode === 'frozen'
                      ? 'bg-sky-500 font-semibold text-white'
                      : 'text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  <span>Freeze Output</span>
                  <span className="text-[10px] opacity-60">
                    {formatShortcutCode(shortcuts.toggleFreeze)}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onPresent}
          disabled={!canPresent}
          className="selah-btn border-emerald-500/40 bg-emerald-600 font-semibold text-white hover:bg-emerald-500 disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:opacity-100"
        >
          Present
        </button>

        <button
          type="button"
          onClick={onStop}
          disabled={!isLive}
          title={`Stop Presentation (${formatShortcutCode(shortcuts.escapeMode)})`}
          className="selah-btn border-rose-500/40 bg-rose-600/90 font-semibold text-white hover:bg-rose-500 disabled:border-zinc-800 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:opacity-100"
        >
          Stop
        </button>

        <div ref={utilityRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setUtilityMenuOpen((prev) => !prev)}
            aria-expanded={utilityMenuOpen}
            aria-haspopup="menu"
            aria-label="Utilities menu"
            title="Utilities, Settings & Help"
            className="selah-btn"
          >
            {useCompactButtons ? '⋯' : 'Utilities ▾'}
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
              {onOpenImportExport && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUtilityMenuOpen(false)
                    onOpenImportExport()
                  }}
                  className="flex w-full cursor-pointer items-center px-3 py-1.5 text-left text-xs text-emerald-300 hover:bg-zinc-800"
                >
                  Import &amp; Export
                </button>
              )}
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
