import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Moon, Sun, TrendingDown, TrendingUp } from 'lucide-react'
import { GRADES } from '../game/GameBalanceConfig'
import type { Cover, Grade } from '../game/Supplies'
import type { Sky } from '../game/Weather'
import type { EstateView, GameEngine, SupplyView } from '../game/GameEngine'
import { money } from './format'

const SKY_ICONS = { clear: Sun, fair: CloudSun, cloudy: Cloud, showers: CloudRain, storm: CloudLightning, mist: CloudFog }

export function SkyIcon({ sky, night = false, size = 17, className = '' }: { sky: Sky; night?: boolean; size?: number; className?: string }) {
  const Icon = night && (sky === 'clear' || sky === 'fair') ? Moon : SKY_ICONS[sky]
  return <Icon size={size} className={`shrink-0 ${className}`} aria-hidden="true" />
}

const COVERS = ['None', '1 day', '2 days', '3 days']
const round = (n: number) => (n > 0 && n < 1 ? '<1' : String(Math.round(n)))

function Line({ engine, line, storage }: { engine: GameEngine; line: SupplyView; storage: number }) {
  const select = 'w-full rounded-md bg-cream px-1 py-1 text-sm compact:h-10'
  const Trend = line.swing > 0 ? TrendingUp : TrendingDown
  const quality = GRADES[Math.round(line.quality)].name.toLowerCase()
  return (
    <li className={`rounded-lg px-2 py-1.5 ${line.short ? 'bg-flag/15' : 'bg-parchment/60'}`}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">{line.name}</span>
        <span className="flex items-center gap-1 whitespace-nowrap tabular-nums" title="Market price of a standard unit, against the usual price">
          ${line.price.toFixed(2)}
          {Math.abs(line.swing) > 0.06 && <Trend size={14} className={line.swing > 0 ? 'text-flag' : 'text-club'} aria-label={line.swing > 0 ? 'dearer than usual' : 'cheaper than usual'} />}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded bg-parchment" role="img" aria-label={`${Math.round(line.stock)} of ${storage} ${line.unit}`}>
        <div className={`h-full ${line.short ? 'bg-flag' : 'bg-club'}`} style={{ width: `${Math.min(100, (line.stock / storage) * 100)}%` }} />
      </div>
      <p className="mt-0.5 text-xs">
        {line.idle ? 'Nothing here uses this yet' : `${round(line.stock)} ${line.unit}, ${quality}. Uses ${round(line.use)} a day`}
        {line.made >= 1 && `, makes ${round(line.made)}`}
      </p>
      {line.short && <p className="text-xs font-semibold text-flag">{line.cover ? 'Running out. Order now or keep more days in store' : 'Running out, and none is on order'}</p>}
      {!line.idle && (
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          <label className="text-xs">Keep in store
            <select className={select} value={line.cover} onChange={(e) => engine.setSupply(line.good, { cover: Number(e.currentTarget.value) as Cover })}>
              {COVERS.map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </label>
          <label className="text-xs">Grade to buy
            <select className={select} value={line.grade} onChange={(e) => engine.setSupply(line.good, { grade: Number(e.currentTarget.value) as Grade })}>
              {GRADES.map(({ name, cost }, i) => <option key={name} value={i}>{name}{cost === 1 ? '' : `, ${cost > 1 ? '+' : ''}${Math.round((cost - 1) * 100)}%`}</option>)}
            </select>
          </label>
          {line.made >= 1 && (
            <label className="col-span-2 flex items-center gap-1.5 text-xs">
              <input type="checkbox" className="size-4 accent-club" checked={line.sell} onChange={(e) => engine.setSupply(line.good, { sell: e.currentTarget.checked })} /> Sell what the estate cannot use
            </label>
          )}
        </div>
      )}
    </li>
  )
}

export function SuppliesTab({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const lines = [...estate.supplies].sort((a, b) => Number(a.idle) - Number(b.idle))
  return (
    <>
      <p className="text-sm">
        {estate.truckDue ? 'The truck comes at 6 am' : 'The truck has been today'}. Room for {estate.storage} of each. Fine goods please guests, and basic ones do not.
      </p>
      <button type="button" onClick={() => engine.orderNow()} className="rounded-lg bg-gold py-1.5 text-sm font-medium hover:brightness-105 compact:h-10">Order now, at 25% extra</button>
      <ul className="flex flex-col gap-1.5">{lines.map((line) => <Line key={line.good} engine={engine} line={line} storage={estate.storage} />)}</ul>
      <p className="text-xs">Grow and make your own from the Farm tab of the build tools.</p>
    </>
  )
}

const TONES = { good: 'border-club', bad: 'border-flag', info: 'border-gold' }

export function NewsTab({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const { party, news, forecast, weather } = estate
  const button = 'flex-1 rounded-lg py-1.5 text-sm font-medium compact:h-10'
  return (
    <>
      <h3 className="text-sm font-semibold">Weather: {weather.name.toLowerCase()} now</h3>
      <ul className="grid grid-cols-4 gap-1 text-center text-xs">
        {forecast.map((f, i) => (
          <li key={i} className="flex flex-col items-center gap-0.5 rounded-lg bg-parchment/60 px-1 py-1.5">
            <span className="font-semibold">{f.weekday}</span><SkyIcon sky={f.sky} size={20} /><span className="leading-tight">{f.name}</span>
          </li>
        ))}
      </ul>
      {party && (
        <div className="rounded-lg bg-parchment px-2.5 py-2 text-sm">
          <p className="font-semibold">{party.name}, day {party.day}</p>
          <p>{party.accepted ? 'Booked for 6 pm, paying' : 'They would like to come at 6 pm and offer'} {money(party.fee)}. Needed in store:</p>
          <ul>
            {party.goods.map((g) => <li key={g.name} className="flex justify-between"><span>{g.name}</span><span className={`tabular-nums ${g.have < g.need ? 'text-flag' : 'text-club'}`}>{g.have} of {g.need}</span></li>)}
          </ul>
          {party.accepted ? <p className="text-xs">The morning truck brings the rest the day before, unless a line is set to None.</p> : (
            <div className="mt-1.5 flex gap-1.5">
              <button type="button" className={`${button} bg-club text-cream hover:bg-pine`} onClick={() => engine.answerParty(true)}>Accept</button>
              <button type="button" className={`${button} bg-cream hover:brightness-95`} onClick={() => engine.answerParty(false)}>Decline</button>
            </div>
          )}
        </div>
      )}
      <h3 className="text-sm font-semibold">Latest news</h3>
      <ul className="flex flex-col gap-1.5 text-sm">
        {news.map((n, i) => <li key={i} className={`border-l-4 pl-2 ${TONES[n.tone]}`}>{n.text}<span className="block text-xs">Day {n.day}, {n.time}</span></li>)}
        {!news.length && <li>Nothing yet. Offers, damage and finished buildings are listed here.</li>}
      </ul>
    </>
  )
}
