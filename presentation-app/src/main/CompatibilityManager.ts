import { app, shell } from 'electron'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { join } from 'path'
import type { DevCompatibilitySnapshot, DevCompatibilityStepResult } from '../shared/types'

const execFileAsync = promisify(execFile)
const CI_RESULTS_URL =
  'https://github.com/SKYRENZ/Multimedia/actions/workflows/compatibility-check.yml'

function getAppProjectRoot(): string {
  return app.getAppPath()
}

async function getCurrentCommitSha(cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], { cwd })
    return stdout.trim() || 'unknown'
  } catch {
    return 'unknown'
  }
}

async function runNodeScriptJson<T>(
  cwd: string,
  scriptRel: string,
  extraArgs: string[] = []
): Promise<T> {
  const { stdout } = await execFileAsync('node', [scriptRel, '--json', ...extraArgs], {
    cwd,
    maxBuffer: 4 * 1024 * 1024
  })
  return JSON.parse(stdout) as T
}

/**
 * Development-only cross-platform compatibility runner.
 * Executes only a strict allowlist of repository scripts (never arbitrary commands)
 * and never fabricates remote Windows/macOS CI statuses.
 */
export class CompatibilityManager {
  private lastSnapshot: DevCompatibilitySnapshot | null = null

  public async getSnapshot(): Promise<DevCompatibilitySnapshot> {
    const cwd = getAppProjectRoot()
    const commitSha = await getCurrentCommitSha(cwd)
    if (!this.lastSnapshot) {
      return this.validateDependencies()
    }
    return {
      ...this.lastSnapshot,
      commitSha,
      isStale:
        this.lastSnapshot.resultCommitSha !== null &&
        this.lastSnapshot.resultCommitSha !== commitSha
    }
  }

  public async validateDependencies(): Promise<DevCompatibilitySnapshot> {
    const cwd = getAppProjectRoot()
    const commitSha = await getCurrentCommitSha(cwd)
    let depRes: {
      ok: boolean
      nodeVersion: string
      npmVersion: string
      lockStatus: 'VALID' | 'INCONSISTENT'
      issues: string[]
    }
    try {
      depRes = await runNodeScriptJson(cwd, join('scripts', 'validate-deps.mjs'), ['--ci-check'])
    } catch (err) {
      const stdout = (err as { stdout?: string })?.stdout
      if (stdout) {
        depRes = JSON.parse(stdout)
      } else {
        depRes = {
          ok: false,
          nodeVersion: process.version,
          npmVersion: 'unknown',
          lockStatus: 'INCONSISTENT',
          issues: [err instanceof Error ? err.message : String(err)]
        }
      }
    }

    let auditRes: { ok: boolean; issues: string[]; warnings: string[] } = {
      ok: true,
      issues: [],
      warnings: []
    }
    try {
      auditRes = await runNodeScriptJson(cwd, join('scripts', 'cross-platform-audit.mjs'))
    } catch (err) {
      const stdout = (err as { stdout?: string })?.stdout
      if (stdout) auditRes = JSON.parse(stdout)
    }

    const blocking = [...depRes.issues, ...auditRes.issues]
    const prevSteps = this.lastSnapshot?.preflightSteps ?? []
    const snap: DevCompatibilitySnapshot = {
      generatedAt: Date.now(),
      appVersion: app.getVersion(),
      commitSha,
      resultCommitSha: commitSha,
      isStale: false,
      platform: process.platform,
      nodeVersion: depRes.nodeVersion,
      npmVersion: depRes.npmVersion,
      lockStatus: depRes.lockStatus,
      missingDependencies: depRes.issues,
      preflightSteps: prevSteps,
      windows: {
        localAnalysis:
          process.platform === 'win32'
            ? blocking.length === 0
              ? 'PASS'
              : 'FAIL'
            : auditRes.ok
              ? 'PASS'
              : 'FAIL',
        ciResult: 'NOT VERIFIED',
        buildResult: this.lastSnapshot?.windows.buildResult ?? 'NOT VERIFIED',
        blockingIssues: blocking
      },
      macos: {
        localAnalysis: auditRes.ok ? 'PASS' : 'FAIL',
        ciResult: 'NOT VERIFIED',
        buildResult: 'NOT VERIFIED',
        blockingIssues: auditRes.issues
      },
      releaseReadiness: blocking.length > 0 ? 'BLOCKED' : 'NOT VERIFIED',
      blockingChecks:
        blocking.length > 0 ? ['Dependency / Static Compatibility'] : ['Windows CI', 'macOS CI'],
      requiredFixes:
        blocking.length > 0
          ? ['Run "Fix Dependency Lockfile" or resolve reported static compatibility issues.']
          : ['Run cross-platform CI (compatibility-check.yml) on Windows and macOS runners.'],
      lastRepairMessage: this.lastSnapshot?.lastRepairMessage ?? null
    }
    this.lastSnapshot = snap
    return snap
  }

