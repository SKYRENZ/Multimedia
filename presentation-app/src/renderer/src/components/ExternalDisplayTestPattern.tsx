import { useMemo } from 'react'

export function ExternalDisplayTestPattern(): React.JSX.Element {
  const info = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    return {
      label: params.get('label') ?? 'External Display',
      id: params.get('id') ?? 'Unknown',
      res: params.get('res') ?? `${window.innerWidth}x${window.innerHeight}`,
      scale: params.get('scale') ?? String(window.devicePixelRatio)
    }
  }, [])

  return (
    <div className="relative flex h-screen w-screen flex-col items-center justify-between overflow-hidden border-8 border-emerald-400 bg-zinc-950 p-8 text-white select-none">
      {/* Corner alignment markers */}
      <div className="pointer-events-none absolute top-3 left-3 h-10 w-10 border-t-4 border-l-4 border-amber-400" />
      <div className="pointer-events-none absolute top-3 right-3 h-10 w-10 border-t-4 border-r-4 border-amber-400" />
      <div className="pointer-events-none absolute bottom-3 left-3 h-10 w-10 border-b-4 border-l-4 border-amber-400" />
      <div className="pointer-events-none absolute bottom-3 right-3 h-10 w-10 border-b-4 border-r-4 border-amber-400" />

      <div className="text-center">
        <p className="text-xs font-semibold tracking-[0.35em] text-emerald-400 uppercase">
          StagePresenter External Display Test
        </p>
        <h1 className="mt-2 text-4xl font-bold tracking-tight">{info.label}</h1>
      </div>

      <div className="flex flex-col items-center gap-6">
        <div className="grid grid-cols-3 gap-4 rounded-xl border border-zinc-700 bg-zinc-900/90 px-8 py-5 text-center">
          <div>
            <div className="text-xs text-zinc-400 uppercase">Display ID</div>
            <div className="mt-1 font-mono text-xl font-semibold text-zinc-100">{info.id}</div>
          </div>
          <div>
            <div className="text-xs text-zinc-400 uppercase">Resolution</div>
            <div className="mt-1 font-mono text-xl font-semibold text-emerald-300">{info.res}</div>
          </div>
          <div>
            <div className="text-xs text-zinc-400 uppercase">Scale Factor</div>
            <div className="mt-1 font-mono text-xl font-semibold text-sky-300">{info.scale}x</div>
          </div>
        </div>

        {/* Color calibration bars */}
        <div className="grid w-[560px] grid-cols-6 overflow-hidden rounded-lg border border-zinc-700">
          <div className="h-14 bg-white" />
          <div className="h-14 bg-red-600" />
          <div className="h-14 bg-green-600" />
          <div className="h-14 bg-blue-600" />
          <div className="h-14 bg-amber-400" />
          <div className="h-14 bg-black" />
        </div>
      </div>

      <p className="text-sm text-zinc-400">
        Screen boundary &amp; color verification pattern — confirm in Operator Settings.
      </p>
    </div>
  )
}
