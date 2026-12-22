interface UnsavedChangesModalProps {
  presentationName: string
  onSaveAndContinue: () => Promise<void>
  onDiscardAndContinue: () => void
  onCancel: () => void
}

export function UnsavedChangesModal({
  presentationName,
  onSaveAndContinue,
  onDiscardAndContinue,
  onCancel
}: UnsavedChangesModalProps): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
        <h2 className="text-sm font-semibold text-zinc-100">Unsaved Changes</h2>
        <p className="mt-2 text-xs leading-relaxed text-zinc-300">
          You have unsaved changes in{' '}
          <span className="font-semibold text-zinc-100">{presentationName}</span>. Would you like to
          save before switching presentations?
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onDiscardAndContinue}
            className="cursor-pointer rounded-md border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/70"
          >
            Discard Changes
          </button>
          <button
            type="button"
            onClick={() => void onSaveAndContinue()}
            className="cursor-pointer rounded-md bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  )
}
