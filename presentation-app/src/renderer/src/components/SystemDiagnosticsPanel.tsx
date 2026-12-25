import { useEffect, useMemo, useState } from 'react'
import type {
  DevCompatibilitySnapshot,
  DiagnosticCategory,
  DiagnosticProgress,
  DiagnosticSession,
  DiagnosticSnapshot,
  DiagnosticStatus,
  DiagnosticTestResult,
  DisplayInfo,
  MacOSPresentationDiagnostics,
  PresentationTroubleshootingConfig
} from '@shared/types'

const CATEGORY_META: { id: DiagnosticCategory; label: string; subtitle: string }[] = [
  {
    id: 'rc1',
    label: 'RC.1 Data & Storage',
    subtitle: 'Persistence, backups, corruption protection'
  },
  {
    id: 'rc2',
    label: 'RC.2 Display & Presentation',
    subtitle: 'Monitors, live isolation, stage display'
  },
  {
    id: 'rc3',
    label: 'RC.3 Media & Migration',
    subtitle: 'Formats, streaming, cache, .selah/.selahdeck'
  },
  {
    id: 'rc4',
    label: 'RC.4 Packaging & Offline',
    subtitle: 'Environment, resources, PPTX, offline readiness'
  }
]

function statusBadgeClass(status: DiagnosticStatus): string {
  switch (status) {
    case 'PASS':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
    case 'FAIL':
      return 'border-rose-500/40 bg-rose-500/15 text-rose-300'
    case 'WARNING':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300'
    case 'BLOCKED':
      return 'border-orange-500/40 bg-orange-500/15 text-orange-300'
    case 'RUNNING':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-300'
    default:
      return 'border-zinc-700 bg-zinc-800/80 text-zinc-400'
  }
}

function summarizeCategory(
  results: DiagnosticTestResult[],
  category: DiagnosticCategory
): {
  total: number
  passed: number
  failed: number
  warnings: number
  blocked: number
  notTested: number
} {
  const items = results.filter((r) => r.category === category)
  return {
    total: items.length,
    passed: items.filter((r) => r.status === 'PASS').length,
    failed: items.filter((r) => r.status === 'FAIL').length,
    warnings: items.filter((r) => r.status === 'WARNING').length,
    blocked: items.filter((r) => r.status === 'BLOCKED').length,
    notTested: items.filter((r) => r.status === 'NOT TESTED').length
  }
}

function buildFullReport(snapshot: DiagnosticSnapshot, session: DiagnosticSession | null): string {
  const env = snapshot.environment
  const results = session?.results ?? []
  const lines: string[] = [
    'STAGEPRESENTER RELIABILITY REPORT',
    '',
    'Application: StagePresenter (SELAH)',
    `Version: ${session?.appVersion ?? env.appVersion}`,
    `Platform: ${session?.platform ?? env.platform} (${session?.arch ?? env.arch})`,
    `Environment: ${session?.environment ?? (env.isPackaged ? 'packaged' : 'development')}`,
    `Generated: ${new Date(session?.completedAt ?? Date.now()).toISOString()}`,
    ''
  ]

  const headings: Record<DiagnosticCategory, string> = {
    rc1: '=== RC.1 DATA & STORAGE ===',
    rc2: '=== RC.2 DISPLAY & PRESENTATION ===',
    rc3: '=== RC.3 MEDIA & MIGRATION ===',
    rc4: '=== RC.4 PACKAGING & OFFLINE ==='
  }

  for (const cat of CATEGORY_META) {
    const sum = summarizeCategory(results, cat.id)
    lines.push(headings[cat.id], '')
    lines.push(`Tests: ${sum.total}`)
    lines.push(`Passed: ${sum.passed}`)
    lines.push(`Failed: ${sum.failed}`)
    lines.push(`Warnings: ${sum.warnings}`)
    lines.push(`Not Tested: ${sum.notTested}`, '')
    lines.push('Individual Test Details:')
    for (const r of results.filter((item) => item.category === cat.id)) {
      lines.push(
        `- [${r.status}] ${r.testId} (${r.name}) | Method: ${r.testMethod} | ${r.durationMs}ms`
      )
      lines.push(`  Expected: ${r.expectedBehavior}`)
      lines.push(`  Actual: ${r.actualBehavior}`)
      if (r.errorDetails) lines.push(`  Error: ${r.errorDetails}`)
    }
    lines.push('')
  }

  const failures = results.filter((r) => r.status === 'FAIL')
  lines.push('=== CONFIRMED FAILURES ===', '')
  if (failures.length === 0) {
    lines.push('None', '')
  } else {
    for (const f of failures) {
      lines.push(`Test ID: ${f.testId}`)
      lines.push(`Expected: ${f.expectedBehavior}`)
      lines.push(`Actual: ${f.actualBehavior}`)
      lines.push(`Error: ${f.errorDetails ?? 'N/A'}`)
      lines.push(`Failure Stage: ${f.failureStage ?? 'N/A'}`)
      lines.push(`Suggested Fix: ${f.suggestedResolution ?? 'N/A'}`, '')
    }
  }

  const pending = results.filter((r) => r.status === 'NOT TESTED' || r.status === 'WARNING')
  lines.push('=== MANUAL VERIFICATION ===', '')
  lines.push(`Pending Tests: ${pending.map((p) => p.testId).join(', ') || 'None'}`)
  lines.push(
    'Required Actions: Run External Display Test, confirm offline operation, and verify packaged executable.'
  )
  lines.push(
    `Results: ${
      results
        .filter((r) => r.testMethod === 'Manually confirmed')
        .map((r) => `${r.testId}=${r.status}`)
        .join(', ') || 'None recorded'
    }`,
    ''
  )

  const overall =
    failures.length > 0 ? 'FAIL' : pending.length > 0 || results.length === 0 ? 'PARTIAL' : 'PASS'
  lines.push('=== OVERALL STATUS ===', '', overall, '', 'END OF REPORT')
  return lines.join('\n')
}

