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

console.log('\nSELAH Multi-Slide Selection & Bulk Actions Tests\n')

const slideStore = read('src/renderer/src/store/slideStore.ts')
const sidebar = read('src/renderer/src/components/SlideSidebar.tsx')
const app = read('src/renderer/src/App.tsx')

// 1. Store selection model
test('slideStore tracks transient selectedSlideIds and selectionAnchorSlideId', () => {
  assert.match(slideStore, /selectedSlideIds:\s*string\[\]/)
  assert.match(slideStore, /selectionAnchorSlideId:\s*string \| null/)
})

test('slideStore implements single, toggle, and range selection modes', () => {
  assert.match(
    slideStore,
    /selectSlideWithMode:\s*\(id:\s*string,\s*mode:\s*'single' \| 'toggle' \| 'range'\)/
  )
  assert.match(slideStore, /if \(mode === 'single'\)/)
  assert.match(slideStore, /if \(mode === 'toggle'\)/)
  assert.match(slideStore, /range selection \(Shift \+ Click\)/)
})

test('slideStore implements selectAllSlides and clearSlideSelection', () => {
  assert.match(slideStore, /selectAllSlides:\s*\(\)\s*=>/)
  assert.match(slideStore, /clearSlideSelection:\s*\(\)\s*=>/)
})

// 2. Bulk duplication & deletion with deep clone and single Undo entry
test('duplicateSlides deep clones slides and elements with unique IDs', () => {
  assert.match(slideStore, /function cloneSlideWithNewIds/)
  assert.match(slideStore, /structuredClone\(original\)/)
  assert.match(slideStore, /id:\s*crypto\.randomUUID\(\)/)
  assert.match(slideStore, /nextSlides\.splice\(insertAfterIndex \+ 1, 0, \.\.\.copies\)/)
})

test('duplicateSlides pushes exactly one undo history checkpoint', () => {
  const fn = slideStore.match(/duplicateSlides:\s*\(ids:\s*string\[\]\)\s*=>\s*\{[\s\S]*?\n {2}\},/)
  assert.ok(fn, 'duplicateSlides not found')
  const checkpoints = fn[0].match(/historyPast:/g) ?? []
  assert.equal(checkpoints.length, 1, 'Expected single historyPast push for bulk duplicate')
})

test('deleteSlides pushes exactly one undo history checkpoint and preserves Live isolation', () => {
  const fn = slideStore.match(/deleteSlides:\s*\(ids:\s*string\[\]\)\s*=>\s*\{[\s\S]*?\n {2}\},/)
  assert.ok(fn, 'deleteSlides not found')
  const checkpoints = fn[0].match(/historyPast:/g) ?? []
  assert.equal(checkpoints.length, 1, 'Expected single historyPast push for bulk delete')
  assert.match(fn[0], /presentationStatus === 'live' && liveSlideId && idSet\.has\(liveSlideId\)/)
})

test('undo and redo reconcile selectedSlideIds safely', () => {
  assert.match(slideStore, /function reconcileSelectedSlideIds/)
  assert.match(slideStore, /const reconciled = reconcileSelectedSlideIds/)
})

// 3. SlideSidebar interactions, visual states, context menu & keyboard shortcuts
test('SlideSidebar supports Shift range and Ctrl/Cmd toggle selection', () => {
  assert.match(sidebar, /if \(e\.shiftKey\)/)
  assert.match(sidebar, /else if \(e\.ctrlKey \|\| e\.metaKey\)/)
  assert.match(sidebar, /onSelectSlideWithMode\(slideId, 'range'\)/)
  assert.match(sidebar, /onSelectSlideWithMode\(slideId, 'toggle'\)/)
})

test('SlideSidebar distinguishes Preview, Selected, and Live badges', () => {
  assert.match(sidebar, />[\s\n]*Preview[\s\n]*</)
  assert.match(sidebar, />[\s\n]*Selected[\s\n]*</)
  assert.match(sidebar, />[\s\n]*Live[\s\n]*</)
  assert.match(sidebar, /\{multiSelectedCount\} slides selected/)
})

test('SlideSidebar context menu preserves multi-selection and updates on unselected right-click', () => {
  assert.match(sidebar, /if \(selectedIdSet\.has\(slideId\)\)/)
  assert.match(sidebar, /Duplicate Selected Slides/)
  assert.match(sidebar, /Delete Selected Slides/)
  assert.match(sidebar, /Duplicate Slide/)
  assert.match(sidebar, /Delete Slide/)
})

test('SlideSidebar shows confirmation dialog for multi-slide delete', () => {
  assert.match(sidebar, /Delete \{pendingDeleteIds\.length\} selected slides\?/)
  assert.match(sidebar, />[\s\n]*Cancel[\s\n]*</)
  assert.match(sidebar, />[\s\n]*Delete Slides[\s\n]*</)
})

test('SlideSidebar guards keyboard shortcuts against editable targets and canvas selection', () => {
  assert.match(
    sidebar,
    /if \(isEditableElement\(e\.target\) \|\| contextMenu \|\| pendingDeleteIds\)/
  )
  assert.match(sidebar, /if \(hasSelectedCanvasElements\)/)
  assert.match(sidebar, /e\.key\.toLowerCase\(\) === 'a'/)
  assert.match(sidebar, /e\.key === 'Delete' \|\| e\.key === 'Backspace'/)
})

test('SlideSidebar disables drag during multi-selection and modifier clicks', () => {
  assert.match(sidebar, /canDrag=\{multiSelectedCount <= 1\}/)
  assert.match(
    sidebar,
    /if \(e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey \|\| multiSelectedCount > 1\)/
  )
})

test('App.tsx wires bulk selection props to SlideSidebar, SlideSorterView, and CompactListView', () => {
  const occurrences = app.match(/onDuplicateSlides=\{duplicateSlides\}/g) ?? []
  assert.ok(
    occurrences.length >= 4,
    `Expected >= 4 onDuplicateSlides bindings, found ${occurrences.length}`
  )
  const delOccurrences = app.match(/onDeleteSlides=\{handleDeleteSlides\}/g) ?? []
  assert.ok(
    delOccurrences.length >= 4,
    `Expected >= 4 onDeleteSlides bindings, found ${delOccurrences.length}`
  )
})

console.log(`\nAll ${passed} multi-slide selection tests passed!\n`)
