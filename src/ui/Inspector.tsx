import { Sailboat, Shovel } from 'lucide-react'
import type { GameEngine, SelectedView } from '../game/GameEngine'
import { money } from './format'

const STATUS: Record<string, string> = {
  yours: 'Your boat is here',
  occupied: 'Rented to a visiting boat',
  expected: 'A boat is on its way in',
  vacant: 'Vacant, waiting for a boat',
  'cut off': 'No deep channel to the sea. Dredge one so boats can reach it',
}

/** Facts and actions for the building or slip the player clicked. */
export function Inspector({ engine, selected }: { engine: GameEngine; selected: SelectedView }) {
  const { slip } = selected
  const primary = 'flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium compact:h-11'
  return (
    <>
      {slip && <p className={`text-sm ${slip.status === 'cut off' ? 'font-medium text-flag' : ''}`}>{STATUS[slip.status]}</p>}
      <dl className="flex flex-col gap-0.5 text-sm">
        {selected.facts.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-3">
            <dt>{name}</dt>
            <dd className="text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {slip?.status === 'yours' && (
        <>
          <button type="button" onClick={() => engine.goSailing(selected.id)} className={`${primary} bg-club text-cream hover:bg-pine`}>
            <Sailboat size={18} /> Go Sailing
          </button>
          <button type="button" onClick={() => engine.sellBoat(selected.id)} className={`${primary} bg-parchment hover:brightness-95`}>
            Sell boat for {money(slip.cost / 2)}
          </button>
        </>
      )}
      {slip && slip.status !== 'yours' && (
        <button type="button" onClick={() => engine.buyBoat(selected.id)} className={`${primary} bg-gold hover:brightness-105`}>
          <Sailboat size={18} /> Buy {slip.boat}, {money(slip.cost)}
        </button>
      )}
      <button type="button" onClick={() => engine.demolish(selected.id)} className={`${primary} text-flag hover:bg-parchment`}>
        <Shovel size={17} /> Demolish{selected.refund > 0 ? `, get ${money(selected.refund)} back` : ''}
      </button>
    </>
  )
}
