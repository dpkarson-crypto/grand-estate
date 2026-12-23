import { Download, FolderOpen, Redo2, Sparkles, Undo2 } from 'lucide-react'
import { useRef } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'

const style = 'flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium enabled:hover:bg-parchment disabled:opacity-35'

function download(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `grand-estate-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  // Give the browser time to start reading before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function FilePanel({ engine, view }: { engine: GameEngine; view: GameView }) {
  const file = useRef<HTMLInputElement>(null)
  return (
    <section aria-label="Course file" className="panel grid grid-cols-2 gap-0.5 p-1.5">
      <button type="button" className={style} disabled={!view.canUndo} title="Undo (Ctrl+Z)" onClick={() => engine.undo()}>
        <Undo2 size={17} /> Undo
      </button>
      <button type="button" className={style} disabled={!view.canRedo} title="Redo (Ctrl+Shift+Z)" onClick={() => engine.redo()}>
        <Redo2 size={17} /> Redo
      </button>
      <button type="button" className={style} title="Download this course as a file" onClick={() => download(engine.exportSave())}>
        <Download size={17} /> Save
      </button>
      <button type="button" className={style} title="Open a saved course file" onClick={() => file.current?.click()}>
        <FolderOpen size={17} /> Load
      </button>
      <button type="button" className={`${style} col-span-2`} title="Start again on a new island" onClick={() => engine.newIsland()}>
        <Sparkles size={17} /> New island
      </button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        aria-label="Course file to load"
        hidden
        onChange={async (e) => {
          const input = e.currentTarget
          const chosen = input.files?.[0]
          if (!chosen) return
          const text = await chosen.text().catch(() => '')
          // Clear the choice so the same file can be loaded twice in a row.
          input.value = ''
          engine.importSave(text)
        }}
      />
    </section>
  )
}
