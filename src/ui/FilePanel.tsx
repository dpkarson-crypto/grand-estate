import { Map as MapIcon, Maximize, Menu, Minimize, Redo2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { CLUB_WINDOWS } from './windows'
import type { WindowName } from './windows'
import { FULL_SCREEN, toggleFullScreen, useFullScreen } from './fullScreen'
import { SoundControl } from './SoundControl'

const style =
  'flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap enabled:hover:bg-parchment disabled:opacity-35 compact:h-10'

/** Undo, redo, resort files and sound. On small screens it also opens the Trophy Room and the tournament desk. */
export function FilePanel({ engine, view, onOpen }: { engine: GameEngine; view: GameView; onOpen: (name: WindowName) => void }) {
  const [open, setOpen] = useState(false)
  const full = useFullScreen()
  // Small screens fold these into a list under the menu button.
  const folded = `${style} compact:justify-start`
  const go = (name: WindowName) => {
    setOpen(false)
    onOpen(name)
  }
  return (
    <section aria-label="Estate file" className="panel relative grid shrink-0 grid-cols-2 gap-0.5 p-1.5 compact:grid-cols-3 compact:p-0.5">
      <button type="button" className={style} disabled={!view.canUndo} title="Undo (Ctrl+Z)" onClick={() => engine.undo()}>
        <Undo2 size={17} /> <span className="compact:sr-only">Undo</span>
      </button>
      <button type="button" className={style} disabled={!view.canRedo} title="Redo (Ctrl+Shift+Z)" onClick={() => engine.redo()}>
        <Redo2 size={17} /> <span className="compact:sr-only">Redo</span>
      </button>
      <button type="button" className={`${style} hidden compact:flex`} aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Menu size={18} />
      </button>
      <div className={`col-span-2 compact:absolute compact:top-full compact:left-0 compact:z-10 compact:mt-1.5 compact:w-56 compact:flex-col compact:p-1 ${open ? 'compact:panel compact:flex' : 'compact:hidden'}`}>
        {CLUB_WINDOWS.map(({ name, label, Icon }) => (
          <button key={name} type="button" className={`${folded} hidden w-full snug:flex compact:flex`} onClick={() => go(name)}>
            <Icon size={17} /> {label}
          </button>
        ))}
        <button type="button" className={`${folded} w-full`} onClick={() => go('resorts')}>
          <MapIcon size={17} /> My Resorts
        </button>
        {FULL_SCREEN !== 'none' && (
          <button
            type="button"
            className={`${folded} hidden w-full compact:flex`}
            onClick={() => {
              if (FULL_SCREEN === 'explain') return go('homescreen')
              setOpen(false)
              void toggleFullScreen()
            }}
          >
            {full ? <Minimize size={17} /> : <Maximize size={17} />} {full ? 'Leave full screen' : 'Full screen'}
          </button>
        )}
        <div className="hidden px-1 snug:block compact:block"><SoundControl engine={engine} /></div>
      </div>
    </section>
  )
}
