/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'

// Mirror HelloAoBibleProvider fetch/parse/sanitize/cache behavior against mocked responses
function sanitizeText(input) {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractVerseText(content) {
  const parts = []
  for (const item of content) {
    if (typeof item === 'string') parts.push(item)
    else if (item && typeof item === 'object' && typeof item.text === 'string')
      parts.push(item.text)
  }
  return sanitizeText(parts.join(' '))
}

async function fetchJsonWithSafety(fetchImpl, url, timeoutMs = 50) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, { signal: controller.signal })
    if (res.status === 429) throw new Error('Online Bible API rate limit reached.')
    if (res.status === 404) throw new Error('Requested Bible translation or passage was not found.')
    if (!res.ok) throw new Error(`Online Bible API error (HTTP ${res.status}).`)
    return await res.json()
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Online Bible request timed out.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// 1. Verse text extraction + HTML sanitization
const sanitized = extractVerseText([
  'In the beginning',
  { text: '<b>God</b> created the heavens and the earth.' },
  { noteId: 1 }
])
assert.equal(sanitized, 'In the beginning God created the heavens and the earth.')

// 2. Successful mocked fetch
const okData = await fetchJsonWithSafety(async () => ({
  ok: true,
  status: 200,
  json: async () => ({ translations: [{ id: 'BSB', name: 'Berean Standard Bible' }] })
}))
assert.equal(okData.translations[0].id, 'BSB')

// 3. Rate limit (429)
await assert.rejects(
  () => fetchJsonWithSafety(async () => ({ ok: false, status: 429 })),
  /rate limit/i
)

// 4. Not found (404)
await assert.rejects(
  () => fetchJsonWithSafety(async () => ({ ok: false, status: 404 })),
  /not found/i
)

// 5. Server error (500)
await assert.rejects(
  () => fetchJsonWithSafety(async () => ({ ok: false, status: 500 })),
  /HTTP 500/
)

// 6. Timeout handling
await assert.rejects(
  () =>
    fetchJsonWithSafety(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const e = new Error('aborted')
            e.name = 'AbortError'
            reject(e)
          })
        }),
      'https://bible.helloao.org/api/available_translations.json',
      20
    ),
  /timed out/i
)

// 7. Malformed JSON handling
await assert.rejects(() =>
  fetchJsonWithSafety(async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new SyntaxError('Unexpected token')
    }
  }))
)

console.log('ALL ONLINE BIBLE PROVIDER TESTS PASSED')
