# Architecture

## Project Structure

```
presentation-app/
├── resources/
│   └── bibles/
│       └── eng-web.json              # Verified Public Domain World English Bible (eBible.org 2020)
├── src/
│   ├── shared/
│   │   ├── types.ts                  # Slide union, Song, Bible, MediaAsset, MediaCollection types
│   │   └── ipc.ts                    # Typed IPC channel names and PresentationApi contract
│   ├── main/
│   │   ├── index.ts                  # Electron lifecycle, main BrowserWindow, IPC registration
│   │   ├── DisplayManager.ts         # Native screen API wrapper and display hot-plug detection
│   │   ├── PresentationManager.ts    # Fullscreen output BrowserWindow lifecycle and state sync
│   │   ├── MediaManager.ts           # Unified media storage, migration, streaming stage-media:// protocol
│   │   ├── SongManager.ts            # Persistent local Song Library storage under userData/songs
│   │   └── BibleManager.ts           # Offline Bible loader, reference parser, and keyword search
│   ├── preload/
│   │   ├── index.ts                  # contextBridge exposing strictly typed window.api
│   │   └── index.d.ts                # TypeScript global Window.api declaration
│   └── renderer/
│       ├── index.html                # App shell HTML with CSP (allows stage-media: for img & media)
│       └── src/
│           ├── main.tsx              # React root
│           ├── App.tsx               # Routes between OperatorApp (Presentation / Song Library / Bible / Media Library) and PresentationOutput
│           ├── assets/main.css       # Tailwind CSS v4 entry and base styles
│           ├── hooks/
│           │   └── useKeyboardShortcuts.ts # Centralized operator keyboard navigation
│           ├── utils/
│           │   ├── songSlides.ts     # Song presentation-order slide generator
│           │   └── bibleSlides.ts    # Scripture slide generator with verse-boundary auto-split
│           ├── store/
│           │   ├── slideStore.ts     # Zustand store for active presentation slides & live state
│           │   ├── songStore.ts      # Zustand store for Song Library editing & debounced persistence
│           │   ├── bibleStore.ts     # Zustand store for Bible UI & selection state
│           │   └── mediaStore.ts     # Unified Zustand store for Media Library & Background picker
│           └── components/
│               ├── SlideRenderer.tsx # Logical 1920x1080 16:9 multi-layer slide renderer (blank, text, bible + image/video bg)
│               ├── PresentationOutput.tsx # Fullscreen output window view (?mode=presentation)
│               ├── TopToolbar.tsx    # App title, workspace switcher, Monitor, Nav, Go Live, Present/Stop
│               ├── SlideSidebar.tsx  # Memoized thumbnails, Blue/Green states, context menu, drag-drop
│               ├── SlideWorkspace.tsx# 16:9 slide preview and monitor warnings
│               ├── SlidePropertiesPanel.tsx # Collapsible right-hand Content/Scripture & Background sections
│               ├── TextEditorPanel.tsx # Text content & typography formatting controls
│               ├── BackgroundPanel.tsx # Unified media picker, solid/image/video bg, fit, opacity, overlay
│               ├── SongLibraryView.tsx # 3-column Song Library
│               ├── BibleView.tsx     # 3-column Bible browser, reference/keyword search, preview, Quick Go Live
│               ├── MediaLibraryView.tsx # 3-column Unified Media Library (collections, tags, favorites, preview)
│               ├── ColorControl.tsx  # Shared color picker + validated hex input
│               └── StatusBar.tsx     # Connected displays, output monitor, Live Slide X / Total
├── ARCHITECTURE.md
└── PROJECT_CONTEXT.md
```

## Unified Media Library Architecture

- **Single Source of Truth**: `MediaManager` (`src/main/MediaManager.ts`) manages all media files and metadata in `app.getPath('userData')/media/catalog.json` (with `catalog.bak.json` backups, serialized `writeQueue`, and corruption write-blocking), while `useMediaStore` (`src/renderer/src/store/mediaStore.ts`) exposes the shared catalog and disk-measured `MediaStorageStats` to both `MediaLibraryView` and `BackgroundPanel`.
- **Managed Storage Layout & Future Linked Mode**:
  - `userData/media/images/` — permanent imported images (`PNG`, `JPG`, `JPEG`, `WebP`, `GIF`, `BMP`, `AVIF` <= 50 MB).
  - `userData/media/videos/` — permanent imported videos (`MP4`, `WebM`, and runtime-decodable `MOV` <= 2 GB).
  - `userData/media/thumbnails/` — temporary, rebuildable 320px static image & video thumbnail cache (animated GIFs use a static frame in thumbnails while preserving animation in full asset views).
  - `userData/media/catalog.json` — metadata, collections, favorites, and tags.
  - `MediaAsset` includes `storageMode: 'managed' | 'linked'` and `fileReference` (defaulting to `'managed'`) to prepare for future Linked Storage without duplicating or restructuring existing assets.
- **Centralized Format Allowlist, Validation & Import Contract**:
  - `src/shared/mediaFormats.ts` defines the single allowlist shared by the native file picker (`All Supported Media`, `Images`, `Videos` filters) and main-process validation. SVG is intentionally excluded.
  - Each file is validated independently for extension, existence/size, magic-byte header (explicitly rejecting `MZ`/`ELF`/`#!` executables and disguised files), streaming SHA-256 duplicate detection, and actual decodability (`nativeImage` for PNG/JPEG/BMP; hidden sandboxed Chromium runtime probe `stage-media://probe/index.html` + `stage-media://staging/<token>` for GIF, WebP, AVIF, MP4, WebM, MOV).
  - `ImportMediaResult` uses a single standardized contract `{ success, canceled, totalSelected, importedAssets, skippedAssets, failedFiles, errors, catalog }` across main, preload, and `useMediaStore`.
  - Root cause of `"Cannot read properties of undefined (reading 'assets')"`: `useMediaStore` directly accessed `result.catalog.assets` without validating the IPC response contract (e.g. when `result.catalog` was missing/undefined from a contract mismatch or failed response). `MediaManager` now always populates `catalog` on every return path and `useMediaStore` validates the catalog object with a `loadCatalog()` fallback.
