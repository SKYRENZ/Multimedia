import { useState } from 'react'

interface SavePresentationModalProps {
  mode: 'save' | 'save-as' | 'edit-meta'
  categories: string[]
  initialName?: string
  initialDescription?: string
  initialCategory?: string
  initialTags?: string[]
  onCreateCategory: (name: string) => Promise<{ ok: boolean; error?: string }>
  onSubmit: (data: {
    name: string
    description: string
    category: string
    tags: string[]
  }) => Promise<void>
  onClose: () => void
}

export function SavePresentationModal({
  mode,
  categories,
  initialName = '',
  initialDescription = '',
  initialCategory = 'Worship',
  initialTags = [],
  onCreateCategory,
  onSubmit,
  onClose
}: SavePresentationModalProps): React.JSX.Element {
  const [name, setName] = useState(
    mode === 'save-as' && initialName ? `${initialName} (Copy)` : initialName
  )
  const [description, setDescription] = useState(initialDescription)
  const [category, setCategory] = useState(
    categories.includes(initialCategory) ? initialCategory : (categories[0] ?? 'General')
  )
  const [tagsText, setTagsText] = useState(initialTags.join(', '))
  const [newCategoryName, setNewCategoryName] = useState('')
  const [showNewCategory, setShowNewCategory] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const title =
    mode === 'save-as'
      ? 'Save Presentation As'
      : mode === 'edit-meta'
        ? 'Edit Presentation Details'
        : 'Save Presentation'

  const handleAddCategory = async (): Promise<void> => {
    const trimmed = newCategoryName.trim()
    if (!trimmed) return
    const res = await onCreateCategory(trimmed)
    if (res.ok) {
      setCategory(trimmed)
      setNewCategoryName('')
      setShowNewCategory(false)
    } else if (res.error) {
      setError(res.error)
    }
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Please enter a presentation name.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        category,
        tags
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save presentation.')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Presentation Name
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Worship Line – Sunday"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-300">Category</label>
              <button
                type="button"
                onClick={() => setShowNewCategory((prev) => !prev)}
                className="cursor-pointer text-[11px] text-sky-400 hover:text-sky-300"
              >
                {showNewCategory ? 'Cancel' : '+ New Category'}
              </button>
            </div>
            {showNewCategory ? (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Custom category name"
                  className="flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Add
                </button>
              </div>
            ) : (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Description <span className="text-zinc-500">(optional)</span>
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Sunday worship lyrics for the main service..."
              className="w-full resize-none rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-300">
              Tags <span className="text-zinc-500">(comma-separated, optional)</span>
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="sunday, morning, worship"
              className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="cursor-pointer rounded-md bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {saving ? 'Saving...' : mode === 'edit-meta' ? 'Save Details' : 'Save Presentation'}
          </button>
        </div>
      </form>
    </div>
  )
}
