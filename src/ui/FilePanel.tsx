import { Download, FolderOpen, Menu, Redo2, Sparkles, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { TOUCH } from './useMediaQuery'

const style =
  'flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap enabled:hover:bg-parchment disabled:opacity-35 compact:h-10'

async function saveFile(text: string): Promise<void> {
  const name = `grand-estate-${new Date().toISOString().slice(0, 10)}.json`
  const file = new File([text], name, { type: 'application/json' })
  // Phones save through the share sheet, because home screen apps cannot download.
  if (window.matchMedia(TOUCH).matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Give the browser time to start reading before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function FilePanel({ engine, view }: { engine: GameEngine; view: GameView }) {
  const file = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  // Small screens fold these behind the menu button.
  const folded = `${style} ${open ? 'compact:justify-start' : 'compact:hidden'}`
  return (
    <section aria-label="Course file" className="panel grid shrink-0 grid-cols-2 gap-0.5 p-1.5 compact:grid-cols-3 compact:p-0.5">
      <button type="button" className={style} disabled={!view.canUndo} title="Undo (Ctrl+Z)" onClick={() => engine.undo()}>
        <Undo2 size={17} /> <span className="compact:sr-only">Undo</span>
      </button>
      <button type="button" className={style} disabled={!view.canRedo} title="Redo (Ctrl+Shift+Z)" onClick={() => engine.redo()}>
        <Redo2 size={17} /> <span className="compact:sr-only">Redo</span>
      </button>
      <button type="button" className={`${style} hidden compact:flex`} aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Menu size={18} />
      </button>
      <button
        type="button"
        className={`${folded} compact:col-span-3`}
        title="Keep a copy of this course as a file"
        onClick={() => {
          setOpen(false)
          void saveFile(engine.exportSave())
        }}
      >
        <Download size={17} /> Save
      </button>
      <button
        type="button"
        className={`${folded} compact:col-span-3`}
        title="Open a saved course file"
        onClick={() => {
          setOpen(false)
          file.current?.click()
        }}
      >
        <FolderOpen size={17} /> Load
      </button>
      <button
        type="button"
        className={`${folded} col-span-2 compact:col-span-3`}
        title="Start again on a new island"
        onClick={() => {
          setOpen(false)
          engine.newIsland()
        }}
      >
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
