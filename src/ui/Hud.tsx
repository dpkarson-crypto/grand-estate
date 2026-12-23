import { RotateCcw, RotateCw } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import type { GameEngine } from '../game/GameEngine'
import { BuildToolbar } from './BuildToolbar'
import { HolePanel } from './HolePanel'
import { FilePanel } from './FilePanel'
import { SwingPanel } from './SwingPanel'

const round = 'panel grid size-11 place-items-center hover:bg-parchment'

export function Hud({ engine }: { engine: GameEngine }) {
  const view = useSyncExternalStore(engine.subscribe, engine.getView)
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-3 p-3 sm:p-4 [&_.panel]:pointer-events-auto">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col items-start gap-3">
          <header className="panel px-4 py-2">
            <h1 className="text-xl leading-tight font-semibold text-club">Grand Estate</h1>
            <p className="text-sm leading-tight">Resort &amp; Club Tycoon</p>
          </header>
          {!view.play && <FilePanel engine={engine} view={view} />}
        </div>
        {!view.play && <HolePanel engine={engine} view={view} />}
      </div>

      <div className="flex flex-col items-center gap-3">
        <div role="status" className="h-10">
          {view.notice && !view.play && (
            <p key={view.notice.id} className="rounded-full bg-pine px-5 py-2 font-medium text-cream">
              {view.notice.text}
            </p>
          )}
        </div>
        <div className="flex w-full items-end justify-center gap-3">
          {view.play ? <SwingPanel engine={engine} play={view.play} /> : <BuildToolbar engine={engine} view={view} />}
          <div className="flex flex-col gap-2.5">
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