function buildCompatibilityReport(compat: DevCompatibilitySnapshot): string {
  const stepStatus = (name: string): string => {
    const step = compat.preflightSteps.find((s) => s.name === name)
    return step ? (step.ok ? 'PASS' : 'FAIL') : 'NOT RUN'
  }
  return [
    'STAGEPRESENTER COMPATIBILITY REPORT',
    '',
    `Generated: ${new Date(compat.generatedAt).toISOString()}`,
    `Application Version: ${compat.appVersion}`,
    `Commit SHA: ${compat.commitSha}${compat.isStale ? ` (stale; results from ${compat.resultCommitSha})` : ''}`,
    `Platform: ${compat.platform}`,
    '',
    '=== DEPENDENCIES ===',
    '',
    `Node Version: ${compat.nodeVersion}`,
    `npm Version: ${compat.npmVersion}`,
    `Lockfile Status: ${compat.lockStatus}`,
    `Missing Dependencies: ${compat.missingDependencies.join('; ') || 'None'}`,
    '',
    '=== LOCAL PREFLIGHT ===',
    '',
    `TypeScript: ${stepStatus('TypeScript')}`,
    `ESLint: ${stepStatus('ESLint')}`,
    `Tests: ${stepStatus('Cross-Platform Audit')}`,
    `Build: ${stepStatus('Application Build')}`,
    '',
    '=== WINDOWS COMPATIBILITY ===',
    '',
    `Local Analysis: ${compat.windows.localAnalysis}`,
    `CI Result: ${compat.windows.ciResult}`,
    `Build Result: ${compat.windows.buildResult}`,
    `Blocking Issues: ${compat.windows.blockingIssues.join('; ') || 'None'}`,
    '',
    '=== MACOS COMPATIBILITY ===',
    '',
    `Local Analysis: ${compat.macos.localAnalysis}`,
    `CI Result: ${compat.macos.ciResult}`,
    `Build Result: ${compat.macos.buildResult}`,
    `Blocking Issues: ${compat.macos.blockingIssues.join('; ') || 'None'}`,
    '',
    '=== RELEASE READINESS ===',
    '',
    `Status: ${compat.releaseReadiness}`,
    `Blocking Checks: ${compat.blockingChecks.join(', ') || 'None'}`,
    `Required Fixes: ${compat.requiredFixes.join('; ') || 'None'}`,
    '',
    'END OF REPORT'
  ].join('\n')
}

function sanitizeReportText(input: string): string {
  return input
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/g, '<userHome>')
    .replace(/\/Users\/[^/\s]+/g, '<userHome>')
    .replace(/\/home\/[^/\s]+/g, '<userHome>')
}

