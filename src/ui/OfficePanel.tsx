import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIES, incomeOf, profitOf } from '../game/EconomyManager'
import { CAMPAIGNS, DUES, JOINING_FEE, LOAN_STEP, SHUTTLE_COST, MAX_PRICE, MIN_PRICE, TEAM, WAGES } from '../game/GameBalanceConfig'
import { AUDIENCES } from '../game/Club'
import type { Budget } from '../game/Club'
import { ROLE_INFO } from '../game/StaffManager'
import type { EstateView, GameEngine } from '../game/GameEngine'
import { CATEGORY_NAMES } from '../game/types'
import { DEPTS, DEPT_NAMES, PARTS, PART_NAMES } from '../game/catalog'
import { money } from './format'
import { NewsTab, SuppliesTab } from './Supplies'

type Tab = 'goals' | 'staff' | 'money' | 'prices' | 'club' | 'supplies' | 'news' | 'report'
const TABS: { id: Tab; name: string }[] = [
  { id: 'goals', name: 'Goals' },
  { id: 'staff', name: 'Staff' },
  { id: 'money', name: 'Money' },
  { id: 'prices', name: 'Prices' },
  { id: 'club', name: 'Club' },
  { id: 'supplies', name: 'Supplies' },
  { id: 'news', name: 'News' },
  { id: 'report', name: 'Report' },
]

