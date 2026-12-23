# Project Context

## Current Features (Phases 1–7)

- **Unified Media Library**: Centralized 3-column workspace for importing, organizing, searching, previewing, and reusing `PNG`, `JPG`, `JPEG`, `WebP`, `GIF`, `BMP`, `AVIF` images and `MP4`, `WebM`, runtime-decodable `MOV` videos under `userData/media/{images,videos,thumbnails}` with standardized `ImportMediaResult` contracts, Chromium decode validation, `MediaStorageStats` breakdown, and safe **Clear Thumbnail Cache**.
- **Collections, Favorites & Tags**: Virtual collections (create, rename, delete without deleting files), Favorites filter, lightweight tags, editable display names, and storage usage statistics.
- **Safe Media Deletion & Usage Tracking**: Authoritative usage tracking across active slides and live output; blocks deletion of referenced assets and migrates Phase 4 v1 catalogs safely to v2.
- **Video & Image Backgrounds**: `SlideRenderer` supports solid color, image, and muted looping video backgrounds (`Cover`, `Contain`, `Stretch`, opacity, and color overlay) with Range-streamed `stage-media://` playback.
- **Integrated Offline Bible**: World English Bible (`WEB`, Public Domain) with book/chapter/verse navigation, reference lookup, keyword search, verse-boundary splitting, and **Quick Go Live**.
- **Song Library & Lyrics Management**: Create, edit, delete (with confirmation), and search worship songs persisted in `userData/songs/songs.json` with automatic `songs.bak.json` backups, empty-state overwrite protection, explicit Save Status (`Unsaved Changes`/`Saving...`/`Saved`/`Save Failed` + Retry), `beforeunload` flush, and sanitized storage diagnostics.
- **Slide Management & Live Navigation**: Multi-slide creation, duplication, deletion, drag-and-drop reordering, independent blue (`Preview`) vs green (`Live`) states, **Go Live**, `Prev`/`Next`, keyboard shortcuts, and extended monitor fullscreen output.

## Completed Development Phases

