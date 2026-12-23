import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Hammer, RotateCcw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { GameEngine, SailView } from '../game/GameEngine'
import { NO_GO_DEG } from '../game/SailingSimulator'
import { clock, money } from './format'

const RED = `M50 50 L${50 - 40 * Math.sin((NO_GO_DEG * Math.PI) / 180)} ${50 - 40 * Math.cos((NO_GO_DEG * Math.PI) / 180)} A40 40 0 0 1 ${50 + 40 * Math.sin((NO_GO_DEG * Math.PI) / 180)} ${50 - 40 * Math.cos((NO_GO_DEG * Math.PI) / 180)} Z`

/** Compass that matches the screen: up is up. Reads the engine every frame so it turns smoothly. */
function Compass({ engine }: { engine: GameEngine }) {
  const wind = useRef<SVGGElement>(null)
  const boat = useRef<SVGGElement>(null)
  const north = useRef<SVGGElement>(null)
  const sail = useRef<SVGLineElement>(null)

  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const sim = engine.sail?.boat
      if (!sim) return
      const turn = (element: SVGElement | null, radians: number) => element?.setAttribute('transform', `rotate(${(radians * 180) / Math.PI} 50 50)`)
      // The wind group points at where the wind comes from.
      turn(wind.current, engine.renderer.screenAngle(engine.wind.toward + Math.PI))
      turn(boat.current, engine.renderer.screenAngle(sim.heading))
      turn(north.current, engine.renderer.screenAngle(-Math.PI / 2))
      sail.current?.setAttribute('transform', `rotate(${-sim.sailSide * sim.boom} 50 45)`)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [engine])

  return (
    <svg viewBox="0 0 100 100" className="size-28 shrink-0 compact:size-20" role="img" aria-label="Compass with wind and boat direction">
      <circle cx="50" cy="50" r="47" className="fill-pine" />
      <circle cx="50" cy="50" r="40" fill="#1b5a72" />
      <g ref={wind}>
        <path d={RED} className="fill-flag" opacity="0.75" />
        <path d="M50 30 L43 15 L48 17 L48 2 L52 2 L52 17 L57 15 Z" className="fill-gold" />
      </g>
      <g ref={north}>
        <text x="50" y="9.5" textAnchor="middle" fontSize="8" fontWeight="600" fill="#fff8e4">N</text>
      </g>
      <g ref={boat}>
        <path d="M50 27 C59 38 59 55 56 68 L44 68 C41 55 41 38 50 27 Z" fill="#fff8e4" />
        <line ref={sail} x1="50" y1="45" x2="50" y2="70" stroke="#d8463c" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function Stat({ name, value, unit }: { name: string; value: string; unit?: string }) {
  return (
    <div>
      <dt className="text-sm compact:text-xs">{name}</dt>
      <dd className="text-lg leading-tight font-semibold whitespace-nowrap tabular-nums compact:text-base">
        {value} {unit && <span className="text-sm font-normal">{unit}</span>}
      </dd>
    </div>
  )
}

export function SailPanel({ engine, sail }: { engine: GameEngine; sail: SailView }) {
  const { race } = sail
  const hold = (direction: 'left' | 'right' | 'up' | 'down', label: string, size: string) => ({
    'aria-label': label,
    title: label,
    onPointerDown: () => engine.holdTurn(direction, true),
    onPointerUp: () => engine.holdTurn(direction, false),
    onPointerLeave: () => engine.holdTurn(direction, false),
    onPointerCancel: () => engine.holdTurn(direction, false),
    className: `grid touch-none place-items-center rounded-lg bg-parchment active:bg-gold hover:brightness-95 ${size}`,
  })
  const tone = sail.efficiency >= 70 ? 'bg-club' : sail.efficiency >= 35 ? 'bg-gold' : 'bg-flag'

  return (
    <section aria-label="Sailing controls" className="panel w-full max-w-3xl min-w-0 p-3 compact:p-2">
      <div className="mb-2 flex items-center justify-between gap-3 compact:mb-1">
        <p className="font-semibold whitespace-nowrap">{sail.boat}</p>
        {race && (
          <p className="font-medium tabular-nums compact:text-sm">
            {race.finished ? 'Finished' : race.time === null ? 'Sail to the Start buoy' : `Gate ${race.gate + 1} of ${race.gates}`}
            {race.time !== null && <span className="ml-2 font-semibold">{clock(race.time)}</span>}
          </p>
        )}
        <button type="button" onClick={() => engine.exitPlay()} aria-label="Back to building" className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium whitespace-nowrap hover:bg-parchment compact:h-10">
          <Hammer size={16} /> Build
        </button>
      </div>

      {race?.finished && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-parchment p-3 compact:p-2">
          <p className="font-medium">
            <span className="text-xl font-semibold text-club capitalize">{race.medal ? `${race.medal} medal` : 'No medal'}</span> in {clock(race.time ?? 0)}
            {race.prize > 0 && <>, {money(race.prize)} prize</>}
            {race.best !== null && <span className="block text-sm">Best time {clock(race.best)}</span>}
          </p>
          <button type="button" onClick={() => engine.restartSail()} className="flex items-center gap-2 rounded-lg bg-club px-4 py-2 font-medium text-cream hover:bg-pine">
            <RotateCcw size={18} /> Race again
          </button>
        </div>
      )}

      <div className="short:flex short:items-center short:gap-3">
      <div className="flex items-center gap-4 compact:gap-2.5 short:flex-1">
        <Compass engine={engine} />
        <div className="min-w-0 flex-1">
          <dl className="flex flex-wrap justify-between gap-x-4 compact:gap-x-2">
            <Stat name="Wind" value={sail.wind.toFixed(0)} unit="kn" />
            <Stat name="Boat speed" value={sail.speed.toFixed(1)} unit="kn" />
            <Stat name="Heading" value={sail.point} />
          </dl>
          <p className="mt-1 flex justify-between gap-2 text-sm compact:text-xs">
            <span>Sail efficiency</span> <span className="font-semibold tabular-nums">{sail.efficiency}%</span>
          </p>
          <div className="mt-0.5 h-2.5 overflow-hidden rounded bg-parchment">
            <div className={`h-full ${tone}`} style={{ width: `${sail.efficiency}%` }} />
          </div>
          <p className="mt-1 text-sm font-medium text-club compact:text-xs">{sail.advice}</p>
        </div>
        <div className="flex flex-col gap-1.5 compact:hidden">
          <button type="button" {...hold('up', 'Pull sails in (W)', 'h-9 w-24')}><span className="flex items-center gap-1 text-sm"><ArrowUp size={16} /> Pull in</span></button>
          <button type="button" {...hold('down', 'Let sails out (S)', 'h-9 w-24')}><span className="flex items-center gap-1 text-sm"><ArrowDown size={16} /> Let out</span></button>
          <button type="button" aria-pressed={sail.autoTrim} title="Trim the sails for me (T)" onClick={() => engine.toggleAutoTrim()} className={`h-9 rounded-lg text-sm font-medium ${sail.autoTrim ? 'bg-gold' : 'bg-parchment'}`}>
            Auto trim
          </button>
        </div>
      </div>

      <div className="mt-2 hidden gap-1.5 compact:flex short:!mt-0 short:w-72">
        <button type="button" {...hold('left', 'Steer left', 'h-13 flex-1')}><ArrowLeft size={26} /></button>
        <button type="button" {...hold('right', 'Steer right', 'h-13 flex-1')}><ArrowRight size={26} /></button>
        {!sail.autoTrim && (
          <>
            <button type="button" {...hold('up', 'Pull sails in', 'h-13 w-13 text-xs')}>Pull in</button>
            <button type="button" {...hold('down', 'Let sails out', 'h-13 w-13 text-xs')}>Let out</button>
          </>
        )}
        <button type="button" aria-pressed={sail.autoTrim} onClick={() => engine.toggleAutoTrim()} className={`h-13 w-14 rounded-lg text-xs font-medium ${sail.autoTrim ? 'bg-gold' : 'bg-parchment'}`}>
          Auto trim
        </button>
      </div>
      </div>
      <p className="pt-2 text-sm text-pine/80 compact:hidden">
        A and D steer. W pulls the sails in and S lets them out. The red zone is too close to the wind, so zigzag to go upwind.
        {race && !race.finished && ` Medal times: ${clock(race.par.gold)}, ${clock(race.par.silver)}, ${clock(race.par.bronze)}.`}
      </p>
    </section>
  )
}