- **Cache Management & Storage Calculations**:
  - Permanent media (`images/` + `videos/`) is strictly separated from temporary cache (`thumbnails/`).
  - `MediaManager.refreshStorageStats()` measures actual file sizes on disk after init, import, delete, and cache clear—avoiding filesystem scans during React renders.
  - `clearThumbnailCache(activeAssetIds)` deletes only rebuildable thumbnails not required by active live output, never touching original images, videos, or `catalog.json`.
- **Restricted Streaming Protocol (`stage-media://`)**:
  - Serves `stage-media://thumb/<id>` (falling back to original image if thumbnail was cleared) and `stage-media://asset/<id>` with HTTP `Range` (`206 Partial Content`) streaming via `Readable.toWeb(createReadStream(...))`.
  - Enforces strict UUID-like ID validation to prevent path traversal.
- **Phase 4 → Phase 7 Migration**:
  - Migrates legacy Phase 4 v1 array catalogs (backing up to `catalog.v1.bak.json`) and moves files from legacy `media/assets/` and `media/thumbs/` into `media/images/`, `media/videos/`, and `media/thumbnails/` while preserving asset IDs and slide references.
- **Usage Tracking & Safe Deletion**:
  - Usage counts are derived authoritatively from `useSlideStore.slides` and `liveSlideSnapshot` rather than stored counters.
  - `deleteAsset` blocks deletion if the asset is referenced by any slide or currently live, and deletes collections without touching physical files.
- **Preview vs Live Protection**:
  - Browsing, previewing images/videos, editing display names/tags/favorites, and clicking **Apply as Background** update only metadata or operator preview—live projector output remains untouched until explicit presentation actions.

## Song Library Persistence & Data-Loss Safeguards

- **Storage Location**: `SongManager` (`src/main/SongManager.ts`) stores songs in `app.getPath('userData')/songs/songs.json` and writes a backup to `songs.bak.json` before every save/delete.
- **Load-State Protection**: `SongManager` tracks `storageStatus` (`'loading' | 'loaded-empty' | 'loaded' | 'load-failed' | 'corrupted'`). When `songs.json` fails to read or parse, the original file is preserved untouched and all writes/deletes are blocked so an empty state can never overwrite existing songs.
- **Language Categories & Folder Persistence**: Songs carry optional `language?: 'english' | 'tagalog' | 'uncategorized'` (`SongManager.sanitizeSongLanguage` maps missing/legacy values to `'uncategorized'` without overwriting files or auto-classifying by title). `SongLibraryView` groups songs into collapsible **English**, **Tagalog**, and conditional **Uncategorized** folders with counts, folder icons, and search integration that expands matching groups across collapsed folders and restores previous folder states when cleared. Folder expand/collapse states persist in `SettingsManager` (`WorkspacePreferences.songFoldersExpanded`), never inside song records.
- **Automatic Song Title Slides (`src/renderer/src/utils/songSlides.ts`, `slideStore.ts`)**: `generateSlidesFromSong` always prepends a standard editable `TextSlide` title slide (`source.isTitleSlide = true`, `source.sectionId = '__song_title__'`) displaying the bold centered song title and, when `artist` is non-empty, an editable centered `Song Artist` `TextSlideElement` below it (omitting placeholders when empty) while inheriting the song's style and background. `refreshSongSlides` updates unedited title and lyrics slides, inserts a missing title slide before the first slide of legacy presentations without duplicates, and preserves manual edits (`hasCustomStyleOverride`, `hasLyricEdits`). `regenerateSongSlides` ignores title slides when regenerating a single section.
- **Serialized Atomic Writes & Autosave Flush**: Concurrent writes are serialized via `writeQueue` using `.tmp` + `rename` (with Windows `EPERM`/`EBUSY` fallback), rolling back in-memory state if persistence fails. `useSongStore` tracks explicit save status (`Unsaved Changes`, `Saving...`, `Saved`, `Save Failed` + **Retry Save**), flushes pending 600ms debounced edits on `beforeunload`, and requires inline confirmation before deleting a song.

## Phase 8: Advanced Presentation Controls & Stage Display

- **Centralized Output Mode (`OutputMode`)**: `PresentationManager` (`src/main/PresentationManager.ts`) manages a single active `outputMode` (`'normal' | 'black' | 'clear' | 'frozen'`) alongside `activeSlide` and `frozenSlide`:
  - **Normal**: Projects `activeSlide` with video playing normally.
  - **Black**: Displays solid `#000000`, hiding all text, images, video, and references while preserving `activeSlide`.
  - **Clear**: Displays the configured `clearBackgroundColor` empty canvas without slide content, preserving `activeSlide`.
  - **Freeze**: Captures `frozenSlide` when entering `'frozen'` and passes `paused={true}` to `SlideRenderer` so video playback pauses in place without losing position; subsequent preview or Go Live updates modify `activeSlide` without altering the frozen projector frame until Normal is restored.
- **Stage Display (`StageDisplayView`)**: Separate operator window (`?mode=stage-display`) displaying actual Live content, Next slide, Current Reference, and `LIVE | BLACK | CLEAR | FROZEN | OFFLINE` badge in high-contrast typography.
- **Monitor Disconnection Recovery**: If the active projector monitor disconnects, `PresentationManager` destroys the lost output window, preserves `activeSlide`, sets `connectionStatus: 'disconnected'`, and displays an operator warning—never redirecting public output onto the operator's primary monitor.
- **Keyboard Shortcuts & Settings (`SettingsManager`)**: Persists customizable shortcuts (`ArrowRight`, `ArrowLeft`, `Space`, `B`, `C`, `F`, `Enter`, `Escape`), preferred monitor (`id` + `label`), and `clearBackgroundColor` in `userData/settings/settings.json` (with `settings.bak.json` backup recovery and serialized writes) with duplicate-shortcut conflict detection.

