import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Hammer, RotateCcw, Trophy, Zap } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { GameEngine } from '../game/GameEngine'
import { MatchGame, SkiGame } from '../game/MiniGames'
import type { MatchView, MiniResult, MiniView, SkiView } from '../game/MiniGames'
import { clock, money } from './format'

type Direction = 'left' | 'right' | 'up' | 'down'
const ARROWS = { left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown }

/** A button that stays pressed while a finger is on it. */
function Hold({ label, onHold, className, children }: { label: string; onHold: (held: boolean) => void; className: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={() => onHold(true)}
      onPointerUp={() => onHold(false)}
      onPointerLeave={() => onHold(false)}
      onPointerCancel={() => onHold(false)}
      className={`grid touch-none place-items-center rounded-lg active:brightness-90 ${className}`}
    >
      {children}
    </button>
  )
}

export function Pad({ engine, directions }: { engine: GameEngine; directions: [Direction, string][] }) {
  return directions.map(([direction, label]) => {
    const Arrow = ARROWS[direction]
    return (
      <Hold key={direction} label={label} onHold={(held) => engine.holdTurn(direction, held)} className="h-13 min-w-11 flex-1 bg-parchment">
        <Arrow size={24} />
      </Hold>
    )
  })
}

/** Phones held sideways get one slim row: arrows, score, swing, exit. */
const PADS = 'mt-2 hidden gap-1.5 compact:flex short:!contents'
const ARROW_ROW = 'flex flex-[2] gap-1.5 short:order-1 short:w-50 short:flex-none'
const ACTION = 'h-13 flex-1 bg-flag px-3 font-semibold text-cream short:order-3 short:w-22 short:flex-none'

/** Name, message and the way out, shared by every close-up mini-game. */
export function Frame({ engine, label, mini, children }: { engine: GameEngine; label: string; mini: MiniView; children: ReactNode }) {
  return (
    <section aria-label={label} className="panel w-full max-w-3xl min-w-0 p-3 compact:p-2 short:flex short:items-center short:gap-2 short:!p-1.5">
      <div className="mb-2 flex items-center justify-between gap-3 compact:mb-1 short:order-4 short:!mb-0">
        <p className="min-w-0 truncate font-semibold short:hidden">{mini.final ?? mini.name}</p>
        <button type="button" onClick={() => engine.exitPlay()} aria-label="Back to building" className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium whitespace-nowrap hover:bg-parchment compact:h-10">
          <Hammer size={16} /> <span className="short:hidden">Build</span>
        </button>
      </div>
      {mini.result && <Result engine={engine} result={mini.result} again={mini.final === null} />}
      {children}
    </section>
  )
}

function Result({ engine, result, again }: { engine: GameEngine; result: MiniResult; again: boolean }) {
  return (
    <div className="peer mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-parchment p-3 compact:p-2 short:order-2 short:!mb-0 short:flex-1 short:flex-nowrap short:!p-1.5 short:text-sm">
      <div className="font-medium">
        <p>
          <span className={`text-xl font-semibold ${result.won ? 'text-club' : ''}`}>{result.title}</span>
          {result.prize > 0 && <>, {money(result.prize)} prize</>}
        </p>
        {result.trophy && <p className="flex items-center gap-1.5 text-sm"><Trophy size={15} className="fill-gold" aria-hidden="true" /> New trophy: {result.trophy}</p>}
        {result.note && <p className="text-sm">{result.note}</p>}
      </div>
      {again && (
        <button type="button" onClick={() => engine.replay()} className="flex items-center gap-2 rounded-lg bg-club px-4 py-2 font-medium text-cream hover:bg-pine">
          <RotateCcw size={18} /> Play again
        </button>
      )}
    </div>
  )
}

const SHOTS = [
  { kind: 'topspin', name: 'Topspin' },
  { kind: 'slice', name: 'Slice' },
  { kind: 'lob', name: 'Lob' },
]

/** Fills while the swing is held. Read every frame so it is smooth. */
function Charge({ engine }: { engine: GameEngine }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const sim = engine.mini instanceof MatchGame ? engine.mini.sim : null
      if (!bar.current || !sim) return
      bar.current.style.width = `${(sim.power ?? 0) * 100}%`
      bar.current.style.backgroundColor = sim.overheld ? 'var(--color-flag)' : 'var(--color-gold)'
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [engine])
  return (
    <div className="h-4 overflow-hidden rounded-md border-2 border-pine bg-pine/80" role="img" aria-label="Swing power">
      <div ref={bar} className="h-full" style={{ width: 0 }} />
    </div>
  )
}

