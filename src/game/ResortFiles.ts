import { TERRAINS } from './Landforms'
import type { Land } from './Landforms'

/** The player's resorts, each kept in its own file in the browser. Knows nothing of what is inside a file. */

/** Browsers allow a site about 5 MB. This many full resorts fit with room to spare, even in Safari. */
export const MAX_FILES = 12
export const MAX_NAME = 32

export interface FileInfo {
  id: string
  name: string
  land: Land
  /** When it was last played, in milliseconds. */
  played: number
  day: number
  cash: number
  stars: number
  holes: number
  /** A small map, as text. Empty for files from before there were any. */
  map: string
}

export type FileFacts = Omit<FileInfo, 'id' | 'name' | 'played'>
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const INDEX = 'grand-estate:resorts'
const CURRENT = 'grand-estate:current'
const FILE = 'grand-estate:resort:'

export class ResortFiles {
  private readonly store: Store

  constructor(store: Store) {
    this.store = store
  }

  /** Every resort, most recently played first. */
  list(): FileInfo[] {
    const known = new Map<string, FileInfo>()
    try {
      const index: unknown = JSON.parse(this.store.getItem(INDEX) ?? '[]')
      if (Array.isArray(index)) for (const f of index) if (valid(f)) known.set(f.id, f)
    } catch {
      // The index can be lost. The files name themselves below.
    }
    const out: FileInfo[] = []
    for (let i = 0; i < this.store.length; i++) {
      const key = this.store.key(i)
      if (!key?.startsWith(FILE)) continue
      const id = key.slice(FILE.length)
      out.push(known.get(id) ?? { id, name: 'Recovered resort', land: { kind: 'islands', seed: 7 }, played: 0, day: 0, cash: 0, stars: 0, holes: 0, map: '' })
    }
    return out.sort((a, b) => b.played - a.played || a.id.localeCompare(b.id))
  }

  /** The resort that is open, or was when the page closed. */
  get current(): string | null {
    const id = this.store.getItem(CURRENT)
    return id && this.store.getItem(FILE + id) !== null ? id : null
  }

  set current(id: string | null) {
    if (id) this.store.setItem(CURRENT, id)
    else this.store.removeItem(CURRENT)
  }

  read(id: string): string | null {
    return this.store.getItem(FILE + id)
  }

  /** Save a resort. Throws when the browser has no room, and leaves the last save as it was. */
  write(id: string, text: string, facts: FileFacts, now = Date.now()): void {
    this.store.setItem(FILE + id, text)
    const files = this.list()
    const file = files.find((f) => f.id === id)!
    Object.assign(file, facts, { played: now })
    this.keep(files)
  }

  /** Start a new file. Throws when there is no room. */
  create(name: string, text: string, facts: FileFacts, now = Date.now()): string {
    const files = this.list()
    if (files.length >= MAX_FILES) throw new Error(`There is room for ${MAX_FILES} resorts. Delete one first`)
    let id = now.toString(36)
    while (files.some((f) => f.id === id)) id += 'x'
    this.store.setItem(FILE + id, text)
    try {
      this.keep([...files, { ...facts, id, name: this.freeName(name), played: now }])
    } catch (error) {
      this.store.removeItem(FILE + id)
      throw error
    }
    return id
  }

  rename(id: string, name: string): void {
    const files = this.list()
    const file = files.find((f) => f.id === id)
    if (!file || !tidy(name) || tidy(name) === file.name) return
    file.name = this.freeName(name, id)
    this.keep(files)
  }

  remove(id: string): void {
    this.store.removeItem(FILE + id)
    this.keep(this.list().filter((f) => f.id !== id))
    if (this.store.getItem(CURRENT) === id) this.current = null
  }

  /** A name no other resort has. */
  freeName(name: string, except?: string): string {
    const base = tidy(name) || 'My Resort'
    const taken = new Set(this.list().filter((f) => f.id !== except).map((f) => f.name))
    if (!taken.has(base)) return base
    for (let i = 2; ; i++) {
      const next = `${base.slice(0, MAX_NAME - 4)} ${i}`
      if (!taken.has(next)) return next
    }
  }

  private keep(files: FileInfo[]): void {
    this.store.setItem(INDEX, JSON.stringify(files))
  }
}

const tidy = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)

function valid(f: unknown): f is FileInfo {
  if (typeof f !== 'object' || f === null) return false
  const v = f as Record<string, unknown>
  const land = v.land as Partial<Land> | null | undefined
  return typeof v.id === 'string' && typeof v.name === 'string' && typeof v.map === 'string' && ['played', 'day', 'cash', 'stars', 'holes'].every((k) => Number.isFinite(v[k])) && typeof land === 'object' && land !== null && Object.hasOwn(TERRAINS, land.kind ?? '')
}

/** The browser's storage, or a stand-in that forgets when the page closes if storage is blocked. */
export function browserStore(): Store {
  try {
    localStorage.getItem(INDEX)
    return localStorage
  } catch {
    const kept = new Map<string, string>()
    return {
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => void kept.set(k, v),
      removeItem: (k) => void kept.delete(k),
      key: (i) => [...kept.keys()][i] ?? null,
      get length() {
        return kept.size
      },
    }
  }
}

/** What came before resort files: one autosave and three numbered slots. */
const OLD = [['grand-estate:autosave', 'My Estate'], ...[1, 2, 3].map((n) => [`grand-estate:slot:${n}`, `Saved Estate ${n}`])]

/**
 * Turn saves from the older version into resort files. An old save goes only once its new file can be read back.
 * Anything that cannot be converted stays where it is.
 */
export function adoptOldSaves(files: ResortFiles, store: Store, convert: (text: string) => { text: string; facts: FileFacts }): void {
  let when = Date.now()
  let first: string | null = null
  for (const [key, name] of OLD) {
    const old = store.getItem(key)
    if (!old) continue
    try {
      const { text, facts } = convert(old)
      const id = files.create(name, text, facts, when--)
      if (files.read(id) !== text) continue
      store.removeItem(key)
      first ??= id
    } catch {
      // Damaged, or no room.
    }
  }
  if (first && !files.current) files.current = first
  if (first) store.removeItem('grand-estate:slots')
}
