/**
 * Supported slide types.
 * Phases 1-7 implement 'blank', 'text', and 'bible'.
 */
export type SlideType = 'blank' | 'text' | 'bible'

export type FontFamily = 'Arial' | 'Georgia' | 'Times New Roman' | 'Verdana' | 'Tahoma'

export type FontWeight = 'normal' | 'bold'

export type HorizontalAlign = 'left' | 'center' | 'right'

export type VerticalAlign = 'top' | 'center' | 'bottom'

export type BackgroundType = 'solid' | 'image' | 'video'

export type BackgroundFit = 'cover' | 'contain' | 'stretch'

export interface BackgroundOverlay {
  enabled: boolean
  color: string
  opacity: number
}

export interface SlideBackground {
  type: BackgroundType
  color: string
  imageAssetId: string | null
  fit: BackgroundFit
  imageOpacity: number
  overlay: BackgroundOverlay
}

export type TransitionEffect = 'none' | 'fade' | 'push' | 'wipe' | 'zoom'

export type TransitionDirection = 'left' | 'right' | 'up' | 'down'

export interface SlideTransition {
  effect: TransitionEffect
  durationMs: number
  direction: TransitionDirection
}

export type ShapeType = 'rectangle' | 'rounded-rectangle' | 'ellipse' | 'line'

export interface SlideElementBase {
  id: string
  type: 'text' | 'image' | 'shape' | 'timer'
  name: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  zIndex: number
  locked: boolean
  visible: boolean
  opacity: number
}

export interface TextSlideElement extends SlideElementBase {
  type: 'text'
  text: string
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  textColor: string
  horizontalAlign: HorizontalAlign
  verticalAlign: VerticalAlign
  lineHeight: number
  textShadow: boolean
  hasCustomStyleOverride?: boolean
}

export interface ImageSlideElement extends SlideElementBase {
  type: 'image'
  imageAssetId: string
  fit: BackgroundFit
  lockAspectRatio: boolean
  aspectRatio?: number | null
}

export interface ShapeSlideElement extends SlideElementBase {
  type: 'shape'
  shapeType: ShapeType
  fillColor: string
  borderColor: string
  borderWidth: number
  borderRadius: number
}

export interface TimerSlideElement extends SlideElementBase {
  type: 'timer'
  durationSeconds: number
  showHours: boolean
  autoStartOnLive: boolean
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  textColor: string
  horizontalAlign: HorizontalAlign
  verticalAlign: VerticalAlign
  textShadow: boolean
}

export type SlideElement =
  TextSlideElement | ImageSlideElement | ShapeSlideElement | TimerSlideElement

export interface BlankSlide {
  id: string
  type: 'blank'
  label?: string
  background: SlideBackground
  transition?: SlideTransition
  elements?: SlideElement[]
  pptxSource?: {
    presentationId: string
    slideNumber: number
    aspectRatio: string
  }
}

export interface SongSlideSource {
  songId: string
  sectionId: string
  sectionLabel?: string
  partIndex?: number
  totalParts?: number
  isTitleSlide?: boolean
}

export type SectionSplitMode = 'new-slide' | 'continue-if-fits' | 'keep-whole'

export interface LyricsSplitOptions {
  enabled: boolean
  maxLinesPerSlide: number
  maxCharsPerSlide: number
  sectionMode: SectionSplitMode
  preserveSectionBoundaries: boolean
}

export interface SlideTemplate {
  id: string
  name: string
  category: 'lyrics' | 'scripture'
  description: string
  isBuiltIn: boolean
  style: SlideStyle
  showReference?: boolean
  showTranslation?: boolean
  createdAt: number
  updatedAt: number
}

export interface CountdownTimerConfig {
  enabled: boolean
  durationSeconds: number
  showHours: boolean
  autoStartOnLive: boolean
}

export type CountdownTimerAction = 'start' | 'pause' | 'resume' | 'reset'

export interface CountdownTimerRuntime {
  slideId: string
  status: 'stopped' | 'running' | 'paused'
  remainingMs: number
  updatedAt: number
}

