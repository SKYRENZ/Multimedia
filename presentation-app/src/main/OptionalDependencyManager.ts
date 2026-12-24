import { app, type BrowserWindow } from 'electron'
import { execFile } from 'child_process'
import { createHash } from 'crypto'
import { createWriteStream, existsSync } from 'fs'
import {
  access,
  chmod,
  constants,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  statfs,
  writeFile
} from 'fs/promises'
import https from 'https'
import http from 'http'
import { join } from 'path'
import { promisify } from 'util'
import { IPC_CHANNELS } from '../shared/ipc'
import type {
  OptionalDependenciesSnapshot,
  OptionalDependencyActionResult,
  OptionalDependencyId,
  OptionalDependencyInstallSource,
  OptionalDependencyState
} from '../shared/types'

const execFileAsync = promisify(execFile)

interface DependencyManifestEntry {
  version: string
  sha256: string | null
  executablePath: string
  installedAt: number
  lastValidatedAt: number
}

interface DependencyManifest {
  schemaVersion: number
  entries: Partial<Record<OptionalDependencyId, DependencyManifestEntry>>
}

const LO_VERSION = '25.8.7'
const POPPLER_WIN_VERSION = '24.08.0-0'

const MIN_DISK_BYTES: Record<OptionalDependencyId, number> = {
  libreoffice: 1_500 * 1024 * 1024, // ~1.5 GB headroom for MSI + extraction
  poppler: 150 * 1024 * 1024 // ~150 MB headroom
}

const APPROX_DOWNLOAD_BYTES: Record<OptionalDependencyId, number> = {
  libreoffice: 360 * 1024 * 1024,
  poppler: 16 * 1024 * 1024
}

export interface ResolvedExecutable {
  path: string | null
  source: OptionalDependencyInstallSource
  version: string | null
}

/**
 * Manages optional, large offline PowerPoint converter dependencies (LibreOffice & Poppler).
 *
 * Stores versioned installations under `<userData>/dependencies/<id>/<version>/` so
 * normal application updates never delete or re-download already-installed converters.
 * Resolution order:
 *   1. Valid userData-managed installation
 *   2. Existing bundled converter installation (backward compatibility)
 *   3. System-installed executable fallback
 */
export class OptionalDependencyManager {
  private readonly rootDir: string
  private readonly tempDir: string
  private readonly manifestPath: string
  private manifest: DependencyManifest = { schemaVersion: 1, entries: {} }
  private states: Record<OptionalDependencyId, OptionalDependencyState>
  private activeControllers: Partial<Record<OptionalDependencyId, AbortController>> = {}
  private initialized = false

  constructor(private readonly getMainWindow: () => BrowserWindow | null) {
    this.rootDir = join(app.getPath('userData'), 'dependencies')
    this.tempDir = join(this.rootDir, '.tmp')
    this.manifestPath = join(this.rootDir, 'manifest.json')
    this.states = {
      libreoffice: this.createBaseState('libreoffice'),
      poppler: this.createBaseState('poppler')
    }
  }

  public getStorageRoot(): string {
    return this.rootDir
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return
    this.initialized = true
    await mkdir(this.rootDir, { recursive: true })
    await this.loadManifest()
    await this.validateAll()
  }

  public getSnapshot(): OptionalDependenciesSnapshot {
    const deps = [this.states.libreoffice, this.states.poppler].map((d) => ({ ...d }))
    const isBusy = deps.some((d) => d.status === 'downloading' || d.status === 'installing')
    return {
      storageRoot: this.rootDir,
      dependencies: deps,
      isBusy
    }
  }

