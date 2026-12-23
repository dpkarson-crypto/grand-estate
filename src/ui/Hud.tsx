import { RotateCcw, RotateCw } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { GameEngine } from '../game/GameEngine'
import { BuildToolbar } from './BuildToolbar'
import { FilePanel } from './FilePanel'
import { HolePanel } from './HolePanel'
import { SwingPanel } from './SwingPanel'

const round = 'panel grid size-11 place-items-center hover:bg-parchment'

/** Keeps clear of the notch and the home bar. */
const safeArea = {
  paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
  paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
  paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
  paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
}

export function Hud({ engine }: { engine: GameEngine }) {
  const view = useSyncExternalStore(engine.subscribe, engine.getView)
  const bottom = useRef<HTMLDivElement>(null)

  // Tell the camera how much of the view the bottom panel hides.
  useEffect(() => {
    const element = bottom.current
    if (!element) return
    const observer = new ResizeObserver(() => engine.renderer.setBottomInset(element.offsetHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [engine])

  return (
    <div style={safeArea} className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-3 [&_.panel]:pointer-events-auto">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-3">
          <header className="panel px-4 py-2 compact:hidden">
            <h1 className="text-xl leading-tight font-semibold text-club">Grand Estate</h1>
            <p className="text-sm leading-tight">Resort &amp; Club Tycoon</p>
          </header>
          {!view.play && <FilePanel engine={engine} view={view} />}
        </div>
        {!view.play && <HolePanel engine={engine} view={view} />}
      </div>

      <div className="flex flex-col items-center gap-3 compact:gap-2">
        <div role="status" className="min-h-10">
          {view.notice && !view.play && (
            <p key={view.notice.id} className="rounded-3xl bg-pine px-5 py-2 text-center font-medium text-cream compact:text-sm">
              {view.notice.text}
            </p>
          )}
        </div>
        <div className="flex w-full items-end justify-center gap-3 compact:flex-col compact:gap-2.5">
          <div ref={bottom} className="flex w-full max-w-max min-w-0 justify-center has-[[aria-label='Swing_controls']]:max-w-3xl compact:order-2 compact:self-center">
            {view.play ? <SwingPanel engine={engine} play={view.play} /> : <BuildToolbar engine={engine} view={view} />}
          </div>
          <div className="flex flex-col gap-2.5 compact:flex-row">
            <button type="button" className={round} title="Rotate view left (Q)" aria-label="Rotate view left" onClick={() => engine.rotateCamera(1)}>
              <RotateCw size={20} />
            </button>
            <button type="button" className={round} title="Rotate view right (E)" aria-label="Rotate view right" onClick={() => engine.rotateCamera(-1)}>
              <RotateCcw size={20} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