export interface TextSlide {
  id: string
  type: 'text'
  label?: string
  background: SlideBackground
  text: string
  textColor: string
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  horizontalAlign: HorizontalAlign
  verticalAlign: VerticalAlign
  lineHeight?: number
  paragraphSpacing?: number
  textShadow?: boolean
  marginX?: number
  marginY?: number
  maxWidthPercent?: number
  hasCustomStyleOverride?: boolean
  hasLyricEdits?: boolean
  transition?: SlideTransition
  elements?: SlideElement[]
  source?: SongSlideSource
  timer?: CountdownTimerConfig
}

export interface BibleSlide {
  id: string
  type: 'bible'
  label?: string
  background: SlideBackground
  translationId: string
  translationAbbr: string
  bookId: string
  bookName: string
  chapter: number
  startVerse: number
  endVerse: number
  referenceLabel: string
  text: string
  textColor: string
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  horizontalAlign: HorizontalAlign
  verticalAlign: VerticalAlign
  showReference: boolean
  showTranslation: boolean
  lineHeight?: number
  paragraphSpacing?: number
  textShadow?: boolean
  marginX?: number
  marginY?: number
  maxWidthPercent?: number
  hasCustomStyleOverride?: boolean
  hasLyricEdits?: boolean
  transition?: SlideTransition
  elements?: SlideElement[]
}

export type Slide = BlankSlide | TextSlide | BibleSlide

export type BibleProviderKind = 'offline' | 'online' | 'downloadable'

export type BibleAvailabilityStatus = 'installed' | 'online' | 'downloadable' | 'unavailable'

export type BibleDownloadStatus = 'not-downloaded' | 'downloading' | 'installed' | 'failed'

export interface BibleTranslationMeta {
  id: string
  name: string
  abbreviation: string
  language: string
  edition: string
  source: string
  license: string
  description?: string
  attribution?: string
  providerId?: string
  availabilityStatus?: BibleAvailabilityStatus
  onlineAvailable?: boolean
  offlineAvailable?: boolean
  downloadStatus?: BibleDownloadStatus
  downloadSizeBytes?: number | null
  installedVersion?: string | null
}

export interface BibleTranslationCatalog {
  installed: BibleTranslationMeta[]
  online: BibleTranslationMeta[]
  downloadable: BibleTranslationMeta[]
}

export interface BibleDownloadProgress {
  translationId: string
  status: 'downloading' | 'verifying' | 'installing' | 'installed' | 'failed' | 'cancelled'
  downloadedBytes: number
  totalBytes: number
  percent: number | null
  error?: string
}

export interface BibleInstalledPackageInfo {
  translationId: string
  version: string
  sizeBytes: number
  sha256: string
  installedAt: number
  source: 'bundled' | 'user'
  removable: boolean
}

export interface BibleStorageInfo {
  packagesDir: string
  totalInstalledBytes: number
  tempDownloadsBytes: number
  availableDiskBytes: number | null
  installedPackages: BibleInstalledPackageInfo[]
}

export interface BiblePackageActionResult {
  ok: boolean
  canceled?: boolean
  translationId?: string
  error?: string
  storage?: BibleStorageInfo
}

export interface BibleBookSummary {
  id: string
  name: string
  chapters: number[]
}

export interface BibleVerse {
  number: number
  text: string
}

export interface BibleChapterData {
  translationId: string
  bookId: string
  bookName: string
  chapter: number
  verses: BibleVerse[]
}

export interface BibleSearchHit {
  translationId: string
  bookId: string
  bookName: string
  chapter: number
  verse: number
  text: string
}

export type BiblePassageResult =
  | { ok: true; chapter: BibleChapterData; startVerse: number; endVerse: number }
  | { ok: false; error: string }

export type SongSectionType =
  'verse' | 'chorus' | 'bridge' | 'intro' | 'outro' | 'pre-chorus' | 'instrumental' | 'custom'

export interface SongSection {
  id: string
  type: SongSectionType
  label: string
  lyrics: string
}

export interface SlideStyle {
  fontFamily: FontFamily
  fontSize: number
  fontWeight: FontWeight
  textColor: string
  horizontalAlign: HorizontalAlign
  verticalAlign: VerticalAlign
  lineHeight: number
  textShadow: boolean
  marginX: number
  marginY: number
  maxWidthPercent: number
  background: SlideBackground
}

