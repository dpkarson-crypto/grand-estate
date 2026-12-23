import { Check, Circle, Flag, Link2, Play, Unlink, X } from 'lucide-react'
import { useState } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { COMPACT, useMediaQuery } from './useMediaQuery'

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  const Icon = done ? Check : Circle
  return (
    <li className={`flex items-center gap-2 ${done ? 'font-medium text-club' : ''}`}>
      <Icon size={16} strokeWidth={done ? 3 : 2} />
      {children}
    </li>
  )
}

export function HolePanel({ engine, view }: { engine: GameEngine; view: GameView }) {
  const compact = useMediaQuery(COMPACT)
  const [open, setOpen] = useState(false)
  const ready = view.hasTee && view.hasPin
  const link = () => {
    engine.linkHole()
    setOpen(true)
  }

  if (compact && !open) {
    return (
      <button
        type="button"
        onClick={ready ? link : () => setOpen(true)}
        className={`panel flex h-12 items-center gap-1.5 px-3.5 font-semibold ${ready ? '!bg-gold' : ''}`}
      >
        {ready ? <Link2 size={18} /> : <Flag size={18} />}
        {ready ? 'Link Hole' : view.holes.length ? `Holes (${view.holes.length})` : 'Holes'}
      </button>
    )
  }

  return (
    <section aria-label="Golf holes" className="panel flex max-h-[60vh] w-64 flex-col gap-2 p-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Golf holes</h2>
        {compact && (
          <button type="button" aria-label="Close holes" onClick={() => setOpen(false)} className="-m-2 grid size-10 place-items-center">
            <X size={18} />
          </button>
        )}
      </div>
      {view.holes.length > 0 && (
        <ul className="flex flex-col gap-2 overflow-y-auto">
          {view.holes.map((hole, i) => (
            <li key={hole.id} className="rounded-xl bg-parchment p-2">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">Hole {i + 1}</span>
                <span className="text-sm tabular-nums">
                  {hole.yards} yd, Par {hole.par}
                </span>
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => engine.playHole(hole.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-club py-1.5 font-medium text-cream compact:h-11 hover:bg-pine"
                >
                  <Play size={16} /> Play Hole
                </button>
                <button
                  type="button"
                  title="Unlink hole"
                  aria-label={`Unlink hole ${i + 1}`}
                  onClick={() => engine.unlinkHole(hole.id)}
                  className="rounded-lg px-2 hover:bg-cream compact:px-3.5"
                >
                  <Unlink size={16} />
                </button>
              </div>
              {hole.best !== null && <p className="mt-1 text-sm">Best score: {hole.best}</p>}
            </li>
          ))}
        </ul>
      )}
      <ul className="flex flex-col gap-1 text-sm">
        <Step done={view.hasTee}>Place a Tee Box</Step>
        <Step done={view.hasPin}>Place a Pin &amp; Flag</Step>
      </ul>
      <button
        type="button"
        disabled={!ready}
        onClick={link}
        className="flex items-center justify-center gap-1.5 rounded-lg bg-gold py-1.5 font-semibold compact:h-11 hover:brightness-105 disabled:bg-parchment disabled:text-pine/50"
      >
        <Link2 size={17} /> Link Hole
      </button>
    </section>
  )
}
