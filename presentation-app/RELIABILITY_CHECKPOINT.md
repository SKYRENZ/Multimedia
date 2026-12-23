# STAGEPRESENTER RELIABILITY REPORT

Iteration: RC.1

## === STORAGE SUMMARY ===

- **Song Storage**: `<userData>/songs/songs.json`, `<userData>/songs/songs.bak.json` (`SongManager`)
- **Presentation Storage**:
  - Saved Decks: `<userData>/presentations/library/catalog.json`, `catalog.bak.json`, `decks/<id>/{presentation.json, thumbnail.png}` (`PresentationLibraryManager`)
  - Active Deck: `<userData>/presentations/active-deck.json`, `active-deck.bak.json` (`PptxImportManager`)
- **Media Storage**: `<userData>/media/catalog.json`, `catalog.bak.json`, `catalog.v1.bak.json` (v1 migration), `images/`, `videos/`, `thumbnails/` (`MediaManager`)
- **Theme Storage**: `<userData>/themes/themes.json`, `themes.bak.json` (`ThemeManager`)
- **Settings Storage**: `<userData>/settings/settings.json`, `settings.bak.json` (`SettingsManager`)
- **PPTX Storage**: `<userData>/presentations/catalog.json`, `catalog.bak.json`, `assets/<id>/`, `thumbs/<id>/` (`PptxImportManager`)

> **Application Identity Note**: In development, `package.json` (`"name": "presentation-app"`) causes `app.getPath('userData')` to resolve to `<AppData>\presentation-app`. In packaged builds (`electron-builder.yml` `productName: SELAH`), `userData` resolves to `<AppData>\SELAH`. Existing operator data currently resides in `<AppData>\presentation-app` and was backed up non-destructively prior to RC.1 testing.

## === PERSISTENCE TESTS ===

All runtime tests below were executed in isolated Electron main-process runs (`test-userdata`, `test-faildata`, `test-fixtures`), never modifying operator data.

| Test                                                | Expected                                                                                                    | Actual                                                         | Result     |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------- |
| Song create, edit, backup (`songs.bak.json`)        | Song saves, edits persist, backup created                                                                   | `song-rc1-001` saved & edited, `songs.bak.json` (524 B)        | PASS       |
| Presentation save, duplicate, rename, delete        | Deck CRUD updates catalog & disk files                                                                      | All 4 operations succeeded and persisted                       | PASS       |
| Presentation media reference protection             | Deleting asset used by saved deck is blocked                                                                | Blocked with reference error                                   | PASS       |
| Media import & cache clear                          | Imported PNG exists on disk; cache clear keeps original                                                     | `584ef698-...png` intact after `clearThumbnailCache`           | PASS       |
| Theme preset save & set default                     | Preset & `defaultStyle` persist to `themes.json`                                                            | Preset saved and marked default                                | PASS       |
| Settings update                                     | `clearBackgroundColor` persists to `settings.json`                                                          | `#123456` persisted                                            | PASS       |
| Active deck save                                    | `active-deck.json` written with slide list                                                                  | 946 B written                                                  | PASS       |
| `.selah` merge & SHA-256 rejection                  | Duplicate reused; bad SHA-256 rejected                                                                      | `reusedDuplicates=1`; bad archive rejected                     | PASS       |
| `.selahdeck` import & asset reuse                   | Imports deck and reuses matching SHA-256 asset                                                              | `reused=1`, new deck ID created                                | PASS       |
| Process restart verification (2nd Electron process) | Songs, decks (order, IDs, transitions, formatting, media ref), themes, settings, media, active deck persist | 6/6 restart checks passed                                      | PASS       |
| Corrupted `songs.json` protection                   | Preserves file on disk, status `corrupted`, blocks writes                                                   | Preserved & blocked                                            | PASS       |
| Corrupted `themes.json` protection                  | Preserves file on disk, blocks destructive writes                                                           | Fixed (previously overwrote with defaults); now preserved      | PASS       |
| Corrupted `presentations/library/catalog.json`      | Preserves file on disk, status `corrupted`, blocks writes                                                   | Preserved & blocked                                            | PASS       |
| Corrupted `media/catalog.json` protection           | Preserves file on disk, blocks writes                                                                       | Fixed (previously overwrote with empty catalog); now preserved | PASS       |
| Corrupted `active-deck.json` backup recovery        | Recovers slides from `active-deck.bak.json`                                                                 | Fixed (previously returned `[]`); now recovers                 | PASS       |
| Full `.pptx` LibreOffice conversion persistence     | Convert real `.pptx`, verify aspect ratio & restart                                                         | Not executed (requires interactive dialog / sample `.pptx`)    | NOT TESTED |
| `ENOSPC` / disk-full & OS permission lock           | Safe failure and preservation on disk-full / `EACCES`                                                       | Not simulated at OS level                                      | NOT TESTED |