export interface StylePreset {
  id: string
  name: string
  style: SlideStyle
  isDefault: boolean
  createdAt: number
  updatedAt: number
}

export interface ThemeCatalogSnapshot {
  presets: StylePreset[]
  defaultStyle: SlideStyle
  templates?: SlideTemplate[]
}

export type SongLanguage = 'english' | 'tagalog' | 'uncategorized'

export type SongFolderState = Record<SongLanguage, boolean>

export interface Song {
  id: string
  title: string
  artist: string
  copyright: string
  language?: SongLanguage
  sections: SongSection[]
  presentationOrder: string[]
  style?: SlideStyle
  createdAt: number
  updatedAt: number
}

export type SaveSongResult = { ok: true; song: Song } | { ok: false; error: string }

export type DeleteSongResult = { ok: true; songs: Song[] } | { ok: false; error: string }

export type SongStorageStatus = 'loading' | 'loaded-empty' | 'loaded' | 'load-failed' | 'corrupted'

export type SongSaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'save-failed'

export interface SongLibraryLoadResult {
  status: SongStorageStatus
  songs: Song[]
  error: string | null
  backupAvailable: boolean
}

export interface SongDiagnosticEvent {
  timestamp: number
  operation: string
  status: 'ok' | 'error'
  detail: string
}

export interface SongPersistenceDiagnostics {
  storageStatus: SongStorageStatus
  storagePath: string
  songCount: number
  backupAvailable: boolean
  lastLoadAt: number | null
  lastSaveAt: number | null
  lastError: string | null
  events: SongDiagnosticEvent[]
}

export type DebugLogLevel = 'event' | 'warning' | 'error'

export interface DebugEventEntry {
  id: string
  timestamp: number
  level: DebugLogLevel
  source: string
  functionName?: string
  operation: string
  stage: string
  message: string
  errorType?: string
  stack?: string
}

export interface DebugOperationState {
  operation: string
  status: 'idle' | 'running' | 'success' | 'failed'
  startedAt: number | null
  failedStage: string | null
  detail: string | null
}

export interface DebugIpcInfo {
  channel: string
  requestStatus: string
  responseStatus: string
  responseStructure: string
}

export interface MainDebugSnapshot {
  appVersion: string
  platform: string
  electronVersion: string
  events: DebugEventEntry[]
  currentOperation: DebugOperationState
  lastIpc: DebugIpcInfo
}

export interface PptxPreviewSlide {
  slideNumber: number
  imageUrl: string
  thumbUrl: string
}

export interface ImportedPresentationMeta {
  id: string
  filename: string
  importedAt: number
  aspectRatio: string
  slideCount: number
  warnings: string[]
  slides: PptxPreviewSlide[]
  estimatedCacheBytes?: number
  inUse?: boolean
}

export interface PptxCacheActionResult {
  ok: boolean
  removedCount: number
  skippedCount: number
  freedBytes: number
  error: string | null
  presentations: ImportedPresentationMeta[]
}

export interface PptxEditableImportResult {
  success: boolean
  canceled: boolean
  filename: string | null
  aspectRatio: string | null
  slides: BlankSlide[]
  warnings: string[]
  extractedTextCount: number
  extractedBackgroundCount: number
  error: string | null
}

export interface PptxImportPreviewResult {
  success: boolean
  canceled: boolean
  dependencyMissing: boolean
  missingDependencyMessage: string | null
  error: string | null
  preview: ImportedPresentationMeta | null
}

export interface PptxImportProgress {
  stage:
    | 'validating'
    | 'preparing-converter'
    | 'converting-pdf'
    | 'rendering-slides'
    | 'generating-thumbnails'
    | 'saving'
    | 'done'
  message: string
  indeterminate?: boolean
}

export interface PptxConverterStatus {
  available: boolean
  source: 'managed' | 'bundled' | 'system' | 'none'
  hasPoppler: boolean
  message: string
}

export type MediaKind = 'image' | 'video'

export type MediaStorageMode = 'managed' | 'linked'

export type SupportedImageMime =
  'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | 'image/bmp' | 'image/avif'

export type SupportedVideoMime = 'video/mp4' | 'video/webm' | 'video/quicktime'

export type SupportedMediaMime = SupportedImageMime | SupportedVideoMime

