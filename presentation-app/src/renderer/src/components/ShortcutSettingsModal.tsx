import { useEffect, useState } from 'react'
import type {
  DisplayInfo,
  SettingsTabId,
  ShortcutAction,
  ShortcutMap,
  UpdatePreferences,
  UpdateStateSnapshot,
  WorkspacePreferences
} from '@shared/types'
import { formatShortcutCode } from '../hooks/useKeyboardShortcuts'
import { ColorControl } from './ColorControl'
import { SystemDiagnosticsPanel } from './SystemDiagnosticsPanel'
import { ApplicationUpdatesPanel } from './ApplicationUpdatesPanel'
import { OptionalDependenciesPanel } from './OptionalDependenciesPanel'

const ACTION_LABELS: { action: ShortcutAction; label: string }[] = [
  { action: 'nextSlide', label: 'Next Slide' },
  { action: 'previousSlide', label: 'Previous Slide' },
  { action: 'advanceSlide', label: 'Advance Slide' },
  { action: 'goLive', label: 'Send Selected Slide Live' },
  { action: 'toggleBlack', label: 'Toggle Black Screen' },
  { action: 'toggleClear', label: 'Toggle Clear Output' },
  { action: 'toggleFreeze', label: 'Toggle Freeze Output' },
  { action: 'escapeMode', label: 'Exit Output Mode / Stop' }
]

const SETTINGS_TABS: { id: SettingsTabId; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'presentation', label: 'Presentation' },
  { id: 'display', label: 'Display' },
  { id: 'shortcuts', label: 'Keyboard Shortcuts' },
  { id: 'storage', label: 'Storage' },
  { id: 'updates', label: 'Application Updates' },
  { id: 'diagnostics', label: 'System Diagnostics' }
]

interface ShortcutSettingsModalProps {
  isOpen: boolean
  activeTab: SettingsTabId
  onChangeTab: (tab: SettingsTabId) => void
  shortcuts: ShortcutMap
  clearBackgroundColor: string
  displays: DisplayInfo[]
  selectedDisplayId: number | null
  isLive: boolean
  updateState: UpdateStateSnapshot
  updatePreferences: UpdatePreferences
  workspacePreferences: WorkspacePreferences
  onClose: () => void
  onUpdateShortcuts: (next: ShortcutMap) => Promise<void>
  onResetShortcuts: () => Promise<void>
  onUpdateClearColor: (hex: string) => Promise<void>
  onSelectDisplay: (displayId: number) => void
  onResetWorkspaceLayout: () => Promise<void>
  onUpdateWorkspace: (patch: Partial<WorkspacePreferences>) => Promise<void>
  onCheckForUpdates: () => Promise<void>
  onDownloadUpdate: () => Promise<void>
  onInstallUpdate: () => Promise<{ ok: boolean; error?: string }>
  onOpenReleasePage: () => Promise<void>
  onUpdatePreferences: (patch: Partial<UpdatePreferences>) => Promise<void>
}

