import { ArrowLeft, ArrowRight, Hammer, RotateCcw, Map as MapIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { GameEngine, PlayView } from '../game/GameEngine'
import { TOUCH, useMediaQuery } from './useMediaQuery'
import { METER_MIN } from '../game/GolfRound'
import { CLUBS, CLUB_ORDER, YARDS_PER_TILE } from '../game/types'

const percent = (value: number) => `${((value - METER_MIN) / (1 - METER_MIN)) * 100}%`

/** Reads the needle straight from the engine each frame, so React does not re-render at 60 fps. */
function SwingMeter({ engine, pinPower }: { engine: GameEngine; pinPower: number | null }) {
  const needle = useRef<HTMLDivElement>(null)
  const locked = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const round = engine.round
      if (!round || !needle.current || !locked.current) return
      needle.current.style.left = percent(round.meter)
      const width = round.phase === 'power' ? round.meter : round.power
      locked.current.style.width = `${(Math.max(0, width) / (1 - METER_MIN)) * 100}%`
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [engine])

  return (
    <div className="relative pt-5" aria-hidden="true">
      <span className="absolute top-0 -translate-x-1/2 text-xs" style={{ left: percent(0) }}>
        Hit
      </span>
      {[0.5, 1].map((v) => (
        <span key={v} className={`absolute top-0 text-xs ${v === 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: percent(v) }}>
          {v * 100}%
        </span>
      ))}
      <div className="relative h-8 overflow-hidden rounded-lg border-2 border-pine bg-pine/85">
        <div className="absolute inset-y-0 bg-flag/70" style={{ left: 0, width: percent(0.2) }} />
        <div className="absolute inset-y-0 bg-gold" style={{ left: percent(-0.09), width: `${(0.18 / 1.2) * 100}%` }} />
        <div className="absolute inset-y-0 bg-[#58cf62]" style={{ left: percent(-0.04), width: `${(0.08 / 1.2) * 100}%` }} />
        <div ref={locked} className="absolute inset-y-0 bg-gradient-to-r from-[#8fd14f]/80 to-[#f2b632]/90 mix-blend-screen" style={{ left: percent(0) }} />
        {pinPower !== null && <div className="absolute inset-y-0 w-1 -translate-x-1/2 bg-[#7fe3ff]" style={{ left: percent(pinPower) }} />}
        <div ref={needle} className="absolute inset-y-0 w-1.5 -translate-x-1/2 rounded bg-white" />
      </div>
    </div>
  )
}

const SWING_LABEL: Record<PlayView['phase'], string> = {
  power: 'Set power',
  accuracy: 'Hit it!',
  swing: 'Swinging',
  flight: 'In play',
  pause: 'In play',
  holed: 'Holed',
}

export function SwingPanel({ engine, play }: { engine: GameEngine; play: PlayView }) {
  const touch = useMediaQuery(TOUCH)
  const canAim = play.phase === 'power'
  const canSwing = canAim || play.phase === 'accuracy'
  const turn = (direction: 'left' | 'right') => ({
    disabled: !canAim,
    'aria-label': `Aim ${direction}`,
    onPointerDown: () => engine.holdTurn(direction, true),
    onPointerUp: () => engine.holdTurn(direction, false),
    onPointerLeave: () => engine.holdTurn(direction, false),
    onPointerCancel: () => engine.holdTurn(direction, false),
    className: 'grid size-10 touch-none place-items-center rounded-lg bg-parchment compact:size-11 hover:brightness-95 disabled:opacity-40',
  })

  return (
    <section aria-label="Swing controls" className="panel w-full max-w-3xl min-w-0 p-3 compact:p-2">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 compact:mb-1 compact:flex-nowrap compact:gap-x-2 compact:text-sm">
        <p className="text-lg font-semibold compact:text-base compact:whitespace-nowrap">
          Hole {play.number} <span className="font-normal">Par {play.par}</span>
        </p>
        <p role="status" className="font-medium text-club">
          {play.message}
        </p>
        <button type="button" aria-pressed={play.overhead} aria-label="Overhead view" onClick={() => engine.toggleOverhead()} className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium whitespace-nowrap hover:bg-parchment compact:h-10">
          <MapIcon size={16} /> <span className="compact:hidden">{play.overhead ? 'Player view' : 'Overhead'}</span>
        </button>
        <button type="button" aria-label="Back to building" onClick={() => engine.exitPlay()} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium hover:bg-parchment compact:h-10">
          <Hammer size={16} /> <span className="hidden compact:inline">Build</span>
          <span className="compact:hidden">Back to building</span>
        </button>
      </div>

      {play.phase === 'holed' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-parchment p-4">
          <p className="text-2xl font-semibold text-club">
            {play.message} <span className="text-lg font-normal text-pine">in {play.strokes === 1 ? '1 stroke' : `${play.strokes} strokes`}</span>
          </p>
          <button
            type="button"
            onClick={() => engine.playHole(play.holeId)}
            className="flex items-center gap-2 rounded-lg bg-club px-4 py-2 font-medium text-cream hover:bg-pine"
          >
            <RotateCcw size={18} /> Play again
          </button>
        </div>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3 compact:gap-1.5 compact:max-sm:mb-1">
            <div className="flex gap-1 max-sm:w-full" role="group" aria-label="Club">
              {CLUB_ORDER.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  disabled={!canAim}
                  aria-pressed={play.club === id}
                  title={`Shortcut: ${i + 1}`}
                  onClick={() => engine.setClub(id)}
                  className={`rounded-lg px-3 py-1 text-center leading-tight max-sm:flex-1 compact:px-1.5 ${play.club === id ? 'bg-gold' : 'bg-parchment/70 enabled:hover:bg-parchment'} disabled:opacity-60`}
                >
                  <span className="block font-medium">{CLUBS[id].name}</span>
                  <span className="block text-xs tabular-nums">{CLUBS[id].range * YARDS_PER_TILE} yd</span>
                </button>
              ))}
            </div>
            <dl className="flex gap-5 text-sm compact:gap-4 compact:max-sm:w-full compact:max-sm:justify-between compact:[&>div]:flex compact:[&>div]:items-baseline compact:[&>div]:gap-1.5 [&_dd]:text-base [&_dd]:font-semibold [&_dd]:tabular-nums">
              <div>
                <dt>To pin</dt>
                <dd>{play.yardsToPin} yd</dd>
              </div>
              <div>
                <dt>Lie</dt>
                <dd>{play.lie}</dd>
              </div>
              <div>
                <dt>Strokes</dt>
                <dd>{play.strokes}</dd>
              </div>
            </dl>
          </div>
          <div className="flex items-end gap-2 max-sm:flex-wrap">
            <button type="button" {...turn('left')}>
              <ArrowLeft size={20} />
            </button>
            <button type="button" {...turn('right')}>
              <ArrowRight size={20} />
            </button>
            <div className="min-w-0 flex-1">
              <SwingMeter engine={engine} pinPower={play.pinPower} />
            </div>
            <button
              type="button"
              disabled={!canSwing}
              // Pointer down, not click, so the swing registers at the moment of the press.
              onPointerDown={(e) => {
                if (e.button === 0) engine.swing()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.repeat) engine.swing()
              }}
              className="h-10 w-28 touch-none rounded-lg bg-flag compact:h-11 compact:w-36 compact:text-lg max-sm:!h-14 max-sm:!w-full font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              {SWING_LABEL[play.phase]}
            </button>
          </div>
          <p className="pt-2 text-sm text-pine/80 compact:hidden">
            {play.phase === 'accuracy'
              ? 'Press again when the needle reaches the green zone.'
              : `${touch ? 'Tap the course to aim. Press once for power, again for accuracy.' : 'Click the course to aim. Press once for power, again for accuracy, or use the space bar.'}${play.pinPower === null ? '' : ' The blue mark is pin distance on flat ground.'}`}
          </p>
        </>
      )}
    </section>
  )
}