export interface MediaCollection {
  id: string
  name: string
  createdAt: number
}

export interface MediaAsset {
  id: string
  kind: MediaKind
  storageMode: MediaStorageMode
  fileReference: string
  originalFilename: string
  displayName: string
  format: string
  mimeType: SupportedMediaMime
  width: number | null
  height: number | null
  duration: number | null
  byteSize: number
  sha256: string
  createdAt: number
  tags: string[]
  collectionIds: string[]
  isFavorite: boolean
}

export interface MediaStorageStats {
  totalMediaBytes: number
  imageBytes: number
  videoBytes: number
  cacheBytes: number
  imageCount: number
  videoCount: number
}

export interface MediaCatalogSnapshot {
  assets: MediaAsset[]
  collections: MediaCollection[]
  storage: MediaStorageStats
}

export interface MediaAssetPatch {
  displayName?: string
  tags?: string[]
  collectionIds?: string[]
  isFavorite?: boolean
  width?: number | null
  height?: number | null
  duration?: number | null
}

export interface SkippedMediaItem {
  filename: string
  existingAssetId: string
}

export interface FailedMediaItem {
  filename: string
  reason: string
}

export interface ImportMediaResult {
  success: boolean
  canceled: boolean
  totalSelected: number
  importedAssets: MediaAsset[]
  skippedAssets: SkippedMediaItem[]
  failedFiles: FailedMediaItem[]
  errors: string[]
  catalog: MediaCatalogSnapshot
}

export type MediaCatalogResult =
  { ok: true; catalog: MediaCatalogSnapshot } | { ok: false; error: string }

export interface DisplayBounds {
  x: number
  y: number
  width: number
  height: number
}

export type DisplayOutputRole = 'audience' | 'stage' | 'operator' | 'unassigned'

export interface DisplayCustomConfig {
  key: string
  customLabel: string
  role: DisplayOutputRole
  enabled: boolean
  lastDisplayId?: number
  lastLabel?: string
  lastResolution?: string
  lastSeenAt: number
}

export interface DisplayInfo {
  id: number
  key: string
  label: string
  isPrimary: boolean
  bounds: DisplayBounds
  workArea: DisplayBounds
  scaleFactor: number
  displayFrequency?: number
  rotation?: number
}

export type OutputMode = 'normal' | 'black' | 'clear' | 'frozen'

export type OutputConnectionStatus = 'offline' | 'connected' | 'disconnected'

export type ShortcutAction =
  | 'nextSlide'
  | 'previousSlide'
  | 'advanceSlide'
  | 'toggleBlack'
  | 'toggleClear'
  | 'toggleFreeze'
  | 'goLive'
  | 'escapeMode'

export type ShortcutMap = Record<ShortcutAction, string>

export interface UpdatePreferences {
  autoCheck: boolean
  autoDownload: boolean
  autoInstall: boolean
  lastInstallPath?: string | null
  lastInstalledVersion?: string | null
}

export type SettingsTabId =
  'general' | 'presentation' | 'display' | 'shortcuts' | 'storage' | 'updates' | 'diagnostics'

export type ModuleWindowId = 'songs' | 'bible'

export interface SavedWindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

export interface ModuleWindowsState {
  songs: boolean
  bible: boolean
}

export type ModuleWindowAction =
  | { type: 'song:add-to-presentation'; song: Song; splitOptions?: LyricsSplitOptions }
  | { type: 'song:refresh-slides'; song: Song }
  | {
      type: 'song:regenerate-slides'
      song: Song
      splitOptions: LyricsSplitOptions
      sectionId?: string
    }
  | { type: 'song:updated' }
  | { type: 'bible:add-to-presentation'; slides: BibleSlide[] }
  | { type: 'bible:quick-go-live'; slide: BibleSlide }

export type SlideViewMode = 'editor' | 'sorter' | 'list'
export type SorterThumbnailSize = 'small' | 'medium' | 'large'