## === DATA PROTECTION ===

- **Atomic Writes**: `.tmp` + `rename` with Windows `EPERM`/`EBUSY` fallback in `SongManager`, `MediaManager`, `ThemeManager`, `SettingsManager`, `PptxImportManager`, and `PresentationLibraryManager`.
- **Backups**: `.bak.json` written before replacement in `SongManager`, `PresentationLibraryManager`, `ThemeManager`, `MediaManager`, `SettingsManager`, and `PptxImportManager`.
- **Corruption Handling**: Corrupted JSON files are preserved untouched on disk; backup recovery is attempted where supported (`PresentationLibraryManager`, `ThemeManager`, `MediaManager`, `SettingsManager`, `PptxImportManager`).
- **Failed Load Protection**: `SongManager`, `PresentationLibraryManager`, `ThemeManager`, `MediaManager`, and `PptxImportManager` block destructive catalog writes when primary and backup loads fail on an existing corrupted/unreadable file.
- **Reference Integrity**: `MediaManager.deleteAsset` checks active slides, live output, and `PresentationLibraryManager.getAllReferencedMediaIds()`.

## === FINDINGS ===

- **Confirmed Issues**:
  1. `ThemeManager.loadThemes()` caught all errors (including corrupted JSON) and immediately called `persistThemes()`, overwriting `themes.json` with starter defaults; `persistThemes()` also swallowed non-`EPERM`/`EBUSY` rename errors and lacked a write queue.
  2. `MediaManager.loadAndMigrateCatalog()` reset `assets`/`collections` to `[]` on corrupted `catalog.json` without `catalog.bak.json` backup or write-blocking; `applyTransferredLibrary()` did not roll back in-memory state if `saveCatalog()` failed.
  3. `PptxImportManager.loadActiveDeck()` ignored `active-deck.bak.json`, `saveActiveDeck()`/`saveCatalog()` swallowed rename errors, and `loadCatalog()` lacked `catalog.bak.json` recovery and write-blocking.
  4. `PresentationLibraryManager` lacked Windows `EPERM`/`EBUSY` rename fallbacks and orphan directory cleanup on new-deck catalog write failure.
  5. `SettingsManager` lacked `settings.bak.json` backup recovery and write-queue serialization.
  6. `App.tsx` did not flush `saveActiveDeck` on `beforeunload`, and `presentationLibraryStore.flushPendingSave` awaited async thumbnail generation before sending the IPC save.
  7. Dev (`<AppData>\presentation-app`) and packaged (`<AppData>\SELAH`) builds resolve to different `userData` folders due to `package.json` `name` vs `electron-builder.yml` `productName`.
- **Files Modified**:
  - `src/main/ThemeManager.ts`
  - `src/main/MediaManager.ts`
  - `src/main/PptxImportManager.ts`
  - `src/main/PresentationLibraryManager.ts`
  - `src/main/SettingsManager.ts`
  - `src/renderer/src/store/presentationLibraryStore.ts`
  - `src/renderer/src/App.tsx`
  - `ARCHITECTURE.md`
  - `PROJECT_CONTEXT.md`
  - `RELIABILITY_CHECKPOINT.md` (created)

## === REMAINING RISKS ===

- **Unverified Functionality**:
  - Live `.pptx` conversion via bundled/system LibreOffice + Poppler and restart verification of converted slides.
  - Packaged Windows `.exe` (`SELAH`) `userData` path behavior and `stage-media://` Range streaming.
  - OS-level `ENOSPC` (disk full) and `EACCES` permission error simulation.
  - Real `BrowserWindow` `beforeunload` timing under rapid window close.
