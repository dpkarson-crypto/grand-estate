import {
  Route,
  Armchair, Flower as FlowerIcon, Gem, LampFloor, Leaf, PersonStanding, Waypoints, Anchor, Carrot, Check, Grape, Lock, Shirt, Wine, ArrowDownToLine, ArrowUpToLine, Bath, BedDouble, Bird, Building2, CircleDot, Crosshair, DoorOpen, ChevronDown, ChevronUp, Droplets, Fence, Flag, Flower2, Fuel, Hammer, Hotel, House, Layers, LifeBuoy,
  Martini, Mountain, Paintbrush, RectangleHorizontal, RotateCw, Sailboat, Ship, ShoppingBag, Shovel, Sparkles, Spline, Sprout, SquareDashed, Tent,
  TreeDeciduous, TreePalm, TreePine, Trees, TriangleRight, Trophy, Umbrella, UnfoldVertical, Utensils, Volleyball, Warehouse, Waves, WavesLadder, Wheat,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import type { GameEngine, GameView } from '../game/GameEngine'
import { MIXES, canScatter } from '../game/Scatter'
import type { Density, Mix } from '../game/Scatter'
import { starsFor } from '../game/Operations'
import { CATALOG_TYPES, DEPT_NAMES, PARTS, catalogEntry } from '../game/catalog'
import type { Dept, Part } from '../game/catalog'
import { placeOf, topLevel } from '../game/levels'
import { COMPLETE, effectText } from '../game/Services'
import { OBJECT_DEFS, SURFACES, Surface } from '../game/types'
import type { BrushSize, GroundRule, ObjectType, SculptOp, Tool } from '../game/types'
import { Strip } from './Strip'
import { ICONS } from './buildingIcons'
import { money } from './format'
import { TOUCH, useMediaQuery } from './useMediaQuery'

type Category = 'sculpt' | 'paint' | 'nature' | 'streets' | Dept
type Side = 'all' | 'grounds' | Part

const SIDES: { id: Side; name: string }[] = [
  { id: 'all', name: 'All' }, { id: 'stay', name: 'Housing' }, { id: 'play', name: 'Activities' }, { id: 'dine', name: 'Food' }, { id: 'shop', name: 'Shops' }, { id: 'service', name: 'Services' }, { id: 'grounds', name: 'Grounds' },
]

const CATEGORIES: { id: Category; name: string; short: string; icon: LucideIcon }[] = [
  { id: 'sculpt', name: 'Land', short: 'Land', icon: Mountain },
  { id: 'paint', name: 'Paint', short: 'Paint', icon: Paintbrush },
  { id: 'nature', name: 'Nature & Decor', short: 'Nature', icon: Sprout },
  { id: 'streets', name: 'Streets & Parking', short: 'Streets', icon: Route },
  { id: 'golf', name: 'Golf Course', short: 'Golf', icon: Flag },
  { id: 'resort', name: 'Resort & Villas', short: 'Resort', icon: Hammer },
  { id: 'marina', name: 'Marina & Docks', short: 'Marina', icon: Anchor },
  { id: 'racket', name: 'Racket Club', short: 'Racket', icon: Volleyball },
  { id: 'beach', name: 'Beach & Water', short: 'Beach', icon: Umbrella },
  { id: 'hunting', name: 'Hunting & Woods', short: 'Hunting', icon: Trees },
  { id: 'farm', name: 'Farm & Stores', short: 'Farm', icon: Carrot },
]

interface Item {
  tool: Tool
  name: string
  face: React.ReactNode
  cost?: number
}

const sculpt = (op: SculptOp, name: string, Icon: LucideIcon): Item => ({ tool: { kind: 'sculpt', op }, name, face: <Icon size={24} /> })
const paint = (surface: Surface): Item => ({
  tool: { kind: 'paint', surface },
  name: SURFACES[surface].name,
  cost: SURFACES[surface].cost,
  face: <span className="size-6 rounded-md border-2 border-pine/70" style={{ background: SURFACES[surface].color }} />,
})
const place = (object: ObjectType, Icon: ComponentType<{ size?: number }>): Item => ({ tool: { kind: 'place', object }, name: OBJECT_DEFS[object].name, cost: OBJECT_DEFS[object].cost, face: <Icon size={24} /> })
/** Drawn to match the other icons, which have no cactus. */
function CactusIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 21V5a2 2 0 0 1 4 0v16M10 14H7a2 2 0 0 1-2-2V9M14 16h3a2 2 0 0 0 2-2v-3M7 21h10" />
    </svg>
  )
}
const BULLDOZE: Item = { tool: { kind: 'bulldoze' }, name: 'Bulldoze', face: <Shovel size={24} /> }