export interface WorkspacePreferences {
  presentationMode: 'editor' | 'live'
  leftSidebarCollapsed: boolean
  rightSidebarCollapsed: boolean
  leftSidebarWidth: number
  rightSidebarWidth: number
  lastSettingsTab: SettingsTabId
  editorZoom: 'fit' | number
  slideViewMode?: SlideViewMode
  sorterThumbnailSize?: SorterThumbnailSize
  songsWindowDetached?: boolean
  bibleWindowDetached?: boolean
  songsWindowBounds?: SavedWindowBounds
  bibleWindowBounds?: SavedWindowBounds
  songFoldersExpanded?: SongFolderState
}

export interface AppSettings {
  shortcuts: ShortcutMap
  preferredDisplayId: number | null
  preferredDisplayLabel: string | null
  clearBackgroundColor: string
  updates?: UpdatePreferences
  workspace?: WorkspacePreferences
  displayConfigs?: Record<string, DisplayCustomConfig>
}

export type OptionalDependencyId = 'libreoffice' | 'poppler'

export type OptionalDependencyInstallSource = 'managed' | 'bundled' | 'system' | 'none'

export type OptionalDependencyStatus =
  'not-installed' | 'installed' | 'downloading' | 'installing' | 'failed'

export interface OptionalDependencyState {
  id: OptionalDependencyId
  name: string
  description: string
  status: OptionalDependencyStatus
  source: OptionalDependencyInstallSource
  targetVersion: string
  installedVersion: string | null
  executablePath: string | null
  downloadSizeBytes: number | null
  downloadedBytes: number
  progressPercent: number
  lastValidatedAt: number | null
  lastError: string | null
  updateAvailable: boolean
  supportedOnPlatform: boolean
}

export interface OptionalDependenciesSnapshot {
  storageRoot: string
  dependencies: OptionalDependencyState[]
  isBusy: boolean
}

export interface OptionalDependencyActionResult {
  ok: boolean
  canceled?: boolean
  error?: string
  snapshot: OptionalDependenciesSnapshot
}

export interface StagePrompt {
  id: string
  message: string
  sentAt: number
  /** Optional epoch ms when the prompt auto-dismisses. Null/undefined means manual dismiss only. */
  expiresAt: number | null
}

export interface SetStagePromptPayload {
  message: string
  /** Optional auto-dismiss duration in seconds (0 or null = stay until cleared). */
  autoDismissSeconds?: number | null
}

export interface StageDisplaySyncPayload {
  nextSlide: Slide | null
  currentReference: string | null
}

export interface StageDisplayState {
  presentation: PresentationState
  nextSlide: Slide | null
  currentReference: string | null
  clearBackgroundColor: string
  prompt: StagePrompt | null
}

export interface PresentationState {
  isLive: boolean
  displayId: number | null
  activeSlide: Slide | null
  frozenSlide: Slide | null
  outputMode: OutputMode
  lastOutputMode: OutputMode
  connectionStatus: OutputConnectionStatus
  disconnectedWarning: string | null
  clearBackgroundColor: string
  revision: number
  timerRuntime?: CountdownTimerRuntime | null
}

export interface StartPresentationPayload {
  displayId: number
  slide: Slide
}

export type PresentationActionResult =
  { ok: true; state: PresentationState } | { ok: false; error: string; state: PresentationState }

export const DEFAULT_PRESENTATION_CATEGORIES = [
  'Worship',
  'Announcement',
  'Scripture',
  'Youth',
  'Special Events',
  'General'
] as const

export type PresentationStorageStatus = 'loading' | 'ready' | 'load-failed' | 'corrupted'

export type PresentationSaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'failed'

export interface SavedPresentationMeta {
  id: string
  name: string
  description: string
  category: string
  tags: string[]
  favorite: boolean
  createdAt: number
  updatedAt: number
  slideCount: number
  hasThumbnail: boolean
  schemaVersion: number
}

export interface SavedPresentationRecord extends SavedPresentationMeta {
  slides: Slide[]
  presentationStyle?: SlideStyle
}

export interface PresentationLibrarySnapshot {
  status: PresentationStorageStatus
  presentations: SavedPresentationMeta[]
  categories: string[]
  error: string | null
  backupAvailable: boolean
}

export interface SavePresentationInput {
  id?: string
  name: string
  description?: string
  category: string
  tags?: string[]
  favorite?: boolean
  slides: Slide[]
  presentationStyle?: SlideStyle
  thumbnailDataUrl?: string | null
}