  public async resolveLibreOffice(): Promise<ResolvedExecutable> {
    const managed = this.manifest.entries.libreoffice
    if (managed && (await this.isFileAccessible(managed.executablePath))) {
      return { path: managed.executablePath, source: 'managed', version: managed.version }
    }

    // Check versioned userData directory even if manifest was missing
    const managedDirCandidate = this.getLibreOfficeExePath(
      join(this.rootDir, 'libreoffice', LO_VERSION)
    )
    if (await this.isFileAccessible(managedDirCandidate)) {
      return { path: managedDirCandidate, source: 'managed', version: LO_VERSION }
    }

    // Backward compatibility: bundled converters
    for (const root of this.getBundledConvertersRoots()) {
      const candidate = this.getLibreOfficeExePath(join(root, 'libreoffice'))
      if (await this.isFileAccessible(candidate)) {
        return { path: candidate, source: 'bundled', version: null }
      }
    }

    // System fallback
    const systemCandidates =
      process.platform === 'win32'
        ? [
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
          ]
        : process.platform === 'darwin'
          ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice']
          : ['/usr/bin/soffice', '/usr/local/bin/soffice']

    for (const candidate of systemCandidates) {
      if (await this.isFileAccessible(candidate)) {
        return { path: candidate, source: 'system', version: null }
      }
    }

    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which'
      const { stdout } = await execFileAsync(cmd, ['soffice'])
      const firstLine = stdout.split(/\r?\n/)[0]?.trim()
      if (firstLine && (await this.isFileAccessible(firstLine))) {
        return { path: firstLine, source: 'system', version: null }
      }
    } catch {
      // Not on PATH
    }

