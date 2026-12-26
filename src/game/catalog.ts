import type { Good } from './GameBalanceConfig'
import type { Archetype, BuildingDef, Category, GroundRule, Need, ObjectDef, Role } from './types'

/**
 * The catalogue: everything a department can add beyond its first buildings. Each entry is data only.
 * Its model is in catalogModels.ts under the same key, and what service buildings do is in Services.ts.
 */

export type Dept = 'golf' | 'resort' | 'marina' | 'racket' | 'beach' | 'hunting' | 'farm'
export const DEPTS: Dept[] = ['golf', 'resort', 'marina', 'racket', 'beach', 'hunting', 'farm']
export const DEPT_NAMES: Record<Dept, string> = { golf: 'Golf', resort: 'Resort', marina: 'Marina', racket: 'Racket club', beach: 'Beach and water', hunting: 'Hunting', farm: 'Farm and stores' }

/** The five sides of a department. */
export type Part = 'stay' | 'play' | 'dine' | 'shop' | 'service'
export const PARTS: Part[] = ['stay', 'play', 'dine', 'shop', 'service']
export const PART_NAMES: Record<Part, string> = { stay: 'Housing', play: 'Activities', dine: 'Food and drink', shop: 'Shops', service: 'Services' }

/** What a service building does for the estate. Amounts are shares, or points for habitat, storage and welcome. */
export type Effect =
  | { kind: 'draw' | 'fee' | 'care'; dept: Dept; by: number }
  | { kind: 'habitat' | 'luck' | 'boats' | 'wages' | 'upkeep' | 'works' | 'calm' | 'store' | 'welcome' | 'supply' | 'crowd'; by: number }

const draw = (dept: Dept, by: number): Effect => ({ kind: 'draw', dept, by })
const fee = (dept: Dept, by: number): Effect => ({ kind: 'fee', dept, by })
const care = (dept: Dept, by: number): Effect => ({ kind: 'care', dept, by })
const does = (kind: 'habitat' | 'luck' | 'boats' | 'wages' | 'upkeep' | 'works' | 'calm' | 'store' | 'welcome' | 'supply' | 'crowd', by: number): Effect => ({ kind, by })

/** Where a visitor stands or sits, in the model's own space, with the way they face. */
export interface Spot {
  x: number
  z: number
  face: number
  pose: 'stand' | 'sit' | 'lounge' | 'swing' | 'putt' | 'aim' | 'cheer' | 'racket'
}

const NORTH = -Math.PI / 2
const SOUTH = Math.PI / 2
/** People in a line across the building. */
const row = (pose: Spot['pose'], n: number, from: number, to: number, z: number, face = NORTH): Spot[] => Array.from({ length: n }, (_, i) => ({ x: n < 2 ? from : from + (i / (n - 1)) * (to - from), z, face, pose }))
const cars = (n: number, from: number, z: number, face: number) => Array.from({ length: n }, (_, i) => ({ x: from + i * 0.62, z, face }))
/** Two chairs at each table. */
export const seats = (...tables: [number, number][]): Spot[] => tables.flatMap(([x, z]): Spot[] => [{ x: x - 0.27, z, face: 0, pose: 'sit' }, { x: x + 0.27, z, face: Math.PI, pose: 'sit' }])

export interface Entry {
  dept: Dept
  part: Part
  /** Stars of Club Prestige needed before it can be built. */
  stars: number
  /** Highest level it can be built up to. */
  top: number
  note: string
  def: Omit<ObjectDef, 'name' | 'cost' | 'size'> & { name: string; cost: number; size: [number, number] }
  effects: Effect[]
  uses?: Partial<Record<Good, number>>
  makes?: { good: Good; rate: number; from?: Good; outdoors?: boolean }
  spots?: Spot[]
  /** Half the playing area, along and across, for games between guests. */
  rally?: [number, number]
  /** Guests take to the water from here. */
  ride?: boolean
  /** Guests hunt from here. */
  hunts?: boolean
  /** Opens the player's own game, as if it were this core building. */
  plays?: 'clays' | 'treestand' | 'tennisgrass' | 'tennisclay' | 'padel'
  /** What it adds to a membership. */
  perk: number
  /** Daily running cost, for places guests do not pay to visit. */
  upkeep?: number
  parking?: Parking
}

/** Where cars stand, in the model's own space. */
export interface Parking {
  /** What each car pays. */
  fee: number
  bays: { x: number; z: number; face: number }[]
  /** How far back the lane between the bays is. Without one, cars turn in straight from the road. */
  aisle?: number
  /** Cars go out of sight inside. */
  indoors?: boolean
}

interface More {
  stars?: number
  top?: number
  upkeep?: number
  capacity?: number
  stay?: number
  draw?: number
  standing?: number
  height?: number
  scenery?: number
  ground?: GroundRule
  /** Built over the water against a pier, with this much depth under it. */
  pier?: number
  open?: boolean
  care?: Role | null
  gives?: Partial<Record<Need, number>>
  likes?: BuildingDef['likes']
  effects?: Effect[]
  uses?: Entry['uses']
  makes?: Entry['makes']
  spots?: Spot[]
  rally?: [number, number]
  ride?: boolean
  hunts?: boolean
  plays?: Entry['plays']
  perk?: number
  parking?: Parking
}

const PLAY_LEDGER: Record<Dept, Category> = { golf: 'golf', resort: 'leisure', marina: 'marina', racket: 'racket', beach: 'beach', hunting: 'hunting', farm: 'leisure' }
type Likes = Partial<Record<Archetype, number>> & { base: number }
/** Who each department is for. */
const FANS: Record<Dept, Likes> = {
  golf: { base: 0.3, member: 1.8, athlete: 1.4, vacationer: 0.8 },
  resort: { base: 0.7, vacationer: 1.5, yachter: 1.2 },
  marina: { base: 0.5, yachter: 1.9, vacationer: 1.1 },
  racket: { base: 0.2, member: 1.5, athlete: 1.7, vacationer: 0.9 },
  beach: { base: 0.5, vacationer: 1.7, yachter: 1 },
  hunting: { base: 0.3, outdoorsman: 2.1, member: 0.8 },
  farm: { base: 0.7, vacationer: 1.3, member: 1 },
}
const LODGERS: Record<Dept, Likes> = {
  golf: { base: 0.6, member: 1.7, athlete: 1.6 }, resort: { base: 1.1, yachter: 0.8, outdoorsman: 0.4 }, marina: { base: 0.5, yachter: 2.2, vacationer: 0.9 }, racket: { base: 0.7, athlete: 2, member: 1.4 },
  beach: { base: 0.8, vacationer: 1.7, yachter: 1 }, hunting: { base: 0.35, outdoorsman: 2.4 }, farm: { base: 0.9, vacationer: 1.4 },
}
const GIVES: Record<Part, Partial<Record<Need, number>>> = { stay: { energy: 100 }, play: { fun: 55, energy: -6 }, dine: { hunger: 70, fun: 20 }, shop: { fun: 26, energy: 5 }, service: { fun: 20 } }
const USES: Record<Part, Entry['uses']> = { stay: { linen: 2.5, food: 1 }, play: undefined, dine: { food: 0.9, wine: 0.3 }, shop: { gear: 0.8 }, service: undefined }

const round = (n: number, to: number) => Math.round(n / to) * to