const CONNECT: Item = { tool: { kind: 'connect' }, name: 'Auto-Connect', face: <Waypoints size={24} /> }
const mix = (id: Mix, Icon: LucideIcon): Item => ({ tool: { kind: 'scatter', mix: id }, name: MIXES[id].name, face: <Icon size={24} /> })

const CORE_ITEMS: Record<Category, Item[]> = {
  sculpt: [sculpt('raise', 'Raise Land', ArrowUpToLine), sculpt('lower', 'Lower Land', ArrowDownToLine), sculpt('flatten', 'Flatten', UnfoldVertical), sculpt('smooth', 'Smooth', Waves), BULLDOZE],
  paint: [CONNECT, ...[Surface.Path, Surface.CartPath, Surface.Road, Surface.Sidewalk, Surface.BikeLane, Surface.Fairway, Surface.Green, Surface.Rough, Surface.Bunker, Surface.Grass, Surface.Dirt, Surface.Beach].map(paint)],
  nature: [
    mix('woods', Trees), mix('shrubs', Leaf), mix('meadow', Flower2), mix('rocks', Mountain), mix('garden', Sparkles), place('pine', TreePine), place('oak', TreeDeciduous), place('palm', TreePalm), place('cactus', CactusIcon),
    place('shrub', Leaf), place('grasses', Wheat), place('boulder', Gem), place('wildflowers', Flower2), place('flowers', Flower2), place('topiary', TreeDeciduous), place('urn', FlowerIcon), place('bench', Armchair), place('lantern', LampFloor), place('statue', PersonStanding), place('fountain', Droplets), BULLDOZE,
  ],
  streets: [
    CONNECT, ...[Surface.Road, Surface.Sidewalk, Surface.BikeLane, Surface.Path, Surface.CartPath].map(paint), place('gate', DoorOpen),
    ...(['parkbays', 'parklot', 'parkgarage', 'valetstand', 'bikehire', 'airport', 'ferryport'] as const).map((t) => place(t, ICONS[t])), place('bench', Armchair), place('lantern', LampFloor), BULLDOZE,
  ],
  golf: [place('tee', RectangleHorizontal), place('pin', Flag), BULLDOZE],
  resort: [
    CONNECT, paint(Surface.Path), paint(Surface.CartPath), paint(Surface.Road), place('gate', DoorOpen), place('clubhouse', Building2), place('restaurant', Utensils), place('hotel', Hotel), place('villa', House),
    place('proshop', ShoppingBag), place('shed', Warehouse), place('cottage', BedDouble), place('beachbar', Martini), place('pool', WavesLadder), place('spa', Bath), BULLDOZE,
  ],
  marina: [
    { ...paint(Surface.Pier), name: 'Boardwalk Pier', face: <Fence size={24} /> },
    { tool: { kind: 'tdock' }, name: 'T-Dock', cost: SURFACES[Surface.Pier].cost * 8, face: <span className="text-2xl leading-none font-semibold">T</span> },
    { ...sculpt('dredge', 'Dredge', ArrowDownToLine) },
    place('slipsmall', LifeBuoy), place('slipmedium', Sailboat), place('slipsuper', Ship), place('yachtclub', Sparkles), place('fueldock', Fuel), place('buoy', Flag), BULLDOZE,
  ],
  racket: [
    place('tennisgrass', Sprout), place('tennisclay', CircleDot), place('tennis', Volleyball), place('padel', SquareDashed), place('racketclub', Trophy), { ...sculpt('flatten', 'Flatten Land', UnfoldVertical) }, BULLDOZE,
  ],
  beach: [
    place('cabana', Umbrella), place('volleyball', Volleyball), place('watershack', Waves), place('slalom', Spline), place('ramp', TriangleRight), { ...paint(Surface.Beach) }, BULLDOZE,
  ],
  hunting: [
    place('lodge', Tent), place('treestand', Trees), place('duckblind', Bird), place('clays', Crosshair), place('feeder', Wheat), BULLDOZE,
  ],
  farm: [place('garden', Carrot), place('vineyard', Grape), place('winery', Wine), place('laundry', Shirt), place('storehouse', Warehouse), BULLDOZE],
}