    return { path: null, source: 'none', version: null }
  }

  public async resolvePoppler(): Promise<ResolvedExecutable> {
    const managed = this.manifest.entries.poppler
    if (managed && (await this.isFileAccessible(managed.executablePath))) {
      return { path: managed.executablePath, source: 'managed', version: managed.version }
    }

    const managedDirCandidate = this.getPopplerExePath(
      join(this.rootDir, 'poppler', POPPLER_WIN_VERSION)
    )
    if (await this.isFileAccessible(managedDirCandidate)) {
      return { path: managedDirCandidate, source: 'managed', version: POPPLER_WIN_VERSION }
    }

    // Backward compatibility: bundled converters
    for (const root of this.getBundledConvertersRoots()) {
      const candidate = this.getPopplerExePath(join(root, 'poppler'))
      if (await this.isFileAccessible(candidate)) {
        return { path: candidate, source: 'bundled', version: null }
      }
    }

    // System fallback
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which'
      const { stdout } = await execFileAsync(cmd, ['pdftoppm'])
      const firstLine = stdout.split(/\r?\n/)[0]?.trim()
      if (firstLine && (await this.isFileAccessible(firstLine))) {
        return { path: firstLine, source: 'system', version: null }
      }
    } catch {
      // Not on PATH
    }

    return { path: null, source: 'none', version: null }
  }

  public async validateAll(): Promise<OptionalDependenciesSnapshot> {
    const now = Date.now()

    const lo = await this.resolveLibreOffice()
    this.states.libreoffice = {
      ...this.states.libreoffice,
      status: lo.path
        ? 'installed'
        : this.states.libreoffice.status === 'failed'
          ? 'failed'
          : 'not-installed',
      source: lo.source,
      executablePath: lo.path,
      installedVersion: lo.version,
      lastValidatedAt: lo.path ? now : this.states.libreoffice.lastValidatedAt,
      updateAvailable: lo.source === 'managed' && lo.version !== null && lo.version !== LO_VERSION
    }

    const poppler = await this.resolvePoppler()
    this.states.poppler = {
      ...this.states.poppler,
      status: poppler.path
        ? 'installed'
        : this.states.poppler.status === 'failed'
          ? 'failed'
          : 'not-installed',
      source: poppler.source,
      executablePath: poppler.path,
      installedVersion: poppler.version,
      lastValidatedAt: poppler.path ? now : this.states.poppler.lastValidatedAt,
      updateAvailable:
        process.platform === 'win32' &&
        poppler.source === 'managed' &&
        poppler.version !== null &&
        poppler.version !== POPPLER_WIN_VERSION
    }

    this.broadcast()
    return this.getSnapshot()
  }

  public async install(
    id: OptionalDependencyId,
    customUrl?: string | null
  ): Promise<OptionalDependencyActionResult> {
    if (this.activeControllers[id]) {
      return {
        ok: false,
        error: `${this.states[id].name} is already being downloaded or installed.`,
        snapshot: this.getSnapshot()
      }
    }

    const targetVersion = id === 'libreoffice' ? LO_VERSION : POPPLER_WIN_VERSION
    if (id === 'poppler' && process.platform !== 'win32' && !customUrl) {
      const error =
        'Automatic Poppler download is configured for Windows x64. On macOS/Linux, install Poppler via Homebrew (brew install poppler) or provide a compatible HTTPS archive URL.'
      this.states[id] = { ...this.states[id], status: 'failed', lastError: error }
      this.broadcast()
      return { ok: false, error, snapshot: this.getSnapshot() }
    }

    // Check storage writability & disk headroom before downloading
    try {
      await mkdir(this.tempDir, { recursive: true })
      const probe = join(this.tempDir, `.probe-${Date.now()}`)
      await writeFile(probe, 'ok', 'utf-8')
      await rm(probe, { force: true })
      const fsInfo = await statfs(this.rootDir)
      const freeBytes = Number(fsInfo.bavail) * Number(fsInfo.bsize)
      if (freeBytes < MIN_DISK_BYTES[id]) {
        const neededMb = Math.round(MIN_DISK_BYTES[id] / (1024 * 1024))
        const freeMb = Math.round(freeBytes / (1024 * 1024))
        const error = `Insufficient disk space: ${freeMb} MB free, at least ${neededMb} MB required.`
        this.states[id] = { ...this.states[id], status: 'failed', lastError: error }
        this.broadcast()
        return { ok: false, error, snapshot: this.getSnapshot() }
      }
    } catch (err) {
      const error = `Dependency storage is not writable: ${err instanceof Error ? err.message : String(err)}`
      this.states[id] = { ...this.states[id], status: 'failed', lastError: error }
      this.broadcast()
      return { ok: false, error, snapshot: this.getSnapshot() }
    }

    const controller = new AbortController()
    this.activeControllers[id] = controller

    const stagingDir = join(this.tempDir, `${id}-${targetVersion}-${Date.now()}`)
    const archiveExt =
      id === 'libreoffice' ? (process.platform === 'darwin' ? '.dmg' : '.msi') : '.zip'
    const archivePath = join(stagingDir, `${id}-${targetVersion}${archiveExt}`)

    this.states[id] = {
      ...this.states[id],
      status: 'downloading',
      downloadedBytes: 0,
      progressPercent: 0,
      lastError: null
    }
    this.broadcast()

    try {
      await mkdir(stagingDir, { recursive: true })
      const { downloadUrl, sha256Url } = this.getDownloadUrls(id, customUrl)

      let expectedSha256: string | null = null
      if (sha256Url) {
        const shaText = await this.fetchText(sha256Url, controller.signal)
        const parsed = shaText.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
        if (!/^[0-9a-f]{64}$/.test(parsed)) {
          throw new Error('Failed to parse official SHA-256 checksum for verification.')
        }
        expectedSha256 = parsed
      }

      await this.downloadFile(downloadUrl, archivePath, controller.signal, (downloaded, total) => {
        const percent = total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 0
        this.states[id] = {
          ...this.states[id],
          downloadedBytes: downloaded,
          downloadSizeBytes: total > 0 ? total : this.states[id].downloadSizeBytes,
          progressPercent: percent
        }
        this.broadcast()
      })

      const actualSha256 = await this.computeSha256(archivePath)
      if (expectedSha256 && actualSha256 !== expectedSha256) {
        throw new Error(
          `SHA-256 checksum mismatch. Expected ${expectedSha256.slice(0, 12)}..., got ${actualSha256.slice(0, 12)}...`
        )
      }

      this.states[id] = {
        ...this.states[id],
        status: 'installing',
        progressPercent: 100
      }
      this.broadcast()

      const extractDir = join(stagingDir, 'extracted')
      await mkdir(extractDir, { recursive: true })

      if (id === 'libreoffice') {
        if (process.platform === 'win32') {
          const logPath = join(stagingDir, 'msiexec-install.log')
          await execFileAsync(
            'msiexec.exe',
            ['/a', `"${archivePath}"`, '/qn', `TARGETDIR="${extractDir}"`, '/l*v', `"${logPath}"`],
            { windowsVerbatimArguments: true }
          )
        } else if (process.platform === 'darwin') {
          const mountPoint = join(stagingDir, 'lo-mount')
          await mkdir(mountPoint, { recursive: true })
          await execFileAsync('hdiutil', [
            'attach',
            archivePath,
            '-nobrowse',
            '-readonly',
            '-mountpoint',
            mountPoint
          ])
          try {
            await execFileAsync('ditto', [
              join(mountPoint, 'LibreOffice.app'),
              join(extractDir, 'LibreOffice.app')
            ])
          } finally {
            await execFileAsync('hdiutil', ['detach', mountPoint, '-quiet']).catch(() => {})
          }
          // Verify macOS bundle signature without bypassing Gatekeeper
          await execFileAsync('codesign', [
            '--verify',
            '--deep',
            '--strict',
            join(extractDir, 'LibreOffice.app')
          ])
        } else {
          throw new Error('Automatic LibreOffice extraction is supported on Windows and macOS.')
        }
      } else {
        if (process.platform === 'win32') {
          await execFileAsync('powershell.exe', [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-Command',
            `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`
          ])
        } else {
          await execFileAsync('unzip', ['-q', archivePath, '-d', extractDir])
        }
      }

      // Locate extracted root containing the expected executable
      const resolvedRoot = await this.findExtractedRoot(id, extractDir)
      if (!resolvedRoot) {
        throw new Error(`Extracted ${this.states[id].name} archive is incomplete or invalid.`)
      }

      // Atomic swap into versioned directory so previous working versions remain safe
      const parentDir = join(this.rootDir, id)
      const finalDir = join(parentDir, targetVersion)
      const backupDir = join(parentDir, `${targetVersion}.bak-${Date.now()}`)
      await mkdir(parentDir, { recursive: true })

      let hadExisting = false
      if (existsSync(finalDir)) {
        hadExisting = true
        await rename(finalDir, backupDir)
      }

      try {
        await rename(resolvedRoot, finalDir)
        const finalExe =
          id === 'libreoffice'
            ? this.getLibreOfficeExePath(finalDir)
            : this.getPopplerExePath(finalDir)
        if (!(await this.isFileAccessible(finalExe))) {
          throw new Error(`Expected executable missing after install: ${finalExe}`)
        }
        if (process.platform !== 'win32') {
          await chmod(finalExe, 0o755).catch(() => {})
        }

        if (hadExisting) {
          await rm(backupDir, { recursive: true, force: true }).catch(() => {})
        }

        const now = Date.now()
        this.manifest.entries[id] = {
          version: targetVersion,
          sha256: actualSha256,
          executablePath: finalExe,
          installedAt: now,
          lastValidatedAt: now
        }
        await this.saveManifest()
      } catch (swapError) {
        // Restore previous working installation if validation/swap failed
        await rm(finalDir, { recursive: true, force: true }).catch(() => {})
        if (hadExisting && existsSync(backupDir)) {
          await rename(backupDir, finalDir).catch(() => {})
        }
        throw swapError
      }

      await this.validateAll()
      return { ok: true, snapshot: this.getSnapshot() }
    } catch (err) {
      const isAbort =
        controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')
      const message = isAbort
        ? 'Download canceled.'
        : err instanceof Error
          ? err.message
          : String(err)

      this.states[id] = {
        ...this.states[id],
        status: isAbort ? 'not-installed' : 'failed',
        lastError: isAbort ? null : message,
        progressPercent: 0
      }
      await this.validateAll()
      return {
        ok: false,
        canceled: isAbort,
        error: isAbort ? undefined : message,
        snapshot: this.getSnapshot()
      }
    } finally {
      delete this.activeControllers[id]
      await rm(stagingDir, { recursive: true, force: true }).catch(() => {})
    }
  }

  public cancel(id: OptionalDependencyId): void {
    const controller = this.activeControllers[id]
    if (controller) {
      controller.abort()
    }
  }

  public dispose(): void {
    for (const id of Object.keys(this.activeControllers) as OptionalDependencyId[]) {
      this.activeControllers[id]?.abort()
    }
    this.activeControllers = {}
  }

  private getDownloadUrls(
    id: OptionalDependencyId,
    customUrl?: string | null
  ): { downloadUrl: string; sha256Url: string | null } {
    if (customUrl && customUrl.trim().length > 0) {
      const parsed = new URL(customUrl.trim())
      if (parsed.protocol !== 'https:') {
        throw new Error('Custom dependency download URL must use HTTPS.')
      }
      return { downloadUrl: parsed.toString(), sha256Url: null }
    }

    if (id === 'libreoffice') {
      if (process.platform === 'win32') {
        const base = `https://download.documentfoundation.org/libreoffice/stable/${LO_VERSION}/win/x86_64/LibreOffice_${LO_VERSION}_Win_x86-64.msi`
        return { downloadUrl: base, sha256Url: `${base}.sha256` }
      }
      if (process.platform === 'darwin') {
        const archDir = process.arch === 'arm64' ? 'aarch64' : 'x86_64'
        const dmgArch = process.arch === 'arm64' ? 'aarch64' : 'x86-64'
        const base = `https://download.documentfoundation.org/libreoffice/stable/${LO_VERSION}/mac/${archDir}/LibreOffice_${LO_VERSION}_MacOS_${dmgArch}.dmg`
        return { downloadUrl: base, sha256Url: `${base}.sha256` }
      }
      throw new Error('Automatic LibreOffice download is not configured for this platform.')
    }

    return {
      downloadUrl: `https://github.com/oschwartz10612/poppler-windows/releases/download/v${POPPLER_WIN_VERSION}/Release-${POPPLER_WIN_VERSION}.zip`,
      sha256Url: null
    }
  }

  private async findExtractedRoot(
    id: OptionalDependencyId,
    extractDir: string
  ): Promise<string | null> {
    const directExe =
      id === 'libreoffice'
        ? this.getLibreOfficeExePath(extractDir)
        : this.getPopplerExePath(extractDir)
    if (await this.isFileAccessible(directExe)) {
      return extractDir
    }

    const entries = await readdir(extractDir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const candidateDir = join(extractDir, entry.name)
      const exe =
        id === 'libreoffice'
          ? this.getLibreOfficeExePath(candidateDir)
          : this.getPopplerExePath(candidateDir)
      if (await this.isFileAccessible(exe)) {
        return candidateDir
      }
    }
    return null
  }

  private getBundledConvertersRoots(): string[] {
    const platformSubdir =
      process.platform === 'win32'
        ? 'win'
        : process.platform === 'darwin'
          ? 'mac'
          : process.platform
    if (app.isPackaged) {
      return [
        join(process.resourcesPath, 'converters'),
        join(process.resourcesPath, 'converters', platformSubdir)
      ]
    }
    return [
      join(__dirname, '../../resources/converters', platformSubdir),
      join(__dirname, '../../resources/converters')
    ]
  }

  private getLibreOfficeExePath(root: string): string {
    if (process.platform === 'win32') return join(root, 'program', 'soffice.exe')
    if (process.platform === 'darwin') {
      return join(root, 'LibreOffice.app', 'Contents', 'MacOS', 'soffice')
    }
    return join(root, 'program', 'soffice')
  }

  private getPopplerExePath(root: string): string {
    if (process.platform === 'win32') return join(root, 'Library', 'bin', 'pdftoppm.exe')
    return join(root, 'bin', 'pdftoppm')
  }

  private async isFileAccessible(filePath: string): Promise<boolean> {
    try {
      const st = await stat(filePath)
      if (!st.isFile() || st.size === 0) return false
      const mode = process.platform === 'win32' ? constants.F_OK : constants.X_OK
      await access(filePath, mode)
      return true
    } catch {
      return false
    }
  }

  private async computeSha256(filePath: string): Promise<string> {
    const data = await readFile(filePath)
    return createHash('sha256').update(data).digest('hex').toLowerCase()
  }

  private fetchText(url: string, signal: AbortSignal, redirects = 0): Promise<string> {
    if (redirects > 5) return Promise.reject(new Error('Too many redirects.'))
    return new Promise((resolve, reject) => {
      const client = url.startsWith('https:') ? https : http
      const req = client.get(url, { signal }, (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume()
          resolve(
            this.fetchText(new URL(res.headers.location, url).toString(), signal, redirects + 1)
          )
          return
        }
        if (res.statusCode !== 200) {
          res.resume()
          reject(new Error(`HTTP ${res.statusCode} fetching checksum`))
          return
        }
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
        res.on('error', reject)
      })
      req.on('error', reject)
    })
  }

  private downloadFile(
    url: string,
    destPath: string,
    signal: AbortSignal,
    onProgress: (downloaded: number, total: number) => void,
    redirects = 0
  ): Promise<void> {
    if (redirects > 5) return Promise.reject(new Error('Too many redirects.'))
    return new Promise((resolve, reject) => {
      const client = url.startsWith('https:') ? https : http
      const req = client.get(url, { signal }, (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.resume()
          resolve(
            this.downloadFile(
              new URL(res.headers.location, url).toString(),
              destPath,
              signal,
              onProgress,
              redirects + 1
            )
          )
          return
        }
        if (res.statusCode !== 200) {
          res.resume()
          reject(new Error(`HTTP ${res.statusCode} downloading archive`))
          return
        }
        const total = Number(res.headers['content-length'] ?? 0)
        let downloaded = 0
        let lastEmit = 0
        const out = createWriteStream(destPath)
        res.on('data', (chunk: Buffer) => {
          downloaded += chunk.length
          const now = Date.now()
          if (now - lastEmit >= 200 || downloaded === total) {
            lastEmit = now
            onProgress(downloaded, total)
          }
        })
        res.pipe(out)
        out.on('finish', () => {
          out.close()
          resolve()
        })
        out.on('error', reject)
        res.on('error', reject)
      })
      req.on('error', reject)
    })
  }

  private createBaseState(id: OptionalDependencyId): OptionalDependencyState {
    if (id === 'libreoffice') {
      return {
        id: 'libreoffice',
        name: 'LibreOffice',
        description:
          'Converts PowerPoint (.pptx) presentations to PDF for offline slide rendering.',
        status: 'not-installed',
        source: 'none',
        targetVersion: LO_VERSION,
        installedVersion: null,
        executablePath: null,
        downloadSizeBytes: APPROX_DOWNLOAD_BYTES.libreoffice,
        downloadedBytes: 0,
        progressPercent: 0,
        lastValidatedAt: null,
        lastError: null,
        updateAvailable: false,
        supportedOnPlatform: process.platform === 'win32' || process.platform === 'darwin'
      }
    }
    return {
      id: 'poppler',
      name: 'Poppler (pdftoppm)',
      description: 'Rasterizes converted PDF slides into high-resolution PNG images.',
      status: 'not-installed',
      source: 'none',
      targetVersion: POPPLER_WIN_VERSION,
      installedVersion: null,
      executablePath: null,
      downloadSizeBytes: APPROX_DOWNLOAD_BYTES.poppler,
      downloadedBytes: 0,
      progressPercent: 0,
      lastValidatedAt: null,
      lastError: null,
      updateAvailable: false,
      supportedOnPlatform: process.platform === 'win32'
    }
  }

  private async loadManifest(): Promise<void> {
    try {
      const raw = await readFile(this.manifestPath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<DependencyManifest>
      if (parsed && typeof parsed === 'object' && parsed.entries) {
        this.manifest = { schemaVersion: 1, entries: parsed.entries }
      }
    } catch {
      this.manifest = { schemaVersion: 1, entries: {} }
    }
  }

  private async saveManifest(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    const tmp = `${this.manifestPath}.tmp`
    await writeFile(tmp, JSON.stringify(this.manifest, null, 2), 'utf-8')
    await rename(tmp, this.manifestPath)
  }

  private broadcast(): void {
    const win = this.getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.DEPS_STATE_CHANGED, this.getSnapshot())
    }
  }
}
