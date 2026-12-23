/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'fs'
import { dirname, join, resolve } from 'path'

const repoRoot = resolve(process.cwd(), '..')
const hooksDir = join(repoRoot, '.git', 'hooks')

if (!existsSync(join(repoRoot, '.git'))) {
  console.error('Could not locate .git directory.')
  process.exit(1)
}

mkdirSync(hooksDir, { recursive: true })

function makeHookScript(hookName) {
  return [
    '#!/bin/sh',
    'set -e',
    'REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"',
    'RUNNER="$REPO_DIR/presentation-app/scripts/hook-runner.mjs"',
    'if command -v node >/dev/null 2>&1; then',
    `  exec node "$RUNNER" ${hookName}`,
    'elif [ -x "/c/Program Files/nodejs/node.exe" ]; then',
    `  exec "/c/Program Files/nodejs/node.exe" "$RUNNER" ${hookName}`,
    'elif [ -x "/usr/local/bin/node" ]; then',
    `  exec "/usr/local/bin/node" "$RUNNER" ${hookName}`,
    'elif [ -x "/opt/homebrew/bin/node" ]; then',
    `  exec "/opt/homebrew/bin/node" "$RUNNER" ${hookName}`,
    'else',
    '  echo "Error: Node.js (>= 20) is required to run SELAH Git hooks. Install Node.js and ensure it is on PATH." >&2',
    '  exit 1',
    'fi',
    ''
  ].join('\n')
}

for (const name of ['pre-commit', 'pre-push']) {
  const hookPath = join(hooksDir, name)
  mkdirSync(dirname(hookPath), { recursive: true })
  // Write with LF line endings for POSIX sh compatibility on Windows & macOS
  writeFileSync(hookPath, makeHookScript(name), { encoding: 'utf8', mode: 0o755 })
  try {
    chmodSync(hookPath, 0o755)
  } catch {
    // Windows chmod may be a no-op
  }
  console.log(`Installed ${name} hook at ${hookPath}`)
}
