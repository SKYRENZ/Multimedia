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

console.log('\nSELAH macOS Presentation & Display Regression Tests\n')

const presManager = read('src/main/PresentationManager.ts')
const diagManager = read('src/main/DiagnosticsManager.ts')
const mainIndex = read('src/main/index.ts')
const slideRenderer = read('src/renderer/src/components/SlideRenderer.tsx')
const presOutput = read('src/renderer/src/components/PresentationOutput.tsx')
const diagPanel = read('src/renderer/src/components/SystemDiagnosticsPanel.tsx')
const builderYml = read('electron-builder.yml')

test('PresentationManager defaults macOS fullscreenStrategy to borderless', () => {
  assert.match(
    presManager,
    /fullscreenStrategy:\s*PresentationFullscreenStrategy\s*=\s*'borderless'/
  )
})

test('PresentationManager never sets simpleFullscreen: true in BrowserWindow constructor', () => {
  assert.doesNotMatch(presManager, /simpleFullscreen:\s*process\.platform\s*===\s*'darwin'/)
  assert.match(presManager, /simpleFullscreen:\s*false/)
})

test('PresentationManager guards macOS native fullscreen with isSimpleFullScreen()', () => {
  assert.match(presManager, /const inSimpleFs = win\.isSimpleFullScreen\(\)/)
  assert.match(presManager, /inSimpleFs && sameBounds/)
})

test('PresentationManager preserves Windows fullscreen behavior', () => {
  assert.match(presManager, /if \(win\.isFullScreen\(\) && sameBounds\)/)
  assert.match(presManager, /win\.setFullScreen\(true\)/)
})

test('PresentationManager only repositions on display change when bounds actually changed', () => {
  assert.match(presManager, /if \(!rectsEqual\(current,\s*activeDisplay\.bounds\)\)/)
})

test('PresentationManager captures render-process-gone errors', () => {
  assert.match(presManager, /win\.webContents\.on\('render-process-gone'/)
})

test('DiagnosticsManager display test avoids constructor simpleFullscreen on macOS', () => {
  assert.doesNotMatch(diagManager, /simpleFullscreen:\s*process\.platform\s*===\s*'darwin'/)
  assert.match(diagManager, /simpleFullscreen:\s*false/)
})

test('main/index.ts checks dev-only software rendering strictly before app.whenReady()', () => {
  const disableIdx = mainIndex.indexOf('app.disableHardwareAcceleration()')
  const readyIdx = mainIndex.indexOf('app.whenReady()')
  assert.ok(disableIdx > 0, 'Expected app.disableHardwareAcceleration() dev-only hook')
  assert.ok(readyIdx > 0, 'Expected app.whenReady()')
  assert.ok(disableIdx < readyIdx, 'GPU startup flag must run before app.whenReady()')
  assert.match(mainIndex, /!app\.isPackaged && troubleshootingConfig\.softwareRendering/)
})

test('main/index.ts listens for GPU child-process-gone events', () => {
  assert.match(mainIndex, /app\.on\('child-process-gone'/)
  assert.match(mainIndex, /details\.type === 'GPU'/)
})

test('SlideRenderer uses translate3d for logical canvas transform and supports disableVideo', () => {
  assert.match(slideRenderer, /translate3d\(-50%, -50%, 0\) scale\(/)
  assert.match(slideRenderer, /disableVideo\?:\s*boolean/)
})

test('PresentationOutput gates transitions and video backgrounds behind dev troubleshooting config', () => {
  assert.match(presOutput, /transitionsEnabledRef\.current/)
  assert.match(presOutput, /disableVideo=\{!troubleshooting\.videoBackgroundsEnabled\}/)
})

test('SystemDiagnosticsPanel includes MACOS PRESENTATION DIAGNOSTICS and copy action', () => {
  assert.match(diagPanel, /MACOS PRESENTATION DIAGNOSTICS/)
  assert.match(diagPanel, /Copy macOS Diagnostic Report/)
  assert.match(diagPanel, /PRESENTATION TROUBLESHOOTING \(DEV ONLY\)/)
})

test('electron-builder.yml configures both x64 and arm64 macOS targets', () => {
  assert.match(builderYml, /target:\s*dmg[\s\S]*?-\s*x64[\s\S]*?-\s*arm64/)
  assert.match(builderYml, /target:\s*zip[\s\S]*?-\s*x64[\s\S]*?-\s*arm64/)
})

console.log(`\n${passed} passed, 0 failed.\n`)
