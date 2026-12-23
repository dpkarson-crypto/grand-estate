import type { EventKind } from './EventManager'

export type TrophyShape = 'cup' | 'plate' | 'jug' | 'wave' | 'buck' | 'turkey' | 'bird' | 'shield'

export interface TrophyDef {
  name: string
  how: string
  shape: TrophyShape
  color: string
  /** Wall plaques hang, and everything else stands on a pedestal. */
  wall?: boolean
}

const GOLD = '#f2b632'
const SILVER = '#cfd6dc'

export const TROPHIES: Record<string, TrophyDef> = {
  birdie: { name: 'Birdie Bowl', how: 'Finish a golf hole under par', shape: 'plate', color: SILVER },
  ace: { name: 'Hole-in-One Jug', how: 'Hole out from the tee', shape: 'jug', color: GOLD },
  regatta: { name: 'Regatta Gold Cup', how: 'Win gold in a regatta', shape: 'cup', color: GOLD },
  tennisgrass: { name: 'Grass Court Championship Cup', how: 'Win a match on Championship Grass', shape: 'cup', color: GOLD },
  tennisclay: { name: 'Red Clay Championship Cup', how: 'Win a match on European Red Clay', shape: 'cup', color: '#e08a5a' },
  tennis: { name: 'Hardcourt Championship Plate', how: 'Win a match on the Hardcourt', shape: 'plate', color: SILVER },
  padel: { name: 'Padel Championship Plate', how: 'Win a match on the Padel Court', shape: 'plate', color: '#7cc7e8' },
  jetski: { name: 'Jet Ski Trials Trophy', how: 'Win gold in the jet ski slalom', shape: 'wave', color: '#35b8c9' },
  buck: { name: '10-Point Buck Plaque', how: 'Take a ten-point buck with a clean shot', shape: 'buck', color: '#8a5c33', wall: true },
  turkey: { name: 'Grand Slam Turkey Mount', how: 'Take a wild turkey', shape: 'turkey', color: '#6b4a34', wall: true },
  bird: { name: 'Marsh Limit Mount', how: 'Take three birds in one hunt', shape: 'bird', color: '#2f7a55', wall: true },
  clays: { name: 'Sporting Clays Gold Cup', how: 'Break 9 of 10 clays', shape: 'cup', color: GOLD },
}

const EVENT_TROPHIES: Record<EventKind, TrophyDef> = {
  golf: { name: 'Championship Jug', how: '', shape: 'jug', color: SILVER },
  regatta: { name: 'Championship Yacht Cup', how: '', shape: 'cup', color: SILVER },
  racket: { name: 'Championship Racket Plate', how: '', shape: 'plate', color: GOLD },
  watersports: { name: 'Championship Wave Trophy', how: '', shape: 'wave', color: GOLD },
  preserve: { name: 'Championship Antler Shield', how: '', shape: 'shield', color: GOLD, wall: true },
}

/** Tournament trophies are stored as event:kind:number. */
export function trophyDef(id: string): TrophyDef | null {
  if (Object.hasOwn(TROPHIES, id)) return TROPHIES[id]
  const kind = id.split(':')[1]
  return id.startsWith('event:') && Object.hasOwn(EVENT_TROPHIES, kind) ? EVENT_TROPHIES[kind as EventKind] : null
}