## Offline PowerPoint (.pptx) Import Architecture

- **Validation & Security (`PptxImportManager`)**:
  - Validates `.pptx` files (`<= 200 MB`), rejects password-protected / legacy `.ppt` OLE2 files (`D0 CF 11 E0`), parses the ZIP central directory safely (enforcing `<= 5000` entries and `<= 500 MB` uncompressed size), and inspects `ppt/presentation.xml` (`<p:sldSz>`) for exact aspect ratio (`16:9`, `4:3`, etc.).
  - Scans slide XMLs for animations (`<p:timing>`), transitions (`<p:transition>`), embedded audio/video, and `vbaProject.bin` macros (never executed) to display clear conversion warnings.
- **Offline Conversion Pipeline & Bundled Runtime**:
  - `PptxImportManager` resolves converters in strict priority:
    1. **Bundled**: `process.resourcesPath/converters` (packaged) or `resources/converters/<win|mac>` (dev), supporting Windows (`libreoffice/program/soffice.exe` + `poppler/Library/bin/pdftoppm.exe`) and macOS (`libreoffice/LibreOffice.app/Contents/MacOS/soffice` + `poppler/bin/pdftoppm` with `DYLD_LIBRARY_PATH` support).
    2. **System Fallback**: System-installed LibreOffice / `pdftoppm`.
    3. **Unavailable**: Returns `PptxConverterStatus` (`available: false`) with troubleshooting and Retry.
  - Uses `-env:UserInstallation=<pathToFileURL(profileDir)>` inside a per-import temp directory for concurrent isolation, prevents simultaneous imports (`isImporting`), and cleans up temp directories on completion, timeout, or cancellation.
  - `scripts/stage-converters.ps1` (Windows) and `scripts/stage-converters-mac.sh` (macOS) download official LibreOffice `25.8.7` (MPL-2.0, SHA-256 verified) and Poppler (GPL-2.0+) into `resources/converters/{win,mac}/`, packaged via `electron-builder.yml` platform-specific `extraResources` alongside `resources/licenses/THIRD_PARTY_NOTICES.md`.
- **Cross-Platform Packaging & CI**:
  - `electron-builder.yml` targets Windows (`nsis` + `portable` x64 -> `release/windows/`) and macOS (`dmg` + `zip` x64/arm64 -> `release/macos/`) with `hardenedRuntime`, `entitlements.mac.plist`, and optional CI signing/notarization via environment variables (`.github/workflows/release.yml`).
  - `PresentationManager` defaults to borderless fullscreen on macOS (`darwin`) (`frame: false`, `hasShadow: false`, `enableLargerThanScreen: true`, `fullscreenable: false`, `simpleFullscreen: false`, `setAlwaysOnTop(true, 'screen-saver')`, `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`) to avoid AppKit fullscreen Space and `setSimpleFullScreen` re-toggle flickering on external TVs; Windows fullscreen behavior is unchanged.
  - `PresentationManager.positionWindowOnDisplay()` guards macOS native `simpleFullscreen` (dev-only troubleshooting option) with `win.isSimpleFullScreen()`, and `handleDisplaysChanged()` ignores `display-metrics-changed` events when `bounds` have not actually changed. `DiagnosticsManager.openExternalDisplayTest()` uses the same macOS borderless pattern.
  - `src/main/index.ts` monitors `child-process-gone` (`GPU`) and `PresentationManager` monitors `render-process-gone`, exposes `MACOS_PRESENTATION_DIAGNOSTICS_GET` (rendered in **System Diagnostics** with **Copy macOS Diagnostic Report**), and supports a **dev-only** startup software rendering flag (`app.disableHardwareAcceleration()` strictly before `app.whenReady()`) plus **dev-only** Presentation Troubleshooting toggles (`borderless` vs `native`, transitions, video backgrounds) without affecting production defaults.
- **Storage, Aspect Ratio & Persistence**:
  - Stores imported presentation assets in `userData/presentations/assets/<id>/`, thumbnails in `userData/presentations/thumbs/<id>/`, catalog metadata in `userData/presentations/catalog.json` (with `catalog.bak.json` backup and corruption write-blocking), and active deck state in `userData/presentations/active-deck.json` (with `active-deck.bak.json` backup recovery and `beforeunload` flush), served via `stage-media://pptx/<id>/<slideNumber>` and `stage-media://pptx-thumb/<id>/<slideNumber>`.
  - `SlideRenderer` renders imported slides with `fit: 'contain'` inside the `1920×1080` logical canvas so `4:3` presentations keep their exact proportions without stretching into `16:9`.

## Global Slide Styling & Theme Presets

- **Style Inheritance Hierarchy**: `Individual Slide Override (hasCustomStyleOverride) > Song Style (song.style) > Presentation Style (presentationStyle) > Default Style (defaultStyle)`.
- **Global Style Properties (`SlideStyle`)**:
  - **Typography**: `fontFamily` (with CSS fallbacks via `mapFontFamilyWithFallback`), `fontSize`, `fontWeight`, `textColor`, `horizontalAlign`, `verticalAlign`, `lineHeight`, and `textShadow`.
  - **Background**: Reuses `SlideBackground` (`solid`, `image`, `video`, `fit`, `imageOpacity`, `overlay`) and `useMediaStore` without duplicating media management.
  - **Layout**: `marginX`, `marginY`, and `maxWidthPercent` in logical `1920×1080` coordinates inside `SlideRenderer`.
- **Presets & Persistence (`ThemeManager`)**:
  - `ThemeManager` (`src/main/ThemeManager.ts`) persists `StylePreset[]` (including starter presets `Classic Worship`, `Dark Worship`, `Youth Service`, `Minimal Scripture`) and `defaultStyle` in `userData/themes/themes.json` with `themes.bak.json` backups, backup recovery, serialized writes, and corruption write-blocking so unreadable/corrupted files are never overwritten with defaults.
  - `Song.style` is persisted directly in `userData/songs/songs.json` without resetting existing song data.
