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

console.log('\nSELAH Slide Transition Regression Tests\n')

// 1. Scaling math contract
const LOGICAL_W = 1920
const LOGICAL_H = 1080
function computeSlideScale(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null
  }
  return Math.min(width / LOGICAL_W, height / LOGICAL_H)
}

test('computeSlideScale handles Full HD 1920x1080', () => {
  assert.equal(computeSlideScale(1920, 1080), 1)
})

test('computeSlideScale handles 1360x768 external monitor', () => {
  const s = computeSlideScale(1360, 768)
  assert.ok(s !== null && Math.abs(s - 1360 / 1920) < 1e-6, `Expected ~0.7083, got ${s}`)
})

test('computeSlideScale handles 1280x720 HD output', () => {
  const s = computeSlideScale(1280, 720)
  assert.ok(s !== null && Math.abs(s - 1280 / 1920) < 1e-6, `Expected ~0.6667, got ${s}`)
})

test('computeSlideScale handles 1024x768 4:3 projector', () => {
  const s = computeSlideScale(1024, 768)
  assert.ok(s !== null && Math.abs(s - 1024 / 1920) < 1e-6, `Expected ~0.5333, got ${s}`)
})

test('computeSlideScale returns null for unmeasured or invalid dimensions', () => {
  assert.equal(computeSlideScale(0, 0), null)
  assert.equal(computeSlideScale(1920, 0), null)
  assert.equal(computeSlideScale(-100, 500), null)
  assert.equal(computeSlideScale(Number.NaN, 1080), null)
  assert.equal(computeSlideScale(Number.POSITIVE_INFINITY, 1080), null)
})

// 2. SlideRenderer invariants
const slideRenderer = read('src/renderer/src/components/SlideRenderer.tsx')

test('SlideRenderer never initializes scale to 1', () => {
  assert.doesNotMatch(slideRenderer, /useState\s*\(\s*1\s*\)/)
  assert.match(slideRenderer, /useState<number \| null>\(null\)/)
})

test('SlideRenderer measures scale synchronously in useLayoutEffect', () => {
  assert.match(slideRenderer, /useLayoutEffect\s*\(\s*\(\)\s*=>\s*\{[\s\S]*?ResizeObserver/)
})

test('SlideRenderer hides unmeasured logical canvas to prevent scale(1) flash', () => {
  assert.match(
    slideRenderer,
    /visibility:\s*effectiveScale\s*===\s*null\s*\?\s*'hidden'\s*:\s*'visible'/
  )
})

test('SlideRenderer accepts optional external scale prop', () => {
  assert.match(slideRenderer, /scale\?:\s*number/)
  assert.match(slideRenderer, /scale:\s*externalScale/)
})

test('SlideRenderer checks cached background image completion before paint', () => {
  assert.match(slideRenderer, /img\.complete\s*&&\s*img\.naturalWidth\s*>\s*0/)
})

// 3. PresentationOutput invariants
const presOutput = read('src/renderer/src/components/PresentationOutput.tsx')

test('PresentationOutput pre-measures output scale and passes it to SlideRenderer', () => {
  assert.match(presOutput, /useLayoutEffect\s*\([\s\S]*?computeSlideScale/)
  const renderers = presOutput.match(/<SlideRenderer[\s\S]*?\/>/g) ?? []
  assert.ok(
    renderers.length >= 4,
    `Expected >= 4 SlideRenderer instances, found ${renderers.length}`
  )
  for (const tag of renderers) {
    assert.match(tag, /scale=\{outputScale\}/, `Missing scale={outputScale} on: ${tag}`)
  }
})

test('PresentationOutput uses stable incomingKey (never remounts on transition end)', () => {
  assert.match(presOutput, /key=\{`in-\$\{anim\.incomingKey\}`\}/)
  assert.match(presOutput, /key=\{`fg-\$\{anim\.incomingKey\}`\}/)
  assert.doesNotMatch(presOutput, /key=\{isAnimating\s*\?/)
})

test('PresentationOutput guards output mode transitions (black/clear -> normal)', () => {
  assert.match(presOutput, /returningFromHidden/)
  assert.match(presOutput, /enteringHidden/)
})

test('PresentationOutput keeps mainRef mounted across black/clear modes', () => {
  assert.match(presOutput, /ref=\{mainRef\}/)
  assert.match(presOutput, /\{isHiddenMode\s*\?\s*null\s*:/)
})

test('PresentationOutput guards onAnimationEnd against bubbled child events', () => {
  assert.match(presOutput, /e\.target\s*===\s*e\.currentTarget/)
})

test('PresentationOutput records lightweight transition diagnostics', () => {
  assert.match(presOutput, /recordTransitionDiagnostic/)
})

// 4. LiveOperatorView invariants
const liveView = read('src/renderer/src/components/LiveOperatorView.tsx')

test('LiveOperatorView measures liveMonitorScale and passes it to SlideRenderer', () => {
  assert.match(liveView, /liveMonitorRef/)
  assert.match(liveView, /useLayoutEffect\s*\([\s\S]*?computeSlideScale/)
  assert.match(liveView, /scale=\{monitorScale\}/)
})

test('LiveOperatorView uses stable activeIncomingKey across transition completion', () => {
  assert.match(liveView, /key=\{`live-in-\$\{activeIncomingKey\}`\}/)
  assert.match(liveView, /key=\{`live-in-fg-\$\{activeIncomingKey\}`\}/)
})

// 5. CSS keyframe completeness
const mainCss = read('src/renderer/src/assets/main.css')
const requiredKeyframes = [
  'selah-in-fade',
  'selah-out-fade',
  'selah-in-zoom',
  'selah-out-zoom',
  'selah-in-push-left',
  'selah-out-push-left',
  'selah-in-push-right',
  'selah-out-push-right',
  'selah-in-push-up',
  'selah-out-push-up',
  'selah-in-push-down',
  'selah-out-push-down',
  'selah-in-wipe-left',
  'selah-in-wipe-right',
  'selah-in-wipe-up',
  'selah-in-wipe-down'
]

test('main.css defines all transition keyframes and reduced-motion rule', () => {
  for (const name of requiredKeyframes) {
    assert.match(mainCss, new RegExp(`@keyframes\\s+${name}\\b`), `Missing @keyframes ${name}`)
  }
  assert.match(mainCss, /\.selah-transition-layer\s*\{[\s\S]*?transform-origin:\s*center center/)
  assert.match(mainCss, /prefers-reduced-motion:\s*reduce/)
})

console.log(`\nAll ${passed} transition regression tests passed!\n`)