/** The first buildings, then the rest of the catalogue from cheap to dear, with Bulldoze last. */
const ITEMS = Object.fromEntries(
  Object.entries(CORE_ITEMS).map(([id, items]) => {
    const more = CATALOG_TYPES.filter((t) => catalogEntry(t)!.dept === id).sort((a, b) => OBJECT_DEFS[a].cost - OBJECT_DEFS[b].cost).map((t) => place(t, ICONS[t]))
    return [id, more.length ? [...items.filter((i) => i !== BULLDOZE), ...more, BULLDOZE] : items]
  }),
) as Record<Category, Item[]>

function sideOf({ tool }: Item): Side {
  return (tool.kind === 'place' && placeOf(tool.object)?.part) || 'grounds'
}

const GROUND: Record<GroundRule, string> = {
  waterfront: 'Within 7 tiles of the water.',
  shore: 'On low ground within 2 tiles of the water.',
  sand: 'Low Beach Sand only.',
  flat: 'Level ground only.',
  woods: 'Needs 4 trees within 4 tiles.',
}

/** What a building is for, where it goes and what it does. */
function noteOn(type: ObjectType): string | undefined {
  const entry = catalogEntry(type)
  const top = topLevel(type)
  const levels = top > 1 ? ` Can be built up to level ${top}.` : ''
  if (!entry) return NOTES[type] && NOTES[type] + levels
  const where = entry.def.marina ? ' Goes on the water, touching a pier.' : entry.def.ground ? ` ${GROUND[entry.def.ground]}` : ''
  return `${entry.note}${entry.effects.length ? ` ${entry.effects.map((e) => effectText(e)).join(', ')}.` : ''}${where}${levels}`
}

const LEGEND = [
  { color: '#70e4de', name: 'Shoal: dinghies' },
  { color: '#3183dd', name: 'Channel: sailboats, cruisers' },
  { color: '#1a357c', name: 'Deep: superyachts' },
]

const BRUSHES: BrushSize[] = [1, 3, 5, 9]
const DENSITIES: { id: Density; name: string }[] = [{ id: 'sparse', name: 'Sparse' }, { id: 'normal', name: 'Normal' }, { id: 'dense', name: 'Dense' }]

const HINTS: Record<Category, string> = {
  sculpt: 'Hold to keep shaping. Land below sea level floods.',
  paint: 'Drag to paint. Guests walk faster and happier on Path.',
  nature: 'Pick a mix to scatter it, or a single plant. Drag to cover an area.',
  streets: 'Auto-Connect can lay a whole street at once, or add sidewalks and bike lanes to roads you have.',
  golf: 'A yellow outline fits and a red one does not. Trees and flowers are in the Nature tab.',
  resort: 'Start with a Clubhouse. Click a building later to see how it earns and set its price.',
  marina: 'Start a pier from the shore, then attach slips to it.',
  racket: 'Courts need level ground. Use Flatten Land first.',
  beach: 'Most of this goes on or near the sand. Paint Beach Sand on low ground if there is none.',
  farm: 'Make your own supplies, or buy them in. See Supplies in Staff & Finances.',
  hunting: 'Animals live where trees are thick, water is close and feeders are full. Plant woods from the Nature tab.',
}

