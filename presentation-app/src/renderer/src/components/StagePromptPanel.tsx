import { useEffect, useState } from 'react'
import type { StagePrompt } from '@shared/types'

const QUICK_PRESETS = [
  { label: '5 Min', message: '5 minutes left' },
  { label: '2 Min', message: '2 minutes left' },
  { label: 'Wrap Up', message: 'Wrap up' },
  { label: 'Next', message: 'Next song' },
  { label: 'Please Proceed', message: 'Please proceed' }
] as const

const AUTO_DISMISS_OPTIONS = [
  { value: 0, label: 'Manual dismiss' },
  { value: 15, label: '15 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
  { value: 120, label: '2 minutes' },
  { value: 300, label: '5 minutes' }
] as const

/**
 * Operator controls for sending private messages to Stage Display only.
 * Never affects audience/projector output or Preview/Live slide state.
 */
export function StagePromptPanel(): React.JSX.Element {
  const [message, setMessage] = useState('')
  const [autoDismissSeconds, setAutoDismissSeconds] = useState<number>(0)
  const [activePrompt, setActivePrompt] = useState<StagePrompt | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [remainingSec, setRemainingSec] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    void window.api.getStageDisplayState().then((st) => {
      if (active) setActivePrompt(st.prompt ?? null)
    })
    const unsubscribe = window.api.onStageDisplayStateChanged((next) => {
      if (active) setActivePrompt(next.prompt ?? null)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!activePrompt?.expiresAt) {
      return
    }
    const updateRemaining = (): void => {
      const diff = Math.max(0, Math.ceil((activePrompt.expiresAt! - Date.now()) / 1000))
      setRemainingSec(diff)
    }
    const id = window.setInterval(updateRemaining, 500)
    const initId = window.setTimeout(updateRemaining, 0)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(initId)
    }
  }, [activePrompt?.expiresAt])

  const trimmed = message.trim()
  const isDuplicateActive =
    Boolean(trimmed) &&
    activePrompt?.message === trimmed &&
    autoDismissSeconds === 0 &&
    activePrompt?.expiresAt === null

  const sendPrompt = async (text: string): Promise<void> => {
    const clean = text.trim()
    if (!clean) return
    if (
      activePrompt?.message === clean &&
      autoDismissSeconds === 0 &&
      activePrompt?.expiresAt === null
    ) {
      setStatusNotice('Prompt is already displayed on Stage Display.')
      window.setTimeout(() => setStatusNotice(null), 2000)
      return
    }
    const next = await window.api.setStagePrompt({
      message: clean,
      autoDismissSeconds: autoDismissSeconds > 0 ? autoDismissSeconds : null
    })
    setActivePrompt(next.prompt ?? null)
    setStatusNotice('Sent to Stage Display')
    window.setTimeout(() => setStatusNotice(null), 2000)
  }

  const handleClear = async (): Promise<void> => {
    const next = await window.api.clearStagePrompt()
    setActivePrompt(next.prompt ?? null)
    setRemainingSec(null)
    setStatusNotice('Prompt cleared')
    window.setTimeout(() => setStatusNotice(null), 1500)
  }

  const handleOpenStageDisplay = (): void => {
    void window.api.openStageDisplay()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          Stage Display Only
        </span>
        <button
          type="button"
          onClick={handleOpenStageDisplay}
          className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-700"
        >
          Open Stage
        </button>
      </div>

      {/* Active Prompt Indicator */}
      <div className="rounded-md border border-zinc-800 bg-zinc-950/80 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
          <span className={activePrompt ? 'text-amber-400' : 'text-zinc-500'}>
            {activePrompt ? 'Active Prompt' : 'No Active Prompt'}
          </span>
          {activePrompt?.expiresAt && remainingSec !== null && (
            <span className="font-mono text-zinc-400 tabular-nums">Auto-clear {remainingSec}s</span>
          )}
        </div>
        {activePrompt ? (
          <div className="mt-1.5 space-y-2">
            <p className="break-words text-xs font-medium text-amber-100">{activePrompt.message}</p>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setMessage(activePrompt.message)}
                className="flex-1 cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => void handleClear()}
                className="flex-1 cursor-pointer rounded border border-rose-500/40 bg-rose-950/50 px-2 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-900/60"
              >
                Clear / Dismiss
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-[11px] text-zinc-500">
            Messages sent here appear only on the Stage Display screen.
          </p>
        )}
      </div>

      {/* Message Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void sendPrompt(message)
        }}
        className="space-y-2"
      >
        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-400">Custom Prompt Message</span>
          <textarea
            rows={3}
            maxLength={500}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                void sendPrompt(message)
              }
            }}
            placeholder="Type a message for the stage (e.g. Wrap up in 2 mins)..."
            className="w-full resize-none rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-amber-500"
          />
        </label>

        <div className="flex items-center gap-2">
          <select
            aria-label="Auto-dismiss duration"
            value={autoDismissSeconds}
            onChange={(e) => setAutoDismissSeconds(Number(e.target.value) || 0)}
            className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200"
          >
            {AUTO_DISMISS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={!trimmed || isDuplicateActive}
            title={
              isDuplicateActive
                ? 'This message is already active on Stage Display'
                : 'Send Prompt to Stage Display (Ctrl/Cmd+Enter)'
            }
            className="shrink-0 cursor-pointer rounded bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            Send
          </button>
        </div>
      </form>

      {/* Quick Presets */}
      <div className="space-y-1.5">
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Quick Presets
        </span>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PRESETS.map((preset) => {
            const isActivePreset = activePrompt?.message === preset.message
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setMessage(preset.message)
                  void sendPrompt(preset.message)
                }}
                className={`cursor-pointer rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                  isActivePreset
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-800/80 text-zinc-200 hover:border-amber-500/50 hover:bg-zinc-800'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </div>

      {statusNotice && (
        <div className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] text-emerald-200">
          {statusNotice}
        </div>
      )}
    </div>
  )
}
