/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'child_process'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const appDir = resolve(__dirname, '..')
const hookName = process.argv[2] || 'pre-commit'
const isWin = process.platform === 'win32'
const npmBin = isWin ? 'npm.cmd' : 'npm'

function runStep(label, cmd, args) {
  console.log(`[SELAH ${hookName}] ${label}...`)
  execFileSync(cmd, args, {
    cwd: appDir,
    stdio: 'inherit',
    shell: isWin && cmd.endsWith('.cmd')
  })
}

try {
  if (hookName === 'pre-commit') {
    runStep('Validating dependencies', process.execPath, ['scripts/validate-deps.mjs'])
    runStep('Running TypeScript check', npmBin, ['run', 'typecheck'])
    runStep('Running ESLint', npmBin, ['run', 'lint'])
  } else if (hookName === 'pre-push') {
    runStep('Running full preflight', process.execPath, ['scripts/preflight.mjs'])
  } else {
    console.error(`Unknown hook "${hookName}". Expected "pre-commit" or "pre-push".`)
    process.exit(1)
  }
} catch (err) {
  console.error(`\n[SELAH ${hookName}] Validation failed.`)
  process.exit(typeof err?.status === 'number' ? err.status : 1)
}
