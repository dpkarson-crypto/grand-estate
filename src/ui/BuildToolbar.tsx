import { ArrowDownToLine, ArrowUpToLine, Building2, ChevronDown, ChevronUp, Flag, Hammer, Mountain, Paintbrush, RectangleHorizontal, Shovel, TreePalm, TreePine, UnfoldVertical, Waves } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { OBJECT_DEFS, SURFACES, Surface } from '../game/types'
import type { BrushSize, ObjectType, SculptOp, Tool } from '../game/types'
import { TOUCH, useMediaQuery } from './useMediaQuery'

type Category = 'sculpt' | 'paint' | 'build'

const CATEGORIES: { id: Category; name: string; icon: LucideIcon }[] = [
  { id: 'sculpt', name: 'Sculpt', icon: Mountain },
  { id: 'paint', name: 'Paint', icon: Paintbrush },
  { id: 'build', name: 'Build', icon: Hammer },
]

const SCULPT: { op: SculptOp; name: string; icon: LucideIcon }[] = [
  { op: 'raise', name: 'Raise Land', icon: ArrowUpToLine },
  { op: 'lower', name: 'Lower Land', icon: ArrowDownToLine },
  { op: 'flatten', name: 'Flatten', icon: UnfoldVertical },
  { op: 'smooth', name: 'Smooth', icon: Waves },
]

const PAINT: Surface[] = [Surface.Fairway, Surface.Green, Surface.Rough, Surface.Bunker, Surface.Grass, Surface.Beach, Surface.Path, Surface.Pier]

const OBJECTS: { type: ObjectType; icon: LucideIcon }[] = [
  { type: 'tee', icon: RectangleHorizontal },
  { type: 'pin', icon: Flag },
  { type: 'pine', icon: TreePine },
  { type: 'palm', icon: TreePalm },
  { type: 'clubhouse', icon: Building2 },
]

const BRUSHES: BrushSize[] = [1, 3, 5]

const HINTS: Record<Category, string> = {
  sculpt: 'Hold to keep sculpting. Land below sea level fills with water.',
  paint: 'Drag to paint. Marina piers can go on open water.',
  build: 'A yellow outline fits and a red one does not. Drag to plant trees.',
}

function sameTool(a: Tool | null, b: Tool): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b)
}

export function BuildToolbar({ engine, view }: { engine: GameEngine; view: GameView }) {
  const [category, setCategory] = useState<Category>('sculpt')
  const [open, setOpen] = useState(true)
  const touch = useMediaQuery(TOUCH)

  const items: { tool: Tool; name: string; face: React.ReactNode }[] =
    category === 'sculpt'
      ? SCULPT.map(({ op, name, icon: Icon }) => ({ tool: { kind: 'sculpt', op }, name, face: <Icon size={24} /> }))
      : category === 'paint'
        ? PAINT.map((surface) => ({
            tool: { kind: 'paint', surface },
            name: SURFACES[surface].name,
            face: <span className="size-6 rounded-md border-2 border-pine/70" style={{ background: SURFACES[surface].color }} />,
          }))
        : [
            ...OBJECTS.map(({ type, icon: Icon }) => ({ tool: { kind: 'place', object: type } as Tool, name: OBJECT_DEFS[type].name, face: <Icon size={24} /> })),
            { tool: { kind: 'bulldoze' }, name: 'Bulldoze', face: <Shovel size={24} /> },
          ]

  const look = touch
    ? 'Pick a tool, or drag to move the map. Pinch to zoom.'
    : 'Pick a tool. Right-drag to pan, scroll to zoom, Q and E to rotate.'
  const hint = view.tool ? HINTS[category] + (touch ? ' Two fingers move the map.' : '') : look
  const Fold = open ? ChevronDown : ChevronUp
  const brushMatters = view.tool?.kind !== 'place'

  return (
    <section aria-label="Build tools" className="panel max-w-full min-w-0 p-2.5 compact:p-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <div className="flex gap-1" role="group" aria-label="Tool category">
          {CATEGORIES.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-expanded={category === id && open}
              onClick={() => {
                // Pressing the open tab folds the tools away and keeps the current one.
                if (id === category) return setOpen(!open)
                setCategory(id)
                setOpen(true)
                engine.setTool(null)
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium compact:h-10 compact:gap-1 compact:px-2 ${category === id ? 'bg-club text-cream' : 'hover:bg-parchment'}`}
            >
              <Icon size={17} className="compact:hidden" />
              {name}
              {category === id && <Fold size={15} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className={`flex items-center gap-1 ${brushMatters ? '' : 'opacity-40'}`} role="group" aria-label="Brush size">
          <span className="mr-1 text-sm compact:hidden">Brush</span>
          {BRUSHES.map((size, i) => (
            <button
              key={size}
              type="button"
              disabled={!brushMatters}
              aria-pressed={view.brush === size}
              title={`Shortcut: ${i + 1}`}
              onClick={() => engine.setBrush(size)}
              className={`rounded-lg px-2.5 py-1 text-sm font-medium compact:h-10 compact:px-2 ${view.brush === size ? 'bg-gold' : 'hover:bg-parchment'}`}
            >
              {size}x{size}
            </button>
          ))}
        </div>
      </div>
      {open && (
      <div className="mt-2 flex gap-1.5 overflow-x-auto p-1 compact:mt-0.5">
        {items.map(({ tool, name, face }) => {
          const active = sameTool(view.tool, tool)
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => engine.setTool(active ? null : tool)}
              className={`flex w-21 shrink-0 flex-col items-center gap-1 rounded-xl border-2 px-1 py-2 text-xs font-medium compact:py-1 ${
                active ? 'border-pine bg-gold' : 'border-transparent bg-parchment/70 hover:border-pine/40'
              }`}
            >
              <span className="grid h-7 place-items-center">{face}</span>
              <span className="whitespace-nowrap">{name}</span>
            </button>
          )
        })}
      </div>
      )}
      {open && <p className="px-1 pt-1.5 text-sm text-pine/80 compact:pt-0.5 compact:text-xs [@media(max-height:500px)]:hidden">{hint}</p>}
    </section>
  )
}
