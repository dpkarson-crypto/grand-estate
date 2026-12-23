import { Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import type { GameEngine } from '../game/GameEngine'

/** Mute button and volume slider. */
export function SoundControl({ engine }: { engine: GameEngine }) {
  const { sound } = engine
  const [, redraw] = useState(0)
  const silent = sound.muted || sound.volume === 0
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label={silent ? 'Turn sound on' : 'Mute'} title={silent ? 'Turn sound on' : 'Mute'} aria-pressed={silent} onClick={() => { sound.toggleMute(); redraw((n) => n + 1) }} className="grid size-8 place-items-center rounded-lg hover:bg-parchment compact:size-10">
        {silent ? <VolumeX size={17} /> : <Volume2 size={17} />}
      </button>
      <input type="range" min={0} max={1} step={0.05} value={silent ? 0 : sound.volume} aria-label="Volume" onChange={(e) => { sound.setVolume(Number(e.currentTarget.value)); redraw((n) => n + 1) }} className="w-20 accent-club compact:h-10 compact:w-28" />
    </div>
  )
}