function Row({ name, children, strong }: { name: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'border-t-2 border-parchment pt-1 font-semibold' : ''}`}>
      <dt>{name}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  )
}

/** What guests could not get, with a way to put each one right. */
function Shortages({ engine, estate, onBuild }: { engine: GameEngine; estate: EstateView; onBuild: () => void }) {
  const button = 'rounded-lg px-2.5 py-1 text-sm font-medium compact:h-10'
  return (
    <section aria-labelledby="build-next" className="flex flex-col gap-1.5">
      <h3 id="build-next" className="text-sm font-semibold">What to build next</h3>
      {!estate.needs.length && <p className="text-sm">Nothing is short. Places that fill up, and things guests cannot find, are listed here.</p>}
      <ul className="flex flex-col gap-1.5">
        {estate.needs.map((n) => (
          <li key={n.key} className="rounded-lg border-l-4 border-flag bg-parchment/60 px-2.5 py-1.5">
            <p className="text-sm font-semibold">{n.title}</p>
            <p className="text-xs">{n.detail}</p>
            <div className="mt-1 flex gap-1.5">
              <button type="button" className={`${button} bg-club text-cream`} aria-label={`Build: ${n.title}`} onClick={() => { engine.openTools(n.dept, n.part); onBuild() }}>Build</button>
              {n.placeId !== null && <button type="button" className={`${button} bg-parchment hover:brightness-95`} aria-label={`Show the full place: ${n.title}`} onClick={() => engine.showPlace(n.placeId!)}>Show</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Goals({ estate }: { estate: EstateView }) {
  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {estate.goals.map((g) => (
          <li key={g.id} className="rounded-lg bg-parchment px-2.5 py-1.5 text-sm">
            {g.text}
            <span className="block font-semibold text-club">{money(g.reward)} reward</span>
          </li>
        ))}
        {!estate.goals.length && <li className="text-sm">Every goal is done. The estate is yours to run.</li>}
      </ul>
      <p className="text-sm">{estate.goalsDone} done so far</p>
      {estate.wants.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Guests are asking for</h3>
          <ul className="text-sm">
            {estate.wants.map((want) => (
              <li key={want} className="first-letter:uppercase">{want}</li>
            ))}
          </ul>
        </div>
      )}
      <dl className="flex flex-col gap-0.5 text-sm">
        <Row name={estate.season.name}>{estate.season.daysLeft} {estate.season.daysLeft === 1 ? 'day' : 'days'} left</Row>
        <Row name="Expected arrivals">{Math.round(estate.arrivals)} a day</Row>
        <Row name="Guests here">{estate.guests} of {estate.crowd} at most</Row>
        <Row name="Rooms taken">{estate.rooms.taken} of {estate.rooms.total}</Row>
        <Row name="Boats visiting">{estate.boats} for {estate.slips} slips</Row>
        <Row name="Guest reviews">{(estate.rating / 20).toFixed(1)} of 5</Row>
        <Row name="Standing">{estate.rank.name}</Row>
        {estate.rank.next && <Row name={`${estate.rank.next.name} at`}>{estate.rank.next.stars} stars</Row>}
        <Row name="Reputation points">{Math.floor(estate.prestige)}</Row>
      </dl>
      <div>
        <h3 className="text-sm font-semibold">Departments</h3>
        <p className="text-xs">A department with housing, activities, food, shops and services draws more guests and charges more.</p>
        <ul className="mt-1 flex flex-col gap-0.5 text-sm">
          {DEPTS.map((d) => {
            const open = estate.depts[d]
            const missing = PARTS.filter((p) => !open.includes(p))
            return (
              <li key={d} className="flex justify-between gap-3">
                <span>{DEPT_NAMES[d]}</span>
                <span className="text-right font-medium">{missing.length === 0 ? 'Complete' : missing.length === PARTS.length ? 'Not started' : `Needs ${missing.map((p) => PART_NAMES[p].toLowerCase()).join(', ')}`}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}

function Staff({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const step = 'grid size-8 shrink-0 place-items-center rounded-lg bg-parchment enabled:hover:brightness-95 disabled:opacity-40 compact:size-9'
  const first = estate.staff.find((s) => s.block)?.block
  return (
    <>
      <p className="text-sm">
        Wages are {money(estate.wages)} a day, paid at midnight. Teams hold up to {estate.team} for a resort this size. {estate.staff.every((s) => s.block === first) && first && <span className="font-semibold text-flag">{first}.</span>}
      </p>
      <ul className="flex flex-col gap-2">
        {estate.staff.map(({ role, count, block }) => {
          const { name, duty } = ROLE_INFO[role]
          return (
            <li key={role} className="rounded-lg bg-parchment/60 px-2 py-1.5">
              <div className="flex items-center gap-1">
                <span className="flex-1 text-sm leading-tight font-semibold">{name}<span className="block font-normal">{money(WAGES[role])} a day</span></span>
                <button type="button" className={step} aria-label={`Let a ${name} go`} disabled={!count} onClick={() => engine.fire(role)}><Minus size={15} /></button>
                <span className="w-5 text-center font-semibold tabular-nums">{count}</span>
                <button type="button" className={step} aria-label={`Hire a ${name}`} title={block ?? undefined} disabled={block !== null} onClick={() => engine.hire(role)}><Plus size={15} /></button>
                {estate.team > TEAM.base && <button type="button" className={`${step} text-sm font-semibold`} aria-label={`Hire five ${name} staff`} title={block ?? undefined} disabled={block !== null} onClick={() => engine.hire(role, 5)}>+5</button>}
              </div>
              <p className="text-xs">{block && block !== first ? block : duty}</p>
            </li>
          )
        })}
      </ul>
    </>
  )
}

const MEASURES = [
  { id: 'profit', name: 'Profit', show: money },
  { id: 'income', name: 'Income', show: money },
  { id: 'supplies', name: 'Supplies', show: money },
  { id: 'arrivals', name: 'Arrivals', show: (n: number) => String(Math.round(n)) },
] as const

/** One bar for each finished day, up to 60, with zero at the base unless there were losses. */
function History({ days, lastDay }: { days: EstateView['history']; lastDay: number }) {
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const { id, name, show } = MEASURES[at]
  const values = days.map((d) => d[id])
  const top = Math.max(0, ...values)
  const low = Math.min(0, ...values)
  const span = Math.max(1, top - low)
  const shown = Math.min(picked ?? values.length - 1, values.length - 1)
  return (
    <figure>
      <div className="flex gap-1" role="group" aria-label="Measure">
        {MEASURES.map((m, i) => (
          <button key={m.id} type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={`flex-1 rounded-md py-1 text-xs font-medium compact:h-9 ${i === at ? 'bg-gold' : 'bg-parchment hover:brightness-95'}`}>{m.name}</button>
        ))}
      </div>
      <figcaption className="mt-1.5 flex justify-between text-sm"><span className="font-semibold">{name}, day {lastDay - values.length + 1 + shown}</span><span className="tabular-nums">{show(values[shown])}</span></figcaption>
      <div className="relative mt-1 flex h-20 gap-px" role="img" aria-label={`${name} for ${values.length} days, latest ${show(values.at(-1) ?? 0)}`} onPointerLeave={() => setPicked(null)}>
        {values.map((v, i) => (
          <span key={i} className="relative h-full flex-1" onPointerEnter={() => setPicked(i)} onPointerDown={() => setPicked(i)}>
            <span className={`absolute inset-x-0 rounded-sm ${v < 0 ? 'bg-flag' : 'bg-club'} ${i === shown ? '' : 'opacity-60'}`} style={{ bottom: `${((Math.min(0, v) - low) / span) * 100}%`, height: `${Math.max(1.5, (Math.abs(v) / span) * 100)}%` }} />
          </span>
        ))}
        <span className="pointer-events-none absolute inset-x-0 border-t border-pine/50" style={{ bottom: `${(-low / span) * 100}%` }} />
      </div>
    </figure>
  )
}

function Money({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const [past, setPast] = useState(false)
  const day = past && estate.yesterday ? estate.yesterday : estate.today
  const button = 'flex-1 rounded-lg bg-parchment py-1.5 text-sm font-medium enabled:hover:brightness-95 disabled:opacity-40 compact:h-10'
  return (
    <>
      <div className="flex gap-1" role="group" aria-label="Day shown">
        {['Today so far', 'Yesterday'].map((name, i) => (
          <button key={name} type="button" disabled={i === 1 && !estate.yesterday} aria-pressed={past === (i === 1)} onClick={() => setPast(i === 1)} className={`${button} ${past === (i === 1) ? '!bg-gold' : ''}`}>
            {name}
          </button>
        ))}
      </div>
      <dl className="flex flex-col gap-0.5 text-sm">
        {CATEGORIES.map((c) => (
          <Row key={c} name={CATEGORY_NAMES[c]}>{money(day.income[c])}</Row>
        ))}
        <Row name="Member dues">{money(day.dues)}</Row>
        <Row name="Produce and parties">{money(day.trade)}</Row>
        <Row name="Income" strong>{money(incomeOf(day))}</Row>
        <Row name="Running costs">{money(-day.upkeep)}</Row>
        <Row name="Supplies">{money(-day.supplies)}</Row>
        <Row name="Wages">{money(-day.wages)}</Row>
        <Row name="Advertising">{money(-day.marketing)}</Row>
        <Row name="Loan interest">{money(-day.interest)}</Row>
        <Row name="Profit" strong><span className={profitOf(day) < 0 ? 'text-flag' : 'text-club'}>{money(profitOf(day))}</span></Row>
        <Row name="Building work">{money(-day.build)}</Row>
        <Row name="Prizes and rewards">{money(day.rewards)}</Row>
      </dl>
      <p className="text-sm">
        Due at midnight: {money(estate.upkeep.buildings)} for buildings, {money(estate.upkeep.grounds)} for grounds{estate.shuttles > 0 && `, ${money(estate.upkeep.shuttles)} for ${estate.shuttles === 1 ? 'a shuttle' : `${estate.shuttles} shuttles`}`} and {money(estate.wages)} in wages.
      </p>
      <div>
        <p className="text-sm">
          <span className="font-semibold">Shuttles</span> {money(SHUTTLE_COST)} a day each.{' '}
          {!estate.shuttlesOn ? 'Off, so guests walk or cycle' : estate.shuttles ? `${estate.shuttles} running` : 'None yet. They start once 3 places share a long enough road'}
        </p>
        <div className="mt-1 flex gap-1.5" role="group" aria-label="Shuttles">
          {['On', 'Off'].map((name, i) => {
            const chosen = estate.shuttlesOn === (i === 0)
            return <button key={name} type="button" aria-pressed={chosen} onClick={() => engine.runShuttles(i === 0)} className={`${button} ${chosen ? '!bg-gold' : ''}`}>{name}</button>
          })}
        </div>
      </div>
      <div>
        <p className="text-sm"><span className="font-semibold">Bank loan</span> {money(estate.loan)} of {money(estate.credit)}, 0.3% a day. Credit grows with the value of the estate</p>
        <div className="mt-1 flex gap-1.5">
          <button type="button" className={button} disabled={estate.loan + LOAN_STEP > estate.credit} onClick={() => engine.borrow()}>Borrow {money(LOAN_STEP)}</button>
          <button type="button" className={button} disabled={estate.loan <= 0 || estate.cash < LOAN_STEP} onClick={() => engine.repay()}>Repay {money(LOAN_STEP)}</button>
        </div>
      </div>
    </>
  )
}

function Prices({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const step = 'grid size-8 place-items-center rounded-lg bg-parchment enabled:hover:brightness-95 disabled:opacity-40 compact:size-10'
  return (
    <>
      <p className="text-sm">Higher prices earn more per sale, but more guests walk away and ratings drop.</p>
      <ul className="flex flex-col gap-1.5">
        {CATEGORIES.map((c) => {
          const level = estate.prices[c]
          return (
            <li key={c} className="flex items-center gap-1.5 text-sm">
              <span className="flex-1">{CATEGORY_NAMES[c]}</span>
              <button type="button" className={step} aria-label={`Lower ${CATEGORY_NAMES[c]} prices`} disabled={level <= MIN_PRICE} onClick={() => engine.setPrice(c, level - 0.1)}>
                <Minus size={15} />
              </button>
              <span className="w-11 text-center font-semibold tabular-nums">{Math.round(level * 100)}%</span>
              <button type="button" className={step} aria-label={`Raise ${CATEGORY_NAMES[c]} prices`} disabled={level >= MAX_PRICE} onClick={() => engine.setPrice(c, level + 0.1)}>
                <Plus size={15} />
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

const BUDGETS = ['None', 'Some', 'Heavy']

function Club({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const { club } = estate
  const step = 'grid size-8 place-items-center rounded-lg bg-parchment enabled:hover:brightness-95 disabled:opacity-40 compact:size-10'
  const trend = club.target - club.members
  return (
    <>
      <h3 className="text-sm font-semibold">Members</h3>
      <dl className="flex flex-col gap-0.5 text-sm">
        <Row name="Paying members">{Math.floor(club.members)}</Row>
        <Row name="Heading for">{Math.round(club.target)}</Row>
        <Row name="Dues today">{money(club.income)}</Row>
      </dl>
      <div className="flex items-center gap-1.5 text-sm">
        <span className="flex-1">Dues, {money(DUES * club.dues)} a day</span>
        <button type="button" className={step} aria-label="Lower dues" disabled={club.dues <= MIN_PRICE} onClick={() => engine.setDues(club.dues - 0.1)}><Minus size={15} /></button>
        <span className="w-11 text-center font-semibold tabular-nums">{Math.round(club.dues * 100)}%</span>
        <button type="button" className={step} aria-label="Raise dues" disabled={club.dues >= MAX_PRICE} onClick={() => engine.setDues(club.dues + 0.1)}><Plus size={15} /></button>
      </div>
      <p className="text-sm">
        {trend < -1 ? 'Members are leaving. Lower the dues, or add more for them to do.' : `Each new member pays ${money(JOINING_FEE)} to join. More holes, courts and amenities attract more.`}
      </p>
      <h3 className="text-sm font-semibold">Advertising, {money(club.marketing)} a day</h3>
      <ul className="flex flex-col gap-2">
        {AUDIENCES.map((a) => (
          <li key={a} className="rounded-lg bg-parchment/60 px-2 py-1.5 text-sm">
            <span className="block font-semibold">{CAMPAIGNS[a].name}</span>
            <span className="text-xs">{CAMPAIGNS[a].reaches}. Awareness {Math.round(club.awareness[a] * 100)}%</span>
            <div className="mt-1 flex gap-1" role="group" aria-label={CAMPAIGNS[a].name}>
              {BUDGETS.map((name, i) => (
                <button key={name} type="button" aria-pressed={club.budget[a] === i} onClick={() => engine.setBudget(a, i as Budget)} className={`flex-1 rounded-md py-1 leading-tight compact:py-1.5 ${club.budget[a] === i ? 'bg-gold font-semibold' : 'bg-parchment hover:brightness-95'}`}>
                  {name}<span className="block text-xs font-normal">{money(CAMPAIGNS[a].cost[i])}</span>
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function Report({ engine, estate, onBuild }: { engine: GameEngine; estate: EstateView; onBuild: () => void }) {
  const { yesterday: day, report, rooms } = estate
  const income = day ? incomeOf(day) : 0
  return (
    <>
      <Shortages engine={engine} estate={estate} onBuild={onBuild} />
      <dl className="flex flex-col gap-0.5 text-sm">
        <Row name="Estate value">{money(estate.value)}</Row>
        <Row name="Less bank loan">{money(-estate.loan)}</Row>
        <Row name="Owner's equity" strong>{money(estate.value - estate.loan + estate.cash)}</Row>
      </dl>
      <p className="text-xs">Value is buildings at resale plus 30 days of average profit. Equity includes cash.</p>
      {estate.history.length > 1 && <History days={estate.history} lastDay={estate.day - 1} />}
      {!day && <p className="text-sm">Trading figures appear after the first full day.</p>}
      {day && (
        <>
          <h3 className="text-sm font-semibold">Yesterday</h3>
          <dl className="flex flex-col gap-0.5 text-sm">
            <Row name="Profit margin">{income > 0 ? `${Math.round((profitOf(day) / income) * 100)}%` : 'No income'}</Row>
            <Row name="Arrivals">{day.arrivals}</Row>
            {day.arrivals > 0 && <Row name="Income per arrival">{money((income - day.dues - day.trade) / day.arrivals)}</Row>}
            {income > 0 && <Row name="Supplies, share of income">{Math.round((day.supplies / income) * 100)}%</Row>}
            {rooms.total > 0 && <Row name="Income per room">{money(day.income.rooms / rooms.total)}</Row>}
            {income > 0 && <Row name="Wages, share of income">{Math.round((day.wages / income) * 100)}%</Row>}
          </dl>
          <h3 className="text-sm font-semibold">Profit by venue, before wages</h3>
          <ul className="text-sm">
            {report.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => engine.showPlace(r.id)} className="flex w-full items-baseline justify-between gap-2 rounded-md px-1.5 py-1 text-left hover:bg-parchment compact:py-2">
                  <span className="min-w-0"><span className="block truncate">{r.name}</span><span className="text-xs">{r.visits} {r.visits === 1 ? 'sale' : 'sales'}{r.payback !== null && r.payback >= 1 ? `, pays back in ${Math.round(r.payback)} ${Math.round(r.payback) === 1 ? 'day' : 'days'}` : ''}</span></span>
                  <span className={`font-semibold tabular-nums ${r.income < r.cost ? 'text-flag' : ''}`}>{money(r.income - r.cost)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

export function OfficePanel({ engine, estate, onBuild }: { engine: GameEngine; estate: EstateView; onBuild: () => void }) {
  const [tab, setTab] = useState<Tab>('goals')
  return (
    <>
      <div className="grid grid-cols-4 gap-1" role="tablist" aria-label="Staff and finances">
        {TABS.map(({ id, name }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`relative rounded-lg py-1 text-sm font-medium compact:h-10 short:!text-xs ${tab === id ? 'bg-club text-cream' : 'hover:bg-parchment'}`}>
            {name}
            {((id === 'report' && estate.needs.length > 0) || (id === 'supplies' && estate.supplies.some((l) => l.short)) || (id === 'news' && estate.party && !estate.party.accepted)) && <span className="absolute top-0.5 right-0.5 size-2 rounded-full bg-flag" title="Needs attention" />}
          </button>
        ))}
      </div>
      {tab === 'goals' ? <Goals estate={estate} /> : tab === 'staff' ? <Staff engine={engine} estate={estate} /> : tab === 'money' ? <Money engine={engine} estate={estate} /> : tab === 'prices' ? <Prices engine={engine} estate={estate} /> : tab === 'club' ? <Club engine={engine} estate={estate} /> : tab === 'supplies' ? <SuppliesTab engine={engine} estate={estate} /> : tab === 'news' ? <NewsTab engine={engine} estate={estate} /> : <Report engine={engine} estate={estate} onBuild={onBuild} />}
    </>
  )
}