function buildMacOSPresentationReport(diag: MacOSPresentationDiagnostics): string {
  const lines: string[] = [
    'MACOS PRESENTATION DIAGNOSTICS',
    '',
    `Generated: ${new Date(diag.generatedAt).toISOString()}`,
    `Platform: ${diag.platform} (OS release: ${diag.osRelease})`,
    `macOS Version: ${diag.macOSVersion ?? 'Not applicable / unavailable'}`,
    `CPU Architecture: ${diag.arch}${diag.isRosetta === true ? ' (Running under Rosetta 2)' : diag.isRosetta === false ? ' (Native)' : ''}`,
    `Electron Version: ${diag.electronVersion}`,
    `Chromium Version: ${diag.chromiumVersion}`,
    `Build Mode: ${diag.isPackaged ? 'Packaged' : 'Development'}`,
    '',
    '=== GPU ===',
    `Hardware Acceleration: ${diag.hardwareAccelerationEnabled ? 'Enabled' : 'Disabled / Software Fallback'}`,
    `Software Rendering Requested (dev): ${diag.softwareRenderingRequested ? 'Yes' : 'No'}`,
    `GPU Info: ${diag.gpuInfoSummary ?? 'Unavailable'}`,
    `GPU Compositing: ${diag.gpuFeatureStatus?.gpu_compositing ?? 'Unavailable'}`,
    `WebGL: ${diag.gpuFeatureStatus?.webgl ?? 'Unavailable'}`,
    `Video Decode: ${diag.gpuFeatureStatus?.video_decode ?? 'Unavailable'}`,
    '',
    '=== EXTERNAL DISPLAYS ==='
  ]

  if (diag.displays.length === 0) {
    lines.push('No displays detected.')
  } else {
    for (const d of diag.displays) {
      lines.push(
        `- ID ${d.id} | ${d.label} | ${d.isPrimary ? 'Primary' : 'Secondary'} | bounds=${d.bounds.x},${d.bounds.y} ${d.bounds.width}x${d.bounds.height} | workArea=${d.workArea.x},${d.workArea.y} ${d.workArea.width}x${d.workArea.height} | scale=${d.scaleFactor} | refresh=${d.displayFrequency ? `${d.displayFrequency}Hz` : 'Unavailable'} | rotation=${d.rotation ?? 'Unavailable'}`
      )
    }
  }

  const w = diag.presentationWindow
  lines.push(
    '',
    '=== PRESENTATION WINDOW ===',
    `Open: ${w.exists ? 'Yes' : 'No'}`,
    `Visible: ${w.visible ? 'Yes' : 'No'}`,
    `Strategy: ${w.strategy}`,
    `isFullScreen: ${w.isFullScreen ? 'Yes' : 'No'}`,
    `isSimpleFullScreen: ${w.isSimpleFullScreen ? 'Yes' : 'No'}`,
    `isAlwaysOnTop: ${w.isAlwaysOnTop ? 'Yes' : 'No'}`,
    `Window Bounds: ${w.bounds ? `${w.bounds.x},${w.bounds.y} ${w.bounds.width}x${w.bounds.height}` : 'N/A'}`,
    `Content Bounds: ${w.contentBounds ? `${w.contentBounds.x},${w.contentBounds.y} ${w.contentBounds.width}x${w.contentBounds.height}` : 'N/A'}`,
    `Output Resolution: ${diag.outputResolution ?? 'Unavailable'}`,
    `Display Scale Factor: ${diag.displayScaleFactor ?? 'Unavailable'}`,
    `Active Transition: ${diag.activeTransition ?? 'None / No active slide'}`,
    '',
    '=== ERRORS ===',
    `Renderer Errors: ${diag.rendererErrors.length}`,
    ...diag.rendererErrors.map(
      (e) =>
        `  - [${new Date(e.timestamp).toISOString()}] ${e.windowRole ?? 'renderer'}: ${e.reason} (code=${e.exitCode ?? 'n/a'})`
    ),
    `GPU Process Errors: ${diag.gpuErrors.length}`,
    ...diag.gpuErrors.map(
      (e) =>
        `  - [${new Date(e.timestamp).toISOString()}] ${e.reason} (code=${e.exitCode ?? 'n/a'})`
    )
  )

  if (diag.warnings.length > 0) {
    lines.push('', '=== WARNINGS ===', ...diag.warnings.map((warn) => `- ${warn}`))
  }

  lines.push('', 'END OF REPORT')
  return sanitizeReportText(lines.join('\n'))
}

