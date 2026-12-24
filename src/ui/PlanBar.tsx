import { Check, Hammer, Layers, RotateCw, X } from 'lucide-react'
import type { GameEngine, PlanView } from '../game/GameEngine'
import type { Paving, RouteStyle } from '../game/PathPlanner'
import { Surface } from '../game/types'
import { Strip } from './Strip'
import { money } from './format'

const PAVINGS: { id: Paving; name: string }[] = [
  { id: Surface.Path, name: 'Walkway' }, { id: Surface.CartPath, name: 'Cart path' }, { id: Surface.Road, name: 'Road' }, { id: 'street', name: 'Road + sidewalks' }, { id: 'boulevard', name: 'With bike lanes' },
]

const STYLES: { id: RouteStyle; name: string }[] = [{ id: 'scenic', name: 'Scenic' }, { id: 'direct', name: 'Direct' }]

/** Asks before anything is built: what it costs, what is left, and whether it fits. */
export function PlanBar({ engine, plan }: { engine: GameEngine; plan: PlanView }) {
  const { title, note, hint, cost, turns, link, paving, style, single, block } = plan
  const button = 'flex h-11 items-center justify-center gap-1.5 rounded-xl px-3 font-medium whitespace-nowrap'
  return (
    <section aria-label="Confirm building" data-plan className="panel flex w-full max-w-2xl flex-wrap items-center justify-between gap-x-5 gap-y-2 p-3">
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="font-bold">{title}</h2>
        {block ? <p role="alert" className="text-sm font-medium text-flag">{block}</p> : <p className="text-sm text-pine/80">{note}</p>}
      </div>
      {link && (
        <button type="button" role="switch" aria-checked={link.on} onClick={() => engine.toggleLink()} className="flex h-9 items-center gap-2 rounded-xl bg-parchment px-2.5 text-sm font-medium whitespace-nowrap hover:brightness-95">
          <span className={`grid size-5 place-items-center rounded border-2 border-pine/70 ${link.on ? 'bg-club text-cream' : 'bg-cream'}`}>{link.on && <Check size={14} strokeWidth={3} />}</span>
          Connect with a path <span className="tabular-nums opacity-75">{money(link.cost)}</span>
        </button>
      )}
      {paving !== null && (
        <div className="min-w-0 max-w-full"><Strip label="path choices" className="gap-1">
          {STYLES.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={style === id} onClick={() => engine.setStyle(id)} className={`h-9 shrink-0 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap ${style === id ? 'bg-club text-cream' : 'bg-parchment hover:brightness-95'}`}>
              {name}
            </button>
          ))}
          <span className="mx-1 h-6 w-0.5 shrink-0 bg-pine/20" />
          {PAVINGS.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={paving === id} onClick={() => engine.setPaving(id)} className={`h-9 shrink-0 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap ${paving === id ? 'bg-gold' : 'bg-parchment hover:brightness-95'}`}>
              {name}
            </button>
          ))}
        </Strip></div>
      )}
      <div className="flex gap-2 compact:w-full short:w-auto">
        <button type="button" title="Shortcut: Esc" onClick={() => engine.cancelPlan()} className={`${button} bg-parchment hover:brightness-95`}>
          {single ? <><Layers size={17} /> All places</> : <><X size={17} /> Cancel</>}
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
      <p className={`w-full text-xs text-pine/70 short:hidden ${paving === null ? 'compact:hidden' : ''}`}>{hint}</p>
    </section>
  )
}