const NOTES: Partial<Record<ObjectType, string>> = {
  slipsmall: 'Touch a pier, over any water. Rents to dinghies.',
  slipmedium: 'Touch a pier, over blue or navy water. Dredge if it is too shallow.',
  slipsuper: 'Touch a pier, over navy water only. Needs a Yacht Club.',
  yachtclub: 'Goes on the shore. Unlocks superyachts and earns daily memberships from every slip.',
  fueldock: 'Touch a pier. Sells fuel to visiting boats.',
  buoy: 'Set out 3 or more on open water, in race order. Then press Sail.',
  hotel: 'Weekend guests stay the night here, rest and spend more.',
  gate: 'Guests on foot arrive here instead of at the Clubhouse door.',
  villa: 'Within 7 tiles of the water. Yacht owners pay the most to stay here.',
  shed: 'Hire staff in Staff & Finances once this is up. They start work from here.',
  proshop: 'Gear, souvenirs and treatments. Every sale adds a little prestige.',
  restaurant: 'Food at a high margin. Guests sit out at the tables.',
  tennisgrass: 'Level ground only. Fast and low, high prestige, needs the most care.',
  tennisclay: 'Level ground only. High, slow bounce. Groundskeepers sweep it.',
  tennis: 'Level ground only. An even bounce that suits everyone.',
  padel: 'Level ground only. The glass walls are in play after a bounce.',
  racketclub: 'Raises court fees by half and lets you hire a Tennis and Padel Pro.',
  cabana: 'Low Beach Sand only. Paint Beach in the Paint tab if there is none.',
  volleyball: 'Low Beach Sand only. Four guests make a game.',
  watershack: 'On low ground within 2 tiles of the water. Rents jet skis and paddleboards.',
  slalom: 'Open water. Set out 2 or more, in the order to ride them.',
  ramp: 'Open water. Hit the low end at speed for air and a time bonus.',
  lodge: 'Brings Outdoorsmen, who stay here and pay for guided hunts.',
  treestand: 'Needs 4 trees within 4 tiles. For deer and turkey.',
  duckblind: 'Low ground within 2 tiles of the water. For ducks and pheasants.',
  clays: 'Guests pay to shoot clays here, and so can you.',
  garden: 'Grows fine food for every kitchen. An Estate Hand tends it. Little grows in winter.',
  vineyard: 'Grows grapes for the Winery. Best in autumn. An Estate Hand tends it.',
  winery: 'Turns grapes into fine wine and pours it for visitors. Grapes can be bought in too.',
  laundry: 'Washes linen here, so far less is bought in.',
  storehouse: 'More room for every good, and cold rooms that keep food fresh.',
  feeder: 'Draws game. A Hunting Guide keeps it full.',
}

const SURFACE_NOTES: Partial<Record<Surface, string>> = {
  [Surface.Sidewalk]: 'Lay it along both sides of a road. Crossings appear by themselves, and cars stop for people on them.',
  [Surface.BikeLane]: 'Guests ride here at twice walking speed. Make it at least 6 tiles long, beside a road or on its own.',
  [Surface.Road]: 'Make roads two tiles wide. Guests drive in from an Entrance Gate on the road, or from the edge of the map, and a shuttle runs once 3 places share a road, for $120 a day.',
}

