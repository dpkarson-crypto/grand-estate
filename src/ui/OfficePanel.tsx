import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIES, incomeOf, profitOf } from '../game/EconomyManager'
import { CAMPAIGNS, DUES, JOINING_FEE, LOAN_STEP, MAX_PRICE, MIN_PRICE, WAGES } from '../game/GameBalanceConfig'
import { AUDIENCES } from '../game/Club'
import type { Budget } from '../game/Club'
import { ROLE_INFO } from '../game/StaffManager'
import type { EstateView, GameEngine } from '../game/GameEngine'
import { CATEGORY_NAMES } from '../game/types'
import { money } from './format'

type Tab = 'goals' | 'staff' | 'money' | 'prices' | 'club' | 'report'
const TABS: { id: Tab; name: string }[] = [
  { id: 'goals', name: 'Goals' },
  { id: 'staff', name: 'Staff' },
  { id: 'money', name: 'Money' },
  { id: 'prices', name: 'Prices' },
  { id: 'club', name: 'Club' },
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
        <Row name="Rooms taken">{estate.rooms.taken} of {estate.rooms.total}</Row>
        <Row name="Boats visiting">{estate.boats} for {estate.slips} slips</Row>
        <Row name="Guest reviews">{(estate.rating / 20).toFixed(1)} of 5</Row>
        <Row name="Reputation points">{Math.floor(estate.prestige)}</Row>
      </dl>
    </>
  )
}

function Staff({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const step = 'grid size-8 shrink-0 place-items-center rounded-lg bg-parchment enabled:hover:brightness-95 disabled:opacity-40 compact:size-10'
  const first = estate.staff.find((s) => s.block)?.block
  return (
    <>
      <p className="text-sm">
        Wages are {money(estate.wages)} a day, paid at midnight. {estate.staff.every((s) => s.block === first) && first && <span className="font-semibold text-flag">{first}.</span>}
      </p>
      <ul className="flex flex-col gap-2">
        {estate.staff.map(({ role, count, block }) => {
          const { name, duty } = ROLE_INFO[role]
          return (
            <li key={role} className="rounded-lg bg-parchment/60 px-2 py-1.5">
              <div className="flex items-center gap-1.5">
                <span className="flex-1 text-sm leading-tight font-semibold">{name}<span className="block font-normal">{money(WAGES[role])} a day</span></span>
                <button type="button" className={step} aria-label={`Let a ${name} go`} disabled={!count} onClick={() => engine.fire(role)}><Minus size={15} /></button>
                <span className="w-5 text-center font-semibold tabular-nums">{count}</span>
                <button type="button" className={step} aria-label={`Hire a ${name}`} title={block ?? undefined} disabled={block !== null} onClick={() => engine.hire(role)}><Plus size={15} /></button>
              </div>
              <p className="text-xs">{block && block !== first ? block : duty}</p>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Profits({ values }: { values: number[] }) {
  const most = Math.max(1, ...values.map(Math.abs))
  return (
    <figure>
      <figcaption className="text-sm font-semibold">Daily profit</figcaption>
      <div className="mt-1 flex h-14 items-center gap-0.5" role="img" aria-label={`Daily profit, latest ${money(values.at(-1) ?? 0)}`}>
        {values.map((v, i) => (
          <span key={i} title={money(v)} className="relative h-full flex-1">
            <span
              className={`absolute inset-x-0 rounded-sm ${v < 0 ? 'top-1/2 bg-flag' : 'bottom-1/2 bg-club'}`}
              style={{ height: `${Math.max(3, (Math.abs(v) / most) * 50)}%` }}
            />
          </span>
        ))}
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
        <Row name="Income" strong>{money(incomeOf(day))}</Row>
        <Row name="Running costs">{money(-day.upkeep)}</Row>
        <Row name="Wages">{money(-day.wages)}</Row>
        <Row name="Advertising">{money(-day.marketing)}</Row>
        <Row name="Loan interest">{money(-day.interest)}</Row>
        <Row name="Profit" strong><span className={profitOf(day) < 0 ? 'text-flag' : 'text-club'}>{money(profitOf(day))}</span></Row>
        <Row name="Building work">{money(-day.build)}</Row>
        <Row name="Prizes and rewards">{money(day.rewards)}</Row>
      </dl>
      <p className="text-sm">
        Due at midnight: {money(estate.upkeep.buildings)} for buildings, {money(estate.upkeep.grounds)} for grounds and {money(estate.wages)} in wages.
      </p>
      {estate.profits.length > 1 && <Profits values={estate.profits} />}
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

function Report({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const { yesterday: day, report, rooms } = estate
  const income = day ? incomeOf(day) : 0
  return (
    <>
      <dl className="flex flex-col gap-0.5 text-sm">
        <Row name="Estate value">{money(estate.value)}</Row>
        <Row name="Less bank loan">{money(-estate.loan)}</Row>
        <Row name="Owner's equity" strong>{money(estate.value - estate.loan + estate.cash)}</Row>
      </dl>
      <p className="text-xs">Value is buildings at resale plus 30 days of average profit. Equity includes cash.</p>
      {!day && <p className="text-sm">Trading figures appear after the first full day.</p>}
      {day && (
        <>
          <h3 className="text-sm font-semibold">Yesterday</h3>
          <dl className="flex flex-col gap-0.5 text-sm">
            <Row name="Profit margin">{income > 0 ? `${Math.round((profitOf(day) / income) * 100)}%` : 'No income'}</Row>
            <Row name="Arrivals">{day.arrivals}</Row>
            {day.arrivals > 0 && <Row name="Income per arrival">{money((income - day.dues) / day.arrivals)}</Row>}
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

export function OfficePanel({ engine, estate }: { engine: GameEngine; estate: EstateView }) {
  const [tab, setTab] = useState<Tab>('goals')
  return (
    <>
      <div className="grid grid-cols-3 gap-1" role="tablist" aria-label="Staff and finances">
        {TABS.map(({ id, name }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 rounded-lg py-1 text-sm font-medium compact:h-10 ${tab === id ? 'bg-club text-cream' : 'hover:bg-parchment'}`}>
            {name}
          </button>
        ))}
      </div>
      {tab === 'goals' ? <Goals estate={estate} /> : tab === 'staff' ? <Staff engine={engine} estate={estate} /> : tab === 'money' ? <Money engine={engine} estate={estate} /> : tab === 'prices' ? <Prices engine={engine} estate={estate} /> : tab === 'club' ? <Club engine={engine} estate={estate} /> : <Report engine={engine} estate={estate} />}
    </>
  )
}