function entry(dept: Dept, part: Part, name: string, size: [number, number], cost: number, price: number, note: string, m: More = {}): Entry {
  const likes = m.likes ?? (part === 'stay' ? LODGERS[dept] : part === 'dine' ? { ...FANS[dept], base: 0.8 } : FANS[dept])
  const upkeep = m.upkeep ?? round(20 + cost * 0.0062, 10)
  const area = size[0] * size[1]
  const building: BuildingDef | undefined = price
    ? {
        category: dept === 'hunting' && part === 'stay' ? 'hunting' : part === 'stay' ? 'rooms' : part === 'dine' ? 'food' : part === 'shop' ? 'shop' : PLAY_LEDGER[dept],
        price, upkeep,
        capacity: m.capacity ?? Math.max(2, Math.round(area * (part === 'stay' ? 0.9 : 1.1))),
        stay: m.stay ?? (part === 'shop' ? 6 : part === 'dine' ? 12 : 14),
        draw: m.draw ?? Math.min(9, round(0.5 + cost / 14_000, 0.5)),
        gives: m.gives ?? GIVES[part], likes,
        ...(m.open || (m.spots && part !== 'dine') || m.rally || m.ride ? { openAir: true } : {}),
        ...(part === 'stay' ? { lodging: true } : {}),
      }
    : undefined
  return {
    dept, part, note,
    stars: m.stars ?? (cost >= 150_000 ? 2.7 : cost >= 60_000 ? 2.1 : 0),
    top: m.top ?? 1,
    effects: m.effects ?? [],
    uses: m.uses ?? (building ? USES[part] : undefined),
    makes: m.makes, spots: m.spots, rally: m.rally, ride: m.ride, hunts: m.hunts, plays: m.plays,
    perk: m.perk ?? (dept === 'golf' || dept === 'racket' || dept === 'resort' ? round(Math.min(1.2, 0.15 + cost / 90_000), 0.05) : 0.1),
    def: {
      name, size, cost,
      levels: m.pier === undefined, protected: true, height: m.height ?? (m.open || m.rally ? 0 : 1.2), scenery: m.scenery ?? 1,
      standing: m.standing ?? Math.max(0.5, round(cost / 7_500, 0.5)),
      care: m.care === null ? undefined : (m.care ?? 'housekeeper'),
      ...(m.ground ? { ground: m.ground } : {}),
      ...(m.parking && !m.parking.indoors ? { walkable: true } : {}),
      ...(m.pier === undefined ? {} : { marina: { kind: 'course' as const, minDepth: m.pier, onPier: true } }),
      building,
    },
    ...(building ? {} : { upkeep }),
    ...(m.parking ? { parking: m.parking } : {}),
  }
}

type Maker = (name: string, size: [number, number], cost: number, price: number, note: string, m?: More) => Entry
const part = (dept: Dept, p: Part): Maker => (name, size, cost, price, note, m) => entry(dept, p, name, size, cost, price, note, m)
const sides = (dept: Dept) => ({ stay: part(dept, 'stay'), play: part(dept, 'play'), dine: part(dept, 'dine'), shop: part(dept, 'shop'), service: part(dept, 'service') })
const golf = sides('golf')
const resort = sides('resort')
const marina = sides('marina')
const racket = sides('racket')
const beach = sides('beach')
const hunting = sides('hunting')
const farm = sides('farm')

