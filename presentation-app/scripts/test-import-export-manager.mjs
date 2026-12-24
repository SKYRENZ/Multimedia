/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

function read(relPath) {
  return readFileSync(resolve(root, relPath), 'utf8')
}

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`  PASS  ${name}`)
}

console.log('\nSELAH Centralized Import & Export Manager Tests\n')

const types = read('src/shared/types.ts')
const ipc = read('src/shared/ipc.ts')
const songTransfer = read('src/main/SongTransferManager.ts')
const backupTransfer = read('src/main/BackupTransferManager.ts')
const modal = read('src/renderer/src/components/ImportExportModal.tsx')
const toolbar = read('src/renderer/src/components/TopToolbar.tsx')
const mediaView = read('src/renderer/src/components/MediaLibraryView.tsx')
const app = read('src/renderer/src/App.tsx')

test('Shared types define .selahsongs and .selahbackup contracts', () => {
  assert.match(
    types,
    /export type TransferCategory = 'songs' \| 'media' \| 'presentations' \| 'backup'/
  )
  assert.match(types, /export type SongDuplicateResolution = 'skip' \| 'copy' \| 'replace'/)
  assert.match(types, /export type BackupRestoreMode = 'merge' \| 'replace'/)
  assert.match(types, /export interface SongArchivePreview/)
  assert.match(types, /export interface BackupArchivePreview/)
})

test('IPC contract exposes song and backup transfer channels', () => {
  assert.match(ipc, /SONG_EXPORT_ARCHIVE:\s*'song-transfer:export'/)
  assert.match(ipc, /SONG_INSPECT_ARCHIVE:\s*'song-transfer:inspect'/)
  assert.match(ipc, /SONG_IMPORT_ARCHIVE:\s*'song-transfer:import'/)
  assert.match(ipc, /BACKUP_GET_SUMMARY:\s*'backup-transfer:summary'/)
  assert.match(ipc, /BACKUP_EXPORT_ARCHIVE:\s*'backup-transfer:export'/)
  assert.match(ipc, /BACKUP_INSPECT_ARCHIVE:\s*'backup-transfer:inspect'/)
  assert.match(ipc, /BACKUP_RESTORE_ARCHIVE:\s*'backup-transfer:restore'/)
})

test('SongTransferManager reuses StreamingZipWriter and validates integrity checksums', () => {
  assert.match(songTransfer, /StreamingZipWriter/)
  assert.match(songTransfer, /readZipDirectory/)
  assert.match(songTransfer, /integrity\/checksums\.json/)
  assert.match(songTransfer, /manifest\.packageType !== SONG_ARCHIVE_TYPE/)
})

test('SongTransferManager detects duplicates by ID and normalized title+artist', () => {
  assert.match(songTransfer, /function normalizeTitleArtistKey/)
  assert.match(
    songTransfer,
    /duplicateReason = byId \? 'id' : byTitleArtist \? 'title-artist' : null/
  )
  assert.match(songTransfer, /Explicit confirmation is required before replacing existing songs/)
})

test('SongTransferManager defaults missing language to uncategorized', () => {
  assert.match(songTransfer, /function normalizeLanguage/)
  assert.match(songTransfer, /: 'uncategorized'/)
})

test('BackupTransferManager enforces verified safety backup before Replace restore', () => {
  assert.match(backupTransfer, /pre-restore-/)
  assert.match(backupTransfer, /Safety backup failed/)
  assert.match(
    backupTransfer,
    /Explicit confirmation is required before replacing existing libraries/
  )
  assert.match(backupTransfer, /extractEntryToFileAndHash/)
})

test('ImportExportModal exposes Import/Export tabs and all 4 categories', () => {
  assert.match(modal, /id:\s*'songs'/)
  assert.match(modal, /id:\s*'media'/)
  assert.match(modal, /id:\s*'presentations'/)
  assert.match(modal, /id:\s*'backup'/)
  assert.match(modal, /\.selahsongs/)
  assert.match(modal, /\.selahdeck/)
  assert.match(modal, /\.selahbackup/)
})

test('ImportExportModal is accessible from Utilities menu and Media Library workspace', () => {
  assert.match(toolbar, /Import &amp; Export/)
  assert.match(mediaView, /Import &amp; Export Manager/)
  assert.match(app, /<ImportExportModal/)
})

test('Existing Media Library .selah buttons remain preserved', () => {
  assert.match(mediaView, /Library Transfer \(\.selah\)/)
  assert.match(mediaView, /setTransferModalTab\('export'\)/)
  assert.match(mediaView, /setTransferModalTab\('import'\)/)
})

console.log(`\nAll ${passed} import/export manager tests passed!\n`)
