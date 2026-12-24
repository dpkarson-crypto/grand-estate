import { Flag, Landmark, Link2, Sailboat, X } from 'lucide-react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { HolePanel } from './HolePanel'
import { Inspector } from './Inspector'
import { OfficePanel } from './OfficePanel'
import type { WindowName } from './windows'
import { COMPACT, useMediaQuery } from './useMediaQuery'

export type Side = 'holes' | 'office' | null

interface Props {
  engine: GameEngine
  view: GameView
  side: Side
  setSide: (side: Side) => void
  onOpen: (name: WindowName) => void
}

/** Buttons for the holes, the office and sailing, with one panel open at a time. */
export function SidePanel({ engine, view, side, setSide, onOpen }: Props) {
  const compact = useMediaQuery(COMPACT)
  const ready = view.hasTee && view.hasPin
  const { selected } = view
  const shown = selected ? 'selected' : side
  const open = (next: Side) => {
    engine.select(null)
    setSide(side === next && !selected ? null : next)
  }
  const tab = (active: boolean) =>
    `panel flex h-10 items-center gap-1.5 px-3 font-medium compact:h-11 compact:px-2.5 compact:text-sm ${active ? '!bg-club text-cream' : 'hover:bg-parchment'}`

  return (
    <div className="relative flex min-h-0 flex-col items-end gap-2.5">
      <div className="flex gap-1.5">
        <button type="button" className={`relative ${tab(shown === 'office')}`} aria-expanded={shown === 'office'} onClick={() => open('office')}>
          <Landmark size={17} className="compact:hidden" /> <span className="snug:hidden compact:hidden">Staff &amp; Finances</span><span className="hidden snug:inline compact:inline">Office</span>
          {shown !== 'office' && view.estate.needs.length > 0 && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-flag" title="Guests are short of something. See Report" />}
        </button>
        {ready ? (
          <button
            type="button"
            className={`${tab(false)} !bg-gold`}
            onClick={() => {
              engine.linkHole()
              setSide('holes')
            }}
          >
            <Link2 size={17} className="compact:hidden" /> Link Hole
          </button>
        ) : (
          <button type="button" className={tab(shown === 'holes')} aria-expanded={shown === 'holes'} onClick={() => open('holes')}>
            <Flag size={17} className="compact:hidden" /> {view.holes.length ? `Holes (${view.holes.length})` : 'Holes'}
          </button>
        )}
        <button type="button" className={tab(false)} title="Take a boat out" onClick={() => engine.goSailing()}>
          <Sailboat size={17} /> Sail
        </button>
      </div>
      {shown && (
        <section aria-label={selected?.name ?? (side === 'office' ? 'Staff & Finances' : 'Golf holes')} className="panel flex max-h-[min(58vh,calc(100dvh-25rem))] w-70 short:!w-60 flex-col gap-2.5 overflow-y-auto p-3 compact:absolute compact:top-full compact:right-0 compact:z-10 compact:mt-2 compact:max-h-[60vh]">
          {(selected || compact) && (
            <div className="-mb-1 flex items-center justify-between">
              <h2 className="font-semibold">{selected?.name ?? (side === 'office' ? 'Staff & Finances' : 'Golf holes')}</h2>
              <button type="button" aria-label="Close panel" onClick={() => (selected ? engine.select(null) : setSide(null))} className="-m-1.5 grid size-10 place-items-center">
                <X size={18} />
              </button>
            </div>
          )}
          {selected ? <Inspector engine={engine} selected={selected} onOpen={onOpen} /> : side === 'office' ? <OfficePanel engine={engine} estate={view.estate} onBuild={() => compact && setSide(null)} /> : <HolePanel engine={engine} view={view} />}
        </section>
      )}
    </div>
  )
}
