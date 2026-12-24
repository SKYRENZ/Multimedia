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

console.log('\nSELAH Song Language Folders & Title Slide Tests\n')

// 1. Types
const types = read('src/shared/types.ts')
test('SongLanguage supports english, tagalog, and uncategorized', () => {
  assert.match(types, /export type SongLanguage = 'english' \| 'tagalog' \| 'uncategorized'/)
  assert.match(types, /language\?: SongLanguage/)
})

test('SongSlideSource supports isTitleSlide metadata flag', () => {
  assert.match(types, /isTitleSlide\?: boolean/)
})

test('WorkspacePreferences persists songFoldersExpanded state', () => {
  assert.match(types, /songFoldersExpanded\?: SongFolderState/)
})

// 2. SongManager backward-compatible migration
const songManager = read('src/main/SongManager.ts')
test('SongManager sanitizes missing song language to uncategorized', () => {
  assert.match(songManager, /function sanitizeSongLanguage/)
  assert.match(songManager, /: 'uncategorized'/)
  assert.match(songManager, /language: sanitizeSongLanguage\(record\.language\)/)
})

// 3. SettingsManager persistence
const settingsManager = read('src/main/SettingsManager.ts')
test('SettingsManager sanitizes and defaults songFoldersExpanded', () => {
  assert.match(settingsManager, /DEFAULT_SONG_FOLDERS_EXPANDED/)
  assert.match(settingsManager, /sanitizeSongFoldersExpanded/)
  assert.match(settingsManager, /songFoldersExpanded: sanitizeSongFoldersExpanded/)
})

// 4. SongLibraryView collapsible folders & search integration
const songLibrary = read('src/renderer/src/components/SongLibraryView.tsx')
test('SongLibraryView defines English, Tagalog, and Uncategorized folders', () => {
  assert.match(songLibrary, /\{ value: 'english', label: 'English' \}/)
  assert.match(songLibrary, /\{ value: 'tagalog', label: 'Tagalog' \}/)
  assert.match(songLibrary, /\{ value: 'uncategorized', label: 'Uncategorized' \}/)
})

test('SongLibraryView persists folder expand/collapse state via Settings API', () => {
  assert.match(songLibrary, /settings\.workspace\?\.songFoldersExpanded/)
  assert.match(songLibrary, /window\.api\.updateSettings/)
})

test('SongLibraryView shows matching songs across collapsed folders when searching', () => {
  assert.match(songLibrary, /const isExpanded = isSearching \? true : foldersExpanded\[lang\]/)
  assert.match(songLibrary, /hasAnyUncategorized/)
})

test('SongLibraryView includes Language selector in Song Details', () => {
  assert.match(songLibrary, /id="song-language-select"/)
  assert.match(songLibrary, /updateSongMetadata\(selectedSong\.id, \{[\s\S]*?language:/)
})

test('SongLibraryView never auto-classifies songs by title', () => {
  assert.match(songLibrary, /return 'uncategorized'/)
  assert.doesNotMatch(songLibrary, /title.*tagalog/i)
})

// 5. songStore defaults new songs to uncategorized
const songStore = read('src/renderer/src/store/songStore.ts')
test('createSong defaults new songs to uncategorized', () => {
  assert.match(songStore, /createSong: async \(language: SongLanguage = 'uncategorized'\)/)
})

// 6. Title slide generation & lyrics ordering
const songSlides = read('src/renderer/src/utils/songSlides.ts')
test('generateSlidesFromSong always prepends title slide before lyrics slides', () => {
  assert.match(songSlides, /export const SONG_TITLE_SECTION_ID = '__song_title__'/)
  assert.match(
    songSlides,
    /const slides: TextSlide\[\] = \[buildSongTitleSlide\(song, effectiveStyle\)\]/
  )
})

test('buildSongTitleSlide omits artist element when artist is empty (no placeholder)', () => {
  assert.match(
    songSlides,
    /\.\.\.\(artistText \? \{ elements: \[buildSongArtistElement\(artistText, style\)\] \} : \{\}\)/
  )
  assert.doesNotMatch(songSlides, /Unknown Artist/i)
})

test('Title slide uses editable TextSlide with bold title and smaller artist', () => {
  assert.match(songSlides, /type: 'text'/)
  assert.match(songSlides, /fontWeight: 'bold'/)
  assert.match(songSlides, /fontWeight: 'normal'/)
  assert.match(songSlides, /isTitleSlide: true/)
})

// 7. Refresh & regenerate safety
const slideStore = read('src/renderer/src/store/slideStore.ts')
test('refreshSongSlides inserts missing title slide safely and avoids duplicates', () => {
  assert.match(slideStore, /const hasTitleSlide = state\.slides\.some/)
  assert.match(slideStore, /if \(!hasTitleSlide && !insertedMissingTitle && effectiveStyle\)/)
  assert.match(slideStore, /if \(isSongTitleSlide\(slide\)\)/)
})

test('refreshSongSlides preserves manual edits on title slides and lyrics slides', () => {
  assert.match(slideStore, /if \(slide\.hasCustomStyleOverride \|\| slide\.hasLyricEdits\)/)
  assert.match(slideStore, /shouldUpdateText && !slide\.hasLyricEdits/)
})

test('regenerateSongSlides skips title slide when regenerating a single section', () => {
  assert.match(slideStore, /!isSongTitleSlide\(s\) && s\.source\.sectionId === sectionId/)
  assert.match(slideStore, /!isSongTitleSlide\(g\) && g\.source\?\.sectionId === sectionId/)
})

test('addSlides never mutates liveSlideId or liveSlideSnapshot', () => {
  const match = slideStore.match(/addSlides:\s*\(newSlides:\s*Slide\[\]\)\s*=>\s*\{[\s\S]*?\n\s*\}/)
  assert.ok(match, 'Could not find addSlides implementation')
  assert.doesNotMatch(match[0], /liveSlideId|liveSlideSnapshot/)
})

console.log(`\nAll ${passed} song folder & title slide tests passed!\n`)
