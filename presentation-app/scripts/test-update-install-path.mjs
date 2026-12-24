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

console.log('\nSELAH Update Installation Path Preservation Tests\n')

const builder = read('electron-builder.yml')
const updateManager = read('src/main/UpdateManager.ts')
const settingsManager = read('src/main/SettingsManager.ts')
const diagnostics = read('src/main/DiagnosticsManager.ts')
const panel = read('src/renderer/src/components/ApplicationUpdatesPanel.tsx')
const devUpdate = read('dev-app-update.yml')

test('electron-builder.yml preserves stable application identity', () => {
  assert.match(builder, /^appId:\s*com\.selah\.app$/m)
  assert.match(builder, /^productName:\s*SELAH$/m)
  assert.match(builder, /executableName:\s*SELAH/)
  assert.match(builder, /shortcutName:\s*\$\{productName\}/)
  assert.match(builder, /uninstallDisplayName:\s*\$\{productName\}/)
})

test('electron-builder.yml pins NSIS path and userData preservation flags', () => {
  assert.match(builder, /oneClick:\s*false/)
  assert.match(builder, /perMachine:\s*false/)
  assert.match(builder, /allowElevation:\s*true/)
  assert.match(builder, /allowToChangeInstallationDirectory:\s*true/)
  assert.match(builder, /deleteAppDataOnUninstall:\s*false/)
  assert.match(builder, /createStartMenuShortcut:\s*true/)
  assert.match(builder, /runAfterFinish:\s*true/)
})

test('dev-app-update.yml uses selah-updater cache directory name', () => {
  assert.match(devUpdate, /updaterCacheDirName:\s*selah-updater/)
})

test('SettingsManager persists lastInstallPath and lastInstalledVersion safely', () => {
  assert.match(settingsManager, /lastInstallPath:\s*typeof r\.lastInstallPath === 'string'/)
  assert.match(
    settingsManager,
    /lastInstalledVersion:\s*\n?\s*typeof r\.lastInstalledVersion === 'string'/
  )
})

test('UpdateManager tracks current/previous install paths without hardcoding', () => {
  assert.match(updateManager, /function resolveCurrentInstallPath/)
  assert.match(updateManager, /app\.getPath\('exe'\)/)
  assert.match(updateManager, /installPathChanged/)
  assert.match(updateManager, /installPathVerified/)
})

test('UpdateManager detects duplicate installations read-only (never auto-deletes)', () => {
  assert.match(updateManager, /function detectDuplicateInstallPaths/)
  assert.match(updateManager, /duplicateInstallPaths/)
  assert.doesNotMatch(updateManager, /unlink|rmSync|rmdir/)
})

test('UpdateManager preserves differential updates and install failure stage', () => {
  assert.match(updateManager, /differentialSupported:\s*target === 'nsis' \|\| target === 'mac'/)
  assert.match(updateManager, /this\.state\.status === 'installing'[\s\S]*?'install'/)
  assert.match(updateManager, /autoUpdater\.quitAndInstall\(false, true\)/)
})

test('DiagnosticsManager reports sanitized installation verification status', () => {
  assert.match(diagnostics, /PathVerified=\$\{upState\.installPathVerified\}/)
  assert.match(diagnostics, /Duplicates=\$\{upState\.duplicateInstallPaths\.length\}/)
  assert.match(diagnostics, /sanitizeText\(upState\.installPath\)/)
})

test('ApplicationUpdatesPanel displays verification status and duplicate warning', () => {
  assert.match(panel, /Install Verification:/)
  assert.match(panel, /duplicateInstallPaths\.length > 0/)
  assert.match(panel, /SELAH v\{updateState\.currentVersion\}/)
})

console.log(`\nAll ${passed} update install path tests passed!\n`)