export interface UpdatePresentationMetaPatch {
  name?: string
  description?: string
  category?: string
  tags?: string[]
  favorite?: boolean
}

export interface PresentationLibraryActionResult {
  ok: boolean
  presentation?: SavedPresentationMeta
  snapshot?: PresentationLibrarySnapshot
  error?: string
}

export interface LoadSavedPresentationResult {
  ok: boolean
  record?: SavedPresentationRecord
  error?: string
}

export type LibraryImportMode = 'merge' | 'replace'

export interface LibraryTransferProgress {
  operation: 'export' | 'import'
  stage: string
  current: number
  total: number
  fileName?: string
  percent: number
}

export interface LibraryExportSummary {
  imageCount: number
  videoCount: number
  collectionCount: number
  favoriteCount: number
  totalFiles: number
  estimatedBytes: number
}

export interface LibraryExportResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  exportedFiles?: number
  totalBytes?: number
  error?: string
}

export interface LibraryArchivePreview {
  ok: boolean
  canceled?: boolean
  filePath?: string
  formatVersion?: number
  appVersion?: string
  exportedAt?: number
  imageCount?: number
  videoCount?: number
  collectionCount?: number
  favoriteCount?: number
  totalFiles?: number
  estimatedBytes?: number
  availableDiskBytes?: number
  warnings?: string[]
  error?: string
}

export interface LibraryImportResult {
  ok: boolean
  canceled?: boolean
  importedCount?: number
  reusedDuplicates?: number
  skippedCount?: number
  failedFiles?: { name: string; reason: string }[]
  collectionsAdded?: number
  backupCreated?: boolean
  catalog?: MediaCatalogSnapshot
  error?: string
}

export interface DeckTransferProgress {
  operation: 'export' | 'import'
  stage: string
  current: number
  total: number
  percent: number
}

export interface DeckExportResult {
  ok: boolean
  canceled?: boolean
  filePath?: string
  slideCount?: number
  assetCount?: number
  totalBytes?: number
  error?: string
}

export interface DeckArchivePreview {
  ok: boolean
  canceled?: boolean
  filePath?: string
  formatVersion?: number
  appVersion?: string
  exportedAt?: number
  name?: string
  description?: string
  category?: string
  slideCount?: number
  songCount?: number
  imageCount?: number
  videoCount?: number
  estimatedBytes?: number
  availableDiskBytes?: number
  nameConflict?: boolean
  suggestedName?: string
  warnings?: string[]
  error?: string
}

export interface DeckImportResult {
  ok: boolean
  canceled?: boolean
  presentation?: SavedPresentationMeta
  snapshot?: PresentationLibrarySnapshot
  mediaAssetsImported?: number
  mediaAssetsReused?: number
  warnings?: string[]
  error?: string
}

export type DiagnosticCategory = 'rc1' | 'rc2' | 'rc3' | 'rc4'

export type DiagnosticStatus = 'PASS' | 'FAIL' | 'WARNING' | 'BLOCKED' | 'NOT TESTED' | 'RUNNING'

export type DiagnosticVerificationKind =
  | 'Automatically verified'
  | 'Runtime verified'
  | 'Manually confirmed'
  | 'Configuration checked only'

export interface DiagnosticTestDefinition {
  id: string
  category: DiagnosticCategory
  name: string
  description: string
  expectedBehavior: string
  isInteractive: boolean
}

export interface DiagnosticTestResult {
  testId: string
  category: DiagnosticCategory
  name: string
  description: string
  expectedBehavior: string
  actualBehavior: string
  testMethod: DiagnosticVerificationKind
  status: DiagnosticStatus
  durationMs: number
  failureStage: string | null
  errorDetails: string | null
  suggestedResolution: string | null
  metrics?: Record<string, string | number>
  executedAt: number
}

export interface DiagnosticSession {
  id: string
  startedAt: number
  completedAt: number
  appVersion: string
  platform: string
  arch: string
  electronVersion: string
  environment: 'development' | 'packaged'
  canceled: boolean
  results: DiagnosticTestResult[]
}

export interface DiagnosticProgress {
  sessionId: string
  running: boolean
  currentTestId: string | null
  currentTestName: string | null
  completed: number
  total: number
  latestResult?: DiagnosticTestResult
}

