import { FastForward, Pause, Play, Star, Users } from 'lucide-react'
import type { GameEngine, GameView, Speed } from '../game/GameEngine'
import { money } from './format'

const SPEEDS: { speed: Speed; label: string; face: React.ReactNode }[] = [
  { speed: 0, label: 'Pause', face: <Pause size={16} /> },
  { speed: 1, label: 'Normal speed', face: <Play size={16} /> },
  { speed: 2, label: 'Double speed', face: <FastForward size={16} /> },
  { speed: 4, label: 'Fastest', face: <span className="text-sm font-semibold">4x</span> },
]

/** Cash, date, guests, rating and game speed. Shown in every mode. */
export function StatusBar({ engine, view }: { engine: GameEngine; view: GameView }) {
  const { estate, speed } = view
  return (
    <section aria-label="Estate status" className="panel flex items-center gap-4 px-4 py-2 compact:w-full compact:justify-between compact:gap-1.5 short:!w-auto short:!gap-3 compact:px-2.5 compact:py-1">
      <h1 className="text-lg leading-tight font-semibold text-club compact:sr-only">Grand Estate</h1>
      <span className={`text-lg font-semibold tabular-nums compact:text-base ${estate.cash < 0 ? 'text-flag' : ''}`} title="Cash">
        {money(estate.cash)}
      </span>
      <span className="flex items-center gap-1 tabular-nums" title={`${estate.guests} guests on the estate`}>
        <Users size={16} aria-label="Guests" /> {estate.guests}
      </span>
      <span className="flex items-center gap-1 tabular-nums" title="Guest rating out of 5">
        <Star size={16} aria-label="Rating" className="fill-gold" /> {(estate.rating / 20).toFixed(1)}
      </span>
      <span className="text-sm whitespace-nowrap tabular-nums">
        Day {estate.day}
        <span className="mt-0.5 block h-1 rounded bg-parchment" aria-hidden="true">
          <span className="block h-1 rounded bg-club" style={{ width: `${estate.dayPart * 100}%` }} />
        </span>
      </span>
      <div className="flex" role="group" aria-label="Game speed">
        {SPEEDS.map(({ speed: s, label, face }) => (
          <button
            key={s}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={speed === s}
            onClick={() => engine.setSpeed(s)}
            className={`grid size-8 place-items-center rounded-lg compact:h-10 ${s === 2 ? 'compact:hidden' : ''} ${speed === s ? 'bg-gold' : 'hover:bg-parchment'}`}
          >
            {face}
          </button>
        ))}
      </div>
    </section>
  )
}