- **Bulk Updates & Undo**:
  - `StyleEditorModal` (`src/renderer/src/components/StyleEditorModal.tsx`) supports `This Song`, `Current Presentation`, and `Default Style` scopes, previews changes live without affecting the projector, shows affected slide counts, preserves slide IDs/order/lyrics/references, and supports **Undo Bulk Style** via `useSlideStore.styleUndoStack`.
  - Individual slides with `hasCustomStyleOverride` can be reset in `SlidePropertiesPanel` (**Reset to Song Style**, **Reset to Presentation Style**, **Reset to Default Style**).

## Temporary Developer Debug Panel (Dev-Only)

- Verified tree-shaken out of production renderer bundles (`out/renderer/assets/*.js`).
- Maintains a bounded 100-event ring buffer, sanitizes `<userHome>` paths, captures renderer `error`/`unhandledrejection` and media import stages, and copies a plain-text `STAGEPRESENTER DEBUG REPORT`.

## Slide Transitions

- **Per-Slide Transition Model (`SlideTransition`)**: Stored optionally on `BlankSlide`, `TextSlide`, and `BibleSlide` (`src/shared/types.ts`) with safe default `DEFAULT_SLIDE_TRANSITION` (`{ effect: 'fade', durationMs: 500, direction: 'left' }`) in `useSlideStore`. Supported effects: `none`, `fade`, `push` (`left | right | up | down`), `wipe` (`left | right | up | down`), and `zoom`.
- **Dual-Layer Projector Engine (`PresentationOutput.tsx`)**: Executes GPU-accelerated CSS `opacity`, `transform`, and `clip-path` transitions across `outgoingSlide` and `displayedSlide` layers when live slide changes occur (`Go Live`, `Next`, `Previous`, or live slide updates), using `requestAnimationFrame` and timeout cleanup to prevent overlapping transitions on rapid navigation. Respects `prefers-reduced-motion`, preserves `StageDisplayView` synchronization to `activeSlide`, and passes `paused={state.outputMode === 'frozen'}` to `SlideRenderer` so video playback behavior is preserved.
- **Operator Controls (`SlidePropertiesPanel.tsx`)**: Provides a collapsible **Transitions** section with effect selector, duration control, direction selector (for `push`/`wipe`), and an interactive transition preview without animating ordinary operator slide selection.

## Presentation Library & Persistent Deck Management

- **Storage Architecture (`PresentationLibraryManager.ts`)**: Stores reusable saved decks in `userData/presentations/library/` (`catalog.json`, `catalog.bak.json`, and `decks/<id>/{presentation.json, thumbnail.png}`) cleanly isolated from `PptxImportManager`'s `userData/presentations/{assets,thumbs,catalog.json}` directory.
- **Data Safety & Autosave**: Uses serialized write queues, atomic `.tmp` + `rename` writes (with Windows `EPERM`/`EBUSY` fallback), automatic `catalog.bak.json` backups, corruption detection that pauses destructive writes, debounced autosave (1.5s) for opened saved presentations, `beforeunload` flush (skipping async thumbnail generation so IPC save dispatches immediately), and an `UnsavedChangesModal` guard when switching decks with unsaved edits.
- **Asset References & Thumbnails**: Saved decks reference `MediaManager` asset IDs and `PptxImportManager` slide sources without duplicating media binaries. `MediaManager.deleteAsset` checks `presentationLibraryManager.getAllReferencedMediaIds()` in addition to active slides and live output so shared images/videos cannot be deleted while used by any saved presentation. First-slide thumbnails (`320×180` PNG) are generated offscreen on HTML5 Canvas (`slideThumbnail.ts`) and served via `stage-media://library-thumb/<id>`.

## Portable Media Library Transfer (.selah)

- **Archive Format (`MediaTransferManager.ts`)**: Versioned (`formatVersion: 1`) standard ZIP container with `.selah` extension (`manifest.json`, `library/{media-catalog,collections,metadata}.json`, `media/{images,videos,thumbnails}/`, and `integrity/checksums.json`) using platform-independent forward-slash relative paths and UTF-8 filenames.
- **Streaming & Security**: Uses `StreamingZipWriter` and chunked `FileHandle` / `createReadStream` extraction so multi-GB video libraries transfer without loading binaries into RAM; rejects path traversal (`..`, backslashes, drive letters), forbidden executable extensions, size/entry-count limits, low disk space (`statfs`), and SHA-256 checksum mismatches.
- **Merge & Replace Modes**: `merge` deduplicates identical media via SHA-256 content hashes and remaps colliding IDs/collections safely; `replace` validates the entire archive first, backs up the existing `userData/media/` directory before committing, and restores automatically on error.

## Individual Presentation Transfer (.selahdeck)

- **Deck Archive (`PresentationDeckTransferManager.ts`)**: Reuses `StreamingZipWriter` and SHA-256 verification to package an individual saved presentation (`manifest.json`, `presentation.json`, referenced `assets/{images,videos,pptx}/`, optional `thumbnail.png`, and `integrity/checksums.json`) without exporting unrelated library media.
- **Asset Restoration & Conflict Handling**: On import, verifies SHA-256 checksums, reuses existing local Media Library assets by SHA-256 or registers newly restored assets into `MediaManager` (remapping slide/style `imageAssetId` references cleanly), detects duplicate presentation titles with rename support, and preserves existing presentations.

## Centralized Import & Export Manager

