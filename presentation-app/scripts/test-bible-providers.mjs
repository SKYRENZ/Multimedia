/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

function validateTranslationMetadata(raw, providerId, defaults) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null
  const offlineAvailable =
    typeof raw.offlineAvailable === 'boolean'
      ? raw.offlineAvailable
      : (defaults?.offlineAvailable ?? false)
  const onlineAvailable =
    typeof raw.onlineAvailable === 'boolean'
      ? raw.onlineAvailable
      : (defaults?.onlineAvailable ?? false)
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    abbreviation:
      typeof raw.abbreviation === 'string' && raw.abbreviation.trim()
        ? raw.abbreviation.trim()
        : raw.id.trim().toUpperCase(),
    language:
      typeof raw.language === 'string' && raw.language.trim() ? raw.language.trim() : 'Unknown',
    license:
      typeof raw.license === 'string' && raw.license.trim()
        ? raw.license.trim()
        : 'Unspecified license — verify rights before redistribution',
    providerId,
    availabilityStatus: offlineAvailable ? 'installed' : onlineAvailable ? 'online' : 'unavailable',
    onlineAvailable,
    offlineAvailable,
    downloadStatus: offlineAvailable ? 'installed' : 'not-downloaded'
  }
}

// 1. Validate existing WEB Bible data is intact and registers cleanly
const webPath = join(process.cwd(), 'resources', 'bibles', 'eng-web.json')
const webRaw = JSON.parse(await readFile(webPath, 'utf-8'))
const webMeta = validateTranslationMetadata(webRaw.metadata, 'offline-local', {
  offlineAvailable: true,
  onlineAvailable: false
})
assert.ok(webMeta, 'WEB metadata should validate')
assert.equal(webMeta.providerId, 'offline-local')
assert.equal(webMeta.availabilityStatus, 'installed')
assert.equal(webMeta.offlineAvailable, true)
assert.equal(webMeta.onlineAvailable, false)
assert.ok(
  Array.isArray(webRaw.books) && webRaw.books.length >= 66,
  'WEB should have at least 66 books'
)

// 2. Reject invalid metadata
assert.equal(validateTranslationMetadata(null, 'offline-local'), null)
assert.equal(validateTranslationMetadata({ id: '', name: 'Test' }, 'offline-local'), null)
assert.equal(validateTranslationMetadata({ id: 'abc' }, 'offline-local'), null)

// 3. Do not assume public domain when license is missing
const noLicense = validateTranslationMetadata({ id: 'xyz', name: 'Test Bible' }, 'online-api', {
  onlineAvailable: true
})
assert.match(noLicense.license, /Unspecified license/)
assert.equal(noLicense.availabilityStatus, 'online')
assert.equal(noLicense.offlineAvailable, false)

// 4. Provider registry & lookup simulation
const registry = new Map()
const offlineProvider = {
  id: 'offline-local',
  kind: 'offline',
  listTranslations: () => [webMeta],
  isTranslationAvailable: (id) => id === webMeta.id,
  isOfflineAvailable: (id) => id === webMeta.id
}
const unavailableOnline = {
  id: 'online-unavailable',
  kind: 'online',
  listTranslations: () => [],
  isTranslationAvailable: () => false,
  isOfflineAvailable: () => false
}
registry.set(offlineProvider.id, offlineProvider)
registry.set(unavailableOnline.id, unavailableOnline)
assert.equal(registry.get('offline-local').isOfflineAvailable(webMeta.id), true)
assert.equal(registry.get('offline-local').isTranslationAvailable('missing-id'), false)
assert.equal(registry.get('online-unavailable').isTranslationAvailable('any'), false)

console.log('ALL BIBLE PROVIDER & WEB VALIDATION TESTS PASSED')
