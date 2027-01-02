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

console.log('\nSELAH Stage Display Prompts Regression Tests\n')

const presManager = read('src/main/PresentationManager.ts')
const presOutput = read('src/renderer/src/components/PresentationOutput.tsx')
const stageView = read('src/renderer/src/components/StageDisplayView.tsx')
const promptPanel = read('src/renderer/src/components/StagePromptPanel.tsx')
const liveView = read('src/renderer/src/components/LiveOperatorView.tsx')

test('PresentationManager manages Stage Prompt state and auto-dismiss timer cleanup', () => {
  assert.match(presManager, /public setStagePrompt\(payload:\s*SetStagePromptPayload\)/)
  assert.match(presManager, /public clearStagePrompt\(\)/)
  assert.match(presManager, /this\.clearPromptTimer\(\)/)
  assert.match(presManager, /broadcastStageDisplay\(\)/)
})

test('Stage Prompts are never exposed to audience PresentationOutput', () => {
  assert.doesNotMatch(presOutput, /stagePrompt|STAGE_DISPLAY|setStagePrompt|StagePrompt/)
})

test('StageDisplayView renders prominent wrapped Stage Prompt even when offline', () => {
  assert.match(stageView, /\{prompt && \(/)
  assert.match(stageView, /Stage Prompt/)
  assert.match(stageView, /break-words whitespace-pre-wrap/)
})

test('StagePromptPanel exposes all 5 quick presets, auto-dismiss, edit, and clear', () => {
  assert.match(promptPanel, /5 Min/)
  assert.match(promptPanel, /2 Min/)
  assert.match(promptPanel, /Wrap Up/)
  assert.match(promptPanel, /Next/)
  assert.match(promptPanel, /Please Proceed/)
  assert.match(promptPanel, /Clear \/ Dismiss/)
  assert.match(promptPanel, /Auto-dismiss duration/)
  assert.match(promptPanel, /isDuplicateActive/)
})

test('LiveOperatorView integrates StagePromptPanel inside Quick Access Prompt tab', () => {
  assert.match(liveView, /StagePromptPanel/)
  assert.match(liveView, /setQuickTab\('prompt'\)/)
})

console.log(`\n${passed} passed, 0 failed.\n`)
