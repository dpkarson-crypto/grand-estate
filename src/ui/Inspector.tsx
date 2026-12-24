import { ChevronsUp, Hammer, Play, Sailboat, Shovel } from 'lucide-react'
import type { GameEngine, SelectedView } from '../game/GameEngine'
import { TIERS } from '../game/EconomyManager'
import { money } from './format'
import { CLUB_WINDOWS } from './windows'
import type { WindowName } from './windows'

const STATUS: Record<string, string> = {
  yours: 'Your boat is here',
  occupied: 'Rented to a visiting boat',
  expected: 'A boat is on its way in',
  vacant: 'Vacant, waiting for a boat',
  'cut off': 'No deep channel to the sea. Dredge one so boats can reach it',
}

const TIER_NAMES = { low: 'Low', fair: 'Fair', luxury: 'Luxury' }
const TIER_NOTES = {
  low: 'More guests say yes, and they enjoy the bargain',
  fair: 'A standard price for a standard mood',
  luxury: 'Nearly half as much again, but guests may walk away grumbling',
}

/** Facts and actions for the building or slip the player clicked. */
export function Inspector({ engine, selected, onOpen }: { engine: GameEngine; selected: SelectedView; onOpen: (name: WindowName) => void }) {
  const { slip, tier, condition, profit, hole, site, trouble, upgrade } = selected
  const place = hole?.id ?? selected.id
  const primary = 'flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium compact:h-11'
  return (
    <>
      {site && (
        <div>
          <p className="flex justify-between text-sm"><span>{site.upgrading ? 'Builders at work. It stays open' : 'Under construction'}</span><span className="font-semibold tabular-nums">{site.hours} {site.hours === 1 ? 'hour' : 'hours'} left</span></p>
          <div className="mt-0.5 h-2 overflow-hidden rounded bg-parchment" aria-hidden="true"><div className="h-full bg-gold" style={{ width: `${site.progress * 100}%` }} /></div>
          <button type="button" onClick={() => engine.rushWork(selected.id)} className={`${primary} mt-2 w-full bg-gold hover:brightness-105`}><Hammer size={17} /> Finish now for {money(site.rush)}</button>
        </div>
      )}
      {upgrade && (
        <div className="flex items-center justify-between text-sm">
          <span>Level {upgrade.level} of {upgrade.top}, <span className="font-semibold">{upgrade.name}</span></span>
          <span className="flex gap-1" aria-hidden="true">
            {Array.from({ length: upgrade.top }, (_, i) => <span key={i} className={`size-2.5 rounded-full border border-pine/60 ${i < upgrade.level ? 'bg-gold' : ''}`} />)}
          </span>
        </div>
      )}
      {upgrade?.next && !site && (
        <div>
          <button
            type="button"
            disabled={upgrade.next.block !== null}
            onClick={() => engine.upgrade(selected.id)}
            className={`${primary} w-full bg-gold enabled:hover:brightness-105 disabled:opacity-50`}
          >
            <ChevronsUp size={18} /> Build up to {upgrade.next.name}, {money(upgrade.next.cost)}
          </button>
          <p className="mt-1 text-sm">{upgrade.next.block ?? upgrade.next.gains.join('. ')}</p>
        </div>
      )}
      {trouble && <p className="text-sm font-medium text-flag">{trouble}</p>}
      {slip && <p className={`text-sm ${slip.status === 'cut off' ? 'font-medium text-flag' : ''}`}>{STATUS[slip.status]}</p>}
      {slip?.note && <p className="text-sm font-medium text-flag">{slip.note}</p>}
      {condition !== null && (
        <div>
          <p className="flex justify-between text-sm"><span>Condition</span> <span className="font-semibold tabular-nums">{condition}%</span></p>
          <div className="mt-0.5 h-2 overflow-hidden rounded bg-parchment" aria-hidden="true">
            <div className={`h-full ${condition >= 75 ? 'bg-club' : condition >= 50 ? 'bg-gold' : 'bg-flag'}`} style={{ width: `${condition}%` }} />
          </div>
        </div>
      )}
      <dl className="flex flex-col gap-0.5 text-sm">
        {selected.facts.map(([name, value]) => (
          <div key={name || value} className="flex justify-between gap-3">
            <dt>{name}</dt>
            <dd className="text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
        {profit !== null && (
          <div className="flex justify-between gap-3 border-t-2 border-parchment pt-0.5 font-semibold">
            <dt>Profit yesterday</dt>
            <dd className={`tabular-nums ${profit < 0 ? 'text-flag' : 'text-club'}`}>{money(profit)}</dd>
          </div>
        )}
      </dl>
      {tier && (
        <div>
          <label className="flex items-center justify-between text-sm font-medium">
            <span>Price</span>
            <span className="font-semibold">{TIER_NAMES[tier]}</span>
          </label>
          <input
            type="range"
            min={0}
            max={2}
            step={1}
            value={TIERS.indexOf(tier)}
            aria-label="Price level"
            aria-valuetext={TIER_NAMES[tier]}
            onChange={(e) => engine.setTier(place, TIERS[Number(e.currentTarget.value)])}
            className="mt-1 h-6 w-full accent-club compact:h-9"
          />
          <div className="flex justify-between text-xs" aria-hidden="true">{TIERS.map((t) => <span key={t}>{TIER_NAMES[t]}</span>)}</div>
          <p className="mt-1 text-sm">{TIER_NOTES[tier]}</p>
        </div>
      )}
      {selected.play && (
        <button type="button" onClick={() => engine.playAt(selected.id)} className={`${primary} bg-club text-cream hover:bg-pine`}>
          <Play size={17} /> {selected.play.label}
        </button>
      )}
      {selected.clubhouse && CLUB_WINDOWS.map(({ name, label, Icon }) => (
        <button key={name} type="button" onClick={() => onOpen(name)} className={`${primary} ${name === 'events' ? 'bg-club text-cream hover:bg-pine' : 'bg-gold hover:brightness-105'}`}>
          <Icon size={17} /> {label}
        </button>
      ))}
      {hole && (
        <button type="button" onClick={() => engine.playHole(hole.id)} className={`${primary} bg-club text-cream hover:bg-pine`}>
          <Play size={17} /> Play Hole {hole.number}
        </button>
      )}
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
