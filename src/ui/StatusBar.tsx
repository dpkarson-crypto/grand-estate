import { FastForward, Maximize, Minimize, Pause, Play, Star, Users } from 'lucide-react'
import type { GameEngine, GameView, Speed } from '../game/GameEngine'
import { money } from './format'
import { FULL_SCREEN, toggleFullScreen, useFullScreen } from './fullScreen'
import { SoundControl } from './SoundControl'
import { SkyIcon } from './Supplies'
import { CLUB_WINDOWS } from './windows'
import type { WindowName } from './windows'

const SPEEDS: { speed: Speed; label: string; face: React.ReactNode }[] = [
  { speed: 0, label: 'Pause', face: <Pause size={16} /> },
  { speed: 1, label: 'Normal speed', face: <Play size={16} /> },
  { speed: 2, label: 'Double speed', face: <FastForward size={16} /> },
  { speed: 3, label: 'Triple speed', face: <span className="text-sm font-semibold">3x</span> },
]

/** Five stars, filled in part. */
function Stars({ value }: { value: number }) {
  const row = (className: string) => (
    <span className={`flex ${className}`}>
      {[0, 1, 2, 3, 4].map((i) => <Star key={i} size={15} className="shrink-0" fill="currentColor" strokeWidth={1.5} />)}
    </span>
  )
  return (
    <span className="relative inline-block" role="img" aria-label={`Club Prestige ${value.toFixed(1)} out of 5 stars`} title={`Club Prestige ${value.toFixed(1)} of 5. Buildings, trophies, prizes and happy guests all raise it`}>
      {row('text-parchment [&_svg]:stroke-pine/40')}
      <span className="absolute inset-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}>{row('text-gold [&_svg]:stroke-pine')}</span>
    </span>
  )
}

function timeOfDay(hour: number): string {
  const h = Math.floor(hour)
  // Ten-minute steps, so the clock does not flicker.
  return `${h % 12 || 12}:${String(Math.floor((hour % 1) * 6) * 10).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

/** Cash, prestige, guests, the clock and game speed. Shown in every mode. */
export function StatusBar({ engine, view, onOpen }: { engine: GameEngine; view: GameView; onOpen: ((name: WindowName) => void) | null }) {
  const { estate, speed } = view
  const full = useFullScreen()
  return (
    <section aria-label="Estate status" className="panel flex items-center gap-4 snug:gap-1.5 px-4 snug:px-2.5 py-2 compact:w-full compact:justify-between compact:gap-1.5 short:!w-auto short:!gap-3 compact:px-2.5 compact:py-1">
      <h1 className="max-w-56 truncate text-lg leading-tight font-semibold text-club snug:sr-only compact:sr-only">{view.resort || 'Grand Estate'}</h1>
      <span className={`text-lg font-semibold tabular-nums compact:text-base ${estate.cash < 0 ? 'text-flag' : ''}`} title="Cash">
        {money(estate.cash)}
      </span>
      <span className="flex items-center gap-1 tabular-nums" title={`${estate.guests} guests on the estate`}>
        <Users size={16} aria-label="Guests" /> {estate.guests}
      </span>
      <span className="snug:hidden compact:hidden"><Stars value={estate.stars} /></span>
      <span className="hidden items-center gap-0.5 tabular-nums snug:flex compact:flex" title="Club Prestige out of 5"><Star size={15} className="fill-gold" aria-label="Club Prestige" /> {estate.stars.toFixed(1)}</span>
      <span className="flex items-center gap-1.5 text-sm leading-tight whitespace-nowrap tabular-nums compact:text-xs">
        <span title={estate.weather.name}><SkyIcon sky={estate.weather.sky} night={estate.hour < 6 || estate.hour >= 20} className="text-club" /><span className="sr-only">{estate.weather.name}</span></span>
        <span className="w-18 compact:w-16">
          <span className="block font-semibold" title={estate.season.name}>{estate.weekday}, day {estate.day}</span>
          {timeOfDay(estate.hour)}
        </span>
      </span>
      {onOpen && (
        <div className="flex snug:hidden compact:hidden">
          {CLUB_WINDOWS.map(({ name, label, Icon }) => (
            <button key={name} type="button" aria-label={label} title={label} onClick={() => onOpen(name)} className="grid size-8 place-items-center rounded-lg hover:bg-parchment">
              <Icon size={18} className={name === 'trophies' ? 'fill-gold' : ''} />
            </button>
          ))}
        </div>
      )}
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
      <div className="snug:hidden compact:hidden"><SoundControl engine={engine} /></div>
      {FULL_SCREEN === 'switch' && (
        <button type="button" aria-label={full ? 'Leave full screen' : 'Full screen'} title={`${full ? 'Leave full screen' : 'Full screen'} (F)`} onClick={() => void toggleFullScreen()} className="grid size-8 place-items-center rounded-lg hover:bg-parchment compact:hidden">
          {full ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      )}
    </section>
  )
}
