import { useState } from 'react'
import type { GameEngine } from './game/GameEngine'
import { GameCanvas } from './ui/GameCanvas'
import { Hud } from './ui/Hud'

export default function App() {
  const [engine, setEngine] = useState<GameEngine | null>(null)
  return (
    <main className="relative h-full w-full font-sans">
      <GameCanvas onReady={setEngine} />
      {engine && <Hud engine={engine} />}
    </main>
  )
}
