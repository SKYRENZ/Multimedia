import { useMemo, useState } from 'react'
import type {
  FontFamily,
  FontWeight,
  HorizontalAlign,
  SlideStyle,
  Song,
  TextSlide,
  VerticalAlign
} from '@shared/types'
import { useThemeStore } from '../store/themeStore'
import { useSlideStore } from '../store/slideStore'
import { useSongStore } from '../store/songStore'
import { SlideRenderer } from './SlideRenderer'
import { BackgroundPanel } from './BackgroundPanel'
import { ColorControl } from './ColorControl'

export type StyleScope = 'song' | 'presentation' | 'default'

const FONT_FAMILIES: FontFamily[] = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Tahoma']

interface StyleEditorModalProps {
  isOpen: boolean
  initialScope: StyleScope
  song?: Song | null
  onClose: () => void
}

export function StyleEditorModal({
  isOpen,
  initialScope,
  song = null,
  onClose
}: StyleEditorModalProps): React.JSX.Element | null {
  const presets = useThemeStore((s) => s.presets)
  const templates = useThemeStore((s) => s.templates)
  const defaultStyle = useThemeStore((s) => s.defaultStyle)
  const savePreset = useThemeStore((s) => s.savePreset)
  const renamePreset = useThemeStore((s) => s.renamePreset)
  const deletePreset = useThemeStore((s) => s.deletePreset)
  const setDefaultPreset = useThemeStore((s) => s.setDefaultPreset)
  const setDefaultStyle = useThemeStore((s) => s.setDefaultStyle)
  const saveTemplate = useThemeStore((s) => s.saveTemplate)
  const deleteTemplate = useThemeStore((s) => s.deleteTemplate)

  const slides = useSlideStore((s) => s.slides)
  const presentationStyle = useSlideStore((s) => s.presentationStyle)
  const styleUndoStack = useSlideStore((s) => s.styleUndoStack)
  const applyStyleToSlides = useSlideStore((s) => s.applyStyleToSlides)
  const undoBulkStyle = useSlideStore((s) => s.undoBulkStyle)

  const updateSongStyle = useSongStore((s) => s.updateSongStyle)

  const [scope, setScope] = useState<StyleScope>(
    song ? initialScope : initialScope === 'song' ? 'presentation' : initialScope
  )
  const [draftStyle, setDraftStyle] = useState<SlideStyle>(() => {
    const source =
      (song && initialScope === 'song' ? song.style : null) ??
      (initialScope === 'presentation' ? presentationStyle : null) ??
      defaultStyle
    return {
      ...source,
      background: { ...source.background, overlay: { ...source.background.overlay } }
    }
  })

  const [activeTab, setActiveTab] = useState<
    'typography' | 'background' | 'layout' | 'presets' | 'templates'
  >('typography')
  const [overwriteOverrides, setOverwriteOverrides] = useState(false)
  const [newPresetName, setNewPresetName] = useState('')
  const [newTemplateName, setNewTemplateName] = useState('')
  const [newTemplateCategory, setNewTemplateCategory] = useState<'lyrics' | 'scripture'>('lyrics')
  const [newTemplateDesc, setNewTemplateDesc] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [isOverflowing, setIsOverflowing] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const previewSlide = useMemo<TextSlide>(() => {
    const sampleText =
      song?.sections.find((s) => s.lyrics.trim().length > 0)?.lyrics ??
      'Amazing grace, how sweet the sound\nThat saved a wretch like me'
    return {
      id: 'style-preview',
      type: 'text',
      text: sampleText,
      ...draftStyle
    }
  }, [song, draftStyle])

  const affectedStats = useMemo(() => {
    if (scope === 'default') {
      return { total: 0, overridden: 0 }
    }
    let total = 0
    let overridden = 0
    for (const s of slides) {
      if (s.type === 'blank' && s.pptxSource) continue
      if (scope === 'song') {
        if (s.type !== 'text' || s.source?.songId !== song?.id) continue
      } else if (s.type === 'blank') {
        continue
      }
      if ((s.type === 'text' || s.type === 'bible') && s.hasCustomStyleOverride) {
        overridden += 1
        if (overwriteOverrides) total += 1
      } else {
        total += 1
      }
    }
    return { total, overridden }
  }, [slides, scope, song, overwriteOverrides])

  if (!isOpen) return null

  const updateDraft = (patch: Partial<SlideStyle>): void => {
    setDraftStyle((prev) => ({ ...prev, ...patch }))
  }

  const handleSaveScopeOnly = async (): Promise<void> => {
    if (scope === 'song' && song) {
      updateSongStyle(song.id, draftStyle)
      setStatusMessage(`Saved style for "${song.title}".`)
    } else if (scope === 'default') {
      await setDefaultStyle(draftStyle)
      setStatusMessage('Updated global Default Style for newly generated slides.')
    } else {
      const count = applyStyleToSlides({
        scope: 'presentation',
        style: draftStyle,
        overwriteOverrides
      })
      setStatusMessage(`Applied Presentation Style to ${count} slide(s).`)
    }
  }

  const handleApplyToExistingSlides = (): void => {
    if (scope === 'song' && song) {
      updateSongStyle(song.id, draftStyle)
      const count = applyStyleToSlides({
        scope: 'song',
        songId: song.id,
        style: draftStyle,
        overwriteOverrides
      })
      setStatusMessage(`Applied "${song.title}" style to ${count} existing slide(s).`)
      return
    }
    if (scope === 'presentation') {
      const count = applyStyleToSlides({
        scope: 'presentation',
        style: draftStyle,
        overwriteOverrides
      })
      setStatusMessage(`Applied Presentation Style to ${count} existing slide(s).`)
      return
    }
    const count = applyStyleToSlides({
      scope: 'presentation',
      style: draftStyle,
      overwriteOverrides
    })
    setStatusMessage(`Applied Default Style to ${count} existing slide(s).`)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global Slide Styling & Theme Presets"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Slide Styling & Theme Presets</h2>
            <p className="text-[11px] text-zinc-400">
              Preview updates live in editor only; active projector output remains unchanged.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
              {song && (
                <button
                  type="button"
                  onClick={() => setScope('song')}
                  className={`cursor-pointer rounded px-2.5 py-1 ${
                    scope === 'song' ? 'bg-sky-600 font-semibold text-white' : 'text-zinc-400'
                  }`}
                >
                  This Song
                </button>
              )}
              <button
                type="button"
                onClick={() => setScope('presentation')}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  scope === 'presentation' ? 'bg-sky-600 font-semibold text-white' : 'text-zinc-400'
                }`}
              >
                Current Presentation
              </button>
              <button
                type="button"
                onClick={() => setScope('default')}
                className={`cursor-pointer rounded px-2.5 py-1 ${
                  scope === 'default' ? 'bg-sky-600 font-semibold text-white' : 'text-zinc-400'
                }`}
              >
                Default Style
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              ×
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs text-emerald-200">
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="cursor-pointer text-emerald-300 hover:text-emerald-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-zinc-800 overflow-hidden lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* LEFT: Live Style Preview */}
          <div className="flex flex-col justify-between gap-3 overflow-y-auto bg-zinc-950/60 p-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  Scope:{' '}
                  <strong className="text-sky-400">
                    {scope === 'song'
                      ? `Song: ${song?.title ?? 'Selected Song'}`
                      : scope === 'presentation'
                        ? 'Current Presentation'
                        : 'Global Default Style'}
                  </strong>
                </span>
                <span>16:9 Logical Preview</span>
              </div>
              <div className="overflow-hidden rounded-md border border-zinc-800 shadow-xl">
                <SlideRenderer
                  slide={previewSlide}
                  mode="preview"
                  onOverflowChange={setIsOverflowing}
                />
              </div>
              {isOverflowing && (
                <div className="rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                  Warning: Selected font size or margins may cause text overflow on long lyrics.
                </div>
              )}
            </div>

            {/* Bulk Apply Box */}
            <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-200">Bulk Update Existing Slides</span>
                <span className="text-[11px] text-zinc-400">
                  {scope === 'default'
                    ? 'Applies to newly generated slides'
                    : `${affectedStats.total} slide(s) will update`}
                </span>
              </div>

              {affectedStats.overridden > 0 && (
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={overwriteOverrides}
                    onChange={(e) => setOverwriteOverrides(e.target.checked)}
                    className="accent-sky-500"
                  />
                  Overwrite {affectedStats.overridden} slide(s) with custom overrides
                </label>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleSaveScopeOnly()}
                  className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                >
                  {scope === 'song'
                    ? 'Save Song Style'
                    : scope === 'default'
                      ? 'Save as Default Style'
                      : 'Save Presentation Style'}
                </button>

                <button
                  type="button"
                  onClick={handleApplyToExistingSlides}
                  disabled={scope !== 'default' && affectedStats.total === 0}
                  className="cursor-pointer rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Apply Style to Existing Slides ({affectedStats.total})
                </button>

                {styleUndoStack.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (undoBulkStyle()) {
                        setStatusMessage('Reverted last bulk style change.')
                      }
                    }}
                    className="cursor-pointer rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs text-amber-200 hover:bg-amber-500/25"
                  >
                    Undo Bulk Style
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Tabs (Typography / Background / Layout / Presets / Templates) */}
          <div className="flex min-h-0 flex-col overflow-hidden">
            <div className="grid grid-cols-5 border-b border-zinc-800 bg-zinc-950/60 text-xs">
              {(
                [
                  { id: 'typography', label: 'Typography' },
                  { id: 'background', label: 'Background' },
                  { id: 'layout', label: 'Layout' },
                  { id: 'presets', label: `Presets (${presets.length})` },
                  { id: 'templates', label: `Templates (${templates.length})` }
                ] as { id: typeof activeTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`cursor-pointer border-b-2 py-2.5 font-medium ${
                    activeTab === tab.id
                      ? 'border-sky-500 text-sky-400'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {activeTab === 'typography' && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="style-font-family"
                        className="block text-[11px] text-zinc-400"
                      >
                        Font Family
                      </label>
                      <select
                        id="style-font-family"
                        value={draftStyle.fontFamily}
                        onChange={(e) => updateDraft({ fontFamily: e.target.value as FontFamily })}
                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                      >
                        {FONT_FAMILIES.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="style-font-size" className="block text-[11px] text-zinc-400">
                        Font Size (px)
                      </label>
                      <input
                        id="style-font-size"
                        type="number"
                        min={16}
                        max={240}
                        value={draftStyle.fontSize}
                        onChange={(e) => {
                          const n = Number(e.target.value)
                          if (!Number.isNaN(n)) {
                            updateDraft({ fontSize: Math.min(240, Math.max(16, n)) })
                          }
                        }}
                        className="w-full rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="block text-[11px] text-zinc-400">Font Weight</span>
                      <div className="grid grid-cols-2 gap-1 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                        {(['normal', 'bold'] as FontWeight[]).map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => updateDraft({ fontWeight: w })}
                            className={`cursor-pointer rounded py-1 text-xs capitalize ${
                              draftStyle.fontWeight === w
                                ? 'bg-sky-600 font-semibold text-white'
                                : 'text-zinc-400'
                            }`}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-zinc-400">
                        <span>Line Spacing</span>
                        <span className="font-mono text-zinc-200">
                          {draftStyle.lineHeight.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1.0}
                        max={2.2}
                        step={0.05}
                        value={draftStyle.lineHeight}
                        onChange={(e) => updateDraft({ lineHeight: Number(e.target.value) })}
                        className="w-full cursor-pointer accent-sky-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <span className="block text-[11px] text-zinc-400">Horizontal Align</span>
                      <div className="grid grid-cols-3 gap-1 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                        {(['left', 'center', 'right'] as HorizontalAlign[]).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => updateDraft({ horizontalAlign: a })}
                            className={`cursor-pointer rounded py-1 text-xs capitalize ${
                              draftStyle.horizontalAlign === a
                                ? 'bg-sky-600 font-semibold text-white'
                                : 'text-zinc-400'
                            }`}
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[11px] text-zinc-400">Vertical Align</span>
                      <div className="grid grid-cols-3 gap-1 rounded border border-zinc-800 bg-zinc-950 p-0.5">
                        {(['top', 'center', 'bottom'] as VerticalAlign[]).map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => updateDraft({ verticalAlign: a })}
                            className={`cursor-pointer rounded py-1 text-xs capitalize ${
                              draftStyle.verticalAlign === a
                                ? 'bg-sky-600 font-semibold text-white'
                                : 'text-zinc-400'
                            }`}
                          >
                            {a}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <ColorControl
                    id="style-text-color"
                    label="Text Color"
                    value={draftStyle.textColor}
                    onChange={(hex) => updateDraft({ textColor: hex })}
                  />

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-200">
                    <input
                      type="checkbox"
                      checked={draftStyle.textShadow}
                      onChange={(e) => updateDraft({ textShadow: e.target.checked })}
                      className="accent-sky-500"
                    />
                    Enable Text Shadow (improves readability over images/videos)
                  </label>
                </div>
              )}

              {activeTab === 'background' && (
                <BackgroundPanel
                  background={draftStyle.background}
                  isImageError={false}
                  onUpdateBackground={(patch) =>
                    updateDraft({
                      background: {
                        ...draftStyle.background,
                        ...patch,
                        overlay: patch.overlay
                          ? { ...draftStyle.background.overlay, ...patch.overlay }
                          : draftStyle.background.overlay
                      }
                    })
                  }
                />
              )}

              {activeTab === 'layout' && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-zinc-400">
                      <span>Horizontal Safe Margin</span>
                      <span className="font-mono text-zinc-200">{draftStyle.marginX} px</span>
                    </div>
                    <input
                      type="range"
                      min={32}
                      max={320}
                      step={8}
                      value={draftStyle.marginX}
                      onChange={(e) => updateDraft({ marginX: Number(e.target.value) })}
                      className="w-full cursor-pointer accent-sky-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-zinc-400">
                      <span>Vertical Safe Margin</span>
                      <span className="font-mono text-zinc-200">{draftStyle.marginY} px</span>
                    </div>
                    <input
                      type="range"
                      min={32}
                      max={240}
                      step={8}
                      value={draftStyle.marginY}
                      onChange={(e) => updateDraft({ marginY: Number(e.target.value) })}
                      className="w-full cursor-pointer accent-sky-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-zinc-400">
                      <span>Maximum Text Width</span>
                      <span className="font-mono text-zinc-200">{draftStyle.maxWidthPercent}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={100}
                      step={5}
                      value={draftStyle.maxWidthPercent}
                      onChange={(e) => updateDraft({ maxWidthPercent: Number(e.target.value) })}
                      className="w-full cursor-pointer accent-sky-500"
                    />
                  </div>
                </div>
              )}

              {activeTab === 'presets' && (
                <div className="space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!newPresetName.trim()) return
                      void savePreset(newPresetName, draftStyle).then(() => {
                        setNewPresetName('')
                        setStatusMessage('Saved new style preset.')
                      })
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="New preset name..."
                      className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600"
                    />
                    <button
                      type="submit"
                      className="cursor-pointer rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
                    >
                      Save Preset
                    </button>
                  </form>

                  <div className="space-y-2">
                    {presets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          {renamingId === preset.id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault()
                                void renamePreset(preset.id, renameDraft)
                                setRenamingId(null)
                              }}
                            >
                              <input
                                type="text"
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => {
                                  void renamePreset(preset.id, renameDraft)
                                  setRenamingId(null)
                                }}
                                className="w-full rounded border border-sky-500 bg-zinc-900 px-2 py-0.5 text-xs text-zinc-100"
                              />
                            </form>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-zinc-200">
                                {preset.name}
                              </span>
                              {preset.isDefault && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  Default
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setDraftStyle({
                                ...preset.style,
                                background: {
                                  ...preset.style.background,
                                  overlay: { ...preset.style.background.overlay }
                                }
                              })
                              setStatusMessage(`Loaded preset "${preset.name}" into preview.`)
                            }}
                            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                          >
                            Apply
                          </button>
                          {!preset.isDefault && (
                            <button
                              type="button"
                              onClick={() => void setDefaultPreset(preset.id)}
                              className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-700"
                            >
                              Set Default
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(preset.id)
                              setRenameDraft(preset.name)
                            }}
                            title="Rename preset"
                            className="cursor-pointer rounded px-1.5 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            onClick={() => void deletePreset(preset.id)}
                            title="Delete preset"
                            className="cursor-pointer rounded px-1.5 py-1 text-xs text-rose-400 hover:bg-rose-500/15"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'templates' && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                    <p className="mb-2 text-[11px] font-medium text-zinc-300">
                      Save Current Layout as Reusable Template
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={newTemplateName}
                        onChange={(e) => setNewTemplateName(e.target.value)}
                        placeholder="Template name..."
                        className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                      />
                      <select
                        value={newTemplateCategory}
                        onChange={(e) =>
                          setNewTemplateCategory(e.target.value as 'lyrics' | 'scripture')
                        }
                        className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                      >
                        <option value="lyrics">Lyrics</option>
                        <option value="scripture">Scripture</option>
                      </select>
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={newTemplateDesc}
                        onChange={(e) => setNewTemplateDesc(e.target.value)}
                        placeholder="Optional description..."
                        className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        disabled={!newTemplateName.trim()}
                        onClick={() => {
                          if (!newTemplateName.trim()) return
                          void saveTemplate({
                            name: newTemplateName.trim(),
                            category: newTemplateCategory,
                            description: newTemplateDesc.trim() || undefined,
                            style: {
                              ...draftStyle,
                              background: {
                                ...draftStyle.background,
                                overlay: { ...draftStyle.background.overlay }
                              }
                            }
                          })
                          setNewTemplateName('')
                          setNewTemplateDesc('')
                        }}
                        className="cursor-pointer rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Save Template
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-zinc-100">
                              {tpl.name}
                            </span>
                            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-zinc-300">
                              {tpl.category}
                            </span>
                            {tpl.isBuiltIn && (
                              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                                Built-in
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[10px] text-zinc-400">
                            {tpl.description ? `${tpl.description} · ` : ''}
                            {tpl.style.fontFamily}, {tpl.style.fontSize}px,{' '}
                            {tpl.style.horizontalAlign}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftStyle({
                                ...tpl.style,
                                background: {
                                  ...tpl.style.background,
                                  overlay: { ...tpl.style.background.overlay }
                                }
                              })
                            }
                            className="cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                          >
                            Preview
                          </button>
                          {!tpl.isBuiltIn && (
                            <button
                              type="button"
                              onClick={() => void deleteTemplate(tpl.id)}
                              title="Delete custom template"
                              className="cursor-pointer rounded px-1.5 py-1 text-xs text-rose-400 hover:bg-rose-500/15"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
