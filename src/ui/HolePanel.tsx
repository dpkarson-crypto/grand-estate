import { Check, Circle, Play, Unlink } from 'lucide-react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { money } from './format'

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
  return (
    <>
      {view.holes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {view.holes.map((hole, i) => (
            <li key={hole.id} className="rounded-xl bg-parchment p-2">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">Hole {i + 1}</span>
                <span className="text-sm tabular-nums">
                  {hole.yards} yd, Par {hole.par}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded bg-cream" role="img" aria-label={`Quality ${hole.quality} out of 100`}>
                <div className="h-full bg-club" style={{ width: `${hole.quality}%` }} />
              </div>
              <p className="mt-1 text-sm">
                Quality {hole.quality}, condition {hole.condition}%, green fee {money(hole.fee)}
              </p>
              {hole.tip && <p className="text-sm">To improve it, {hole.tip}</p>}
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
      <p className="text-sm font-semibold">{view.holes.length ? 'Next hole' : 'Your first hole'}</p>
      <ul className="flex flex-col gap-1 text-sm">
        <Step done={view.hasTee}>Place a Tee Box</Step>
        <Step done={view.hasPin}>Place a Pin &amp; Flag</Step>
        <Step done={false}>Press Link Hole</Step>
      </ul>
    </>
  )
}