export interface DiagnosticSnapshot {
  definitions: DiagnosticTestDefinition[]
  latestSession: DiagnosticSession | null
  history: DiagnosticSession[]
  isRunning: boolean
  environment: {
    appVersion: string
    platform: string
    arch: string
    electronVersion: string
    isPackaged: boolean
  }
}

export interface ExternalDisplayPatternResult {
  ok: boolean
  error?: string
  display?: DisplayInfo
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'ready-to-install'
  | 'installing'
  | 'up-to-date'
  | 'failed'
  | 'unsupported-portable'
  | 'dev-mode'

export type UpdateRuntimeTarget = 'nsis' | 'portable' | 'mac' | 'linux' | 'development'

export interface UpdateInfoSummary {
  version: string
  releaseDate: string | null
  releaseNotes: string | null
  releaseUrl: string
}

export interface UpdateDownloadProgress {
  percent: number
  bytesPerSecond: number
  transferred: number
  total: number
}

export interface UpdateFailureRecord {
  timestamp: number
  stage: string
  message: string
}

export interface UpdateStateSnapshot {
  status: UpdateStatus
  runtimeTarget: UpdateRuntimeTarget
  currentVersion: string
  updateChannel: string
  installPath: string | null
  previousInstallPath: string | null
  installPathChanged: boolean
  installPathVerified: boolean
  duplicateInstallPaths: string[]
  availableUpdate: UpdateInfoSummary | null
  progress: UpdateDownloadProgress | null
  lastCheckedAt: number | null
  error: string | null
  lastFailedAttempt: UpdateFailureRecord | null
  providerLabel: string
  differentialSupported: boolean
  dismissedVersion: string | null
}

export interface UpdateActionResult {
  ok: boolean
  error?: string
  state: UpdateStateSnapshot
}

export type ReleaseReadinessStatus = 'READY' | 'BLOCKED' | 'NOT VERIFIED'

export interface DevCompatibilityStepResult {
  name: string
  ok: boolean
  durationMs: number
  error: string | null
}

export interface DevCompatibilitySnapshot {
  generatedAt: number
  appVersion: string
  commitSha: string
  resultCommitSha: string | null
  isStale: boolean
  platform: string
  nodeVersion: string
  npmVersion: string
  lockStatus: 'VALID' | 'INCONSISTENT' | 'UNKNOWN'
  missingDependencies: string[]
  preflightSteps: DevCompatibilityStepResult[]
  windows: {
    localAnalysis: 'PASS' | 'FAIL' | 'NOT VERIFIED'
    ciResult: 'PASS' | 'FAIL' | 'NOT VERIFIED'
    buildResult: 'PASS' | 'FAIL' | 'NOT VERIFIED'
    blockingIssues: string[]
  }
  macos: {
    localAnalysis: 'PASS' | 'FAIL' | 'NOT VERIFIED'
    ciResult: 'PASS' | 'FAIL' | 'NOT VERIFIED'
    buildResult: 'PASS' | 'FAIL' | 'NOT VERIFIED'
    blockingIssues: string[]
  }
  releaseReadiness: ReleaseReadinessStatus
  blockingChecks: string[]
  requiredFixes: string[]
  lastRepairMessage: string | null
}

export type TransferCategory = 'songs' | 'media' | 'presentations' | 'backup'
export type TransferTab = 'import' | 'export'
export type SongDuplicateResolution = 'skip' | 'copy' | 'replace'
export type BackupRestoreMode = 'merge' | 'replace'

export interface SongArchiveSongItem {
  id: string
  title: string
  artist: string
  language: SongLanguage
  sectionCount: number
  isDuplicate: boolean
  duplicateReason: 'id' | 'title-artist' | null
  existingSongId: string | null
  existingTitle: string | null
}

export interface SongArchivePreview {
  canceled: boolean
  valid: boolean
  filePath: string | null
  formatVersion: number | null
  appVersion: string | null
  exportedAt: number | null
  songCount: number
  englishCount: number
  tagalogCount: number
  uncategorizedCount: number
  duplicateCount: number
  totalBytes: number
  songs: SongArchiveSongItem[]
  warnings: string[]
  error: string | null
}

export interface SongExportResult {
  canceled: boolean
  success: boolean
  filePath: string | null
  songCount: number
  totalBytes: number
  error: string | null
}

export interface SongImportOptions {
  filePath: string
  songIds?: string[]
  resolution: SongDuplicateResolution
  confirmReplace?: boolean
}

export interface SongImportResult {
  canceled: boolean
  success: boolean
  importedCount: number
  copiedCount: number
  replacedCount: number
  skippedCount: number
  failedCount: number
  errors: string[]
  error: string | null
}

export interface BackupExportSummary {
  songCount: number
  imageCount: number
  videoCount: number
  presentationCount: number
  totalBytes: number
}

export interface BackupExportResult {
  canceled: boolean
  success: boolean
  filePath: string | null
  songCount: number
  mediaCount: number
  presentationCount: number
  totalBytes: number
  error: string | null
}

export interface BackupArchivePreview {
  canceled: boolean
  valid: boolean
  filePath: string | null
  formatVersion: number | null
  appVersion: string | null
  exportedAt: number | null
  songCount: number
  mediaCount: number
  presentationCount: number
  totalBytes: number
  warnings: string[]
  error: string | null
}

export interface BackupRestoreResult {
  canceled: boolean
  success: boolean
  mode: BackupRestoreMode
  safetyBackupPath: string | null
  songsRestored: number
  mediaRestored: number
  presentationsRestored: number
  errors: string[]
  error: string | null
}

/**
 * macOS / presentation display troubleshooting & diagnostics types.
 * Production defaults are never changed automatically by troubleshooting state.
 */
export type PresentationFullscreenStrategy = 'borderless' | 'native'

export interface PresentationTroubleshootingConfig {
  /** Dev-only startup flag: requires app restart to take effect before app.whenReady(). */
  softwareRendering: boolean
  /** macOS window presentation strategy: 'borderless' (default) vs 'native' (simpleFullscreen). */
  fullscreenStrategy: PresentationFullscreenStrategy
  /** When false, PresentationOutput disables CSS slide transition animations. */
  transitionsEnabled: boolean
  /** When false, PresentationOutput skips mounting <video> backgrounds (static fallback). */
  videoBackgroundsEnabled: boolean
}

export interface PresentationProcessErrorEntry {
  timestamp: number
  source: 'gpu' | 'renderer'
  reason: string
  exitCode?: number
  windowRole?: string
}

export interface PresentationWindowDiagnostics {
  exists: boolean
  visible: boolean
  isFullScreen: boolean
  isSimpleFullScreen: boolean
  isAlwaysOnTop: boolean
  bounds: DisplayBounds | null
  contentBounds: DisplayBounds | null
  strategy: PresentationFullscreenStrategy
}

export interface MacOSPresentationDiagnostics {
  generatedAt: number
  platform: string
  osRelease: string
  macOSVersion: string | null
  arch: string
  electronVersion: string
  chromiumVersion: string
  isPackaged: boolean
  isRosetta: boolean | null
  hardwareAccelerationEnabled: boolean
  softwareRenderingRequested: boolean
  gpuFeatureStatus: Record<string, string> | null
  gpuInfoSummary: string | null
  displays: DisplayInfo[]
  presentationWindow: PresentationWindowDiagnostics
  activeTransition: string | null
  outputResolution: string | null
  displayScaleFactor: number | null
  rendererErrors: PresentationProcessErrorEntry[]
  gpuErrors: PresentationProcessErrorEntry[]
  warnings: string[]
}

/**
 * Development-only single-slide PPTX test conversion diagnostics.
 * Never saves test slides into the Presentation Library or catalog.
 */
export interface PptxTestConversionStageTiming {
  stage: string
  durationMs: number
}

export interface PptxTestConversionResult {
  ok: boolean
  canceled: boolean
  filePath: string | null
  filename: string | null
  slideNumber: number
  totalSlides: number | null
  renderer: 'poppler' | 'chromium' | 'none'
  imageDataUrl: string | null
  width: number | null
  height: number | null
  fileBytes: number | null
  isLikelyBlack: boolean
  blackWarning: string | null
  cacheStatus?: 'HIT' | 'MISS'
  cacheReason?: string | null
  stageTimings: PptxTestConversionStageTiming[]
  totalMs: number
  error: string | null
}
