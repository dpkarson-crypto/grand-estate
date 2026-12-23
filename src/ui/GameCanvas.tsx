import { useEffect, useRef, useState } from 'react'
import { GameEngine } from '../game/GameEngine'

declare global {
  interface Window {
    /** Development only: lets browser tests read game state. */
    __engine?: GameEngine
  }
}

interface Props {
  /** Must be stable between renders. Receives null when the engine is torn down. */
  onReady: (engine: GameEngine | null) => void
}

/** Hosts the Three.js canvas and ties the engine's lifetime to the component's. */
export function GameCanvas({ onReady }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!host.current) return
    let engine: GameEngine
    try {
      engine = new GameEngine(host.current)
    } catch (error) {
      console.error(error)
      // Whether WebGL works is only known once the engine tries to start.
      // oxlint-disable-next-line react/set-state-in-effect
      setFailed(true)
      return
    }
    if (import.meta.env.DEV) window.__engine = engine
    onReady(engine)
    return () => {
      onReady(null)
      engine.dispose()
    }
  }, [onReady])

  return (
    <div ref={host} className="absolute inset-0">
      {failed && (
        <p className="panel absolute top-1/2 left-1/2 w-80 -translate-1/2 p-5 text-center font-medium">
          Grand Estate needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.
        </p>
      )}
    </div>
  )
}
