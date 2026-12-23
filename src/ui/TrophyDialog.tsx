import { Archive, Trophy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { TROPHIES } from '../game/Trophies'
import { TrophyRoom } from '../game/TrophyRoom'
import { Dialog } from './Dialog'

/** The hall itself, with a cupboard for what is not on show. */
export function TrophyDialog({ engine, view, onClose }: { engine: GameEngine; view: GameView; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const room = useRef<TrophyRoom | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const chosen = useRef<string | null>(null)
  useEffect(() => {
    chosen.current = selected
  }, [selected])

  useEffect(() => {
    if (!host.current) return
    engine.cover(true)
    const hall = new TrophyRoom(host.current, {
      onPick: (id, place) => {
        if (id) return setSelected(chosen.current === id ? null : id)
        if (!chosen.current) return
        engine.showTrophy(chosen.current, place)
        setSelected(null)
      },
      onMove: (id, place) => {
        engine.showTrophy(id, place)
        setSelected(null)
      },
      onHover: (id, x, y) => setHover(id ? { id, x, y } : null),
    })
    room.current = hall
    return () => {
      engine.cover(false)
      room.current = null
      hall.dispose()
    }
  }, [engine])

  useEffect(() => room.current?.show(view.trophies, selected), [view.trophies, selected])

  const stored = view.trophies.filter((t) => t.place === null)
  const shown = view.trophies.length - stored.length
  const about = view.trophies.find((t) => t.id === (hover?.id ?? selected))
  const toWin = Object.entries(TROPHIES).filter(([id]) => !view.trophies.some((t) => t.id === id))
  const free = view.shelf.indexOf(null)

  return (
    <Dialog title="Trophy Room" icon={<Trophy size={20} className="fill-gold" />} large onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col short:flex-row short:gap-3">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl bg-pine">
        <div ref={host} className="absolute inset-0" />
        {about && (
          <div
            className="pointer-events-none absolute w-52 -translate-x-1/2 rounded-lg border-2 border-pine bg-[#d9b45a] px-3 py-1.5 text-center text-sm shadow"
            style={hover ? { left: `clamp(7rem, ${hover.x}px, 100% - 7rem)`, top: hover.y + 18 } : { left: '50%', bottom: 10 }}
          >
            <p className="font-semibold">{about.name}</p>
            <p className="leading-tight">{about.note}</p>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-start justify-between gap-4 compact:mt-2 compact:flex-col compact:gap-2 short:!mt-0 short:w-52 short:overflow-y-auto">
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 text-sm font-medium" role="status">
            {view.trophies.length === 0 ? 'No trophies yet. Win one and it appears here' : selected ? 'Pick a glowing place, or drag the trophy' : `${shown} on show, each adding to Club Prestige. Drag to rearrange`}
          </p>
          <div className="flex gap-1.5 overflow-x-auto pb-1 short:flex-wrap">
            {stored.map((t) => (
              <button
                key={t.id}
                type="button"
                title={t.note}
                disabled={free < 0}
                onClick={() => {
                  engine.showTrophy(t.id, free)
                  setSelected(t.id)
                }}
                className="flex shrink-0 items-center gap-1.5 rounded-lg bg-gold px-3 py-1.5 text-sm font-medium disabled:opacity-40 compact:min-h-11"
              >
                <Trophy size={15} /> Show {t.name}
              </button>
            ))}
            {about && about.place !== null && selected === about.id && (
              <button type="button" onClick={() => { engine.showTrophy(about.id, null); setSelected(null) }} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-parchment px-3 py-1.5 text-sm font-medium compact:h-11">
                <Archive size={15} /> Put away
              </button>
            )}
          </div>
        </div>
        {toWin.length > 0 && (
          <details className="w-72 shrink-0 text-sm compact:w-full">
            <summary className="cursor-pointer font-medium">{toWin.length} still to win</summary>
            <ul className="mt-1 max-h-32 overflow-y-auto">
              {toWin.map(([id, t]) => <li key={id}><span className="font-medium">{t.name}:</span> {t.how}</li>)}
            </ul>
          </details>
        )}
      </div>
      </div>
    </Dialog>
  )
}
