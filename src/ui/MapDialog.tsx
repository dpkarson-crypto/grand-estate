import { Map as MapIcon } from 'lucide-react'
import { useState } from 'react'
import type { GameEngine } from '../game/GameEngine'
import { Dialog } from './Dialog'
import { LandMap } from './LandMap'

/** The whole estate from above. Pressing a spot takes the view there. */
export function MapDialog({ engine, onClose }: { engine: GameEngine; onClose: () => void }) {
  const [{ map, kind, x, z }] = useState(() => engine.overview())
  return (
    <Dialog title="Map" icon={<MapIcon size={20} />} onClose={onClose}>
      <p className="text-sm">Press a place to go there. North is at the top. Your buildings and paths are cream.</p>
      <button
        type="button"
        aria-label="Go to a place on the map"
        className="relative mx-auto block aspect-square w-full max-w-[min(26rem,60dvh)] cursor-pointer"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          // From the keyboard there is no place, so nothing moves.
          if (e.detail) engine.goTo((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height)
          onClose()
        }}
      >
        <LandMap map={map} kind={kind} className="size-full" />
        <span className="absolute size-5 -translate-1/2 rounded-full border-3 border-gold shadow-[0_0_0_2px_#12301d]" style={{ left: `${x * 100}%`, top: `${z * 100}%` }} title="You are here" />
      </button>
    </Dialog>
  )
}