function DensityButton({ name, on, onClick }: { name: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-lg px-2.5 py-1 text-sm font-medium compact:h-9 compact:px-2 ${on ? 'bg-gold' : 'bg-parchment hover:brightness-95'}`}>
      {name}
    </button>
  )
}

function sameTool(a: Tool | null, b: Tool): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b)
}

export function BuildToolbar({ engine, view }: { engine: GameEngine; view: GameView }) {
  const [category, setCategory] = useState<Category>('sculpt')
  const [side, setSide] = useState<Side>('all')
  const [open, setOpen] = useState(true)
  const [asked, setAsked] = useState(view.toolTab)
  // Another panel has pointed at something to build.
  if (view.toolTab && view.toolTab !== asked) {
    setAsked(view.toolTab)
    setCategory(view.toolTab.dept)
    setSide(view.toolTab.part ?? 'all')
    setOpen(true)
  }
  const tools = useRef<HTMLElement>(null)
  useEffect(() => {
    if (view.toolTab) tools.current?.querySelector('[aria-expanded]:is(.bg-club)')?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [view.toolTab])
  const touch = useMediaQuery(TOUCH)

  const look = touch
    ? 'Pick a tool, or drag to move the map. Pinch to zoom.'
    : 'Drag to move the map, scroll to zoom, Q and E to turn. With a tool in hand, right-drag.'
  const mixing = view.tool?.kind === 'scatter'
  const plants = mixing || (view.tool?.kind === 'place' && canScatter(view.tool.object))
  const density = view.density ?? (mixing ? 'normal' : null)
  const note = view.tool?.kind === 'scatter' ? `${MIXES[view.tool.mix].note} Drag to cover an area. Going over it again adds nothing until you pick a higher density.` : view.tool?.kind === 'paint' && SURFACE_NOTES[view.tool.surface] ? SURFACE_NOTES[view.tool.surface] : view.tool?.kind === 'place' ? noteOn(view.tool.object) : undefined
  const dept = category === 'sculpt' || category === 'paint' || category === 'nature' || category === 'streets' ? null : category
  const parts = dept ? view.estate.depts[dept] : []
  const progress = dept && !view.tool
    ? parts.length === PARTS.length
      ? `${DEPT_NAMES[dept]} is complete: ${COMPLETE.draw * 100}% more guests and ${COMPLETE.fee * 100}% higher prices.`
      : `${DEPT_NAMES[dept]} has ${parts.length} of 5 sides open. With housing, activities, food, shops and services it earns a bonus.`
    : null
  const hint = view.tool ? (note ?? HINTS[category]) + (touch ? ' Two fingers move the map.' : '') : (progress ?? look)
  const Fold = open ? ChevronDown : ChevronUp
  /** Tools that cover an area. With nothing picked, only the tabs made of such tools show the sizes. */
  const brushes = view.tool ? view.tool.kind !== 'tdock' && view.tool.kind !== 'connect' && (view.tool.kind !== 'place' || (plants && density !== null)) : dept === null && category !== 'streets'
  const turns = view.tool?.kind === 'tdock' || (view.tool?.kind === 'place' && OBJECT_DEFS[view.tool.object].size[0] > 1)
  const depthTool = (view.tool?.kind === 'place' && OBJECT_DEFS[view.tool.object].marina) || (view.tool?.kind === 'sculpt' && view.tool.op === 'dredge')

  return (
    <section ref={tools} aria-label="Build tools" className="panel max-w-full min-w-0 p-2.5 compact:p-1.5">
      <Strip label="tool categories" className="gap-1">
          {CATEGORIES.map(({ id, name, short, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-label={name}
              aria-expanded={category === id && open}
              onClick={(e) => {
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
                // Pressing the open tab folds the tools away and keeps the current one.
                if (id === category) return setOpen(!open)
                setCategory(id)
                setSide('all')
                setOpen(true)
                engine.setTool(null)
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium whitespace-nowrap shrink-0 snug:px-2 compact:h-10 compact:gap-1 compact:px-2 ${category === id ? 'bg-club text-cream' : 'hover:bg-parchment'}`}
            >
              <Icon size={17} className="compact:hidden" />
              <span className="compact:hidden snug:hidden">{name}</span>
              <span className="hidden compact:inline snug:inline">{short}</span>
              {category === id && <Fold size={15} aria-hidden="true" />}
            </button>
          ))}
      </Strip>
      <div className="mt-1.5 compact:mt-1">
        <Strip label="options" className="gap-1.5 px-1">
          {plants && (
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Density">
              {!mixing && <DensityButton name="One" on={density === null} onClick={() => engine.setDensity(null)} />}
              {DENSITIES.map(({ id, name }) => <DensityButton key={id} name={name} on={density === id} onClick={() => engine.setDensity(id)} />)}
            </div>
          )}
          {brushes && (
            <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Brush size">
              <span className="mr-1 text-sm compact:hidden">Brush</span>
              {BRUSHES.map((size, i) => (
                <button
                  key={size}
                  type="button"
                  aria-pressed={view.brush === size}
                  title={`Shortcut: ${i + 1}`}
                  onClick={() => engine.setBrush(size)}
                  className={`rounded-lg px-2.5 py-1 text-sm font-medium compact:h-9 compact:px-2 ${view.brush === size ? 'bg-gold' : 'hover:bg-parchment'}`}
                >
                  {size}x{size}
                </button>
              ))}
            </div>
          )}
          {turns && (
            <button type="button" title="Shortcut: R" onClick={() => engine.turnBuilding()} className="flex shrink-0 items-center gap-1 rounded-lg bg-parchment px-2.5 py-1 text-sm font-medium hover:brightness-95 compact:h-9">
              <RotateCw size={15} /> Turn
            </button>
          )}
          {open && dept && (
            <div className="flex shrink-0 gap-1" role="group" aria-label={`Kinds of ${DEPT_NAMES[dept]} building`}>
          {SIDES.map(({ id, name }) => {
            const count = id === 'all' ? ITEMS[category].length : ITEMS[category].filter((i) => sideOf(i) === id).length
            const done = parts.includes(id as Part)
            return count > 0 && (
              <button
                key={id}
                type="button"
                aria-pressed={side === id}
                onClick={(e) => {
                  e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
                  setSide(id)
                }}
                className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium compact:h-8 compact:text-xs ${side === id ? 'bg-pine text-cream' : 'bg-parchment hover:brightness-95'}`}
              >
                {name} <span className="tabular-nums opacity-70">{count}</span>
                {done && <Check size={13} aria-label="Open" />}
              </button>
            )
          })}
            </div>
          )}
          <button
            type="button"
            aria-label="Depth Chart"
            aria-pressed={view.chart}
            title="Color the water by depth"
            onClick={() => engine.toggleChart()}
            className={`flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-medium whitespace-nowrap compact:h-9 ${view.chart ? 'bg-gold' : 'bg-parchment hover:brightness-95'}`}
          >
            <Layers size={15} /> Depth Chart
          </button>
        </Strip>
      </div>
      {(view.chart || depthTool) && (
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 px-1 text-sm compact:text-xs" aria-label="Depth colors">
          {LEGEND.map(({ color, name }) => (
            <li key={name} className="flex items-center gap-1.5">
              <span className="size-3.5 rounded border border-pine/60" style={{ background: color }} /> {name}
            </li>
          ))}
        </ul>
      )}
      {open && (
      <Strip key={`${category}/${side}`} label="tools" className="gap-1.5 p-1">
        {ITEMS[category].filter((i) => !dept || side === 'all' || sideOf(i) === side).map(({ tool, name, face, cost }) => {
          const active = sameTool(view.tool, tool)
          const stars = tool.kind === 'place' ? starsFor(tool.object) : 0
          const locked = view.estate.bestStars < stars
          return (
            <button
              key={name}
              type="button"
              aria-pressed={active}
              onClick={() => engine.setTool(active ? null : tool)}
              className={`flex min-w-21 shrink-0 flex-col self-stretch items-center gap-1 rounded-xl border-2 px-1 py-2 text-xs font-medium compact:py-1 ${
                active ? 'border-pine bg-gold' : 'border-transparent bg-parchment/70 hover:border-pine/40'
              }`}
            >
              <span className={`grid h-7 place-items-center ${locked ? 'opacity-40' : ''}`}>{face}</span>
              <span className="whitespace-nowrap">{name}</span>
              {locked ? <span className="flex items-center gap-1 font-semibold"><Lock size={12} aria-label="Locked until" /> {stars} stars</span> : cost !== undefined && <span className={`tabular-nums ${cost > view.estate.cash ? 'font-semibold text-flag' : 'opacity-75'}`}>{money(cost)}</span>}
            </button>
          )
        })}
      </Strip>
      )}
      {open && <p className="px-1 pt-1.5 text-sm text-pine/80 compact:pt-0.5 compact:text-xs [@media(max-height:500px)]:hidden">{hint}</p>}
    </section>
  )
}
