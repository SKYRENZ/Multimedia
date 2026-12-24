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

console.log('\nSELAH Advanced Slide Viewing & Organization Tests\n')

const types = read('src/shared/types.ts')
const settings = read('src/main/SettingsManager.ts')
const labels = read('src/renderer/src/utils/slideLabels.ts')
const songSlides = read('src/renderer/src/utils/songSlides.ts')
const bibleSlides = read('src/renderer/src/utils/bibleSlides.ts')
const slideStore = read('src/renderer/src/store/slideStore.ts')
const sorter = read('src/renderer/src/components/SlideSorterView.tsx')
const compactList = read('src/renderer/src/components/CompactListView.tsx')
const sidebar = read('src/renderer/src/components/SlideSidebar.tsx')
const statusBar = read('src/renderer/src/components/StatusBar.tsx')
const app = read('src/renderer/src/App.tsx')

test('Types define optional slide label and workspace view/zoom preferences', () => {
  assert.match(types, /export type SlideViewMode = 'editor' \| 'sorter' \| 'list'/)
  assert.match(types, /export type SorterThumbnailSize = 'small' \| 'medium' \| 'large'/)
  assert.match(types, /slideViewMode\?: SlideViewMode/)
  assert.match(types, /sorterThumbnailSize\?: SorterThumbnailSize/)
})

test('SettingsManager sanitizes and persists slideViewMode and sorterThumbnailSize', () => {
  assert.match(settings, /slideViewMode:\s*'editor'/)
  assert.match(settings, /sorterThumbnailSize:\s*'medium'/)
  assert.match(settings, /r\.slideViewMode === 'sorter' \|\| r\.slideViewMode === 'list'/)
})

test('slideLabels provides safe fallbacks for legacy slides without label metadata', () => {
  assert.match(labels, /export function getSlideDisplayLabel/)
  assert.match(labels, /export function formatSongSectionSlideLabel/)
  assert.match(labels, /export function getSlideContentPreview/)
  assert.match(labels, /return 'Title'/)
  assert.match(labels, /return 'Blank'/)
})

test('songSlides assigns Title and section labels including Smart Split fractions', () => {
  assert.match(songSlides, /label:\s*'Title'/)
  assert.match(songSlides, /formatSongSectionSlideLabel\(section\.label, idx, parts\.length\)/)
})

test('bibleSlides assigns concise Scripture label with reference', () => {
  assert.match(bibleSlides, /label:\s*`Scripture · \$\{refLabel\}`/)
})

test('slideStore provides updateSlideLabel and grouped reorderSlidesGroup with Undo', () => {
  assert.match(slideStore, /updateSlideLabel:\s*\(id:\s*string,\s*label:\s*string \| undefined\)/)
  assert.match(slideStore, /reorderSlidesGroup:\s*\(ids:\s*string\[\],\s*targetIndex:\s*number\)/)
  assert.match(slideStore, /historyPast:\s*\[\.\.\.state\.historyPast/)
})

test('SlideSorterView supports responsive grid, zoom sizes, group drag, and labels', () => {
  assert.match(
    sorter,
    /gridTemplateColumns:\s*`repeat\(auto-fill, minmax\(\$\{minColWidth\}px, 1fr\)\)`/
  )
  assert.match(sorter, /onReorderSlidesGroup\(activeIds, insertIndex\)/)
  assert.match(sorter, /Edit Label\.\.\./)
  assert.match(sorter, /Open in Editor/)
  assert.match(sorter, /Select All/)
  assert.match(sorter, /Delete \{pendingDeleteIds\.length\} selected slides\?/)
})

test('CompactListView renders lightweight rows without SlideRenderer canvases', () => {
  assert.doesNotMatch(compactList, /<SlideRenderer/)
  assert.match(compactList, /getSlideContentPreview\(slide\)/)
  assert.match(compactList, /getSlideDisplayLabel\(slide, songs\)/)
  assert.match(compactList, /ArrowDown/)
  assert.match(compactList, /ArrowUp/)
})

test('SlideSidebar displays slide labels via getSlideDisplayLabel', () => {
  assert.match(sidebar, /getSlideDisplayLabel\(slide, songs\)/)
})

test('Shared slide label resolver resolves embedded and Song Library section metadata', () => {
  assert.match(types, /sectionLabel\?: string/)
  assert.match(labels, /export function resolveSongSectionLabel/)
  assert.match(labels, /source\.sectionLabel/)
  assert.match(labels, /song\?\.sections\.find/)
  assert.match(songSlides, /sectionLabel: section\.label/)
  assert.match(songSlides, /sectionLabel: 'Title'/)
  assert.match(slideStore, /sectionLabel: section\.label/)
})

test('Slide Sorter is available in Live Mode and single-click navigates back', () => {
  assert.match(app, /showViewSwitcher=\{activeView === 'presentation'\}/)
  const sorterIdx = app.indexOf("workspacePrefs.slideViewMode === 'sorter'")
  const liveIdx = app.indexOf("workspacePrefs.presentationMode === 'live'")
  assert.ok(
    sorterIdx > 0 && liveIdx > 0 && sorterIdx < liveIdx,
    'Sorter must precede Live mode check'
  )
  assert.match(sorter, /onOpenInEditor\(slideId\)/)
})

test('StatusBar exposes Editor / Sorter / List view switcher and App wires all views', () => {
  assert.match(statusBar, /Slide view mode/)
  assert.match(statusBar, /Standard Editor View/)
  assert.match(statusBar, /Slide Sorter Grid View/)
  assert.match(statusBar, /Compact List View/)
  assert.match(app, /<SlideSorterView/)
  assert.match(app, /<CompactListView/)
  assert.match(app, /showViewSwitcher=/)
})

console.log(`\nAll ${passed} advanced slide viewing tests passed!\n`)