- **Unified Interface (`ImportExportModal.tsx`)**: Accessible from **Utilities > Import & Export** (`TopToolbar.tsx`) and **Media Library > Import & Export Manager** (`MediaLibraryView.tsx`) while preserving existing direct `.selah` and `.selahdeck` buttons. Provides **Import | Export** tabs across four categories: **Songs (`.selahsongs`)**, **Media Library (`.selah`)**, **Presentations (`.selahdeck`)**, and **Complete Backup (`.selahbackup`)**.
- **Portable Song Packages (`SongTransferManager.ts`)**: Reuses `StreamingZipWriter` / `readZipDirectory` / `readZipEntryBuffer` from `MediaTransferManager.ts` to export one, selected, or all songs with versioned `manifest.json`, `songs.json`, and SHA-256 `integrity/checksums.json`. Import validates package type/version/checksums, defaults missing `language` to `'uncategorized'`, detects duplicates by ID and normalized `title + artist`, supports **Skip Existing**, **Import as Copy** (new song & section UUIDs), and confirmed **Replace Existing**.
- **Complete Offline Backups (`BackupTransferManager.ts`)**: Packages Songs, Media Library catalog + assets, Saved Presentations, and safe user preferences (`shortcuts`, `clearBackgroundColor`, `workspace`) — excluding tokens, keys, caches, and debug logs — with SHA-256 checksums. Supports **Merge** (preserves existing data) and confirmed **Replace** (creates a verified `userData/backups/pre-restore-*.selahbackup` safety backup first and aborts if safety backup creation fails).

## Built-in Reliability Test Center (System Diagnostics)

- **UI Location**: **Settings (Shortcuts & Output modal) > System Diagnostics** (`SystemDiagnosticsPanel.tsx` inside `ShortcutSettingsModal.tsx`), with a dedicated `?mode=display-test` window (`ExternalDisplayTestPattern.tsx`).
- **Centralized Runner (`DiagnosticsManager.ts`)**: Executes RC.1 (Data & Storage), RC.2 (Display & Presentation), RC.3 (Media & Migration), and RC.4 (Packaging & Offline) checks with per-test error isolation, 15s bounded timeouts, cancellation, path sanitization (`<userData>`, `<userHome>`), and isolated temp sandboxes under `userData/diagnostics/sandbox-<uuid>/`.
- **Live Safety & History**: Safe checks never mutate active slides, Live output, or real user data; `External Display Test` is blocked when `isLive` is true and requires explicit operator confirmation (`PASS` / `FAIL` / `NOT TESTED`). Recent sessions (max 15) are stored in `userData/diagnostics/results.json`.

## Application Update System

