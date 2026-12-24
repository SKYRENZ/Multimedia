/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'

function normalizeLanguageKey(raw) {
  const cleaned = (raw ?? '').trim().toLowerCase()
  if (!cleaned) return 'unknown'
  return cleaned.replace(/\s+/g, ' ')
}

function extractBibleLanguages(translations) {
  const map = new Map()
  for (const t of translations) {
    const key = normalizeLanguageKey(t.language)
    const existing = map.get(key)
    if (existing) existing.count += 1
    else map.set(key, { key, label: (t.language ?? '').trim() || 'Unknown', count: 1 })
  }
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label))
}

function filterTranslationsByLanguage(translations, languageKey) {
  const target = normalizeLanguageKey(languageKey)
  return translations.filter((t) => normalizeLanguageKey(t.language) === target)
}

const sample = [
  { id: '1', name: 'Tagalog Bible', language: 'Tagalog' },
  { id: '2', name: 'World English Bible', language: 'English' },
  { id: '3', name: 'Berean Standard Bible', language: '  english  ' },
  { id: '4', name: 'Unknown Edition', language: '' }
]

const langs = extractBibleLanguages(sample)
assert.deepEqual(
  langs.map((l) => l.key),
  ['english', 'tagalog', 'unknown']
)
assert.equal(langs.find((l) => l.key === 'english').count, 2)

const englishOnly = filterTranslationsByLanguage(sample, 'English')
assert.equal(englishOnly.length, 2)

const empty = filterTranslationsByLanguage(sample, 'Spanish')
assert.equal(empty.length, 0)

console.log('ALL BIBLE LANGUAGE-FIRST TESTS PASSED')
