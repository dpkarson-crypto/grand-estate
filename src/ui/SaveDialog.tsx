import { Download, FolderOpen, Save, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import type { GameEngine } from '../game/GameEngine'
import { Dialog } from './Dialog'
import { money } from './format'
import { saveFile } from './saveFile'

const button = 'flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 font-medium whitespace-nowrap compact:h-11'

/** Three slots in this browser, and files for moving an estate to another device. */
export function SaveDialog({ engine, onClose }: { engine: GameEngine; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [slots, setSlots] = useState(() => engine.saveSlots())
  /** A full slot asks once more before it is written over. */
  const [sure, setSure] = useState<number | null>(null)
  return (
    <Dialog title="Save / Load Estate" icon={<Save size={20} />} onClose={onClose}>
      <div className="min-h-0 overflow-y-auto">
        <ul className="flex flex-col gap-2">
          {slots.map(({ slot, saved }) => (
            <li key={slot} className="flex items-center justify-between gap-3 rounded-xl bg-parchment p-3 compact:p-2">
              <div className="min-w-0">
                <p className="font-semibold">Slot {slot}</p>
                <p className="truncate text-sm">{saved ? `Day ${saved.day}, ${money(saved.cash)}, ${saved.stars.toFixed(1)} stars${saved.when ? `, ${new Date(saved.when).toLocaleDateString()}` : ''}` : 'Empty'}</p>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  aria-label={`Save to slot ${slot}`}
                  className={`${button} ${sure === slot ? 'bg-flag text-cream' : 'bg-club text-cream hover:bg-pine'}`}
                  onClick={() => {
                    if (saved && sure !== slot) return setSure(slot)
                    engine.saveTo(slot)
                    setSure(null)
                    setSlots(engine.saveSlots())
                  }}
                >
                  {sure === slot ? 'Replace?' : 'Save'}
                </button>
                <button type="button" aria-label={`Load slot ${slot}`} disabled={!saved} className={`${button} bg-gold disabled:opacity-35`} onClick={() => { engine.loadFrom(slot); onClose() }}>Load</button>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 mb-1.5 text-sm">Your estate also saves itself as you play. Export a file to move it to another device.</p>
        <div className="grid grid-cols-3 gap-1.5 compact:grid-cols-2">
          <button type="button" className={`${button} bg-parchment`} onClick={() => void saveFile(engine.exportSave())}><Download size={17} /> Export file</button>
          <button type="button" className={`${button} bg-parchment`} onClick={() => file.current?.click()}><FolderOpen size={17} /> Import file</button>
          <button type="button" className={`${button} bg-parchment compact:col-span-2`} title="Undo brings this one back" onClick={() => { engine.newIsland(); onClose() }}><Sparkles size={17} /> New island</button>
        </div>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label="Estate file to load"
          hidden
          onChange={async (e) => {
            const input = e.currentTarget
            const chosen = input.files?.[0]
            if (!chosen) return
            const text = await chosen.text().catch(() => '')
            // Clear the choice so the same file can be loaded twice in a row.
            input.value = ''
            engine.importSave(text)
            onClose()
          }}
        />
      </div>
    </Dialog>
  )
}
