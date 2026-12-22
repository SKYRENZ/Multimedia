import { useState } from 'react'

function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value)
}

interface ColorControlProps {
  id: string
  label: string
  value: string
  onChange: (hex: string) => void
}

export function ColorControl({ id, label, value, onChange }: ColorControlProps): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const displayValue = draft ?? value

  const handleHexChange = (raw: string): void => {
    setDraft(raw)
    const normalized = raw.startsWith('#') ? raw : `#${raw}`
    if (isValidHexColor(normalized)) {
      onChange(normalized.toLowerCase())
    }
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[11px] font-medium text-zinc-400">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={isValidHexColor(value) ? value : '#000000'}
          onChange={(e) => {
            setDraft(null)
            onChange(e.target.value)
          }}
          className="h-8 w-9 shrink-0 cursor-pointer rounded border border-zinc-700 bg-zinc-950 p-0.5"
        />
        <input
          id={id}
          type="text"
          value={displayValue}
          maxLength={7}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={() => setDraft(null)}
          className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
        />
      </div>
    </div>
  )
}
