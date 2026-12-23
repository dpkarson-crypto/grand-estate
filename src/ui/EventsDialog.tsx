import { CalendarDays, Check, X } from 'lucide-react'
import { useState } from 'react'
import { EVENT_INFO, EVENT_KINDS } from '../game/EventManager'
import type { ClubEvent, EventKind, Standing, Summary } from '../game/EventManager'
import { EVENT_TIERS } from '../game/GameBalanceConfig'
import type { EventTier } from '../game/GameBalanceConfig'
import type { GameEngine, GameView } from '../game/GameEngine'
import { Dialog } from './Dialog'
import { money } from './format'

const SHORT: Record<EventKind, string> = { golf: 'Golf', regatta: 'Regatta', racket: 'Racket', watersports: 'Water', preserve: 'Clays' }
const TIERS = Object.keys(EVENT_TIERS) as EventTier[]
const pill = (on: boolean) => `h-10 min-w-0 flex-1 rounded-lg px-2 text-sm font-medium compact:h-11 ${on ? 'bg-club text-cream' : 'bg-parchment hover:brightness-95'}`
const dayName = (ahead: number) => (ahead === 1 ? 'Tomorrow' : `${ahead} days out`)

/** The tournament desk: what is booked, and booking another. */
export function EventsDialog({ engine, view, onClose }: { engine: GameEngine; view: GameView; onClose: () => void }) {
  const { events } = engine
  const [kind, setKind] = useState<EventKind>('golf')
  const [tier, setTier] = useState<EventTier>('mixer')
  const [name, setName] = useState('')
  const open = events.openDays()
  const [day, setDay] = useState(1)
  const ahead = open.includes(day) ? day : open[0]
  const terms = EVENT_TIERS[tier]
  const checks = events.checks(kind, tier)
  const afford = view.estate.cash >= terms.fee
  const ready = checks.every((c) => c.met) && afford && ahead !== undefined
  const booked: ClubEvent[] = [...engine.economy.state.events.booked].sort((a, b) => a.day - b.day)

  return (
    <Dialog title="Events & Tournaments" icon={<CalendarDays size={20} />} onClose={onClose}>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        {booked.length > 0 && (
          <ul className="flex flex-col gap-1.5" aria-label="Booked events">
            {booked.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 rounded-xl bg-parchment px-3 py-2 text-sm">
                <span className="min-w-0"><span className="block truncate font-semibold">{e.name}</span>{EVENT_TIERS[e.tier].name}, {e.live ? 'under way now' : `day ${e.day + 1}, 8 am`}</span>
                {!e.live && <button type="button" onClick={() => engine.cancelEvent(e.id)} className="h-9 shrink-0 rounded-lg px-2 font-medium text-flag hover:bg-cream compact:h-11">Cancel, {money(EVENT_TIERS[e.tier].fee / 2)} back</button>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-1" role="group" aria-label="Sport">
          {EVENT_KINDS.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={pill(kind === k)}>{SHORT[k]}</button>)}
        </div>
        <div className="flex gap-1" role="group" aria-label="Tier">
          {TIERS.map((t) => <button key={t} type="button" aria-pressed={tier === t} onClick={() => setTier(t)} className={`${pill(tier === t)} compact:!h-13`}>{EVENT_TIERS[t].name}</button>)}
        </div>
        <label className="text-sm font-medium">
          Name
          <input value={name} maxLength={40} placeholder={EVENT_INFO[kind].suggestion} onChange={(e) => setName(e.currentTarget.value)} className="mt-1 block h-10 w-full rounded-lg border-2 border-pine/40 bg-white px-3 text-base select-text compact:h-11" />
        </label>
        <div className="flex gap-1" role="group" aria-label="Day">
          {[1, 2, 3].map((d) => <button key={d} type="button" disabled={!open.includes(d)} aria-pressed={ahead === d} onClick={() => setDay(d)} className={`${pill(ahead === d)} disabled:opacity-35`}>{dayName(d)}</button>)}
        </div>
        <ul className="grid gap-1 text-sm" aria-label="Requirements">
          {[...checks, { text: `Promotion fee of ${money(terms.fee)}`, met: afford }].map((c) => (
            <li key={c.text} className={`flex items-center gap-1.5 font-medium ${c.met ? 'text-club' : 'text-flag'}`}>
              {c.met ? <Check size={16} aria-label="Met" /> : <X size={16} aria-label="Not met" />} {c.text}
            </li>
          ))}
        </ul>
        <p className="text-sm">
          Winner takes {money(terms.purse)} and a {EVENT_INFO[kind].trophy}. Expect about {terms.spectators} spectators at {money(terms.ticket)} a ticket, 1.5x prices on food, shops and rooms, and heavy wear on the {kind === 'golf' ? 'course' : 'venue'}.
        </p>
        <button type="button" disabled={!ready} onClick={() => engine.bookEvent(kind, tier, name, ahead!) && setName('')} className="h-11 shrink-0 rounded-lg bg-club font-semibold text-cream hover:bg-pine disabled:opacity-40">
          {ahead === undefined ? 'Every open day is booked' : `Book for ${dayName(ahead).toLowerCase()}, ${money(terms.fee)}`}
        </button>
      </div>
    </Dialog>
  )
}

function Board({ board }: { board: Standing[] }) {
  return (
    <ol className="text-sm">
      {board.map((s, i) => (
        <li key={i} className={`flex justify-between rounded-md px-2 py-1 ${s.you ? 'bg-gold font-semibold' : i % 2 ? 'bg-parchment/60' : ''}`}>
          <span><span className="mr-2 inline-block w-4 tabular-nums">{i + 1}</span>{s.name}</span>
          <span className="tabular-nums">{s.score}</span>
        </li>
      ))}
    </ol>
  )
}

/** Shown at six in the evening on the day of an event. */
export function SummaryDialog({ summary, onClose }: { summary: Summary; onClose: () => void }) {
  const rows: [string, string][] = [
    ['Tickets and entries', money(summary.tickets)],
    ['Extra from surge prices', money(summary.concessions)],
    ['Prize money won', money(summary.prize)],
    ['Facility condition', `${summary.condition}%`],
    ['Prestige', `${summary.prestige >= 0 ? '+' : ''}${summary.prestige.toFixed(0)}`],
  ]
  return (
    <Dialog title={summary.name} icon={<CalendarDays size={20} />} onClose={onClose}>
      <div className="min-h-0 overflow-y-auto">
        <p className="mb-2 text-sm">{EVENT_TIERS[summary.tier].name}, {EVENT_INFO[summary.kind].name}</p>
        <dl className="mb-3 grid gap-1">
          {rows.map(([k, v]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}
        </dl>
        {summary.condition < 75 && <p className="mb-3 text-sm font-medium text-flag">Guests complained about the conditions. Hire more staff before the next one.</p>}
        <h3 className="mb-1 font-semibold">Final leaderboard</h3>
        <Board board={summary.board} />
        <button type="button" onClick={onClose} className="mt-3 h-11 w-full rounded-lg bg-club font-semibold text-cream hover:bg-pine">Done</button>
      </div>
    </Dialog>
  )
}

/** The live event, with the way into its final. */
export function LiveEvent({ engine }: { engine: GameEngine }) {
  const event = engine.events.live
  const [open, setOpen] = useState(false)
  if (!event) return null
  return (
    <section aria-label="Live event" className="panel w-88 max-w-full p-3 compact:p-2">
      <p className="truncate text-center font-semibold">{event.name}</p>
      <p className="text-center text-sm">Under way until 6 pm. {money(event.tickets)} in tickets</p>
      {event.board ? (
        <>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-1.5 h-9 w-full rounded-lg bg-parchment text-sm font-medium compact:h-11">{open ? 'Hide' : 'Show'} leaderboard</button>
          {open && <div className="mt-1.5"><Board board={event.board} /></div>}
        </>
      ) : (
        <div className="mt-1.5 flex gap-1.5">
          <button type="button" onClick={() => engine.compete()} className="h-10 flex-1 animate-pulse rounded-lg bg-flag px-2 text-sm font-semibold text-cream motion-reduce:animate-none compact:h-11">Compete in Tournament Final</button>
          <button type="button" onClick={() => engine.simulateEvent()} className="h-10 rounded-lg bg-parchment px-2 text-sm font-medium compact:h-11">Simulate</button>
        </div>
      )}
    </section>
  )
}
