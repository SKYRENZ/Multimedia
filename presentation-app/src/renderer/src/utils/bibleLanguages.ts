import type { BibleTranslationMeta } from '@shared/types'

export interface BibleLanguageOption {
  key: string
  label: string
  count: number
}

export function normalizeLanguageKey(raw: string | undefined | null): string {
  const cleaned = (raw ?? '').trim().toLowerCase()
  if (!cleaned) return 'unknown'
  return cleaned.replace(/\s+/g, ' ')
}

export function formatLanguageLabel(raw: string | undefined | null): string {
  const cleaned = (raw ?? '').trim().replace(/\s+/g, ' ')
  if (!cleaned) return 'Unknown'
  return cleaned
}

/**
 * Dynamically extracts unique, alphabetically sorted languages from actual
 * registered/discovered Bible translation metadata (zero hardcoded language lists).
 */
export function extractBibleLanguages(translations: BibleTranslationMeta[]): BibleLanguageOption[] {
  const map = new Map<string, BibleLanguageOption>()
  for (const t of translations) {
    const key = normalizeLanguageKey(t.language)
    const existing = map.get(key)
    if (existing) {
      existing.count += 1
    } else {
      map.set(key, {
        key,
        label: formatLanguageLabel(t.language),
        count: 1
      })
    }
  }
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label))
}

export function filterTranslationsByLanguage(
  translations: BibleTranslationMeta[],
  languageKey: string
): BibleTranslationMeta[] {
  const target = normalizeLanguageKey(languageKey)
  return translations.filter((t) => normalizeLanguageKey(t.language) === target)
}
