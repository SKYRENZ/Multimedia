import { execFileSync } from 'child_process'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const steps = [
  { name: 'Dependency Validation', cmd: 'node', cmdArgs: ['scripts/validate-deps.mjs'] },
  { name: 'TypeScript', cmd: npmBin, cmdArgs: ['run', 'typecheck'] },
  { name: 'ESLint', cmd: npmBin, cmdArgs: ['run', 'lint'] },
  { name: 'Cross-Platform Audit', cmd: 'node', cmdArgs: ['scripts/cross-platform-audit.mjs'] },
  { name: 'Application Build', cmd: npmBin, cmdArgs: ['run', 'build'] }
]

const results = []
let allOk = true

for (const step of steps) {
  const start = Date.now()
  try {
    execFileSync(step.cmd, step.cmdArgs, {
      cwd: process.cwd(),
      encoding: 'utf8',
      shell: process.platform === 'win32' && step.cmd === npmBin,
      stdio: asJson ? 'pipe' : 'inherit'
    })
    results.push({ name: step.name, ok: true, durationMs: Date.now() - start, error: null })
  } catch (err) {
    allOk = false
    const detail = err.stderr ? String(err.stderr).trim() : err.message
    results.push({ name: step.name, ok: false, durationMs: Date.now() - start, error: detail })
    if (!asJson) {
      console.error(`\n[PREFLIGHT FAILED] ${step.name}`)
    }
    break
  }
}

if (asJson) {
  console.log(JSON.stringify({ ok: allOk, results }, null, 2))
} else {
  console.log('\n=== PREFLIGHT SUMMARY ===')
  for (const r of results) {
    console.log(`- ${r.name}: ${r.ok ? 'PASS' : 'FAIL'} (${r.durationMs}ms)`)
  }
}

if (!allOk) {
  process.exit(1)
}