interface SystemDiagnosticsPanelProps {
  displays: DisplayInfo[]
  selectedDisplayId: number | null
  isLive: boolean
}

export function SystemDiagnosticsPanel({
  displays,
  selectedDisplayId,
  isLive
}: SystemDiagnosticsPanelProps): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null)
  const [progress, setProgress] = useState<DiagnosticProgress | null>(null)
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const [expandedTestId, setExpandedTestId] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [copiedNotice, setCopiedNotice] = useState(false)
  const [displayTestActive, setDisplayTestActive] = useState(false)
  const [displayTestError, setDisplayTestError] = useState<string | null>(null)
  const [targetDisplayId, setTargetDisplayId] = useState<number | null>(selectedDisplayId)
  const [compat, setCompat] = useState<DevCompatibilitySnapshot | null>(null)
  const [compatBusy, setCompatBusy] = useState(false)
  const [compatCopied, setCompatCopied] = useState(false)
  const [macDiag, setMacDiag] = useState<MacOSPresentationDiagnostics | null>(null)
  const [macDiagCopied, setMacDiagCopied] = useState(false)
  const [macDiagBusy, setMacDiagBusy] = useState(false)
  const [troubleshooting, setTroubleshooting] = useState<PresentationTroubleshootingConfig | null>(
    null
  )

  const effectiveTargetDisplayId = targetDisplayId ?? selectedDisplayId ?? displays[0]?.id ?? null

  useEffect(() => {
    let active = true
    void window.api.getDiagnosticSnapshot().then((snap) => {
      if (!active) return
      setSnapshot(snap)
      if (snap.latestSession) {
        setSelectedSessionId((prev) => prev ?? snap.latestSession!.id)
      }
    })
    const unsub = window.api.onDiagnosticProgress((prog) => {
      setProgress(prog.running ? prog : null)
    })
    if (window.api.getCompatibilitySnapshot) {
      void window.api.getCompatibilitySnapshot().then((c) => {
        if (active) setCompat(c)
      })
    }
    void window.api.getMacOSPresentationDiagnostics().then((d) => {
      if (active) setMacDiag(d)
    })
    if (window.api.getTroubleshootingConfig) {
      void window.api.getTroubleshootingConfig().then((cfg) => {
        if (active) setTroubleshooting(cfg)
      })
    }
    return () => {
      active = false
      unsub()
    }
  }, [])

  const activeSession = useMemo(() => {
    if (!snapshot) return null
    if (selectedSessionId) {
      return snapshot.history.find((s) => s.id === selectedSessionId) ?? snapshot.latestSession
    }
    return snapshot.latestSession
  }, [snapshot, selectedSessionId])

  const resultsById = useMemo(() => {
    const map = new Map<string, DiagnosticTestResult>()
    for (const r of activeSession?.results ?? []) {
      map.set(r.testId, r)
    }
    return map
  }, [activeSession])

  const handleRun = async (
    scope: 'all-safe' | DiagnosticCategory | 'single',
    testId?: string
  ): Promise<void> => {
    const next = await window.api.runDiagnostics({ scope, testId })
    setSnapshot(next)
    if (next.latestSession) {
      setSelectedSessionId(next.latestSession.id)
    }
  }

  const handleCancel = async (): Promise<void> => {
    await window.api.cancelDiagnostics()
  }

  const handleStartDisplayTest = async (): Promise<void> => {
    setDisplayTestError(null)
    if (effectiveTargetDisplayId === null) {
      setDisplayTestError('Select a monitor to test.')
      return
    }
    const res = await window.api.openExternalDisplayTest(effectiveTargetDisplayId)
    if (!res.ok) {
      setDisplayTestError(res.error ?? 'Failed to open external display test pattern.')
      return
    }
    setDisplayTestActive(true)
  }

  const handleConfirmDisplayTest = async (
    status: 'PASS' | 'FAIL' | 'NOT TESTED'
  ): Promise<void> => {
    await window.api.closeExternalDisplayTest()
    setDisplayTestActive(false)
    const next = await window.api.recordManualDiagnosticResult({
      testId: 'rc2-external-display-pattern',
      status,
      actualBehavior:
        status === 'PASS'
          ? 'Operator confirmed test pattern displayed cleanly on external monitor.'
          : status === 'FAIL'
            ? 'Operator reported external display test pattern failed or was misaligned.'
            : 'Operator skipped external display visual confirmation.'
    })
    setSnapshot(next)
    if (next.latestSession) setSelectedSessionId(next.latestSession.id)
  }

  const handleConfirmOffline = async (status: 'PASS' | 'FAIL' | 'NOT TESTED'): Promise<void> => {
    const next = await window.api.recordManualDiagnosticResult({
      testId: 'rc4-offline-manual-checklist',
      status,
      actualBehavior:
        status === 'PASS'
          ? 'Operator confirmed StagePresenter continues operating offline without internet.'
          : status === 'FAIL'
            ? 'Operator reported an issue while operating offline.'
            : 'Operator skipped offline confirmation.'
    })
    setSnapshot(next)
    if (next.latestSession) setSelectedSessionId(next.latestSession.id)
  }

  const handleCopyReport = async (): Promise<void> => {
    if (!snapshot) return
    const text = buildFullReport(snapshot, activeSession)
    await navigator.clipboard.writeText(text)
    setCopiedNotice(true)
    setTimeout(() => setCopiedNotice(false), 2000)
  }

  if (!snapshot) {
    return <div className="py-8 text-center text-xs text-zinc-400">Loading diagnostics...</div>
  }

  const isRunning = snapshot.isRunning || Boolean(progress?.running)

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
        <div>
          <div className="text-xs font-semibold text-zinc-100">SYSTEM DIAGNOSTICS</div>
          <div className="text-[11px] text-zinc-400">
            v{snapshot.environment.appVersion} · {snapshot.environment.platform} (
            {snapshot.environment.arch}) ·{' '}
            {snapshot.environment.isPackaged ? 'Packaged' : 'Development'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => void handleRun('all-safe')}
            className="cursor-pointer rounded bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRunning ? 'Running...' : 'Run All Safe Tests'}
          </button>
          {isRunning && (
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="cursor-pointer rounded border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200 hover:bg-rose-500/20"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
          >
            {copiedNotice ? 'Copied!' : 'Copy Full Report'}
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            {showHistory
              ? 'Hide Previous Results'
              : `View Previous Results (${snapshot.history.length})`}
          </button>
        </div>
      </div>

      {progress && (
        <div className="rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
          Running ({progress.completed}/{progress.total}): {progress.currentTestName ?? '...'}
        </div>
      )}

      {/* History Drawer */}
      {showHistory && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Diagnostic History (userData/diagnostics/results.json)
            </span>
            {snapshot.history.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const next = await window.api.clearDiagnosticHistory()
                  setSnapshot(next)
                  setSelectedSessionId(null)
                }}
                className="cursor-pointer text-[11px] text-rose-300 hover:underline"
              >
                Clear History
              </button>
            )}
          </div>
          {snapshot.history.length === 0 ? (
            <p className="text-xs text-zinc-500">No recorded diagnostic sessions yet.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {snapshot.history.map((s) => {
                const fails = s.results.filter((r) => r.status === 'FAIL').length
                const passes = s.results.filter((r) => r.status === 'PASS').length
                const selected = activeSession?.id === s.id
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSessionId(s.id)}
                    className={`cursor-pointer rounded border px-2 py-1 text-[11px] ${
                      selected
                        ? 'border-sky-500 bg-sky-500/15 text-sky-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {new Date(s.completedAt).toLocaleTimeString()} · {passes}P / {fails}F (
                    {s.environment})
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* External Display Interactive Test Card */}
      <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-zinc-200">External Display Test</div>
            <div className="text-[11px] text-zinc-400">
              Requires explicit operator action. Blocked while a presentation is Live.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={effectiveTargetDisplayId ?? ''}
              onChange={(e) => setTargetDisplayId(e.target.value ? Number(e.target.value) : null)}
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-200"
            >
              {displays.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label} ({d.bounds.width}×{d.bounds.height}
                  {d.isPrimary ? ', Primary' : ''})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isLive || displayTestActive}
              onClick={() => void handleStartDisplayTest()}
              className="cursor-pointer rounded border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Test External Display
            </button>
          </div>
        </div>
        {isLive && (
          <p className="mt-2 text-[11px] text-amber-300">
            Live presentation is active — External Display Test is disabled to protect output.
          </p>
        )}
        {displayTestError && <p className="mt-2 text-[11px] text-rose-300">{displayTestError}</p>}
        {displayTestActive && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs">
            <span className="text-emerald-200">
              Is the test pattern correctly displayed on your external monitor?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleConfirmDisplayTest('PASS')}
                className="cursor-pointer rounded bg-emerald-600 px-2.5 py-1 text-white hover:bg-emerald-500"
              >
                YES (PASS)
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDisplayTest('FAIL')}
                className="cursor-pointer rounded bg-rose-600 px-2.5 py-1 text-white hover:bg-rose-500"
              >
                NO (FAIL)
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDisplayTest('NOT TESTED')}
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-zinc-200"
              >
                SKIP
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Category Sections */}
      {CATEGORY_META.map((cat) => {
        const defs = snapshot.definitions.filter((d) => d.category === cat.id)
        const catResults = activeSession?.results ?? []
        const sum = summarizeCategory(catResults, cat.id)

        return (
          <div key={cat.id} className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-zinc-100">{cat.label}</h3>
                <p className="text-[11px] text-zinc-400">{cat.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-emerald-300">{sum.passed} Pass</span>
                <span className="text-rose-300">{sum.failed} Fail</span>
                <span className="text-amber-300">{sum.warnings} Warn</span>
                <span className="text-zinc-400">{sum.notTested} Untested</span>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => void handleRun(cat.id)}
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                >
                  Run Category
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {defs.map((def) => {
                const res = resultsById.get(def.id)
                const status: DiagnosticStatus =
                  progress?.currentTestId === def.id ? 'RUNNING' : (res?.status ?? 'NOT TESTED')
                const isExpanded = expandedTestId === def.id

                return (
                  <div key={def.id} className="rounded border border-zinc-800/80 bg-zinc-900/60">
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(status)}`}
                          >
                            {status}
                          </span>
                          <span className="truncate font-medium text-zinc-200">{def.name}</span>
                          {res && (
                            <span className="text-[10px] text-zinc-500">
                              {res.testMethod} · {res.durationMs}ms
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {def.id === 'rc4-offline-manual-checklist' && (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => void handleConfirmOffline('PASS')}
                              className="cursor-pointer rounded bg-emerald-600/80 px-1.5 py-0.5 text-[10px] text-white"
                            >
                              Confirm Offline OK
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleConfirmOffline('FAIL')}
                              className="cursor-pointer rounded bg-rose-600/80 px-1.5 py-0.5 text-[10px] text-white"
                            >
                              Fail
                            </button>
                          </div>
                        )}
                        {!def.isInteractive && (
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => void handleRun('single', def.id)}
                            className="cursor-pointer rounded border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
                          >
                            Run
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedTestId(isExpanded ? null : def.id)}
                          className="cursor-pointer rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                        >
                          {isExpanded ? 'Hide' : 'Details'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="space-y-1 border-t border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-300">
                        <div>
                          <span className="text-zinc-500">Description: </span>
                          {def.description}
                        </div>
                        <div>
                          <span className="text-zinc-500">Expected: </span>
                          {def.expectedBehavior}
                        </div>
                        <div>
                          <span className="text-zinc-500">Actual: </span>
                          {res?.actualBehavior ?? 'Not yet executed.'}
                        </div>
                        {res?.failureStage && (
                          <div className="text-rose-300">Failure Stage: {res.failureStage}</div>
                        )}
                        {res?.errorDetails && (
                          <div className="text-rose-300">Error: {res.errorDetails}</div>
                        )}
                        {res?.suggestedResolution && (
                          <div className="text-amber-300">
                            Suggested Action: {res.suggestedResolution}
                          </div>
                        )}
                        {def.id === 'rc4-offline-manual-checklist' && (
                          <div className="text-zinc-400">
                            Disconnect your internet connection first, verify Bible, Songs, Media,
                            and Presentations work offline, then click Confirm Offline OK.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}

      {/* macOS Presentation Diagnostics */}
      {macDiag && (
        <div className="space-y-2.5 rounded-lg border border-zinc-800 bg-zinc-950/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-zinc-100">
                MACOS PRESENTATION DIAGNOSTICS
              </div>
              <div className="text-[11px] text-zinc-400">
                {macDiag.platform} ({macDiag.arch})
                {macDiag.macOSVersion ? ` · macOS ${macDiag.macOSVersion}` : ''} · Electron{' '}
                {macDiag.electronVersion}
                {macDiag.isRosetta === true ? ' · Rosetta 2' : ''}
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={macDiagBusy}
                onClick={async () => {
                  setMacDiagBusy(true)
                  try {
                    setMacDiag(await window.api.getMacOSPresentationDiagnostics())
                  } finally {
                    setMacDiagBusy(false)
                  }
                }}
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
              >
                {macDiagBusy ? 'Refreshing...' : 'Refresh'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(buildMacOSPresentationReport(macDiag))
                  setMacDiagCopied(true)
                  setTimeout(() => setMacDiagCopied(false), 2000)
                }}
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
              >
                {macDiagCopied ? 'Copied!' : 'Copy macOS Diagnostic Report'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded border border-zinc-800 bg-zinc-900/60 p-2">
              <div className="font-semibold text-zinc-300">GPU &amp; RENDERING</div>
              <div className="mt-1 text-zinc-400">
                Hardware Accel:{' '}
                <span
                  className={
                    macDiag.hardwareAccelerationEnabled ? 'text-emerald-300' : 'text-amber-300'
                  }
                >
                  {macDiag.hardwareAccelerationEnabled ? 'Enabled' : 'Software Fallback'}
                </span>
              </div>
              <div className="truncate text-zinc-400">
                Compositing: {macDiag.gpuFeatureStatus?.gpu_compositing ?? 'Unavailable'}
              </div>
              <div className="truncate text-zinc-400">
                Video Decode: {macDiag.gpuFeatureStatus?.video_decode ?? 'Unavailable'}
              </div>
              <div className="truncate text-zinc-400">
                GPU Info: {macDiag.gpuInfoSummary ?? 'Unavailable'}
              </div>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-900/60 p-2">
              <div className="font-semibold text-zinc-300">OUTPUT WINDOW</div>
              <div className="mt-1 text-zinc-400">
                Strategy: {macDiag.presentationWindow.strategy}
              </div>
              <div className="text-zinc-400">
                Fullscreen:{' '}
                {macDiag.presentationWindow.isFullScreen
                  ? 'native'
                  : macDiag.presentationWindow.isSimpleFullScreen
                    ? 'simple'
                    : 'off'}
              </div>
              <div className="text-zinc-400">
                Bounds:{' '}
                {macDiag.presentationWindow.bounds
                  ? `${macDiag.presentationWindow.bounds.width}×${macDiag.presentationWindow.bounds.height} @ (${macDiag.presentationWindow.bounds.x},${macDiag.presentationWindow.bounds.y})`
                  : 'Not open'}
              </div>
              <div className="text-zinc-400">
                Output: {macDiag.outputResolution ?? 'Unavailable'} (scale{' '}
                {macDiag.displayScaleFactor ?? 'n/a'}) · Transition:{' '}
                {macDiag.activeTransition ?? 'None'}
              </div>
            </div>
          </div>

          <div className="text-[11px] text-zinc-400">
            Renderer Errors: {macDiag.rendererErrors.length} · GPU Process Errors:{' '}
            {macDiag.gpuErrors.length}
          </div>

          {macDiag.warnings.length > 0 && (
            <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
              {macDiag.warnings.join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Development-Only Presentation Troubleshooting Mode */}
      {troubleshooting && window.api.setTroubleshootingConfig && (
        <div className="space-y-2.5 rounded-lg border border-amber-500/30 bg-zinc-950/70 p-3">
          <div>
            <div className="text-xs font-semibold text-amber-300">
              PRESENTATION TROUBLESHOOTING (DEV ONLY)
            </div>
            <div className="text-[11px] text-zinc-400">
              Controlled A/B testing for macOS flickering. Never alters production defaults.
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-200">
            <label className="flex cursor-pointer items-center gap-2 rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-2">
              <input
                type="checkbox"
                checked={troubleshooting.softwareRendering}
                onChange={async (e) => {
                  const next = await window.api.setTroubleshootingConfig?.({
                    softwareRendering: e.target.checked
                  })
                  if (next) setTroubleshooting(next)
                }}
              />
              <span>Software rendering (requires restart)</span>
            </label>
            <label className="flex items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-2">
              <span>Fullscreen mode</span>
              <select
                value={troubleshooting.fullscreenStrategy}
                onChange={async (e) => {
                  const val = e.target.value === 'native' ? 'native' : 'borderless'
                  const next = await window.api.setTroubleshootingConfig?.({
                    fullscreenStrategy: val
                  })
                  if (next) setTroubleshooting(next)
                }}
                className="rounded border border-zinc-700 bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-200"
              >
                <option value="borderless">Borderless</option>
                <option value="native">Native (simpleFullscreen)</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-2">
              <input
                type="checkbox"
                checked={troubleshooting.transitionsEnabled}
                onChange={async (e) => {
                  const next = await window.api.setTroubleshootingConfig?.({
                    transitionsEnabled: e.target.checked
                  })
                  if (next) setTroubleshooting(next)
                }}
              />
              <span>Transitions enabled</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded border border-zinc-800 bg-zinc-900/60 px-2.5 py-2">
              <input
                type="checkbox"
                checked={troubleshooting.videoBackgroundsEnabled}
                onChange={async (e) => {
                  const next = await window.api.setTroubleshootingConfig?.({
                    videoBackgroundsEnabled: e.target.checked
                  })
                  if (next) setTroubleshooting(next)
                }}
              />
              <span>Video backgrounds enabled</span>
            </label>
          </div>
        </div>
      )}

      {/* Development-Only Cross-Platform Compatibility Section */}
      {compat && (
        <div className="space-y-3 rounded-lg border border-sky-500/30 bg-zinc-950/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-sky-300">
                DEVELOPMENT COMPATIBILITY (Commit {compat.commitSha}
                {compat.isStale ? ' · STALE' : ''})
              </div>
              <div className="text-[11px] text-zinc-400">
                Release Readiness:{' '}
                <span
                  className={
                    compat.releaseReadiness === 'READY'
                      ? 'font-semibold text-emerald-300'
                      : compat.releaseReadiness === 'BLOCKED'
                        ? 'font-semibold text-rose-300'
                        : 'font-semibold text-amber-300'
                  }
                >
                  {compat.releaseReadiness}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={compatBusy}
                onClick={async () => {
                  if (!window.api.runLocalPreflight) return
                  setCompatBusy(true)
                  try {
                    setCompat(await window.api.runLocalPreflight())
                  } finally {
                    setCompatBusy(false)
                  }
                }}
                className="cursor-pointer rounded bg-sky-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {compatBusy ? 'Running...' : 'Run Local Preflight'}
              </button>
              <button
                type="button"
                disabled={compatBusy}
                onClick={async () => {
                  if (!window.api.validateDependencies) return
                  setCompatBusy(true)
                  try {
                    setCompat(await window.api.validateDependencies())
                  } finally {
                    setCompatBusy(false)
                  }
                }}
                className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
              >
                Validate Dependencies
              </button>
              <button
                type="button"
                disabled={compatBusy}
                onClick={async () => {
                  if (!window.api.repairDependencyLockfile) return
                  setCompatBusy(true)
                  try {
                    setCompat(await window.api.repairDependencyLockfile())
                  } finally {
                    setCompatBusy(false)
                  }
                }}
                className="cursor-pointer rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
              >
                Fix Dependency Lockfile
              </button>
              <button
                type="button"
                onClick={() => void window.api.openCiResults?.()}
                className="cursor-pointer rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                Open CI Results
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(buildCompatibilityReport(compat))
                  setCompatCopied(true)
                  setTimeout(() => setCompatCopied(false), 2000)
                }}
                className="cursor-pointer rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                {compatCopied ? 'Copied!' : 'Copy Compatibility Report'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="rounded border border-zinc-800 bg-zinc-900/70 p-2">
              <div className="font-semibold text-zinc-300">DEPENDENCIES</div>
              <div className="mt-1 text-zinc-400">Lockfile: {compat.lockStatus}</div>
              <div className="text-zinc-400">Node: {compat.nodeVersion}</div>
              <div className="text-zinc-400">npm: {compat.npmVersion}</div>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-900/70 p-2">
              <div className="font-semibold text-zinc-300">WINDOWS</div>
              <div className="mt-1 text-zinc-400">Local: {compat.windows.localAnalysis}</div>
              <div className="text-zinc-400">CI: {compat.windows.ciResult}</div>
              <div className="text-zinc-400">Build: {compat.windows.buildResult}</div>
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-900/70 p-2">
              <div className="font-semibold text-zinc-300">MACOS</div>
              <div className="mt-1 text-zinc-400">Static: {compat.macos.localAnalysis}</div>
              <div className="text-zinc-400">CI: {compat.macos.ciResult}</div>
              <div className="text-zinc-400">Build: {compat.macos.buildResult}</div>
            </div>
          </div>

          {compat.lastRepairMessage && (
            <div className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] text-zinc-300">
              {compat.lastRepairMessage}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