- **Framework & Provider**: Uses `electron-updater` (`6.8.12`, compatible with `electron-builder` `26.18.0`) configured for **GitHub Releases** (`SKYRENZ/Multimedia`, `releaseType: draft`) in `electron-builder.yml` and `dev-app-update.yml`.
- **Main Process (`UpdateManager.ts`)**: Detects runtime target (`nsis`, `portable`, `mac`, `linux`, `development`), disables `autoDownload` and `autoInstallOnAppQuit` unless explicitly enabled, preserves `electron-updater` integrity/signature checks, handles offline/404/ENOSPC/verification failures gracefully, and blocks `quitAndInstall` whenever `PresentationManager.getState().isLive` is true.
- **UI & Preferences (`Settings > Application Updates`)**: `ApplicationUpdatesPanel.tsx` and a non-obtrusive update banner in `App.tsx` display current/new versions, release date, **What's New** release notes, download progress (bytes, %, speed), **Restart & Update** (flushing pending song/presentation/deck saves first), and preferences (`autoCheck: true`, `autoDownload: false`, `autoInstall: false`) persisted in `SettingsManager`.
- **Target Handling, Installation Path Preservation & Large Bundled Resources**: Stable identity (`appId: com.selah.app`, `productName: SELAH`, `win.executableName: SELAH`). Windows NSIS explicitly pins `oneClick: false`, `perMachine: false`, `allowElevation: true`, `allowToChangeInstallationDirectory: true`, `createStartMenuShortcut: true`, `deleteAppDataOnUninstall: false`, and `runAfterFinish: true` so incremental blockmap differential updates (`latest.yml` + `.blockmap`) preserve the existing installation path, shortcuts, and `userData`. Windows Portable detects `PORTABLE_EXECUTABLE_FILE`/`DIR` and opens the GitHub Release page for manual replacement without touching portable `userData`. macOS `DMG` + `ZIP` updates require Apple Developer signing (`MAC_CSC_LINK`) and notarization secrets in CI. `UpdateManager` records `lastInstallPath` / `lastInstalledVersion` in `SettingsManager`, verifies path continuity after updates, runs read-only duplicate installation detection (never auto-deleting other copies), and reports sanitized `PathVerified`/`Duplicates`/`Channel` metrics in `rc4-update-health` and `ApplicationUpdatesPanel`.
- **Diagnostics Integration**: `DiagnosticsManager` includes `rc4-update-health` (read-only metadata/config/failure check without downloading or installing).
- **Windows GitHub Actions Workflow (`.github/workflows/windows-release.yml`)**:
  - Coexists with `.github/workflows/build-macos.yml` and `.github/workflows/release.yml` without modifying macOS workflows.
  - `verify-windows` (`workflow_dispatch` and `v*.*.*` tags, `contents: read`): installs via `npm ci` (Node 22), validates `v<version>` tag matches `package.json` version, stages/verifies Windows LibreOffice + Poppler converters and `THIRD_PARTY_NOTICES.md`, runs `typecheck`/`lint`/`build`, packages `SELAH-Setup-${version}.exe`, `SELAH-Setup-${version}.exe.blockmap`, `SELAH-Portable-${version}.exe`, and `latest.yml` (`--publish never`), and uploads GitHub Actions artifacts.
  - `release-windows` (`v*.*.*` tag push only, `contents: write`): requires `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets (preserving `verifyUpdateCodeSignature: true`) and publishes to the shared GitHub **draft** release via `GITHUB_TOKEN` (`--publish always`).

## Phase 9: Advanced Visual Slide Editor

- **Element-Based Slide Model (`src/shared/types.ts`)**: `BlankSlide`, `TextSlide`, and `BibleSlide` optionally carry `elements?: SlideElement[]` (`TextSlideElement | ImageSlideElement | ShapeSlideElement`) in `1920×1080` logical coordinates (`x`, `y`, `width`, `height`, `rotation`, `zIndex`, `locked`, `visible`, `opacity`), preserving full backward compatibility with legacy slides, Song slides (`source`), Bible slides, and flattened PPTX slides (`pptxSource`).
- **Interactive Canvas (`SlideWorkspace.tsx`, `SlideCanvasOverlay.tsx`, `CanvasToolbar.tsx`)**: Supports Add Text, Insert Image (from `MediaManager` asset IDs without duplicating binaries), Add Shape (`rectangle`, `rounded-rectangle`, `ellipse`, `line`), single/multi-selection (`Shift+Click` & marquee), drag-and-drop with snap guides (centers, edges, safe margins, nearby elements), 8-point aspect-aware resizing, rotation handle, inline double-click text editing, zoom (`Fit`, `25%–150%`), and off-canvas element recovery.
- **Layer Management & Properties (`LayersPanel.tsx`, `ElementPropertiesSection.tsx`, `SlidePropertiesPanel.tsx`)**: Collapsible Layers panel for stacking order (`Front`/`Fwd`/`Backw`/`Back`), inline rename, Lock/Unlock, Show/Hide, Duplicate, and Delete; `SlidePropertiesPanel` switches contextually between slide properties and selected element properties.
- **Undo/Redo, Clipboard & Keyboard Editing (`slideStore.ts`)**: Bounded 40-step `historyPast`/`historyFuture` grouping continuous pointer drags into single checkpoints, `Ctrl+C`/`X`/`V` cross-slide element clipboard, `Arrow`/`Shift+Arrow` nudging, `Delete`, `Ctrl+A`, and `Escape`, all isolated from presentation navigation shortcuts and never mutating Live output until explicit **Go Live** / **Next** / **Previous**.
- **Renderer, Media Protection & Transfer**: `SlideRenderer.tsx` renders visible `elements` above Layer 4 without any editor chrome; `MediaLibraryView`, `MediaManager`, `PresentationLibraryManager`, and `PresentationDeckTransferManager` track and remap `ImageSlideElement.imageAssetId` references across deletions and `.selahdeck` transfers.

## Cross-Platform Compatibility & Pre-Release Validation

- **Preflight & Dependency Scripts (`presentation-app/scripts/`)**:
  - `npm run preflight` (`preflight.mjs`) runs `validate-deps.mjs`, `npm run typecheck`, `npm run lint`, `cross-platform-audit.mjs`, and `npm run build` with nonzero exit on failure.
  - `npm run deps:validate` (`validate-deps.mjs`) validates Node/npm versions, `.npmrc`, `package.json` vs `package-lock.json` integrity, `@emnapi/{core,runtime,wasi-threads}` entries inside `@tailwindcss/oxide-wasm32-wasi` and `@rolldown/binding-wasm32-wasi`, and runs `npm ci --dry-run --ignore-scripts` (unless `--fast` is passed).
  - `npm run deps:repair` (`repair-lockfile.mjs`) backs up `package-lock.json` to temp storage, regenerates the lockfile using `npm@10.9.2` (`--package-lock-only --ignore-scripts`) so bundled optional `@emnapi/*` entries required by GitHub Actions (Node 22 / npm 10) are preserved even when local development runs npm 11.x, prints `git diff --stat`, and verifies `npm ci --dry-run --ignore-scripts` (restoring the backup on failure).
- **Cross-Platform Git Hooks (`npm run hooks:install`)**: Installs `.git/hooks/pre-commit` (`validate-deps`, `typecheck`, `lint`) and `.git/hooks/pre-push` (`npm run preflight`) using minimal POSIX `/bin/sh` entrypoints (LF line endings) that locate `node` and delegate to `presentation-app/scripts/hook-runner.mjs`. This avoids calling `npm` directly inside Windows Git's `sh` environment (where `C:\Program Files\nodejs\npm` is a `#!/usr/bin/env bash` script that fails with `No such file or directory` when `bash` is absent from `PATH`); `hook-runner.mjs` invokes `npm.cmd` on Windows and `npm` on macOS/Linux.
- **Cross-Platform CI (`.github/workflows/compatibility-check.yml`)**: Runs `Windows Compatibility` (`windows-latest`) and `macOS Compatibility` (`macos-latest`) on pull requests, pushes to `main`/`Dev1`, and `workflow_dispatch` using `npm ci`, `validate-deps`, `cross-platform-audit`, `typecheck`, `lint`, `build`, converter checks, and unsigned `--dir` packaging checks.
- **Branch Protection & Release Gate**: Require `Windows Compatibility` and `macOS Compatibility` status checks on `main` in GitHub Repository Settings → Branches → Branch protection rules.
- **Diagnostics Integration (`CompatibilityManager.ts`)**: Dev-only **Development Compatibility** section in **Settings > System Diagnostics** with `Run Local Preflight`, `Validate Dependencies`, `Fix Dependency Lockfile`, `Open CI Results`, `Copy Compatibility Report`, commit SHA staleness detection, and honest `READY` / `BLOCKED` / `NOT VERIFIED` release readiness.

## UI/UX Refinement (Editor Mode, Live Operator Mode & Settings)

- **Workspace Navigation & Utilities (`TopToolbar.tsx`)**: Primary workspaces (`Presentation`, `Songs`, `Bible`, `Media`, `Library`) with `Editor` / `Live Mode` toggle, direct presentation controls (`Prev`, `Next`, `Go Live`, `Black`, `Clear`, `Freeze`, `Present`, `Stop`), and a **Utilities** menu grouping `Themes & Presets`, `Stage Display Window`, `Settings`, `Keyboard Shortcuts`, `System Diagnostics`, `Application Updates`, and `Help & Quick Guide`.
- **Three-Region Editor & Tabbed Inspector (`App.tsx`, `SlideSidebar.tsx`, `SlideWorkspace.tsx`, `SlidePropertiesPanel.tsx`)**: Resizable & collapsible left (`Slides` with `+ Add` button) and right (`Properties` | `Layers` tabs) sidebars, giving maximum space to the 16:9 canvas. `CanvasToolbar.tsx` simplifies top canvas actions to `+ Add` (Text, Image, Shape), `Undo`, `Redo`, contextual `Duplicate`/`Delete`, `Snap`, and Zoom (`Fit`, `25%–150%`).
- **Multi-Slide Selection & Bulk Actions (`SlideSidebar.tsx`, `slideStore.ts`)**: Transient `selectedSlideIds` and `selectionAnchorSlideId` support single-click, `Shift+Click` range, and `Ctrl`/`Cmd+Click` toggle selection with distinct `Preview`, `Selected`, and `Live` badges and a `"N slides selected"` bar. Right-click context menu preserves multi-selection when right-clicking a selected thumbnail (or selects only the clicked slide otherwise), clamps inside the viewport, supports Arrow/Escape navigation, and triggers bulk `duplicateSlides` (deep-cloned via `structuredClone` with unique slide/element IDs, inserted after the last selected slide) and `deleteSlides` (with confirmation dialog for multiple slides). Both bulk actions push a single grouped `historyPast` checkpoint for one-step Undo/Redo with safe selection reconciliation and Preview/Live isolation. Focus-scoped `Delete`/`Backspace`, `Ctrl`/`Cmd+A`, and `Escape` shortcuts never fire inside editable controls or while canvas elements are selected. Single-slide drag-and-drop disables automatically when multiple slides are selected or modifier keys are held.
- **Advanced Slide Viewing & Organization (`SlideSorterView.tsx`, `CompactListView.tsx`, `slideLabels.ts`, `StatusBar.tsx`)**: StatusBar exposes a compact **Editor | Sorter | List** switcher available in both Editor Mode and Live Mode, persisted in `SettingsManager` (`WorkspacePreferences.slideViewMode`, `sorterThumbnailSize`; never inside presentation files). `SlideSorterView` renders a responsive 16:9 grid with **Small / Medium / Large** zoom, single and grouped multi-slide drag-and-drop (`reorderSlidesGroup` with one Undo checkpoint), single-click navigation (updates Preview and returns to Editor or Live Mode without touching Live output; `Shift`/`Ctrl`/`Cmd+Click` stay in Sorter for multi-selection), `Enter`/double-click support, and context menu (**Open in Editor**, **Edit Label...**, **Select All**, **Duplicate**, **Delete**). `CompactListView` renders lightweight rows without `SlideRenderer` canvases for fast navigation across large decks. Shared `getSlideDisplayLabel(slide, songs)` resolves editor-only labels in priority order: explicit `slide.label` → `source.sectionLabel` / Song Library lookup (formatted with Smart Split `1/2`) → Scripture metadata → slide type/fallback, never inferring from lyrics text or projecting onto output. `songSlides.ts` embeds `sectionLabel` on generated slides and `refreshSongSlides` backfills missing labels without overwriting custom ones.
- **Live Operator Mode (`LiveOperatorView.tsx`)**: Distraction-free service view showing **PREVIEW (Selected)**, **LIVE OUTPUT** with `Black`/`Clear`/`Freeze`, **Next Slide**, `Prev`/`Next`/`Go Live`, and quick switches to Songs, Bible, and Editor Mode without interrupting Live output.
- **Categorized Settings & Layout Preferences (`ShortcutSettingsModal.tsx`, `SettingsManager.ts`)**: Organizes Settings into `General`, `Presentation`, `Display`, `Keyboard Shortcuts`, `Storage`, `Application Updates`, and `System Diagnostics`, persisting `WorkspacePreferences` (`presentationMode`, sidebar collapse/widths, `lastSettingsTab`, `editorZoom`) with **Reset Workspace Layout**.

## Phase 10: Advanced Text & Lyrics

- **Smart Lyrics Splitting (`src/renderer/src/utils/songSlides.ts`, `SongLibraryView.tsx`, `slideStore.ts`)**: Supports configurable `maxLinesPerSlide`, `maxCharsPerSlide`, `preserveSectionBoundaries`, and `sectionMode` (`new-slide`, `continue-if-fits`, `keep-whole`) while preserving song sequence, verse/chorus labels, and punctuation. `regenerateSongSlides` updates a selected section or full song with confirmation when manual slide edits exist.
- **Text Overflow Detection, Auto-Fit & Safe Margins (`src/renderer/src/utils/textMeasure.ts`, `SlideCanvasOverlay.tsx`, `ElementPropertiesSection.tsx`, `TextEditorPanel.tsx`, `SlidePropertiesPanel.tsx`)**: Offscreen HTML5 Canvas 2D text measurement (`measureTextBlockOverflow`, `measureTextElementOverflow`, `computeAutoFitFontSize`) detects horizontal/vertical overflow against slide bounds and safe margins (`marginX`/`marginY`, plus optional `Guides On/Off` overlay in `SlideCanvasOverlay` supporting 16:9 and 4:3). Operators can trigger **Auto Fit Font**, **Expand Text Box**, or **Split Across Slides** without silent formatting changes.
- **Reusable Lyrics & Scripture Templates (`ThemeManager.ts`, `themeStore.ts`, `StyleEditorModal.tsx`, `BibleView.tsx`)**: Ships 5 built-in templates (`Center Worship`, `Lower Third`, `Minimal`, `Scripture`, `Youth`) plus custom user-saved templates persisted in `themes.json`. Templates preview and apply cleanly within `Override > Song > Presentation > Default` inheritance without altering unrelated slide content or media, and are selectable directly in `BibleView` for Scripture layouts.

## Phase 12: Dynamic Live Mode, Multi-Window & Display Management

- **Dynamic Live Operator Workspace (`LiveOperatorView.tsx`, `SlideSidebar.tsx`, `StatusBar.tsx`)**: Features a draggable vertical split divider between **Preview** and **Live Output** (`28%–72%`, double-click to reset), per-monitor **Expand / Restore**, distraction-free **Focus Mode**, two-step **Confirm Stop** safeguard, dedicated **Next Slide Preview**, and a collapsible **Quick Access** dock (`Songs` | `Bible`) for previewing or sending individual sections/verses live without mutating the active presentation deck. `SlideSidebar` smoothly auto-scrolls to the active slide and highlights the upcoming slide with a `Next` badge; `StatusBar` displays logical canvas resolution (`1920×1080`), output connection state, and `Slide: N / total`.
- **GPU-Composited Keyframe Transitions (`src/renderer/src/utils/slideTransitionUtils.ts`, `main.css`, `PresentationOutput.tsx`, `LiveOperatorView.tsx`)**: Uses keyed CSS `@keyframes` layers (`animation-fill-mode: both`, `will-change`, `backface-visibility: hidden`, `translate3d`, `contain: layout style paint`, `transform-origin: center center`) with parent-measured `useLayoutEffect` + `ResizeObserver` `scale` (`computeSlideScale`) passed synchronously to every `SlideRenderer` layer and stable `incomingKey` identities that never remount when transitions end. Eliminates both the 1-frame Fade/word-pop glitch and the unscaled `scale(1)` enlarged-text flash on non-`1920×1080` outputs and `LiveOperatorView` monitors. `SlideRenderer` initializes `measuredScale` to `null` (hiding the logical canvas until measured), checks cached background images before paint (`img.complete && img.naturalWidth > 0`), and uses `decoding="sync"` in `output` mode. Full-layer mode stays mounted after `!sameBackground` transitions so background videos/images never remount; `sameBackground` transitions keep `steady-background` mounted continuously. Guards `black`/`clear` → `normal` transitions against stale outgoing animations, cleans up via `onAnimationEnd` (with `e.target === e.currentTarget` and fallback timer), and logs lightweight transition lifecycle events into `DebugPanel` (`=== TRANSITION DIAGNOSTICS ===`). Verified by `scripts/test-slide-transitions.mjs` (19 checks).
- **Optional Pop-Out Operator Windows (`ModuleWindowManager.ts`, `PopoutModuleWindow.tsx`)**: Supports detached, resizable `BrowserWindow`s for `?mode=songs` and `?mode=bible`, reusing `SongLibraryView` and `BibleView`. Tracks live window handles to prevent duplicates, persists debounced bounds and detached state via `SettingsManager` (validated against connected display `workArea` rects), and routes actions back to `MainWindow` over authorized typed `MODULE_WINDOW_*` IPC channels without creating a second presentation controller or interrupting Live output.
- **Display Management Panel (`DisplaysView.tsx`, `DisplayManager.ts`)**: New **Displays** workspace showing all connected monitors (plus **Previously Connected Displays**), OS refresh rate (`displayFrequency`), rotation, scale, primary/extended state, persistent custom labels/roles/enabled toggles (`AppSettings.displayConfigs` keyed by stable `display.key`), **Rescan Displays**, and live `SlideRenderer`-driven previews (audience, stage dual-preview, operator, standby, disabled) without continuous full-screen screenshot polling.

## Responsive Navigation & Button System

- **Adaptive Toolbar (`TopToolbar.tsx`, `main.css`)**: Uses a `ResizeObserver` on `<header>` to adapt to actual container width: full inline nav (`>= 1340px`), 4 inline routes + **`More ▾`** overflow (`1060px–1339px`), or a compact active-view dropdown (`< 1060px`). At narrow widths, `Black`/`Clear`/`Freeze` collapse into an **`Output ▾`** menu, `Prev`/`Next` switch to icon buttons (`‹`/`›`), and `Utilities ▾` compacts to `⋯`, keeping `Go Live`, `Present`, and `Stop` accessible with zero horizontal overflow (`overflow-x: hidden`). Shared `.selah-btn` tokens standardize heights, padding, radii, focus rings, hover, and disabled states.

## Optional Dependencies & Release Architecture (v1.5.1)

- **User-Managed Converters (`OptionalDependencyManager.ts`, `OptionalDependenciesPanel.tsx`)**: LibreOffice (`25.8.7`) and Poppler (`24.08.0-0` on Windows) are no longer bundled in default installers (`electron-builder.yml`). They are downloaded on demand with progress, cancellation, retry, disk-space/writability checks, SHA-256 verification (LibreOffice official `.sha256`), and atomic swaps (with rollback) into `<userData>/dependencies/<id>/<version>/` + `manifest.json`. `PptxImportManager` resolves converters in order: **1. Managed `userData`**, **2. Bundled `resources/converters` (backward compatibility)**, **3. System fallback**. Surfaced under **Settings > Storage > Optional Dependencies** and **System Diagnostics** (`rc4-pptx-conversion`).
- **Release & Auto-Update v1.5.1 (`electron-builder.yml`, `.github/workflows/*.yml`, `ApplicationUpdatesPanel.tsx`)**: Package version `1.5.1` (Git tag `v1.5.1`, release name `SELAH v1.5.1`). Patch release delivering the macOS external display borderless fullscreen fix, `display-metrics-changed` bounds guard, GPU/renderer error tracking, **MACOS PRESENTATION DIAGNOSTICS**, and dev-only Presentation Troubleshooting mode. Flattened `artifactName` values (`SELAH-Setup-${version}.${ext}`, `SELAH-Portable-${version}.${ext}`, `SELAH-macOS-${arch}.${ext}`) match flat GitHub Release assets directly (`latest.yml` and `latest-mac.yml`). CI workflows (`windows-release.yml`, `build-macos.yml`, `compatibility-check.yml`, `release.yml`) preserve `THIRD_PARTY_NOTICES.md` checks and duplicate-free `extraResources`. `build-macos.yml` also uploads `latest-mac*.yml` and `*.blockmap`, and `ApplicationUpdatesPanel` provides **Open Release Page** manual `.dmg` guidance on macOS (since unsigned macOS apps cannot auto-replace via Squirrel.Mac).
