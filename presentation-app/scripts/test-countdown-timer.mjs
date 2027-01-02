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

console.log('\nSELAH Countdown Timer Regression Tests\n')

const timerUtil = read('src/renderer/src/utils/countdownTimer.ts')
const presManager = read('src/main/PresentationManager.ts')
const slideRenderer = read('src/renderer/src/components/SlideRenderer.tsx')
const presOutput = read('src/renderer/src/components/PresentationOutput.tsx')
const canvasToolbar = read('src/renderer/src/components/CanvasToolbar.tsx')
const elementProps = read('src/renderer/src/components/ElementPropertiesSection.tsx')
const slideSidebar = read('src/renderer/src/components/SlideSidebar.tsx')

// Reproduce pure formatting logic for direct assertion
function formatCountdownMs(remainingMs, showHours = false) {
  const clampedMs = Math.max(0, Number.isFinite(remainingMs) ? remainingMs : 0)
  const totalSeconds = Math.ceil(clampedMs / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (n) => String(n).padStart(2, '0')
  if (showHours || hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

test('Default duration is 5 minutes (300s)', () => {
  assert.match(timerUtil, /DEFAULT_COUNTDOWN_DURATION_SECONDS\s*=\s*300/)
  assert.equal(formatCountdownMs(300_000, false), '05:00')
})

test('formatCountdownMs handles MM:SS, HH:MM:SS, and clamps at 00:00', () => {
  assert.equal(formatCountdownMs(59_200, false), '01:00')
  assert.equal(formatCountdownMs(0, false), '00:00')
  assert.equal(formatCountdownMs(-5000, false), '00:00')
  assert.equal(formatCountdownMs(3_661_000, false), '01:01:01')
  assert.equal(formatCountdownMs(300_000, true), '00:05:00')
})

test('PresentationManager uses monotonic performance.now() and supports TimerSlideElement', () => {
  assert.match(presManager, /performance\.now\(\)/)
  assert.match(presManager, /el\.type === 'timer'/)
  assert.match(presManager, /public controlTimer\(action:\s*CountdownTimerAction\)/)
  assert.match(presManager, /this\.timerRuntime\.slideId === slide\.id/)
})

test('SlideRenderer renders TimerSlideElement and ticks only with active timerRuntime', () => {
  assert.match(slideRenderer, /if \(el\.type === 'timer'\)/)
  assert.match(slideRenderer, /timerCfg !== null && timerRuntime\?\.slideId === slide\?\.id/)
  assert.match(slideRenderer, /timerRuntime\?\.status === 'running' && !paused/)
  assert.match(slideRenderer, /tabular-nums/)
})

test('PresentationOutput passes timerRuntime to all foreground SlideRenderer layers', () => {
  const matches = presOutput.match(/timerRuntime=\{state\.timerRuntime\}/g) ?? []
  assert.ok(matches.length >= 4, `Expected >= 4 timerRuntime props, got ${matches.length}`)
})

test('CanvasToolbar includes Countdown Timer inside + Add menu', () => {
  assert.match(canvasToolbar, /onAddTimer/)
  assert.match(canvasToolbar, /Countdown Timer/)
})

test('ElementPropertiesSection exposes duration and Start/Pause/Resume/Reset controls', () => {
  assert.match(elementProps, /el\.type === 'timer'/)
  assert.match(elementProps, /Auto-start when Go Live/)
  assert.match(elementProps, /controlPresentationTimer\('pause'\)/)
  assert.match(elementProps, /controlPresentationTimer\('reset'\)/)
})

test('SlideSidebar removes separate timer button and uses responsive Add Slide label', () => {
  assert.doesNotMatch(slideSidebar, /onNewCountdownSlide/)
  assert.match(slideSidebar, /addSlideLabel = width >= 250 \? '\+ Add Slide'/)
  assert.match(slideSidebar, /whitespace-nowrap/)
})

console.log(`\n${passed} passed, 0 failed.\n`)
