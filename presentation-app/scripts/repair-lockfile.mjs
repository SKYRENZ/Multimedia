import { execFileSync } from 'child_process'
import { copyFileSync, existsSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

const args = process.argv.slice(2)
const dirFlagIdx = args.indexOf('--dir')
const targetDir =
  dirFlagIdx >= 0 && args[dirFlagIdx + 1] ? resolve(args[dirFlagIdx + 1]) : process.cwd()
const asJson = args.includes('--json')

const pkgPath = join(targetDir, 'package.json')
const lockPath = join(targetDir, 'package-lock.json')
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx'

if (!existsSync(pkgPath)) {
  const msg = `Cannot repair: missing package.json in ${targetDir}`
  if (asJson) console.log(JSON.stringify({ ok: false, error: msg }))
  else console.error(msg)
  process.exit(1)
}

const backupDir = join(tmpdir(), 'stagepresenter-lockfile-backups')
mkdirSync(backupDir, { recursive: true })
const backupPath = join(backupDir, `package-lock.${Date.now()}.bak.json`)

if (existsSync(lockPath)) {
  copyFileSync(lockPath, backupPath)
}

try {
  // Use npm@10.9.2 so bundled optional @emnapi/* entries required by GitHub Actions (Node 22 / npm 10)
  // are preserved in package-lock.json even when local development runs npm 11.x.
  execFileSync(
    npxBin,
    ['--yes', 'npm@10.9.2', 'install', '--package-lock-only', '--ignore-scripts'],
    {
      cwd: targetDir,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      stdio: 'pipe'
    }
  )

  execFileSync(npmBin, ['ci', '--dry-run', '--ignore-scripts'], {
    cwd: targetDir,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: 'pipe'
  })

  let diffSummary = ''
  try {
    diffSummary = execFileSync('git', ['diff', '--stat', 'package-lock.json'], {
      cwd: targetDir,
      encoding: 'utf8',
      stdio: 'pipe'
    }).trim()
  } catch {
    diffSummary = 'git diff unavailable'
  }

  const result = {
    ok: true,
    backupPath,
    diffSummary: diffSummary || 'No lockfile changes needed.',
    message: 'Lockfile regenerated safely and verified with npm ci --dry-run.'
  }
  if (asJson) console.log(JSON.stringify(result, null, 2))
  else {
    console.log(result.message)
    console.log(`Backup: ${backupPath}`)
    console.log(result.diffSummary)
  }
} catch (err) {
  if (existsSync(backupPath)) {
    copyFileSync(backupPath, lockPath)
  }
  const msg = err.stderr ? String(err.stderr).trim() : err.message
  const failResult = {
    ok: false,
    backupPath,
    error: `Safe repair failed and original package-lock.json was restored: ${msg}`
  }
  if (asJson) console.log(JSON.stringify(failResult, null, 2))
  else console.error(failResult.error)
  process.exit(1)
}
