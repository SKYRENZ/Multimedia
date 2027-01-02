import type { CountdownTimerConfig } from '@shared/types'

export const DEFAULT_COUNTDOWN_DURATION_SECONDS = 300 // 5 minutes

export const DEFAULT_COUNTDOWN_TIMER: CountdownTimerConfig = {
  enabled: true,
  durationSeconds: DEFAULT_COUNTDOWN_DURATION_SECONDS,
  showHours: false,
  autoStartOnLive: false
}

export function splitDurationSeconds(totalSeconds: number): {
  hours: number
  minutes: number
  seconds: number
} {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  return { hours, minutes, seconds }
}

export function combineDurationSeconds(hours: number, minutes: number, seconds: number): number {
  const h = Math.max(0, Math.min(99, Math.floor(Number.isFinite(hours) ? hours : 0)))
  const m = Math.max(0, Math.min(59, Math.floor(Number.isFinite(minutes) ? minutes : 0)))
  const s = Math.max(0, Math.min(59, Math.floor(Number.isFinite(seconds) ? seconds : 0)))
  return h * 3600 + m * 60 + s
}

/**
 * Formats remaining milliseconds as MM:SS or HH:MM:SS (never negative).
 * Uses Math.ceil so 59,200ms displays as 01:00 rather than jumping early to 00:59.
 */
export function formatCountdownMs(remainingMs: number, showHours = false): string {
  const clampedMs = Math.max(0, Number.isFinite(remainingMs) ? remainingMs : 0)
  const totalSeconds = Math.ceil(clampedMs / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  const pad = (n: number): string => String(n).padStart(2, '0')
  if (showHours || hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  }
  return `${pad(minutes)}:${pad(seconds)}`
}