export const CATALOG = {
  // ---- Golf ----
  golfmanor: golf.stay('Championship Golf Hotel', [7, 5], 160_000, 260, 'A golf hotel on its own grounds. Build it up to a five-storey palace over the course.', { top: 5, capacity: 16, height: 2.4, effects: [draw('golf', 0.08)] }),
  golfvillas: golf.stay('Fairway Villas', [3, 3], 58_000, 320, 'Private villas for golfers who stay the week.', { top: 3, capacity: 4 }),
  dormyhouse: golf.stay('Dormy House', [4, 3], 46_000, 150, 'Simple rooms for golf parties, close to the first tee.', { top: 3, capacity: 10 }),
  linkscottages: golf.stay('Links Cottages', [4, 2], 40_000, 240, 'A whitewashed terrace with a putter by every door.', { top: 3, capacity: 5 }),
  captainshouse: golf.stay("Captain's House", [3, 3], 66_000, 420, 'A private house with its own green, for the best guests on the course.', { top: 3, capacity: 4, likes: { base: 0.4, member: 1.9, yachter: 1.3, athlete: 1.2 } }),
  drivingrange: golf.play('Driving Range', [5, 4], 24_000, 18, 'Covered bays and a target field. Golfers warm up here.', { spots: row('swing', 6, -2, 2, 1.12), capacity: 6, care: 'groundskeeper', uses: { gear: 0.1 } }),
  puttinggreen: golf.play('Practice Putting Green', [3, 3], 12_000, 10, 'Nine short holes to settle the nerves.', { spots: [...row('putt', 3, -0.8, 0.8, 0.6), ...row('putt', 2, -0.5, 0.6, -0.5, SOUTH)], capacity: 5, care: 'groundskeeper' }),
  shortgame: golf.play('Short Game Area', [4, 3], 18_000, 16, 'Chipping greens and practice bunkers.', { spots: row('swing', 4, -1.4, 1.4, 0.95), capacity: 4, care: 'groundskeeper', uses: { turf: 0.3 } }),
  golfstudio: golf.play('Golf Simulator Studio', [2, 2], 26_000, 40, 'Plays in any weather. A shelter from the rain.', { capacity: 4 }),
  minigolf: golf.play('Miniature Golf', [4, 3], 22_000, 15, 'A windmill, a castle and nine small holes. Families love it.', { spots: [...row('putt', 4, -1.4, 1.4, 0.9), ...row('putt', 3, -1.2, 1.2, -0.3)], capacity: 7, likes: { base: 0.7, vacationer: 1.7 } }),
  golfmuseum: golf.play('Golf Hall of Fame', [3, 3], 64_000, 22, 'Old clubs, famous cards and silver cups.', { top: 3, capacity: 12, standing: 14, gives: { fun: 35 } }),
  toprange: golf.play('Entertainment Golf Range', [5, 5], 96_000, 55, 'Three decks of heated bays, music and glowing targets.', { top: 3, capacity: 18, spots: row('swing', 6, -1.9, 1.9, 1.3), height: 2, uses: { gear: 0.1, wine: 0.2 }, likes: { base: 0.8, vacationer: 1.6, member: 1.4, athlete: 1.2 }, gives: { fun: 70, energy: -6 } }),
  islandgreen: golf.play('Island Green Challenge', [4, 4], 38_000, 45, 'One shot over the water, and a prize for the closest.', { capacity: 5, spots: row('swing', 4, -1.2, 1.2, 1.55), height: 0, care: 'groundskeeper', scenery: 5, uses: { turf: 0.3, gear: 0.2 }, gives: { fun: 65 } }),
  longdrive: golf.play('Long Drive Arena', [3, 6], 28_000, 40, 'A narrow grid, a loud crowd and a tape measure.', { capacity: 4, spots: row('swing', 3, -0.8, 0.8, 2.2), height: 0, care: 'groundskeeper', uses: { gear: 0.2 }, effects: [does('crowd', 0.05)] }),
  discgolf: golf.play('Disc Golf Course', [4, 4], 10_000, 14, 'Chain baskets between the trees.', { capacity: 8, spots: [...row('stand', 3, -1.3, 1.3, 1.4), ...row('stand', 2, -0.8, 0.9, 0)], height: 0, care: 'groundskeeper', scenery: 3, likes: { base: 0.7, vacationer: 1.4, member: 0.7 } }),
  halfway: golf.dine('Halfway House', [2, 2], 13_000, 16, 'Sausage rolls and cold drinks between the ninth and tenth.', { capacity: 6, stay: 6, spots: seats([-0.5, 0.62], [0.5, 0.62]) }),
  nineteenth: golf.dine('The Nineteenth Hole', [3, 2], 27_000, 32, 'A proper pub for the end of a round.', { top: 3, capacity: 12, uses: { food: 0.6, wine: 0.6 } }),
  fairwaygrill: golf.dine('Fairway Terrace Grill', [3, 3], 42_000, 68, 'Lobster and steaks with a view up the eighteenth.', { top: 3, capacity: 14, spots: seats([-0.95, 0.95], [0, 1.05], [0.95, 0.95]) }),
  clubfitter: golf.shop('Club Fitting Studio', [2, 2], 24_000, 140, 'Made-to-measure clubs. A high price for every sale.', { top: 3, capacity: 3 }),
  golfoutlet: golf.shop('Golf Superstore', [3, 2], 32_000, 65, 'Bags, balls, shoes and shirts.', { top: 3, capacity: 8 }),
  golftailor: golf.shop('Golf Tailor', [2, 2], 27_000, 150, 'Tweed, cashmere and club blazers made to measure.', { top: 3, capacity: 3, standing: 5 }),
  golfacademy: golf.service('Golf Academy', [3, 3], 42_000, 90, 'Lessons for guests, and golfers who will pay more to play.', { top: 3, capacity: 4, effects: [fee('golf', 0.08)], spots: row('swing', 4, -1, 1, 0.95) }),
  caddiehouse: golf.service('Caddie House', [2, 2], 14_000, 0, 'A caddie for every bag.', { effects: [fee('golf', 0.07)] }),
  cartbarn: golf.service('Cart Barn', [3, 2], 20_000, 0, 'Golf carts, charged and washed.', { effects: [draw('golf', 0.08)] }),
  starter: golf.service("Starter's Hut", [1, 1], 5_000, 0, 'Sends each group off on time.', { effects: [draw('golf', 0.04)], height: 0.9 }),
  greenkeeper: golf.service("Greenkeeper's Yard", [3, 3], 26_000, 0, 'Mowers, rollers and sand. The course wears more slowly.', { effects: [care('golf', 0.22)] }),
  pumphouse: golf.service('Irrigation Pump House', [2, 2], 16_000, 0, 'Waters the greens at night.', { effects: [care('golf', 0.14)] }),
  grandstand: golf.service('Greenside Grandstand', [4, 2], 30_000, 0, 'Seats for tournament days.', { effects: [does('crowd', 0.2)], height: 1.1 }),
  scoreboard: golf.service('Tournament Scoreboard', [2, 1], 8_000, 0, 'Every spectator knows who leads.', { effects: [does('crowd', 0.08)], height: 1.2 }),

  // ---- Resort ----
  palacehotel: resort.stay('Grand Palace Hotel', [8, 6], 240_000, 290, 'The centre of a great resort. At the top level it is a domed palace with gardens and fountains.', { top: 5, capacity: 30, height: 3, stars: 2.7, effects: [draw('resort', 0.1)] }),
  boutiquehotel: resort.stay('Town House Hotel', [4, 3], 82_000, 230, 'Small, quiet and well run.', { top: 3, capacity: 12, height: 1.8 }),
  familysuites: resort.stay('Family Suites', [5, 3], 74_000, 170, 'Two bedrooms, bunk beds and a play lawn.', { top: 3, capacity: 14, likes: { base: 0.7, vacationer: 1.8 } }),
  skytower: resort.stay('Sky Residences', [4, 4], 210_000, 520, 'A slim tower with penthouses at the top. It rises floor by floor.', { top: 5, capacity: 10, height: 4, stars: 2.7, likes: { base: 0.7, yachter: 1.8 } }),
  chalet: resort.stay('Garden Chalet', [2, 2], 30_000, 210, 'A private chalet with its own hot tub.', { top: 3, capacity: 2 }),
  finedining: resort.dine('Fine Dining Room', [3, 3], 78_000, 140, 'A tasting menu and a long wine list. Uses fine ingredients.', { top: 3, capacity: 10, stay: 16, likes: { base: 0.7, yachter: 2.2, member: 1.3 }, uses: { food: 1.4, wine: 1 }, standing: 16 }),
  steakhouse: resort.dine('Steakhouse', [3, 3], 48_000, 74, 'Dry-aged beef over charcoal.', { top: 3, capacity: 14, uses: { food: 1.3, wine: 0.5 }, spots: seats([-0.95, 0.95], [0, 1.05], [0.95, 0.95]) }),
  trattoria: resort.dine('Trattoria', [3, 3], 36_000, 42, 'Wood-fired pizza under the vines.', { top: 3, capacity: 14, spots: seats([-0.95, 0.85], [0, 0.95], [0.95, 0.85]) }),
  sushibar: resort.dine('Sushi Bar', [2, 2], 34_000, 66, 'Eight stools and one very good knife.', { capacity: 8, uses: { food: 0.8, wine: 0.4 } }),
  patisserie: resort.dine('Patisserie', [2, 2], 16_000, 19, 'Coffee, cakes and somewhere to sit.', { capacity: 8, stay: 7, spots: seats([-0.5, 0.65], [0.5, 0.65]), uses: { food: 0.4 } }),
  cocktailbar: resort.dine('Cocktail Lounge', [2, 2], 32_000, 34, 'Low light and good gin.', { top: 3, capacity: 10, gives: { hunger: 15, fun: 45 }, uses: { wine: 0.7 } }),
  casino: resort.play('Casino', [5, 4], 170_000, 95, 'High takings from guests with money. Build it up to a palace of lights.', { top: 5, capacity: 26, stay: 18, height: 2, likes: { base: 0.7, yachter: 2, vacationer: 1.2 }, stars: 2.7 }),
  theatre: resort.play('Theatre', [4, 4], 92_000, 58, 'A new show every season.', { top: 3, capacity: 30, stay: 20, height: 2, gives: { fun: 80, energy: 5 } }),
  cinema: resort.play('Cinema', [3, 2], 34_000, 18, 'Rainy days are its best days.', { capacity: 16, stay: 18, gives: { fun: 50, energy: 10 } }),
  nightclub: resort.play('Night Club', [3, 3], 58_000, 40, 'Loud, late and full.', { top: 3, capacity: 24, gives: { fun: 75, energy: -20 }, uses: { wine: 0.4 } }),
  gallery: resort.play('Art Gallery', [3, 2], 44_000, 20, 'Small shows by good painters.', { capacity: 10, standing: 9, gives: { fun: 30 } }),
  kidsclub: resort.play('Kids Club', [3, 3], 28_000, 24, 'Slides, swings and two hours of peace for parents.', { capacity: 14, likes: { base: 0.3, vacationer: 1.8 }, open: true, height: 0 }),
  fitness: resort.play('Fitness Centre', [3, 2], 36_000, 22, 'Weights, bikes and classes.', { top: 3, capacity: 12, gives: { fun: 40, energy: 10 }, likes: { base: 0.7, athlete: 1.8, member: 1.2 } }),
  thermalbaths: resort.play('Thermal Baths', [5, 4], 130_000, 95, 'Hot pools under a colonnade. The top level is a Roman bath.', { top: 5, capacity: 20, gives: { energy: 55, fun: 45 }, uses: { linen: 1.5 }, standing: 20 }),
  observatory: resort.play('Observatory', [2, 2], 38_000, 28, 'A dome that opens at night.', { capacity: 6, height: 1.6 }),
  ballroom: resort.play('Grand Ballroom', [4, 4], 98_000, 70, 'Balls, galas and anniversary parties.', { top: 3, capacity: 28, height: 1.9, effects: [draw('resort', 0.05)] }),
  chapel: resort.play('Wedding Chapel', [2, 3], 40_000, 85, 'A white steeple among flower beds.', { capacity: 8, height: 2, scenery: 4 }),
  conference: resort.play('Conference Centre', [5, 3], 86_000, 60, 'Company bookings fill the quiet midweek days.', { top: 3, capacity: 30, likes: { base: 0.8, member: 1.3 }, effects: [draw('resort', 0.06)] }),
  boutique: resort.shop('Fashion Boutique', [2, 2], 36_000, 120, 'Resort wear at resort prices.', { top: 3, capacity: 5 }),
  jeweller: resort.shop('Jeweller', [2, 2], 72_000, 420, 'Few buyers, large sales.', { top: 3, capacity: 3, likes: { base: 0.25, yachter: 2, member: 0.6 }, uses: { gear: 2.5 } }),
  giftshop: resort.shop('Gift Shop', [2, 2], 14_000, 28, 'Postcards, candles and sun hats.', { capacity: 6 }),
  concierge: resort.service('Concierge Pavilion', [2, 2], 30_000, 0, 'Every arrival is met by name and starts in a better mood.', { effects: [does('welcome', 5)] }),
  medical: resort.service('Medical Centre', [3, 2], 38_000, 0, 'A doctor on call. Guests feel looked after.', { effects: [does('welcome', 3), does('calm', 0.12)] }),
  firestation: resort.service('Fire Station', [3, 2], 44_000, 0, 'Two engines. Storms and accidents do less harm.', { effects: [does('calm', 0.35)], height: 1.5 }),
  security: resort.service('Security Office', [2, 2], 22_000, 0, 'Quiet patrols and working cameras.', { effects: [does('calm', 0.18), does('welcome', 1)] }),
  staffhouse: resort.service('Staff Quarters', [4, 2], 40_000, 0, 'Good rooms for the team, so wages go further.', { top: 3, effects: [does('wages', 0.1)] }),
  parkbays: resort.service('Roadside Parking', [4, 2], 6_000, 0, 'Six bays straight off the road. Face them to an Estate Road.', { upkeep: 30, height: 0, scenery: 0, effects: [draw('resort', 0.02)], parking: { fee: 12, bays: cars(6, -1.55, 0.24, NORTH) } }),
  parklot: resort.service('Parking Lot', [5, 4], 16_000, 0, 'Fourteen bays around a lane. Face the entrance to an Estate Road.', { upkeep: 60, height: 0, scenery: 0, effects: [draw('resort', 0.04)], parking: { fee: 15, aisle: 0, bays: [...cars(8, -2.17, -1.28, NORTH), ...cars(3, -2.17, 1.28, SOUTH), ...cars(3, 0.93, 1.28, SOUTH)] } }),
  parkgarage: resort.service('Parking Garage', [5, 4], 64_000, 0, 'Forty cars on three decks, out of sight. Face the entrance to an Estate Road.', { upkeep: 180, height: 1.7, scenery: 0, effects: [draw('resort', 0.07)], parking: { fee: 20, aisle: 0, indoors: true, bays: Array.from({ length: 40 }, () => ({ x: 0, z: 0, face: NORTH })) } }),
  airport: resort.service('Airport', [30, 10], 120_000, 0, 'Planes land here with up to 9 guests each. It needs a long, dry strip. Face the terminal to a road or path.', { upkeep: 120, height: 1.3, scenery: 0, standing: 2, effects: [draw('resort', 0.06), does('welcome', 1)] }),
  valetstand: resort.service('Valet Stand', [2, 1], 12_000, 0, 'Guests step out at the door, and a driver parks the car and brings it back. Needs parking to use.', { upkeep: 90, height: 0.9, effects: [does('welcome', 3)] }),
  bikehire: resort.play('Bike Hire', [2, 2], 9_000, 14, 'Cruisers and helmets for a ride round the estate.', { capacity: 6, stay: 8, gives: { fun: 40, energy: -4 }, likes: { base: 0.6, vacationer: 1.6, athlete: 1.4 } }),
  hotelschool: resort.service('Hospitality School', [3, 3], 52_000, 0, 'Trains the people who look after guests. Rooms and halls stay fresh for longer.', { top: 3, effects: [care('resort', 0.2), fee('resort', 0.05)] }),

  // ---- Marina ----
  harbourhotel: marina.stay('Harbour Grand Hotel', [7, 5], 200_000, 380, 'Where yacht owners sleep ashore. Build it up to a white palace on the water.', { top: 5, capacity: 18, ground: 'waterfront', height: 2.4, effects: [draw('marina', 0.08)], stars: 2.7 }),
  overwater: marina.stay('Overwater Bungalow', [2, 3], 64_000, 540, 'Stands in the water beside a pier, with steps down to swim.', { top: 3, capacity: 2, pier: 0.25, likes: { base: 0.8, yachter: 2, vacationer: 1.4 } }),
  crewhouse: marina.stay("Captain's Quarters", [3, 2], 38_000, 215, 'Rooms for skippers and crew.', { top: 3, capacity: 8, ground: 'waterfront' }),
  boatel: marina.stay('Harbour Boatel', [4, 3], 52_000, 230, 'Rooms for you and a rack for your boat.', { top: 3, capacity: 10 }),
  keepershouse: marina.stay("Lighthouse Keeper's House", [3, 3], 58_000, 420, 'One party, one lamp and the whole horizon.', { top: 3, ground: 'waterfront', capacity: 3, height: 1.8, scenery: 4 }),
  submarine: marina.play('Submarine Tours', [3, 3], 96_000, 150, 'A yellow submarine down to the reef wall.', { top: 3, ground: 'waterfront', capacity: 9, uses: { fuel: 0.2 }, gives: { fun: 80 }, likes: { base: 0.7, yachter: 1.5, vacationer: 1.7 } }),
  paddlesteamer: marina.play('Paddle Steamer', [3, 6], 120_000, 95, 'Two funnels, a dance floor and dinner on deck.', { top: 3, pier: 0.5, capacity: 26, stay: 18, uses: { food: 0.4, wine: 0.3, fuel: 0.1 }, gives: { fun: 75, hunger: 30 }, likes: { base: 0.8, yachter: 1.4, vacationer: 1.7 } }),
  sealions: marina.play('Sea Lion Cove', [4, 4], 68_000, 44, 'Rescued sea lions, fed at eleven and three.', { top: 3, capacity: 26, height: 0, scenery: 3, gives: { fun: 65 }, likes: { base: 0.8, vacationer: 1.9 } }),
  regattaclub: marina.play('Regatta Grandstand', [5, 2], 46_000, 42, 'The finish line, a cannon and a bar.', { ground: 'waterfront', capacity: 22, height: 1.1, uses: { wine: 0.3 }, effects: [does('crowd', 0.08)] }),
  modelboats: marina.play('Model Boat Pond', [3, 3], 12_000, 12, 'Small yachts raced with great seriousness.', { capacity: 8, spots: [...row('stand', 3, -0.9, 0.9, 1.3), ...row('stand', 2, -0.6, 0.6, -1.3, SOUTH)], height: 0, scenery: 3, likes: { base: 0.7, vacationer: 1.5 } }),
  crabbing: marina.play('Crabbing Dock', [2, 2], 9_000, 16, 'A line, a bucket and an hour gone.', { ground: 'shore', capacity: 6, spots: row('stand', 4, -0.7, 0.7, 0.6, SOUTH), height: 0, likes: { base: 0.7, vacationer: 1.6 } }),
  sailingschool: marina.play('Sailing School', [3, 2], 32_000, 70, 'Dinghies on the hard and lessons in the bay.', { ground: 'shore', capacity: 6, ride: true, gives: { fun: 65, energy: -10 } }),
  divecentre: marina.play('Dive Centre', [3, 2], 40_000, 110, 'Reef dives with a guide. Guests go out on the water.', { ground: 'shore', capacity: 6, ride: true, gives: { fun: 75, energy: -14 } }),
  fishing: marina.play('Fishing Charters', [2, 2], 26_000, 130, 'Out at dawn for marlin and tuna.', { ground: 'shore', capacity: 4, ride: true, likes: { base: 0.6, yachter: 1.6, outdoorsman: 1.4, vacationer: 1.1 } }),
  aquarium: marina.play('Aquarium', [5, 4], 140_000, 38, 'A glass tunnel under the sharks.', { top: 3, capacity: 36, height: 1.7, gives: { fun: 65 }, likes: { base: 0.8, vacationer: 1.8 } }),
  maritime: marina.play('Maritime Museum', [4, 3], 62_000, 18, 'Model ships, charts and one real mast.', { capacity: 16, standing: 12, gives: { fun: 35 } }),
  seafood: marina.dine('Seafood Grill', [3, 3], 46_000, 68, 'The catch of the morning, grilled over wood.', { top: 3, ground: 'waterfront', capacity: 14, spots: seats([-0.95, 0.95], [0, 1.05], [0.95, 0.95]) }),
  oysterbar: marina.dine('Oyster Bar', [2, 2], 24_000, 54, 'Oysters and cold white wine.', { ground: 'waterfront', capacity: 8, uses: { food: 0.6, wine: 0.6 }, spots: seats([-0.5, 0.65], [0.5, 0.65]) }),
  floating: marina.dine('Floating Restaurant', [4, 4], 88_000, 98, 'Moored at the pier. Yacht owners eat nowhere else.', { top: 3, pier: 0.4, capacity: 18, uses: { food: 1.1, wine: 0.8 }, likes: { base: 0.9, yachter: 2.2 } }),
  captainstable: marina.dine("The Captain's Table", [3, 3], 64_000, 108, 'Lobster under the rigging. The best room on the water.', { top: 3, ground: 'waterfront', capacity: 14, uses: { food: 1.2, wine: 0.8 }, likes: { base: 0.8, yachter: 2.1, member: 1.2 }, spots: seats([-0.95, 0.95], [0, 1.05], [0.95, 0.95]) }),
  chandlery: marina.shop('Ship Chandlery', [2, 2], 22_000, 75, 'Rope, paint, charts and oilskins.', { capacity: 5, effects: [does('boats', 0.06)] }),
  yachtsales: marina.shop('Yacht Showroom', [4, 3], 96_000, 640, 'A few sales a week pay for everything.', { top: 3, capacity: 3, likes: { base: 0.1, yachter: 1.7, member: 0.35 }, uses: { gear: 2 } }),
  fishmarket: marina.shop('Fish Market', [3, 2], 22_000, 24, 'Sells to guests and fills your own kitchens.', { ground: 'waterfront', capacity: 8, makes: { good: 'food', rate: 45 } }),
  ferryport: marina.service('Ferry Dock', [5, 8], 45_000, 0, 'Ferries call here with up to 14 guests each. Lay a pier out to deeper water, then set this against the end of it.', { pier: 0.9, upkeep: 60, height: 1, scenery: 0, standing: 1, care: null, effects: [draw('marina', 0.04), draw('beach', 0.04)] }),
  harbourmaster: marina.service("Harbour Master's Office", [2, 2], 28_000, 0, 'Berths turn over faster and more boats call.', { ground: 'waterfront', effects: [does('boats', 0.15)], height: 1.8 }),
  drydock: marina.service('Boatyard and Dry Dock', [4, 3], 68_000, 0, 'Repairs and refits. Owners pay more for a berth with a yard behind it.', { ground: 'waterfront', effects: [fee('marina', 0.12), care('marina', 0.15)], height: 1.4 }),
  lighthouse: marina.service('Lighthouse', [2, 2], 46_000, 0, 'Seen for twenty miles. Boats find you in any weather.', { ground: 'waterfront', effects: [does('boats', 0.12)], standing: 12, scenery: 6, height: 3 }),
  rescue: marina.service('Sea Rescue Station', [3, 2], 36_000, 0, 'A lifeboat on the slip. Storms do less harm.', { ground: 'waterfront', effects: [does('calm', 0.2), draw('marina', 0.04)] }),
  provisions: marina.service('Yacht Provisioning House', [3, 2], 34_000, 0, 'Ice, flowers and full lockers, delivered to the berth.', { effects: [fee('marina', 0.07), does('boats', 0.05)] }),
  weatherstation: marina.service('Marine Weather Station', [2, 2], 24_000, 0, 'Knows about the storm a day before anyone else.', { effects: [does('calm', 0.15), does('boats', 0.04)], height: 1.6 }),
  sailloft: marina.service('Sail Loft', [3, 2], 24_000, 0, 'Sails cut and mended by hand.', { effects: [fee('marina', 0.08)] }),
  customs: marina.service('Customs House', [3, 2], 42_000, 0, 'Yachts from abroad can clear in here, and spend here.', { effects: [does('boats', 0.08), fee('marina', 0.05)], height: 1.6 }),

  // ---- Racket ----
  racketmanor: racket.stay('Grand Racket Club Hotel', [7, 5], 150_000, 240, 'A country house for players. Built up, it has towers, terraces and a glass roof.', { top: 5, capacity: 16, height: 2.4, effects: [draw('racket', 0.08)] }),
  playerslodge: racket.stay("Players' Lodge", [4, 3], 48_000, 190, 'Beds, ice baths and an early breakfast.', { top: 3, capacity: 10 }),
  courtvillas: racket.stay('Courtside Villas', [3, 3], 56_000, 300, 'Each villa looks over a court.', { top: 3, capacity: 4 }),
  tourresidence: racket.stay('Tour Players\' Residence', [3, 3], 62_000, 270, 'Quiet suites, a gym and a stringer on call. Tournament players ask for it.', { top: 3, capacity: 8, likes: { base: 0.5, athlete: 2.4, member: 1.3 }, effects: [does('crowd', 0.05)] }),
  juniorhostel: racket.stay('Junior Squad Dormitory', [4, 2], 28_000, 90, 'Bunks for school teams and summer camps.', { top: 3, capacity: 14 }),
  centrecourt: racket.play('Centre Court Stadium', [7, 6], 190_000, 90, 'Seats on all four sides. Guests play on it, and so can you.', { top: 5, ground: 'flat', rally: [1.5, 0.75], capacity: 4, stay: 18, plays: 'tennisgrass', care: 'groundskeeper', standing: 26, height: 0, stars: 2.7, effects: [draw('racket', 0.12), does('crowd', 0.15)], uses: { gear: 0.2, turf: 0.5 } }),
  clayarena: racket.play('Red Clay Arena', [6, 5], 98_000, 70, 'Slow, dusty and dramatic. You can play here too.', { top: 3, ground: 'flat', rally: [1.5, 0.75], capacity: 4, stay: 18, plays: 'tennisclay', care: 'groundskeeper', standing: 14, height: 0, effects: [draw('racket', 0.06), does('crowd', 0.1)], uses: { gear: 0.2, turf: 0.3 } }),
  padelarena: racket.play('Padel Show Court', [4, 4], 64_000, 60, 'Glass on every side and seats close enough to hear. You can play here too.', { top: 3, ground: 'flat', rally: [1.25, 0.72], capacity: 4, stay: 18, plays: 'padel', care: 'groundskeeper', height: 0, effects: [draw('racket', 0.04)], uses: { gear: 0.2 } }),
  pickleball: racket.play('Pickleball Court', [3, 2], 11_000, 32, 'Easy to learn, so it is never empty.', { ground: 'flat', rally: [0.95, 0.5], capacity: 4, stay: 16, care: 'groundskeeper', uses: { gear: 0.15 } }),
  badminton: racket.play('Badminton Hall', [4, 3], 36_000, 36, 'Four indoor courts. Open in any weather.', { capacity: 8, stay: 16 }),
  squash: racket.play('Squash Courts', [3, 2], 30_000, 38, 'Two glass-backed courts.', { capacity: 4, stay: 14 }),
  tabletennis: racket.play('Table Tennis Pavilion', [2, 2], 9_000, 10, 'Two tables under a roof.', { capacity: 4, spots: [{ x: -0.72, z: -0.4, face: 0, pose: 'racket' }, { x: 0.72, z: -0.4, face: Math.PI, pose: 'racket' }, { x: -0.72, z: 0.45, face: 0, pose: 'racket' }, { x: 0.72, z: 0.45, face: Math.PI, pose: 'racket' }] }),
  tennisdome: racket.play('Indoor Tennis Dome', [5, 4], 88_000, 55, 'Tennis through rain and winter.', { top: 3, capacity: 8, stay: 18, height: 1.8 }),
  realtennis: racket.play('Real Tennis Court', [4, 3], 78_000, 120, 'The old royal game, played off sloping roofs in a tall brick hall.', { top: 3, capacity: 6, stay: 18, standing: 14, likes: { base: 0.5, member: 2, yachter: 1.4, athlete: 1.2 } }),
  ballwall: racket.play('Practice Wall', [2, 2], 5_000, 8, 'A wall, a line and as long as you like.', { capacity: 2, spots: row('racket', 2, -0.4, 0.4, 0.5) }),
  courtcafe: racket.dine('Courtside Café', [3, 2], 24_000, 38, 'Lunch with a view of the match.', { top: 3, capacity: 12, spots: seats([-0.95, 0.62], [0, 0.62], [0.95, 0.62]) }),
  juicebar: racket.dine('Juice Bar', [2, 2], 12_000, 14, 'Cold drinks and energy bowls.', { capacity: 6, stay: 5, gives: { hunger: 35, energy: 15 }, uses: { food: 0.4 }, spots: seats([-0.5, 0.65], [0.5, 0.65]) }),
  championsgrill: racket.dine("Champions' Terrace", [3, 3], 46_000, 72, 'Dinner under the winners\' names.', { top: 3, capacity: 14, spots: seats([-0.95, 0.95], [0, 1.05], [0.95, 0.95]) }),
  stringer: racket.shop('Racket Stringing Shop', [2, 2], 15_000, 45, 'Restrung in an hour. Players pay more for good courts and good strings.', { capacity: 4, effects: [fee('racket', 0.05)] }),
  racketstore: racket.shop('Racket Sports Store', [3, 2], 30_000, 70, 'Shoes, whites and the newest frames.', { top: 3, capacity: 8 }),
  shoelab: racket.shop('Shoe Lab', [2, 2], 26_000, 130, 'Scans your feet and builds a pair for your surface.', { top: 3, capacity: 3 }),
  racketacademy: racket.service('Racket Academy', [3, 3], 44_000, 85, 'Junior squads, coaching and video analysis.', { top: 3, capacity: 6, effects: [fee('racket', 0.12), draw('racket', 0.05)] }),
  physio: racket.service('Physio and Recovery', [2, 2], 26_000, 60, 'Strapping, massage and cold plunge.', { capacity: 4, gives: { energy: 55 }, effects: [draw('racket', 0.04)], likes: { base: 0.4, athlete: 2, member: 1.1 } }),
  courtcrew: racket.service('Court Maintenance Depot', [2, 2], 18_000, 0, 'Rollers, nets and line paint. Courts wear more slowly.', { effects: [care('racket', 0.25)] }),
  pressbox: racket.service('Press and Broadcast Centre', [3, 2], 38_000, 0, 'Puts your tournaments on television.', { effects: [does('crowd', 0.18), draw('racket', 0.03)], height: 1.5 }),
  umpires: racket.service("Umpires' and Ball Crew Office", [2, 2], 20_000, 0, 'Trained officials and quick hands. Matches run on time.', { effects: [does('crowd', 0.08), fee('racket', 0.05)] }),
  performancelab: racket.service('Performance Lab', [3, 2], 42_000, 110, 'High-speed cameras, a serve clock and a coach who reads both.', { top: 3, capacity: 4, effects: [fee('racket', 0.06)], likes: { base: 0.3, athlete: 2.1, member: 1.4 } }),
  floodlights: racket.service('Floodlight Station', [2, 2], 24_000, 0, 'Lights for late matches, so more people get a court.', { effects: [draw('racket', 0.08)], height: 2.2, care: null }),

  // ---- Beach and water ----
  beachpalace: beach.stay('Beach Palace Resort', [7, 5], 190_000, 310, 'Rooms on the sand. Built up, it is a tropical palace around a lagoon.', { top: 5, ground: 'waterfront', capacity: 22, height: 2.4, effects: [draw('beach', 0.1)], stars: 2.7 }),
  beachhut: beach.stay('Beach Bungalow', [2, 2], 32_000, 290, 'Thatch, a hammock and the sound of the sea.', { top: 3, ground: 'waterfront', capacity: 2 }),
  surflodge: beach.stay('Surf Lodge', [3, 3], 34_000, 135, 'Bunks, boards and a big breakfast.', { top: 3, capacity: 12, ground: 'waterfront' }),
  oceanvillas: beach.stay('Oceanfront Villas', [4, 3], 86_000, 580, 'Two villas, two pools and nothing between you and the sea.', { top: 3, ground: 'waterfront', capacity: 6, likes: { base: 0.6, vacationer: 1.4, yachter: 1.8 } }),
  paintedhuts: beach.stay('Painted Beach Cottages', [4, 2], 38_000, 290, 'Four cottages, four colours.', { top: 3, ground: 'waterfront', capacity: 6 }),
  beachcamp: beach.stay('Barefoot Beach Camp', [3, 3], 24_000, 185, 'Canvas on the sand, with lanterns and proper beds.', { top: 3, ground: 'sand', capacity: 6 }),
  sandcastles: beach.play('Sand Sculpture Arena', [3, 3], 12_000, 18, 'Castles taller than the people who build them.', { ground: 'sand', capacity: 9, spots: row('stand', 5, -1.1, 1.1, 1.15), height: 0, scenery: 4, likes: { base: 0.7, vacationer: 1.7 } }),
  pleasurepier: beach.play('Pleasure Pavilion', [5, 3], 98_000, 52, 'Penny arcades, a big wheel and candy floss.', { top: 3, ground: 'waterfront', capacity: 28, height: 1.6, gives: { fun: 75, energy: -6 }, likes: { base: 0.8, vacationer: 1.9 } }),
  waterpark: beach.play('Water Park', [6, 5], 125_000, 42, 'Slides, a splash tower and a wave pool.', { top: 3, capacity: 36, height: 0, open: true, gives: { fun: 80, energy: -10 }, likes: { base: 0.7, vacationer: 2 } }),
  lagoon: beach.play('Lagoon Pool', [6, 5], 90_000, 34, 'A winding pool with palms, bridges and a waterfall.', { top: 3, height: 0, capacity: 28, spots: [...row('lounge', 8, -2.5, 2.5, 2.05, SOUTH)], gives: { fun: 50, energy: 25 }, scenery: 4, uses: { linen: 0.7 } }),
  infinitypool: beach.play('Infinity Pool', [4, 3], 58_000, 48, 'The water runs out to the horizon.', { ground: 'waterfront', height: 0, capacity: 12, spots: row('lounge', 6, -1.5, 1.5, -1, SOUTH), gives: { fun: 45, energy: 25 }, uses: { linen: 0.7 }, likes: { base: 0.8, yachter: 1.6, vacationer: 1.6 } }),
  surfschool: beach.play('Surf School', [2, 2], 18_000, 45, 'Lessons on the sand, then into the water.', { ground: 'shore', ride: true, capacity: 6, gives: { fun: 70, energy: -15 } }),
  kayaks: beach.play('Kayak and Paddle Hire', [2, 1], 9_000, 28, 'Quiet trips along the shore.', { ground: 'shore', ride: true, capacity: 5, height: 0, gives: { fun: 55, energy: -10 } }),
  parasail: beach.play('Parasailing Launch', [2, 2], 30_000, 95, 'Ten minutes above the bay.', { ground: 'shore', ride: true, capacity: 4, gives: { fun: 85, energy: -5 } }),
  beachtennis: beach.play('Beach Tennis Court', [3, 2], 7_000, 14, 'A low net on soft sand.', { ground: 'sand', rally: [1.1, 0.65], capacity: 4, care: 'groundskeeper' }),
  firepit: beach.play('Beach Fire Pit', [2, 2], 5_000, 12, 'Marshmallows and guitars after dark.', { ground: 'sand', capacity: 8, spots: Array.from({ length: 8 }, (_, i): Spot => ({ x: Math.cos((i * Math.PI) / 4) * 0.62, z: Math.sin((i * Math.PI) / 4) * 0.62, face: (i * Math.PI) / 4 + Math.PI, pose: 'sit' })), gives: { fun: 40, energy: 10 } }),
  yogadeck: beach.play('Yoga Deck', [2, 2], 10_000, 22, 'Sunrise classes facing the water.', { capacity: 6, spots: [...row('stand', 3, -0.6, 0.6, 0.3), ...row('stand', 3, -0.6, 0.6, -0.35)], gives: { energy: 30, fun: 30 }, height: 0 }),
  daybeds: beach.play('Cabana Village', [4, 2], 22_000, 48, 'Eight private cabanas with service.', { ground: 'sand', capacity: 8, spots: [...row('lounge', 4, -1.5, 1.5, 0.55, SOUTH), ...row('lounge', 4, -1.5, 1.5, -0.4, SOUTH)], height: 0, gives: { energy: 40, fun: 32 }, uses: { linen: 0.7 } }),
  turtles: beach.play('Sea Turtle Centre', [3, 2], 32_000, 20, 'Injured turtles, nursed and released.', { ground: 'waterfront', capacity: 12, standing: 9, gives: { fun: 42 }, effects: [does('habitat', 3)] }),
  beachclub: beach.dine('Beach Club', [4, 3], 76_000, 72, 'Long lunches, day beds and a DJ.', { top: 3, ground: 'waterfront', capacity: 20, stay: 16, gives: { hunger: 60, fun: 45 }, uses: { food: 0.8, wine: 0.7 }, spots: seats([-1.45, 1.05], [-0.5, 1.05], [0.5, 1.05], [1.45, 1.05]) }),
  tikibar: beach.dine('Tiki Bar', [2, 2], 13_000, 20, 'Rum in a coconut.', { ground: 'sand', capacity: 8, uses: { food: 0.2, wine: 0.4 }, spots: seats([-0.5, 0.68], [0.5, 0.68]) }),
  icecream: beach.dine('Ice Cream Kiosk', [1, 1], 5_000, 7, 'Twelve flavours.', { capacity: 4, stay: 4, gives: { hunger: 22, fun: 18 }, uses: { food: 0.15 }, height: 0.9 }),
  beachstore: beach.shop('Beach Boutique', [2, 2], 18_000, 46, 'Swimwear, towels and sun cream.', { top: 3, capacity: 6 }),
  surfstore: beach.shop('Board Shop', [2, 2], 20_000, 85, 'Boards, wax and wetsuits.', { capacity: 5 }),
  shellmarket: beach.shop('Shell and Craft Market', [3, 2], 16_000, 34, 'Shells, straw hats and things made from driftwood.', { capacity: 10, height: 0, likes: { base: 0.7, vacationer: 1.6 } }),
  lifeguard: beach.service('Lifeguard Tower', [1, 1], 6_000, 0, 'Families stay longer where someone is watching.', { ground: 'sand', effects: [draw('beach', 0.07), does('welcome', 1)], height: 0 }),
  beachcrew: beach.service('Beach Care Station', [2, 2], 14_000, 0, 'Raked sand and clean towels every morning.', { effects: [care('beach', 0.25)] }),
  firstaid: beach.service('Beach First Aid Post', [2, 1], 11_000, 0, 'Plasters, shade and cold water.', { effects: [does('welcome', 2), draw('beach', 0.03)], height: 0.9 }),
  showers: beach.service('Showers and Changing Rooms', [3, 2], 20_000, 0, 'Nobody has to walk home covered in sand.', { effects: [draw('beach', 0.06), care('beach', 0.08)] }),
  skiworkshop: beach.service('Jet Ski Workshop', [3, 2], 30_000, 0, 'Engines tuned and hulls patched overnight.', { effects: [fee('beach', 0.06), care('beach', 0.14)] }),
  surfstation: beach.service('Surf Forecast Station', [2, 2], 26_000, 0, 'Reads the swell and flies the right flag.', { ground: 'waterfront', effects: [does('calm', 0.12), draw('beach', 0.04)], height: 1.8 }),
  watersafety: beach.service('Water Safety School', [2, 2], 22_000, 0, 'Trained instructors, and higher prices on the water.', { ground: 'waterfront', effects: [fee('beach', 0.09)] }),

  // ---- Hunting ----
  sportingestate: hunting.stay('Grand Sporting Lodge', [7, 5], 170_000, 380, 'Starts as a log house in the woods. The fifth level is a great timber palace with towers and trophy halls.', { top: 5, capacity: 14, height: 2.4, effects: [draw('hunting', 0.15), does('luck', 0.03)], uses: { linen: 2.5, food: 2, wine: 0.5 } }),
  huntcabin: hunting.stay("Hunter's Cabin", [2, 2], 22_000, 270, 'A stove, two beds and a gun rack.', { top: 3, capacity: 2 }),
  safaritents: hunting.stay('Safari Tent Camp', [3, 3], 36_000, 350, 'Canvas, brass lamps and real beds.', { top: 3, capacity: 4 }),
  treehouse: hunting.stay('Treehouse Suite', [2, 2], 44_000, 470, 'Built around a living trunk, high off the ground.', { top: 3, ground: 'woods', capacity: 2, height: 2 }),
  bunkhouse: hunting.stay("Hunters' Bunkhouse", [4, 2], 26_000, 120, 'Cheap beds for big parties.', { top: 3, capacity: 12 }),
  skeet: hunting.play('Skeet Field', [4, 3], 24_000, 95, 'High house, low house and eight stations. You can shoot here too.', { plays: 'clays', care: 'guide', capacity: 5, spots: row('aim', 5, -1.4, 1.4, 0.7), height: 0, gives: { fun: 50 }, uses: { gear: 0.6 }, likes: { base: 0.15, member: 0.7, outdoorsman: 1.8 } }),
  traprange: hunting.play('Trap Range', [3, 3], 18_000, 80, 'Going-away clays from a sunken house.', { plays: 'clays', care: 'guide', capacity: 5, spots: row('aim', 5, -1.1, 1.1, 0.95), height: 0, gives: { fun: 45 }, uses: { gear: 0.6 } }),
  riflerange: hunting.play('Rifle Range', [4, 6], 26_000, 115, 'Benches, a firing line and steel at the far bank.', { care: 'guide', capacity: 6, spots: row('aim', 6, -1.5, 1.5, 1.75), height: 0, gives: { fun: 55 }, uses: { gear: 0.7 } }),
  archery: hunting.play('Archery Range', [3, 4], 12_000, 55, 'Straw butts at four distances.', { care: 'guide', capacity: 4, spots: row('aim', 4, -1, 1, 1.35), height: 0, gives: { fun: 45 }, likes: { base: 0.3, outdoorsman: 1.6, vacationer: 0.9 } }),
  boxblind: hunting.play('Heated Box Blind', [1, 1], 14_000, 470, 'An enclosed stand for cold mornings. You can hunt from it.', { plays: 'treestand', hunts: true, ground: 'woods', care: 'guide', capacity: 1, stay: 18, height: 0, spots: row('aim', 1, 0, 0, 0), gives: { fun: 80, energy: -4 }, likes: { base: 0, outdoorsman: 2.3 } }),
  falconry: hunting.play('Falconry Mews', [3, 2], 34_000, 115, 'Hawks and owls flown to the glove.', { care: 'guide', capacity: 6, spots: row('stand', 4, -0.9, 0.9, 0.6), standing: 7, likes: { base: 0.5, outdoorsman: 1.7, vacationer: 1 } }),
  flyfishing: hunting.play('Fly Fishing Cabin', [2, 2], 18_000, 115, 'Rods, waders and a quiet bank.', { ground: 'shore', capacity: 4, likes: { base: 0.4, outdoorsman: 1.9, member: 0.9 }, gives: { fun: 60 } }),
  trailhead: hunting.play('Nature Trailhead', [2, 2], 9_000, 12, 'Marked trails and a hide for bird watchers.', { ground: 'woods', capacity: 10, open: true, height: 0, likes: { base: 0.6, vacationer: 1.1, outdoorsman: 1.2 }, gives: { fun: 40, energy: -8 } }),
  stables: hunting.play('Riding Stables', [4, 3], 52_000, 80, 'Twelve horses and miles of rides.', { top: 3, capacity: 10, likes: { base: 0.7, outdoorsman: 1.5, vacationer: 1.2, member: 1.1 }, gives: { fun: 65, energy: -10 } }),
  buggies: hunting.play('Off-Road Buggy Depot', [3, 2], 36_000, 110, 'Mud, hills and helmets.', { capacity: 6, uses: { fuel: 0.3 }, likes: { base: 0.6, outdoorsman: 1.6, vacationer: 1.3 }, gives: { fun: 80, energy: -12 } }),
  campgrill: hunting.dine('Campfire Grill', [3, 2], 18_000, 42, 'Steaks over an open fire.', { capacity: 10, spots: seats([-0.95, 0.55], [0, 0.65], [0.95, 0.55]) }),
  gamehouse: hunting.dine('Venison and Game House', [3, 3], 44_000, 84, 'Cooks what the hunters bring back.', { top: 3, capacity: 14, uses: { food: 0.9, wine: 0.5 } }),
  outfitter: hunting.shop("Outfitter's Store", [3, 2], 28_000, 115, 'Boots, waxed coats and packs.', { top: 3, capacity: 7 }),
  gunsmith: hunting.shop('Gunsmith', [2, 2], 30_000, 195, 'Fits, repairs and engraves. Hunters pay more for hunts with a well-kept gun.', { top: 3, capacity: 3, effects: [fee('hunting', 0.1), does('luck', 0.03)], uses: { gear: 1.2 } }),
  taxidermist: hunting.shop('Trophy Workshop', [2, 2], 24_000, 210, 'Mounts trophies for the wall at home.', { capacity: 3, standing: 5 }),
  forestpatrol: hunting.service('Forest Patrol Station', [3, 2], 25_000, 0, 'Rangers keep poachers out, so animals thrive.', { top: 3, care: 'guide', effects: [does('habitat', 8), does('calm', 0.05)] }),
  trainingcamp: hunting.service('Marksman Training Camp', [5, 4], 58_000, 120, 'Courses in shooting, tracking and safety. Hunts go better after one.', { top: 3, care: 'guide', capacity: 8, stay: 18, spots: row('aim', 5, -1.8, 1.8, 1.1), height: 0, effects: [does('luck', 0.08), fee('hunting', 0.05)], uses: { gear: 0.6 } }),
  kennels: hunting.service('Gun Dog Kennels', [3, 2], 18_000, 0, 'Spaniels and labradors to find and fetch.', { care: 'guide', effects: [does('luck', 0.1)] }),
  rangertower: hunting.service('Fire Lookout Tower', [2, 2], 22_000, 0, 'One ranger with a long view over the woods.', { care: 'guide', effects: [does('calm', 0.12), does('habitat', 3)], height: 2.6 }),
  wildlife: hunting.service('Wildlife Rescue Centre', [3, 2], 36_000, 0, 'Raises orphaned fawns and game birds for release.', { care: 'guide', effects: [does('habitat', 7), does('welcome', 1)] }),
  smokehouse: hunting.service('Game Larder and Smokehouse', [2, 2], 20_000, 0, 'Hangs, smokes and cures meat for the kitchens.', { makes: { good: 'food', rate: 45 }, effects: [draw('hunting', 0.03)] }),
  gamekeeper: hunting.service("Gamekeeper's Cottage", [2, 2], 26_000, 0, 'Stands and blinds stay sound, and birds are reared in spring.', { care: 'guide', effects: [care('hunting', 0.3), does('habitat', 3)] }),

  // ---- Farm and stores ----
  farmstay: farm.stay('Farmhouse Stay', [3, 3], 38_000, 215, 'Eggs at the door and a warm kitchen.', { top: 3, capacity: 6 }),
  chateau: farm.stay('Vineyard Château', [7, 5], 155_000, 300, 'Begins as a manor among the vines. The fifth level is a turreted château with formal gardens.', { top: 5, capacity: 16, height: 2.4, effects: [draw('farm', 0.12), does('welcome', 1)], uses: { linen: 2.5, food: 1.5, wine: 0.8 }, likes: { base: 1, vacationer: 1.4, yachter: 1.5, member: 1.2 } }),
  barnlodge: farm.stay('Great Barn Lodge', [4, 3], 44_000, 175, 'An old barn with beams, lofts and a long breakfast table.', { top: 3, capacity: 10 }),
  shepherdhuts: farm.stay("Shepherd's Huts", [3, 3], 26_000, 195, 'Three huts on iron wheels, each with a stove and a wide sky.', { top: 3, capacity: 4 }),
  vinecottages: farm.stay('Vine Cottages', [4, 2], 48_000, 280, 'Stone cottages with grapes over the doors.', { top: 3, capacity: 5 }),
  pettingfarm: farm.play('Petting Farm', [3, 3], 16_000, 24, 'Lambs, goats and one patient donkey.', { capacity: 12, open: true, height: 0, care: 'grower', likes: { base: 0.5, vacationer: 1.8 } }),
  cookery: farm.play('Cookery School', [3, 2], 42_000, 115, 'A morning of cooking, and lunch at the end.', { capacity: 8, stay: 18, gives: { fun: 55, hunger: 50 }, uses: { food: 0.8 } }),
  tastingcellar: farm.play('Tasting Cellar', [3, 2], 36_000, 85, 'Six glasses, one candle and a patient teacher.', { top: 3, capacity: 9, uses: { wine: 0.8 }, gives: { fun: 55, hunger: 8 }, likes: { base: 0.8, yachter: 1.7, member: 1.4 } }),
  berrypatch: farm.play('Pick Your Own Berries', [4, 3], 12_000, 22, 'Strawberries by the basket. The rest goes to the kitchens.', { capacity: 10, care: 'grower', height: 0, scenery: 3, spots: [...row('stand', 4, -1.4, 1.4, 0.32), ...row('stand', 3, -1, 1, -0.48)], makes: { good: 'food', rate: 25, outdoors: true }, likes: { base: 0.7, vacationer: 1.6 }, gives: { fun: 42, hunger: 12 } }),
  maize: farm.play('Maize Maze', [5, 5], 15_000, 20, 'Seven dead ends and a tower to wave from.', { capacity: 18, open: true, care: 'grower', scenery: 2, likes: { base: 0.6, vacationer: 1.7 }, gives: { fun: 58, energy: -10 } }),
  ponypaddock: farm.play('Pony Paddock', [3, 3], 20_000, 38, 'First rides, led at a walk.', { capacity: 6, open: true, care: 'grower', likes: { base: 0.5, vacationer: 1.8 } }),
  hayrides: farm.play('Tractor Hayrides', [3, 2], 18_000, 26, 'Twelve on the trailer, once around the fields.', { capacity: 12, open: true, care: 'grower', uses: { fuel: 0.05 }, likes: { base: 0.6, vacationer: 1.7 } }),
  showring: farm.play('Country Show Ring', [5, 4], 44_000, 36, 'Prize cattle, sheepdogs and rosettes.', { top: 3, capacity: 16, care: 'grower', height: 0, spots: row('cheer', 6, -1.8, 1.8, 1.62), effects: [draw('farm', 0.06), does('crowd', 0.05)], gives: { fun: 58 } }),
  fairground: farm.play('Harvest Fairground', [6, 5], 92_000, 44, 'A big wheel, a carousel and toffee apples.', { top: 3, capacity: 34, open: true, height: 2.4, likes: { base: 0.8, vacationer: 1.8 }, gives: { fun: 80, energy: -8 }, effects: [draw('farm', 0.08)] }),
  balloons: farm.play('Hot Air Balloon Field', [4, 4], 62_000, 260, 'Up at dawn, breakfast in the basket.', { capacity: 6, stay: 18, open: true, height: 2.4, uses: { fuel: 0.4 }, likes: { base: 0.8, vacationer: 1.5, yachter: 1.6 }, gives: { fun: 95 } }),
  farmtable: farm.dine('Farm Table Restaurant', [3, 3], 40_000, 74, 'Tonight is whatever was picked today.', { top: 3, capacity: 14, spots: seats([-0.95, 0.95], [0, 1.05], [0.95, 0.95]) }),
  brewery: farm.dine('Brewery and Taproom', [3, 2], 38_000, 38, 'Brews for guests and fills the cellar.', { top: 3, capacity: 12, makes: { good: 'wine', rate: 25 }, gives: { hunger: 20, fun: 40 }, uses: { wine: 0.3 } }),
  distillery: farm.dine('Distillery', [3, 3], 64_000, 52, 'Copper stills and a tasting room.', { top: 3, capacity: 10, makes: { good: 'wine', rate: 30 }, gives: { fun: 48, hunger: 5 }, uses: { wine: 0.4 }, likes: { base: 0.8, yachter: 1.6, member: 1.4 } }),
  farmshop: farm.shop('Farm Shop', [2, 2], 14_000, 36, 'Cheese, jam and honey from the estate.', { capacity: 7, uses: { food: 0.6 } }),
  florist: farm.shop('Florist', [2, 1], 9_000, 30, 'Bouquets for rooms, weddings and apologies.', { capacity: 3, scenery: 4, uses: undefined }),
  winemerchant: farm.shop('Estate Wine Merchant', [2, 2], 28_000, 125, 'Your own label by the case.', { top: 3, capacity: 5, uses: { wine: 1.2 }, likes: { base: 0.7, yachter: 1.8, member: 1.4 } }),
  farmmarket: farm.shop("Farmers' Market", [4, 3], 26_000, 34, 'Eight stalls under striped cloth.', { top: 3, capacity: 16, open: true, uses: { food: 0.5 } }),
  greenhouse: farm.service('Great Glasshouse', [4, 2], 26_000, 0, 'Grows food all year, even in winter.', { care: 'grower', makes: { good: 'food', rate: 75 } }),
  orchard: farm.service('Orchard', [4, 4], 14_000, 0, 'Apples, pears and plums. Best in autumn.', { care: 'grower', height: 0, scenery: 5, makes: { good: 'food', rate: 80, outdoors: true } }),
  dairy: farm.service('Dairy and Creamery', [3, 2], 24_000, 0, 'Milk, butter and cheese every day.', { care: 'grower', makes: { good: 'food', rate: 65 }, effects: [fee('farm', 0.05)] }),
  farmvet: farm.service('Country Vet', [2, 2], 22_000, 0, 'Healthy animals and tidy paddocks. The farm needs less tending.', { effects: [care('farm', 0.25), draw('farm', 0.03)] }),
  apiary: farm.service('Apiary', [2, 2], 5_000, 0, 'Honey, and better crops next door.', { care: 'grower', height: 0, makes: { good: 'food', rate: 18, outdoors: true } }),
  bakery: farm.service('Bakery', [2, 2], 18_000, 0, 'Bread for every table on the estate.', { makes: { good: 'food', rate: 50 }, effects: [does('supply', 0.03), fee('farm', 0.04)] }),
  workshop: farm.service('Craft Workshop', [3, 2], 32_000, 0, 'Leather, wood and cloth goods for your shops.', { makes: { good: 'gear', rate: 22 } }),
  flowerfarm: farm.service('Cutting Garden', [3, 3], 12_000, 0, 'Fresh flowers in every hall. Guests notice.', { care: 'grower', height: 0, scenery: 7, effects: [does('welcome', 2), draw('farm', 0.03)] }),
  coldstore: farm.service('Cold Store', [3, 2], 20_000, 0, 'Room for more of every good.', { effects: [does('store', 300)] }),
  buyingoffice: farm.service('Buying Office', [2, 2], 28_000, 0, 'Buys for the whole estate at once, for less.', { top: 3, effects: [does('supply', 0.07)] }),
  energycentre: farm.service('Energy Centre', [3, 2], 54_000, 0, 'Heat and power made on site. Buildings cost less to run.', { top: 3, effects: [does('upkeep', 0.06)] }),
  solarfield: farm.service('Solar Field', [4, 3], 46_000, 0, 'Free power whenever the sun is out.', { effects: [does('upkeep', 0.05)], height: 0, care: null }),
  buildersyard: farm.service("Builders' Yard", [3, 3], 30_000, 0, 'Your own crew. Everything goes up faster.', { effects: [does('works', 0.25)], care: null }),
}

export type CatalogType = keyof typeof CATALOG
export const CATALOG_TYPES = Object.keys(CATALOG) as CatalogType[]
export const catalogEntry = (type: string): Entry | undefined => (Object.hasOwn(CATALOG, type) ? (CATALOG as Record<string, Entry>)[type] : undefined)