  public async runLocalPreflight(): Promise<DevCompatibilitySnapshot> {
    const cwd = getAppProjectRoot()
    const commitSha = await getCurrentCommitSha(cwd)
    const base = await this.validateDependencies()

    let preflightRes: { ok: boolean; results: DevCompatibilityStepResult[] }
    try {
      preflightRes = await runNodeScriptJson(cwd, join('scripts', 'preflight.mjs'))
    } catch (err) {
      const stdout = (err as { stdout?: string })?.stdout
      if (stdout) {
        preflightRes = JSON.parse(stdout)
      } else {
        preflightRes = {
          ok: false,
          results: [
            {
              name: 'Preflight Runner',
              ok: false,
              durationMs: 0,
              error: err instanceof Error ? err.message : String(err)
            }
          ]
        }
      }
    }

    const failedSteps = preflightRes.results.filter((r) => !r.ok)
    const buildStep = preflightRes.results.find((r) => r.name === 'Application Build')
    const blockingIssues = failedSteps.map((s) => `${s.name}: ${s.error ?? 'Failed'}`)

    const snap: DevCompatibilitySnapshot = {
      ...base,
      generatedAt: Date.now(),
      commitSha,
      resultCommitSha: commitSha,
      isStale: false,
      preflightSteps: preflightRes.results,
      windows: {
        ...base.windows,
        localAnalysis: preflightRes.ok ? 'PASS' : 'FAIL',
        buildResult:
          process.platform === 'win32' && buildStep
            ? buildStep.ok
              ? 'PASS'
              : 'FAIL'
            : base.windows.buildResult,
        blockingIssues
      },
      releaseReadiness:
        !preflightRes.ok || base.lockStatus !== 'VALID' ? 'BLOCKED' : 'NOT VERIFIED',
      blockingChecks: !preflightRes.ok
        ? failedSteps.map((s) => s.name)
        : ['Windows CI', 'macOS CI'],
      requiredFixes: !preflightRes.ok
        ? failedSteps.map((s) => `Fix failing preflight step: ${s.name}`)
        : ['Verify Windows Compatibility and macOS Compatibility CI jobs on GitHub Actions.']
    }
    this.lastSnapshot = snap
    return snap
  }

  public async repairLockfile(): Promise<DevCompatibilitySnapshot> {
    const cwd = getAppProjectRoot()
    let message: string
    try {
      const res = await runNodeScriptJson<{ ok: boolean; message?: string; diffSummary?: string }>(
        cwd,
        join('scripts', 'repair-lockfile.mjs')
      )
      message = `${res.message ?? 'Lockfile repaired.'} (${res.diffSummary ?? ''})`
    } catch (err) {
      const stdout = (err as { stdout?: string })?.stdout
      if (stdout) {
        const parsed = JSON.parse(stdout) as { error?: string }
        message = parsed.error ?? 'Lockfile repair failed.'
      } else {
        message = err instanceof Error ? err.message : String(err)
      }
    }
    const next = await this.validateDependencies()
    this.lastSnapshot = { ...next, lastRepairMessage: message }
    return this.lastSnapshot
  }

  public async openCiResults(): Promise<void> {
    await shell.openExternal(CI_RESULTS_URL)
  }
}
