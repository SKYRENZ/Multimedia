import { useEffect, useState } from 'react'
import type {
  DisplayInfo,
  ShortcutAction,
  ShortcutMap,
  UpdatePreferences,
  UpdateStateSnapshot
} from '@shared/types'
import { formatShortcutCode } from '../hooks/useKeyboardShortcuts'
import { ColorControl } from './ColorControl'
import { SystemDiagnosticsPanel } from './SystemDiagnosticsPanel'
import { ApplicationUpdatesPanel } from './ApplicationUpdatesPanel'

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

interface ShortcutSettingsModalProps {
  isOpen: boolean
  initialTab?: 'shortcuts' | 'updates' | 'diagnostics'
  shortcuts: ShortcutMap
  clearBackgroundColor: string
  displays: DisplayInfo[]
  selectedDisplayId: number | null
  isLive: boolean
  updateState: UpdateStateSnapshot
  updatePreferences: UpdatePreferences
  onClose: () => void
  onUpdateShortcuts: (next: ShortcutMap) => Promise<void>
  onResetShortcuts: () => Promise<void>
  onUpdateClearColor: (hex: string) => Promise<void>
  onCheckForUpdates: () => Promise<void>
  onDownloadUpdate: () => Promise<void>
  onInstallUpdate: () => Promise<{ ok: boolean; error?: string }>
  onOpenReleasePage: () => Promise<void>
  onUpdatePreferences: (patch: Partial<UpdatePreferences>) => Promise<void>
}

export function ShortcutSettingsModal({
  isOpen,
  initialTab,
  shortcuts,
  clearBackgroundColor,
  displays,
  selectedDisplayId,
  isLive,
  updateState,
  updatePreferences,
  onClose,
  onUpdateShortcuts,
  onResetShortcuts,
  onUpdateClearColor,
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenReleasePage,
  onUpdatePreferences
}: ShortcutSettingsModalProps): React.JSX.Element | null {
  const [activeTab, setActiveTab] = useState<'shortcuts' | 'updates' | 'diagnostics'>(
    initialTab ?? 'shortcuts'
  )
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
      aria-label="Presentation Shortcuts & Output Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div
        className={`w-full rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl ${
          activeTab === 'shortcuts' ? 'max-w-lg' : 'max-w-4xl'
        }`}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold">Settings</h2>
            <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('shortcuts')}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  activeTab === 'shortcuts'
                    ? 'bg-zinc-800 font-medium text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Shortcuts &amp; Output
              </button>
              <button
                type="button"
                onClick={() => {
                  setListeningAction(null)
                  setActiveTab('updates')
                }}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  activeTab === 'updates'
                    ? 'bg-zinc-800 font-medium text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Application Updates
              </button>
              <button
                type="button"
                onClick={() => {
                  setListeningAction(null)
                  setActiveTab('diagnostics')
                }}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  activeTab === 'diagnostics'
                    ? 'bg-zinc-800 font-medium text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                System Diagnostics
              </button>
            </div>
          </div>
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

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-4">
          {activeTab === 'diagnostics' ? (
            <SystemDiagnosticsPanel
              displays={displays}
              selectedDisplayId={selectedDisplayId}
              isLive={isLive}
            />
          ) : activeTab === 'updates' ? (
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
          ) : (
            <>
              {conflictError && (
                <div className="rounded border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {conflictError}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="grid grid-cols-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <span>Action</span>
                  <span className="text-right">Assigned Shortcut</span>
                </div>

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
                        className={`cursor-pointer rounded border px-2.5 py-1 font-mono text-[11px] ${
                          isListening
                            ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                            : 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                        }`}
                      >
                        {isListening ? 'Press a key...' : formatShortcutCode(shortcuts[action])}
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="border-t border-zinc-800 pt-3">
                <ColorControl
                  id="clear-output-bg-color"
                  label="Clear Output Background Color"
                  value={clearBackgroundColor}
                  onChange={(hex) => void onUpdateClearColor(hex)}
                />
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 px-4 py-3">
          <button
            type="button"
            onClick={() => {
              setConflictError(null)
              setListeningAction(null)
              void onResetShortcuts()
            }}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Reset to Defaults
          </button>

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
