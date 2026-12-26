import { Copy, Dices, Download, FolderOpen, Map as MapIcon, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { TERRAINS, TERRAIN_KINDS } from '../game/Landforms'
import type { TerrainKind } from '../game/Landforms'
import { sketchLand } from '../game/mapSketch'
import { MAX_FILES, MAX_NAME } from '../game/ResortFiles'
import type { FileInfo } from '../game/ResortFiles'
import { Dialog } from './Dialog'
import { LandMap } from './LandMap'
import { money } from './format'
import { saveFile } from './saveFile'

const button = 'flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 font-medium whitespace-nowrap disabled:opacity-35 compact:h-11'
const small = 'grid size-9 shrink-0 place-items-center rounded-lg hover:bg-cream compact:size-11'
const MAP_DOTS = 160

const NAMES: Record<TerrainKind, string> = { islands: 'Coral Keys Club', beach: 'Long Strand Resort', desert: 'Red Mesa Resort', mountain: 'Snowpeak Lodge', lakes: 'Silver Lakes Club' }
const newSeed = () => 1 + Math.floor(Math.random() * 1e6)

/** The resort files in this browser: open, rename, copy, restart, export and delete, or start a new one. */
export function ResortsDialog({ engine, view, onClose }: { engine: GameEngine; view: GameView; onClose: () => void }) {
  const [making, setMaking] = useState(false)
  if (making || view.welcome) return <NewResort engine={engine} first={view.welcome} onBack={() => setMaking(false)} onClose={onClose} />
  return <ResortList engine={engine} view={view} onNew={() => setMaking(true)} onClose={onClose} />
}

function ResortList({ engine, view, onNew, onClose }: { engine: GameEngine; view: GameView; onNew: () => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState(() => engine.listResorts())
  /** The one question being asked, about one resort. */
  const [ask, setAsk] = useState<{ id: string; what: 'delete' | 'restart' | 'rename' } | null>(null)
  const full = files.length >= MAX_FILES
  const done = () => {
    setAsk(null)
    setFiles(engine.listResorts())
  }
  return (
    <Dialog title="My Resorts" icon={<MapIcon size={20} />} wide onClose={onClose}>
      <div className="min-h-0 overflow-y-auto">
        <ul className="flex flex-col gap-2">
          {files.map((f) => (
            <li key={f.id} className={`rounded-xl bg-parchment p-2.5 ${f.id === view.resortId ? 'outline-2 outline-club' : ''}`}>
              <div className="flex items-center gap-3 compact:flex-wrap compact:gap-2">
                {f.map ? <LandMap map={f.map} kind={f.land.kind} className="size-16 shrink-0" /> : <span className="grid size-16 shrink-0 place-items-center rounded-lg bg-club text-cream"><MapIcon size={22} /></span>}
                <div className="min-w-0 flex-1">
                  {ask?.id === f.id && ask.what === 'rename' ? <Rename file={f} onDone={(name) => { if (name) engine.renameResort(f.id, name); done() }} /> : (
                    <p className="flex items-center gap-1 font-semibold">
                      <span className="truncate">{f.name}</span>
                      <button type="button" aria-label={`Rename ${f.name}`} title="Rename" className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-cream" onClick={() => setAsk({ id: f.id, what: 'rename' })}><Pencil size={15} /></button>
                    </p>
                  )}
                  <p className="text-sm">{TERRAINS[f.land.kind].name}{f.id === view.resortId ? ', open now' : f.played ? `, played ${new Date(f.played).toLocaleDateString()}` : ''}</p>
                  {f.day > 0 && <p className="text-sm">Day {f.day}, {money(f.cash)}{f.stars > 0 && `, ${f.stars.toFixed(1)} stars`}, {f.holes} {f.holes === 1 ? 'hole' : 'holes'}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-0.5 compact:w-full compact:justify-between">
                  <button type="button" aria-label={`Copy ${f.name}`} title="Make a copy" disabled={full} className={`${small} disabled:opacity-35`} onClick={() => { engine.duplicateResort(f.id); done() }}><Copy size={17} /></button>
                  <button type="button" aria-label={`Export ${f.name}`} title="Export to a file" className={small} onClick={() => void saveFile(engine.exportResort(f.id), f.name)}><Download size={17} /></button>
                  <button type="button" aria-label={`Restart ${f.name}`} title="Restart on fresh land" className={small} onClick={() => setAsk({ id: f.id, what: 'restart' })}><RotateCcw size={17} /></button>
                  <button type="button" aria-label={`Delete ${f.name}`} title="Delete" className={`${small} text-flag`} onClick={() => setAsk({ id: f.id, what: 'delete' })}><Trash2 size={17} /></button>
                  {f.id === view.resortId
                    ? <button type="button" className={`${button} ml-1 w-20 bg-club text-cream hover:bg-pine`} onClick={onClose}>Play</button>
                    : <button type="button" aria-label={`Open ${f.name}`} className={`${button} ml-1 w-20 bg-gold`} onClick={() => engine.openResort(f.id) && onClose()}>Open</button>}
                </div>
              </div>
              {ask?.id === f.id && ask.what !== 'rename' && (
                <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-cream p-2 pl-3">
                  <p className="text-sm font-medium">{ask.what === 'delete' ? `Delete ${f.name} for good? This cannot be undone` : `Restart ${f.name}? Buildings, money and progress go back to day 1`}</p>
                  <div className="flex gap-1.5">
                    <button type="button" className={`${button} bg-parchment`} onClick={() => setAsk(null)}>Keep it</button>
                    <button
                      type="button"
                      className={`${button} bg-flag text-cream`}
                      onClick={() => {
                        if (ask.what === 'restart') {
                          engine.restartResort(f.id)
                          return onClose()
                        }
                        engine.deleteResort(f.id)
                        done()
                      }}
                    >
                      {ask.what === 'delete' ? 'Delete' : 'Restart'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        {view.notice && <p role="status" className="mt-2 rounded-lg bg-gold px-3 py-2 text-sm font-medium">{view.notice.text}</p>}
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          <button type="button" disabled={full} className={`${button} bg-club text-cream enabled:hover:bg-pine`} onClick={onNew}><Plus size={18} /> New resort</button>
          <button type="button" disabled={full} className={`${button} bg-parchment`} onClick={() => input.current?.click()}><FolderOpen size={17} /> Import file</button>
        </div>
        <p className="mt-2 text-sm">{files.length} of {MAX_FILES} files used. Resorts save themselves in this browser as you play. Export a file to keep a backup or to move to another device.</p>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Resort file to import"
          hidden
          onChange={async (e) => {
            const target = e.currentTarget
            const chosen = target.files?.[0]
            if (!chosen) return
            const text = await chosen.text().catch(() => '')
            // Clear the choice so the same file can be picked twice in a row.
            target.value = ''
            if (engine.importResort(text)) onClose()
          }}
        />
      </div>
    </Dialog>
  )
}

function Rename({ file, onDone }: { file: FileInfo; onDone: (name: string) => void }) {
  const [name, setName] = useState(file.name)
  return (
    <form className="mb-1 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); onDone(name) }}>
      <input autoFocus aria-label="Resort name" maxLength={MAX_NAME} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 rounded-lg bg-cream px-2.5 font-semibold compact:text-base" />
      <button type="submit" className="h-9 rounded-lg bg-club px-3 text-sm font-medium text-cream">Save</button>
    </form>
  )
}

function NewResort({ engine, first, onBack, onClose }: { engine: GameEngine; first: boolean; onBack: () => void; onClose: () => void }) {
  const [kind, setKind] = useState<TerrainKind>('islands')
  const [seeds, setSeeds] = useState(() => Object.fromEntries(TERRAIN_KINDS.map((k) => [k, newSeed()])) as Record<TerrainKind, number>)
  /** Null until the player types, so the suggestion can follow the land. */
  const [name, setName] = useState<string | null>(null)
  const maps = useMemo(() => Object.fromEntries(TERRAIN_KINDS.map((k) => [k, sketchLand({ kind: k, seed: seeds[k] }, MAP_DOTS)])) as Record<TerrainKind, string>, [seeds])
  const leave = () => {
    if (first) engine.skipWelcome()
    onClose()
  }
  return (
    <Dialog title={first ? 'Choose your land' : 'New resort'} icon={<MapIcon size={20} />} wide onClose={leave}>
      <form
        className="flex min-h-0 flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (engine.createResort(name?.trim() || NAMES[kind], { kind, seed: seeds[kind] })) onClose()
        }}
      >
        <div role="radiogroup" aria-label="Kind of land" className="grid min-h-0 grid-cols-3 gap-2 overflow-y-auto p-0.5 compact:grid-cols-1">
          {TERRAIN_KINDS.map((k) => (
            <label key={k} className={`flex cursor-pointer flex-col gap-1.5 rounded-xl p-2 text-left has-focus-visible:outline-3 has-focus-visible:outline-gold compact:flex-row compact:gap-3 ${k === kind ? 'bg-club text-cream' : 'bg-parchment'}`}>
              <input type="radio" name="land" value={k} checked={k === kind} onChange={() => setKind(k)} className="sr-only" />
              <LandMap map={maps[k]} kind={k} className="mx-auto size-40 compact:mx-0 compact:size-28 compact:shrink-0 short:size-24" />
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">{TERRAINS[k].name}</span>
                <span className="text-sm leading-snug">{TERRAINS[k].about}</span>
                <span className="text-sm leading-snug font-medium">{TERRAINS[k].edge}</span>
                <span className="text-sm leading-snug">{k === 'islands' ? 'Guests come by air and by ferry' : 'Guests come by road, by air and by ferry'}</span>
              </span>
            </label>
          ))}
          <button type="button" className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-pine/40 p-3 text-sm font-medium hover:bg-parchment compact:flex-row" onClick={() => setSeeds(Object.fromEntries(TERRAIN_KINDS.map((k) => [k, newSeed()])) as Record<TerrainKind, number>)}>
            <Dices size={24} /> Show different maps
          </button>
        </div>
        <div className="flex items-end gap-2 compact:flex-wrap">
          <label className="min-w-0 flex-1 text-sm font-medium compact:basis-full">
            Name
            <input maxLength={MAX_NAME} value={name ?? NAMES[kind]} onChange={(e) => setName(e.target.value)} className="mt-0.5 block h-10 w-full rounded-lg bg-parchment px-3 text-base font-semibold" />
          </label>
          {!first && <button type="button" className={`${button} bg-parchment compact:flex-1`} onClick={onBack}>Back</button>}
          <button type="submit" className={`${button} bg-gold px-6 compact:flex-1`}>Start building</button>
        </div>
      </form>
    </Dialog>
  )
}
