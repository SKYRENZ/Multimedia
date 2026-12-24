/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function sanitizePackageFileName(translationId) {
  const safe = translationId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  if (!safe || safe.length > 80) {
    throw new Error('Invalid Bible translation ID for local package storage.')
  }
  return `${safe}.json`
}

function validateBiblePackageBuffer(rawBuffer) {
  if (rawBuffer.length === 0) return { valid: false, reason: 'Bible package file is empty.' }
  let parsed
  try {
    parsed = JSON.parse(rawBuffer.toString('utf-8'))
  } catch {
    return { valid: false, reason: 'Bible package is not valid JSON.' }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, reason: 'Bible package root must be a JSON object.' }
  }
  if (
    parsed.formatVersion !== undefined &&
    (typeof parsed.formatVersion !== 'number' || parsed.formatVersion > 1)
  ) {
    return { valid: false, reason: `Unsupported format version: ${parsed.formatVersion}` }
  }
  if (!parsed.metadata?.id || !parsed.metadata?.name) {
    return { valid: false, reason: 'Bible package is missing valid metadata.' }
  }
  if (!Array.isArray(parsed.books) || parsed.books.length === 0) {
    return { valid: false, reason: 'Bible package contains no books.' }
  }
  const sha256 = createHash('sha256').update(rawBuffer).digest('hex').toLowerCase()
  return { valid: true, translationId: parsed.metadata.id, sha256, sizeBytes: rawBuffer.length }
}

const tempRoot = await mkdtemp(join(tmpdir(), 'selah-bible-pkg-test-'))
try {
  // 1. Empty package rejected
  assert.equal(validateBiblePackageBuffer(Buffer.alloc(0)).valid, false)

  // 2. Corrupt JSON rejected
  assert.equal(validateBiblePackageBuffer(Buffer.from('{not-json')).valid, false)

  // 3. Unsupported format version rejected
  assert.equal(
    validateBiblePackageBuffer(
      Buffer.from(
        JSON.stringify({
          formatVersion: 99,
          metadata: { id: 'test', name: 'Test' },
          books: [{ id: 'GEN', name: 'Genesis', chapters: [] }]
        })
      )
    ).valid,
    false
  )

  // 4. Missing metadata rejected
  assert.equal(validateBiblePackageBuffer(Buffer.from(JSON.stringify({ books: [] }))).valid, false)

  // 5. Path traversal ID sanitized safely
  assert.equal(sanitizePackageFileName('../../etc/passwd'), 'etc-passwd.json')
  assert.throws(() => sanitizePackageFileName('!!!'))

  // 6. Valid package + SHA-256 verification + disk write/read/remove without touching unrelated files
  const validPkg = Buffer.from(
    JSON.stringify({
      formatVersion: 1,
      metadata: {
        id: 'sample-pd',
        name: 'Sample Public Domain',
        abbreviation: 'SPD',
        language: 'English',
        license: 'Public Domain'
      },
      books: [
        {
          id: 'GEN',
          name: 'Genesis',
          chapters: [{ number: 1, verses: [{ number: 1, text: 'In the beginning...' }] }]
        }
      ]
    })
  )
  const validation = validateBiblePackageBuffer(validPkg)
  assert.equal(validation.valid, true)

  const unrelatedPath = join(tempRoot, 'keep-me.txt')
  await writeFile(unrelatedPath, 'do not delete')
  const pkgPath = join(tempRoot, sanitizePackageFileName(validation.translationId))
  await writeFile(pkgPath, validPkg)
  const readBack = await readFile(pkgPath)
  assert.equal(createHash('sha256').update(readBack).digest('hex').toLowerCase(), validation.sha256)

  await rm(pkgPath, { force: true })
  assert.equal(await readFile(unrelatedPath, 'utf-8'), 'do not delete')

  console.log('ALL BIBLE PACKAGE MANAGER TESTS PASSED')
} finally {
  await rm(tempRoot, { recursive: true, force: true })
}