- **Manual Tests Required**:
  1. Import a real `.pptx` (16:9 and 4:3), restart the app, and confirm slide assets and aspect ratios persist.
  2. Test `beforeunload` by editing a song, active deck, and saved presentation and closing the window within 300ms.
  3. Decide whether packaged `SELAH` should share `<AppData>\presentation-app` or migrate from it on first launch.

## === BUILT-IN RELIABILITY TEST CENTER (RC.1–RC.4) ===

- **Location**: Top toolbar **Settings** button → **System Diagnostics** tab (`SystemDiagnosticsPanel.tsx`).
- **Automated & Interactive Coverage**:
  - **RC.1**: Storage locations & identity, Song Library integrity, Presentation Library integrity, Media catalog & disk integrity, Theme & Settings integrity, isolated R/W/rename test, backup & isolated restore verification, corruption & failed-write protection.
  - **RC.2**: Display detection & preferences, interactive **External Display Test** (`?mode=display-test`, blocked while Live), presentation control state verification, Preview vs Live protection, video/transition config check, Stage Display sync, monitor recovery policy.
  - **RC.3**: Media format allowlist & PNG decode, isolated media import & duplicate guard, `stage-media://` streaming check, thumbnail cache clear & preservation, Phase 4→7 legacy migration, `.selah` archive integrity, `.selahdeck` transfer.
  - **RC.4**: Environment detection, local/packaged resource validation, PPTX converter readiness, offline readiness, interactive offline checklist, packaged runtime check (`NOT TESTED` in dev), schema/upgrade compatibility.
- **History & Reports**: Bounded 15-session history saved in `<userData>/diagnostics/results.json` with **Copy Full Report** (`STAGEPRESENTER RELIABILITY REPORT`, sanitized paths).

## === APPLICATION UPDATE VERIFICATION ===

- **Framework**: `electron-updater` `6.8.12` with `electron-builder` `26.18.0` (`github` provider: `SKYRENZ/Multimedia`, `releaseType: draft`).
- **Verified**: TypeScript, ESLint, production build (`npm run build`), `Settings > Application Updates` UI, Live-presentation & unsaved-changes restart guards, `rc4-update-health` diagnostic check, and CI workflow updates (`.github/workflows/release.yml` uploading `.exe`, `.dmg`, `.zip`, `.blockmap`, `.yml`).
- **Not Yet Verified (Requires Published Releases & Signing)**: Live two-version NSIS upgrade (`1.0.0` → `1.0.1`) over HTTPS GitHub Releases, actual differential `.blockmap` byte-saving measurement, and signed/notarized macOS `MacUpdater` ZIP upgrade.

## === CROSS-PLATFORM COMPATIBILITY & PRE-RELEASE VALIDATION ===

- **Preflight**: `npm run preflight` (`validate-deps.mjs`, `typecheck`, `lint`, `cross-platform-audit.mjs`, `build`).
- **Root Cause of `@emnapi/*` CI Issue**: `@tailwindcss/oxide-wasm32-wasi@4.3.5` (optional) bundles `@emnapi/{core@1.11.3, runtime@1.11.3, wasi-threads@1.2.3}`. Local `npm 11.6.2` omitted `inBundle` entries for `@emnapi/runtime@1.11.3` and `@emnapi/core@1.11.3` when generating `package-lock.json`, causing `npm 10` on GitHub Actions (`node-version: '22'`) to fail `npm ci` with `EUSAGE Missing: @emnapi/runtime@1.11.3 from lock file`. Regenerating `package-lock.json` with `npm@10.9.2` (and pinning `repair-lockfile.mjs` to `npm@10.9.2`) resolves both `npm 10` and `npm 11` `npm ci`.
- **Git Hooks**: `npm run hooks:install` installed `.git/hooks/pre-commit` and `.git/hooks/pre-push`.
- **CI Workflow**: `.github/workflows/compatibility-check.yml` (`Windows Compatibility`, `macOS Compatibility`).

## === FINAL STATUS ===

**PARTIAL** — All isolated runtime persistence, restart, transfer, and corruption-simulation tests passed (28/28) after fixes, and `typecheck`, `lint`, and `build` succeeded; live PPTX LibreOffice conversion, OS-level `ENOSPC`/`EACCES`, and packaged `.exe` manual checks remain unverified.
