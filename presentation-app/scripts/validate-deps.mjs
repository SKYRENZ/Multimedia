/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { join, resolve } from 'path'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const runCiCheck = args.includes('--ci-check') || !args.includes('--fast')
const dirFlagIdx = args.indexOf('--dir')
const targetDir =
  dirFlagIdx >= 0 && args[dirFlagIdx + 1] ? resolve(args[dirFlagIdx + 1]) : process.cwd()

const pkgPath = join(targetDir, 'package.json')
const lockPath = join(targetDir, 'package-lock.json')
const npmrcPath = join(targetDir, '.npmrc')

const issues = []
const warnings = []
const tracedEmnapi = []

function getNpmVersion() {
  try {
    return execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['--version'], {
      encoding: 'utf8',
      shell: process.platform === 'win32'
    }).trim()
  } catch {
    return 'unknown'
  }
}

const nodeVersion = process.version
const npmVersion = getNpmVersion()
const majorNode = Number(nodeVersion.replace(/^v/, '').split('.')[0])
if (Number.isNaN(majorNode) || majorNode < 20) {
  issues.push(`Unsupported Node.js version ${nodeVersion} (expected >= 20).`)
}

if (!existsSync(pkgPath)) {
  issues.push(`Missing package.json in ${targetDir}`)
}
if (!existsSync(lockPath)) {
  issues.push(`Missing package-lock.json in ${targetDir}. Run npm install to generate it.`)
}

if (existsSync(npmrcPath)) {
  const npmrc = readFileSync(npmrcPath, 'utf8')
  if (/^\s*optional\s*=\s*false/im.test(npmrc) || /^\s*omit\s*=.*optional/im.test(npmrc)) {
    issues.push(
      '.npmrc disables optional dependencies, which breaks platform-specific native/wasm binaries.'
    )
  }
}

let lockStatus = 'VALID'
if (existsSync(pkgPath) && existsSync(lockPath)) {
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    const lock = JSON.parse(readFileSync(lockPath, 'utf8'))

    if (!lock.lockfileVersion || lock.lockfileVersion < 2) {
      issues.push(`Unsupported lockfileVersion (${lock.lockfileVersion}). Expected >= 2.`)
    }

    const rootPkg = lock.packages?.['']
    if (!rootPkg) {
      issues.push('package-lock.json is missing root packages[""] entry.')
    } else {
      const checkDepGroup = (groupName) => {
        const pkgDeps = pkg[groupName] ?? {}
        const lockDeps = rootPkg[groupName] ?? {}
        for (const [name, ver] of Object.entries(pkgDeps)) {
          if (!lockDeps[name]) {
            issues.push(`Missing ${groupName} entry in package-lock.json: ${name}@${ver}`)
          } else if (lockDeps[name] !== ver) {
            issues.push(
              `Version mismatch for ${name} (${groupName}): package.json=${ver}, lockfile=${lockDeps[name]}`
            )
          }
          const installedEntry = lock.packages?.[`node_modules/${name}`]
          if (!installedEntry) {
            issues.push(`Missing resolved node_modules/${name} entry in package-lock.json.`)
          }
        }
      }
      checkDepGroup('dependencies')
      checkDepGroup('devDependencies')
    }

    // Trace @emnapi/* optional WASM dependencies
    const packages = lock.packages ?? {}
    for (const [pkgKey, meta] of Object.entries(packages)) {
      if (
        pkgKey.includes('@emnapi/core') ||
        pkgKey.includes('@emnapi/runtime') ||
        pkgKey.includes('@emnapi/wasi-threads')
      ) {
        tracedEmnapi.push(`${pkgKey}@${meta.version ?? 'unknown'}`)
        if (!meta.resolved && !meta.link && !meta.inBundle) {
          issues.push(`Incomplete lockfile entry (missing resolved URL): ${pkgKey}`)
        }
      }
      // Verify declared dependencies inside optional wasm32-wasi parent packages have entries
      // (npm 10 CI requires these entries even when bundleDependencies is set)
      if (
        (pkgKey.endsWith('@tailwindcss/oxide-wasm32-wasi') ||
          pkgKey.endsWith('@rolldown/binding-wasm32-wasi')) &&
        meta.dependencies
      ) {
        for (const depName of Object.keys(meta.dependencies)) {
          const nestedKey = `${pkgKey}/node_modules/${depName}`
          const rootKey = `node_modules/${depName}`
          if (!packages[nestedKey] && !packages[rootKey]) {
            issues.push(`Missing transitive dependency ${depName} required by ${pkgKey}`)
          }
        }
      }
    }
  } catch (err) {
    issues.push(`Failed to parse package.json or package-lock.json: ${err.message}`)
  }
}

if (runCiCheck && issues.length === 0) {
  try {
    execFileSync(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['ci', '--dry-run', '--ignore-scripts'],
      {
        cwd: targetDir,
        encoding: 'utf8',
        shell: process.platform === 'win32',
        stdio: 'pipe'
      }
    )
  } catch (err) {
    const stderr = err.stderr ? String(err.stderr).trim() : err.message
    issues.push(`npm ci --dry-run failed: ${stderr}`)
  }
}

if (issues.length > 0) {
  lockStatus = 'INCONSISTENT'
}

const report = {
  ok: issues.length === 0,
  nodeVersion,
  npmVersion,
  lockStatus,
  issues,
  warnings,
  tracedEmnapiCount: tracedEmnapi.length
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2))
} else {
  console.log(`Node: ${nodeVersion} | npm: ${npmVersion} | Lockfile: ${lockStatus}`)
  console.log(`Traced @emnapi/* lockfile entries: ${tracedEmnapi.length}`)
  for (const w of warnings) console.warn(`WARN: ${w}`)
  for (const issue of issues) console.error(`FAIL: ${issue}`)
  if (issues.length === 0) {
    console.log('Dependency validation passed.')
  }
}

if (issues.length > 0) {
  process.exit(1)
}
