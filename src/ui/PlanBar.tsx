import { Hammer, RotateCw, X } from 'lucide-react'
import type { GameEngine, PlanView } from '../game/GameEngine'
import { money } from './format'

/** Asks before a building goes up: what it costs, what is left, and whether it fits. */
export function PlanBar({ engine, plan }: { engine: GameEngine; plan: PlanView }) {
  const { name, cost, cash, hours, turns, block } = plan
  const time = hours <= 0 ? 'Opens at once' : hours < 24 ? `${Math.round(hours)} hours to build` : `${Math.round((hours / 24) * 10) / 10} days to build`
  const button = 'flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 font-medium whitespace-nowrap'
  return (
    <section aria-label="Confirm building" data-plan className="panel flex w-full max-w-2xl flex-wrap items-center justify-between gap-x-5 gap-y-2 p-3">
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="font-bold">Build {name} here?</h2>
        {block ? <p role="alert" className="text-sm font-medium text-flag">{block}</p> : <p className="text-sm text-pine/80">{time}. {money(cash - cost)} left after paying</p>}
      </div>
      <div className="flex gap-2 compact:w-full short:w-auto">
        <button type="button" title="Shortcut: Esc" onClick={() => engine.cancelPlan()} className={`${button} bg-parchment hover:brightness-95`}>
          <X size={17} /> Cancel
        </button>
        {turns && (
          <button type="button" title="Shortcut: R" onClick={() => engine.turnBuilding()} className={`${button} bg-parchment hover:brightness-95`}>
            <RotateCw size={17} /> Turn
          </button>
        )}
        <button type="button" title="Shortcut: Enter" disabled={block !== null} onClick={() => engine.confirmPlan()} className={`${button} flex-1 bg-club text-cream enabled:hover:brightness-110 disabled:opacity-45`}>
          <Hammer size={17} /> Build <span className="tabular-nums">{money(cost)}</span>
        </button>
      </div>
      <p className="w-full text-xs text-pine/70 compact:hidden">Click another spot to move it. Nothing is paid until you press Build.</p>
    </section>
  )
}