function MatchPanel({ engine, mini }: { engine: GameEngine; mini: MatchView }) {
  const { score } = mini
  return (
    <Frame engine={engine} label="Match controls" mini={mini}>
      <div className="flex items-center gap-4 compact:gap-2.5 short:order-2 short:min-w-0 short:flex-1 short:peer-[.peer]:hidden">
        <dl className="flex shrink-0 items-center gap-3 rounded-xl bg-pine px-4 py-1.5 text-center text-cream compact:gap-2 compact:px-2.5" aria-label="Score, first to 7">
          <div><dt className="text-xs">You{mini.server === 'you' && ' \u2022'}</dt><dd className="text-3xl leading-8 font-semibold tabular-nums compact:text-2xl">{score.you}</dd></div>
          <div><dt className="text-xs">{mini.final ? 'Rival' : 'Pro'}{mini.server === 'rival' && ' \u2022'}</dt><dd className="text-3xl leading-8 font-semibold tabular-nums compact:text-2xl">{score.rival}</dd></div>
        </dl>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex gap-1.5" role="group" aria-label="Shot">
            {SHOTS.map(({ kind, name }, i) => (
              <button key={kind} type="button" aria-pressed={mini.shot === kind} title={`Shortcut: ${i + 1}`} onClick={() => engine.choose(i)} className={`h-9 flex-1 rounded-lg px-1 text-sm font-medium compact:h-10 ${mini.shot === kind ? 'bg-gold' : 'bg-parchment hover:brightness-95'}`}>
                {name}
              </button>
            ))}
          </div>
          <Charge engine={engine} />
        </div>
      </div>
      <div className={PADS}>
        <div className={ARROW_ROW}><Pad engine={engine} directions={[['left', 'Move left'], ['right', 'Move right'], ['up', 'Move forward'], ['down', 'Move back']]} /></div>
        <Hold label="Hold to swing" onHold={(held) => engine.pressAction(held)} className={ACTION}>Swing</Hold>
      </div>
      <p className="pt-2 text-sm text-pine/80 compact:hidden">
        WASD moves. Hold Space or the mouse to load the swing, aim with the mouse or the arrow keys, and let go to hit. First to 7.
      </p>
    </Frame>
  )
}

function Energy({ engine }: { engine: GameEngine }) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      if (bar.current && engine.mini instanceof SkiGame) bar.current.style.width = `${engine.mini.sim.energy * 100}%`
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [engine])
  return (
    <div className="flex items-center gap-2 text-sm font-medium">
      <Zap size={16} aria-hidden="true" /> Boost
      <div className="h-3 flex-1 overflow-hidden rounded bg-parchment"><div ref={bar} className="h-full bg-gold" /></div>
    </div>
  )
}

function SkiPanel({ engine, mini }: { engine: GameEngine; mini: SkiView }) {
  const stats = [
    ['Speed', `${mini.speed} kn`],
    ...(mini.gates ? [['Gate', `${Math.min(mini.gate + 1, mini.gates)} of ${mini.gates}`], ['Time', mini.time === null ? 'Not started' : clock(mini.time)]] : []),
    ['Jumps', String(mini.jumps)],
    ...(mini.best !== null ? [['Best', clock(mini.best)]] : []),
  ]
  return (
    <Frame engine={engine} label="Jet ski controls" mini={mini}>
      <div className="short:order-2 short:min-w-0 short:flex-1 short:peer-[.peer]:hidden">
      <dl className="mb-2 flex flex-wrap justify-between gap-x-5 gap-y-1 short:!mb-0.5 short:flex-nowrap short:gap-x-2">
        {stats.map(([name, value]) => (
          <div key={name}><dt className="text-sm compact:text-xs">{name}</dt><dd className="text-lg leading-tight font-semibold whitespace-nowrap tabular-nums compact:text-base">{value}</dd></div>
        ))}
      </dl>
      <Energy engine={engine} />
      </div>
      <div className={PADS}>
        <div className={ARROW_ROW}><Pad engine={engine} directions={[['left', 'Steer left'], ['right', 'Steer right'], ['down', 'Brake']]} /></div>
        <Hold label="Hold to boost" onHold={(held) => engine.pressAction(held)} className={ACTION}>Boost</Hold>
      </div>
      <p className="pt-2 text-sm text-pine/80 compact:hidden">
        W rides, A and D steer, S brakes and Space boosts. Ramps take a second off the clock and refill the boost.
        {mini.gates > 0 && ` Medal times: ${clock(mini.par.gold)}, ${clock(mini.par.silver)}, ${clock(mini.par.bronze)}.`}
      </p>
    </Frame>
  )
}

export function MiniPanel({ engine, mini }: { engine: GameEngine; mini: MiniView }) {
  return mini.kind === 'match' ? <MatchPanel engine={engine} mini={mini} /> : <SkiPanel engine={engine} mini={mini} />
}