export function ShortcutSettingsModal({
  isOpen,
  activeTab,
  onChangeTab,
  shortcuts,
  clearBackgroundColor,
  displays,
  selectedDisplayId,
  isLive,
  updateState,
  updatePreferences,
  workspacePreferences,
  onClose,
  onUpdateShortcuts,
  onResetShortcuts,
  onUpdateClearColor,
  onSelectDisplay,
  onResetWorkspaceLayout,
  onUpdateWorkspace,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenReleasePage,
  onUpdatePreferences
}: ShortcutSettingsModalProps): React.JSX.Element | null {
  const [listeningAction, setListeningAction] = useState<ShortcutAction | null>(null)
  const [conflictError, setConflictError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || !listeningAction) return

    const handleKeyDown = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()

      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') {
        return
      }

      const code = e.code
      const duplicate = ACTION_LABELS.find(
        (item) => item.action !== listeningAction && shortcuts[item.action] === code
      )
      if (duplicate) {
        setConflictError(
          `Shortcut "${formatShortcutCode(code)}" is already assigned to "${duplicate.label}".`
        )
        setListeningAction(null)
        return
      }

      setConflictError(null)
      setListeningAction(null)
      void onUpdateShortcuts({
        ...shortcuts,
        [listeningAction]: code
      })
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [isOpen, listeningAction, shortcuts, onUpdateShortcuts])

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SELAH Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex h-[82vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <h2 className="text-sm font-semibold">Settings</h2>
          <button
            type="button"
            onClick={() => {
              setListeningAction(null)
              setConflictError(null)
              onClose()
            }}
            className="cursor-pointer rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            ×
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Left Settings Category Navigation */}
          <nav
            aria-label="Settings categories"
            className="w-48 shrink-0 space-y-1 border-r border-zinc-800 bg-zinc-950/60 p-2.5 text-xs"
          >
            {SETTINGS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setListeningAction(null)
                  onChangeTab(tab.id)
                }}
                className={`block w-full cursor-pointer rounded-md px-3 py-2 text-left font-medium ${
                  activeTab === tab.id
                    ? 'bg-sky-600/20 text-sky-300'
                    : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Main Settings Content */}
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {activeTab === 'general' && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  General &amp; Workspace Layout
                </h3>
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-medium text-zinc-200">Default Presentation Mode</div>
                      <div className="text-[11px] text-zinc-400">
                        Choose Editor Mode for building slides or Live Mode for service operation.
                      </div>
                    </div>
                    <select
                      value={workspacePreferences.presentationMode}
                      onChange={(e) =>
                        void onUpdateWorkspace({
                          presentationMode: e.target.value === 'live' ? 'live' : 'editor'
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
                    >
                      <option value="editor">Editor Mode</option>
                      <option value="live">Live Operator Mode</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between border-t border-zinc-800 pt-3">
                    <div>
                      <div className="font-medium text-zinc-200">Reset Workspace Layout</div>
                      <div className="text-[11px] text-zinc-400">
                        Restores sidebar widths, panel visibility, and zoom to defaults.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onResetWorkspaceLayout()}
                      className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                    >
                      Reset Layout
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'presentation' && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Presentation Output
                </h3>
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4">
                  <ColorControl
                    id="clear-output-bg-color"
                    label="Clear Output Background Color"
                    value={clearBackgroundColor}
                    onChange={(hex) => void onUpdateClearColor(hex)}
                  />
                </div>
              </div>
            )}

            {activeTab === 'display' && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Output Monitor Preferences
                </h3>
                <div className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 text-xs">
                  {displays.length === 0 ? (
                    <p className="text-zinc-400">No displays detected.</p>
                  ) : (
                    displays.map((d) => (
                      <label
                        key={d.id}
                        className="flex cursor-pointer items-center justify-between rounded border border-zinc-800 bg-zinc-900/60 px-3 py-2.5"
                      >
                        <div>
                          <div className="font-medium text-zinc-200">
                            {d.label} {d.isPrimary ? '(Primary)' : ''}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {d.bounds.width}×{d.bounds.height} · Scale {d.scaleFactor}x
                          </div>
                        </div>
                        <input
                          type="radio"
                          name="preferred-display"
                          checked={selectedDisplayId === d.id}
                          onChange={() => onSelectDisplay(d.id)}
                          className="accent-sky-500"
                        />
                      </label>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'shortcuts' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Keyboard Shortcuts
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setConflictError(null)
                      setListeningAction(null)
                      void onResetShortcuts()
                    }}
                    className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                  >
                    Reset to Defaults
                  </button>
                </div>

                {conflictError && (
                  <div className="rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {conflictError}
                  </div>
                )}

                <div className="space-y-1.5">
                  {ACTION_LABELS.map(({ action, label }) => {
                    const isListening = listeningAction === action
                    return (
                      <div
                        key={action}
                        className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs"
                      >
                        <span className="text-zinc-200">{label}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setConflictError(null)
                            setListeningAction(isListening ? null : action)
                          }}
                          className={`min-w-24 cursor-pointer rounded border px-2.5 py-1 text-center font-mono text-[11px] ${
                            isListening
                              ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                              : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                          }`}
                        >
                          {isListening ? 'Press key...' : formatShortcutCode(shortcuts[action])}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {activeTab === 'storage' && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Local Data &amp; Storage
                </h3>
                <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 text-xs text-zinc-300">
                  <p>
                    All songs, presentations, media assets, themes, settings, and diagnostic reports
                    are stored locally inside your application{' '}
                    <code className="text-sky-300">userData</code> directory with automatic{' '}
                    <code className="text-sky-300">.bak.json</code> backups.
                  </p>
                  <p className="text-zinc-400">
                    To verify storage integrity or test backup protection without altering your
                    data, open the <strong>System Diagnostics</strong> tab.
                  </p>
                </div>

                <OptionalDependenciesPanel />
              </div>
            )}

            {activeTab === 'updates' && (
              <ApplicationUpdatesPanel
                updateState={updateState}
                preferences={updatePreferences}
                isLive={isLive}
                onCheckForUpdates={onCheckForUpdates}
                onDownloadUpdate={onDownloadUpdate}
                onInstallUpdate={onInstallUpdate}
                onOpenReleasePage={onOpenReleasePage}
                onUpdatePreferences={onUpdatePreferences}
              />
            )}

            {activeTab === 'diagnostics' && (
              <SystemDiagnosticsPanel
                displays={displays}
                selectedDisplayId={selectedDisplayId}
                isLive={isLive}
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-zinc-800 px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              setListeningAction(null)
              onClose()
            }}
            className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