- **Phase 1: Application Foundation & Blank Slide Presentation** (Complete)
- **Phase 2: Slide Management & Live Navigation** (Complete)
- **Phase 3: Text Slides & Formatting** (Complete)
- **Phase 4: Image Backgrounds & Media Management** (Complete)
- **Phase 5: Songs & Lyrics Management** (Complete)
- **Phase 6: Bible Integration** (Complete)
- **Phase 7: Unified Media Library & Asset Management** (Complete)
- **Global Slide Styling & Theme Presets**: Centralized `StyleEditorModal` (`Style` button in Song Details and `Theme` button in toolbar) with Typography (`lineHeight`, `textShadow`, font fallbacks), Background (reusing `useMediaStore`), Layout (`marginX`, `marginY`, `maxWidthPercent`), reusable persisted presets (`userData/themes/themes.json`), style inheritance (`Override > Song > Presentation > Default`), bulk slide updates with Undo, and reset-to-inherited controls.
- **Offline PowerPoint (.pptx) Import**: Import `.pptx` presentations into static high-resolution slides via local LibreOffice + PDF rasterization with ZIP/macro security checks, aspect-ratio preservation (`4:3` / `16:9`), preview modal, New/Append import modes, and local persistence under `userData/presentations/`.
- **Phase 8: Advanced Presentation Controls** (Complete)
- **Slide Transitions**: Per-slide `none`, `fade`, `push`, `wipe`, and `zoom` transitions with configurable duration and direction, dual-layer CSS projector animation in `PresentationOutput`, `prefers-reduced-motion` support, and interactive preview in `SlidePropertiesPanel`.
- **Presentation Library & Persistent Decks**: Save, organize, search, filter by category/favorites, preview, open, duplicate, rename, and delete reusable slide presentations in `userData/presentations/library/` with first-slide thumbnails, debounced autosave, `.bak` catalog backups, unsaved-changes confirmation, and cross-deck Media Library reference protection.
- **Portable Media Library Transfer (`.selah`)**: Offline cross-platform export and import of the entire Media Library (images, videos, thumbnails, collections, favorites, tags, and metadata) with streaming ZIP packaging, SHA-256 verification, Merge/Replace modes, and automatic backup on replacement.
- **Individual Presentation Transfer (`.selahdeck`)**: Export and import individual saved presentations (slides, formatting, transitions, themes, and referenced media/PPTX assets) with preview, SHA-256 deduplication, and duplicate-name conflict handling.
- **Reliability Checkpoint RC.1 (Complete)**: Audited all 8 persistence managers, verified restart and failure-simulation behavior in isolated Electron runs (28/28 checks passed), and fixed corruption-overwrite, backup-recovery, Windows `EPERM`/`EBUSY` rename fallback, and `beforeunload` flush gaps (see `RELIABILITY_CHECKPOINT.md`).
- **Built-in Reliability Test Center (RC.1–RC.4)**: Integrated **Settings > System Diagnostics** (`DiagnosticsManager`, `SystemDiagnosticsPanel`, `ExternalDisplayTestPattern`) for running automated checks, guided External Display & Offline confirmations, viewing session history (`userData/diagnostics/results.json`), and copying sanitized `STAGEPRESENTER RELIABILITY REPORT`s.
- **Application Update System**: Integrated `electron-updater` (`6.8.12`) with GitHub Releases (`SKYRENZ/Multimedia`), **Settings > Application Updates**, release notes, download progress, NSIS blockmap differential support, safe Windows Portable release-page guidance, Live-presentation & unsaved-changes restart guards, update preferences in `SettingsManager`, and `rc4-update-health` diagnostics.
- **Windows Release Workflow (`.github/workflows/windows-release.yml`)**: Dedicated Windows x64 NSIS + Portable GitHub Actions workflow (`workflow_dispatch` verification + `v*.*.*` draft release publishing) with tag/version validation, converter verification, signing secret enforcement for releases, and full coexistence with `.github/workflows/build-macos.yml`.
- **Phase 9: Advanced Visual Slide Editor (Complete)**: Multi-element canvas (`Text`, `Image`, `Shape`) in `1920×1080` logical coordinates with inline text editing, drag/resize/rotation, snap & alignment guides, zoom, collapsible Layers panel, lock/hide/duplicate, multi-select, copy/paste, bounded 40-step undo/redo, context-aware `SlidePropertiesPanel`, `.selahdeck` element/asset preservation, and `rc1-element-schema` diagnostics.
- **Cross-Platform Compatibility & Pre-Release Validation**: Added `npm run preflight`, `deps:validate`, `deps:repair`, `hooks:install` (`.git/hooks/pre-commit` & `pre-push` delegating to cross-platform `scripts/hook-runner.mjs` using `npm.cmd` on Windows), `.github/workflows/compatibility-check.yml` (`Windows Compatibility` & `macOS Compatibility`), and dev-only **Development Compatibility** controls in **Settings > System Diagnostics**.
- **UI/UX Refinement**: Streamlined `TopToolbar` with **Utilities** menu and `Editor` / `Live Mode` toggle, moved `Layers` into `SlidePropertiesPanel` (`Properties` | `Layers` tabs), added collapsible/resizable sidebars with persisted `WorkspacePreferences`, simplified `CanvasToolbar` (`+ Add`, `Undo`, `Redo`), added `LiveOperatorView`, and organized `Settings` into 7 categories with **Reset Workspace Layout**.
- **Phase 10: Advanced Text & Lyrics (Complete)**: Added Smart Lyrics Splitting (`maxLinesPerSlide`, `maxCharsPerSlide`, section boundary & continuation modes, and guarded slide regeneration in `SongLibraryView`), Canvas-measured text overflow detection with **Auto Fit Font** / **Expand Text Box** / **Split Across Slides** and toggleable 16:9 + 4:3 safe-margin guides, and 5 built-in + custom reusable Lyrics & Scripture templates (`Center Worship`, `Lower Third`, `Minimal`, `Scripture`, `Youth`) integrated with `StyleEditorModal` and `BibleView`.

## Pending Functionality (Future Phases)

- Audio playback / mixing (Phase 11)
- Cloud sync and authentication

## Known Limitations

- Video playback relies on Chromium's built-in codecs for MP4 (H.264/AAC) and WebM (VP8/VP9/AV1); unsupported codecs in `.mp4` containers display a playback error without crashing.
- Multi-monitor physical output, bulk video import, Phase 4→7 catalog migration on existing user data, and packaged-build media streaming require manual verification on Windows.
