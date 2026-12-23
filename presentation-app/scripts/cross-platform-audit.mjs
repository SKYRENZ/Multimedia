/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const rootDir = process.cwd()

const issues = []
const warnings = []

function walkTsFiles(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      walkTsFiles(full, out)
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      out.push(full)
    }
  }
  return out
}

const srcFiles = walkTsFiles(join(rootDir, 'src'))
for (const file of srcFiles) {
  const rel = file.slice(rootDir.length + 1).replace(/\\/g, '/')
  const content = readFileSync(file, 'utf8')
  const lines = content.split(/\r?\n/)

  const hasWinGuard =
    content.includes("process.platform === 'win32'") ||
    content.includes('process.platform !==')

  lines.forEach((line, idx) => {
    // Flag hardcoded user-specific drive paths like C:\Users\ or E:\github\
    // Allow standard Program Files fallback paths when guarded by process.platform === 'win32'
    if (/[A-Za-z]:\\\\?(Users|github)/i.test(line)) {
      issues.push(`${rel}:${idx + 1} contains hardcoded Windows filesystem path`)
    } else if (/[A-Za-z]:\\\\?Program Files/i.test(line) && !hasWinGuard) {
      issues.push(`${rel}:${idx + 1} contains unguarded Windows Program Files path`)
    }
    // Flag unguarded powershell invocation
    if (/\bpowershell(\.exe)?\b/i.test(line) && !hasWinGuard) {
      warnings.push(`${rel}:${idx + 1} references PowerShell without an explicit win32 guard`)
    }
  })
}

// Verify required cross-platform packaging & license resources
const requiredRepoFiles = [
  'electron-builder.yml',
  'scripts/stage-converters.ps1',
  'scripts/stage-converters-mac.sh',
  'resources/licenses/THIRD_PARTY_NOTICES.md',
  'resources/bibles/eng-web.json'
]

for (const rel of requiredRepoFiles) {
  if (!existsSync(join(rootDir, rel))) {
    issues.push(`Missing required cross-platform packaging resource: ${rel}`)
  }
}

const report = {
  ok: issues.length === 0,
  scannedFiles: srcFiles.length,
  issues,
  warnings
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(`Cross-platform audit scanned ${srcFiles.length} TypeScript file(s).`)
  for (const w of warnings) console.warn(`WARN: ${w}`)
  for (const i of issues) console.error(`FAIL: ${i}`)
  if (issues.length === 0) console.log('Cross-platform audit passed.')
}

if (issues.length > 0) {
  process.exit(1)
}
