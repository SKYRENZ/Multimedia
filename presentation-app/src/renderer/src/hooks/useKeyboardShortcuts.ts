import { useEffect, useRef } from 'react'
import type { ShortcutMap } from '@shared/types'

interface KeyboardShortcutsConfig {
  enabled: boolean
  isLive: boolean
  shortcuts: ShortcutMap
  onNextSlide: () => void
  onPreviousSlide: () => void
  onAdvanceSlide: () => void
  onToggleBlack: () => void
  onToggleClear: () => void
  onToggleFreeze: () => void
  onGoLive: () => void
  onEscapeMode: () => void
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tagName = target.tagName
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true
  }
  return target.isContentEditable
}

export function formatShortcutCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  switch (code) {
    case 'ArrowRight':
      return '→'
    case 'ArrowLeft':
      return '←'
    case 'ArrowUp':
      return '↑'
    case 'ArrowDown':
      return '↓'
    case 'Space':
      return 'Space'
    case 'Escape':
      return 'Esc'
    case 'Enter':
      return 'Enter'
    default:
      return code
  }
}

/**
 * Centralized keyboard shortcut handler scoped to the operator window.
 * Never intercepts input inside text fields, dropdowns, or editable controls.
 */
export function useKeyboardShortcuts(config: KeyboardShortcutsConfig): void {
  const configRef = useRef(config)

  useEffect(() => {
    configRef.current = config
  }, [config])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      const cfg = configRef.current
      if (!cfg.enabled || isEditableTarget(event.target)) {
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return
      }

      const code = event.code
      const { shortcuts } = cfg

      if (code === shortcuts.nextSlide) {
        event.preventDefault()
        cfg.onNextSlide()
        return
      }
      if (code === shortcuts.previousSlide) {
        event.preventDefault()
        cfg.onPreviousSlide()
        return
      }
      if (code === shortcuts.advanceSlide) {
        event.preventDefault()
        cfg.onAdvanceSlide()
        return
      }
      if (code === shortcuts.goLive) {
        event.preventDefault()
        cfg.onGoLive()
        return
      }
      if (!cfg.isLive) {
        return
      }
      if (code === shortcuts.toggleBlack) {
        event.preventDefault()
        cfg.onToggleBlack()
        return
      }
      if (code === shortcuts.toggleClear) {
        event.preventDefault()
        cfg.onToggleClear()
        return
      }
      if (code === shortcuts.toggleFreeze) {
        event.preventDefault()
        cfg.onToggleFreeze()
        return
      }
      if (code === shortcuts.escapeMode) {
        event.preventDefault()
        cfg.onEscapeMode()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])
}
