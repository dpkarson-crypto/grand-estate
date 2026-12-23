import { CourseManager } from './CourseManager'
import { GolfRound } from './GolfRound'
import type { RoundPhase } from './GolfRound'
import { TerrainManager } from './TerrainManager'
import { CLUB_ORDER, OBJECT_DEFS, Surface } from './types'
import type { BrushSize, ClubId, Hole, Result, Tile, TileRect, Tool } from './types'
import { WorldRenderer } from './WorldRenderer'
import { History, captureWorld, parseWorld, restoreWorld, serializeWorld } from './WorldState'
import type { WorldState } from './WorldState'

export interface PlayView {
  holeId: number
  number: number
  par: number
  strokes: number
  yardsToPin: number
  lie: string
  club: ClubId
  phase: RoundPhase
  message: string
  pinPower: number | null
}

/** Immutable picture of the game for React. */
export interface GameView {
  tool: Tool | null
  brush: BrushSize
  holes: Hole[]
  hasTee: boolean
  hasPin: boolean
  notice: { id: number; text: string } | null
  canUndo: boolean
  canRedo: boolean
  play: PlayView | null
}

const SCULPT_REPEAT_MS = 90
const AUTOSAVE_KEY = 'grand-estate:autosave'
const DAMAGED_KEY = 'grand-estate:damaged-autosave'
const AUTOSAVE_DELAY_MS = 600
/** A second finger this soon after the first means a pinch, not an edit. */
const PINCH_GRACE_MS = 300
const BRUSHES: BrushSize[] = [1, 3, 5]

interface Point {
  x: number
  y: number
}

/** Connects input, simulation and renderer, and publishes view state to the UI. */
export class GameEngine {
  private readonly touches = new Map<number, Point>()
  private touchMode: 'none' | 'tool' | 'place' | 'pan' | 'aim' | 'pinch' | 'spent' = 'none'
  private aimBeforeTouch = 0
  private touchStartedAt = 0
  readonly terrain: TerrainManager
  readonly course: CourseManager
  readonly renderer: WorldRenderer
  round: GolfRound | null = null
  private tool: Tool | null = null
  private brush: BrushSize = 3
  private notice: GameView['notice'] = null
  private noticeTimer = 0
  private view!: GameView
  private readonly listeners = new Set<() => void>()
  private readonly abort = new AbortController()

  private pointer: { x: number; y: number } | null = null
  private hover: Tile | null = null
  private stroke: { target: number; tile: Tile; lastApplied: number; before: WorldState } | null = null
  private readonly history = new History()
  private saveTimer: number | null = null
  private saveFailed = false
  private panFrom: { x: number; y: number } | null = null
  private readonly turning = new Set<string>()
  private frame = 0
  private lastTime = 0

  constructor(container: HTMLElement) {
    this.terrain = new TerrainManager()
    this.course = new CourseManager(this.terrain)
    const resumed = this.resume()
    if (!resumed.ok) this.plantTrees(42)
    this.renderer = new WorldRenderer(container, this.terrain, this.course)
    this.publish()
    if (!resumed.ok && resumed.reason) this.say(resumed.reason)
    this.listen()
    this.frame = requestAnimationFrame(this.tick)
  }

  // ---- React store ----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getView = (): GameView => this.view

  // ---- Commands ----

  setTool(tool: Tool | null): void {
    this.endStroke()
    this.tool = tool
    this.publish()
  }

  setBrush(brush: BrushSize): void {
    this.brush = brush
    this.publish()
  }

  linkHole(): void {
    this.endStroke()
    const before = this.capture()
    const result = this.course.linkHole()
    this.recordEdit(before)
    this.say(result.ok ? `Hole ${this.course.holes.length} is ready to play` : result.reason)
    if (result.ok) this.setTool(null)
  }

  unlinkHole(id: number): void {
    this.endStroke()
    const before = this.capture()
    this.course.unlinkHole(id)
    this.recordEdit(before)
    this.publish()
  }

  undo(): void {
    this.stepHistory('undo')
  }

  redo(): void {
    this.stepHistory('redo')
  }

  /** The current course as save file text. */
  exportSave(): string {
    this.endStroke()
    return serializeWorld(this.capture())
  }

  /** Replace the course with a save file. The old course stays one undo away. */
  importSave(text: string): void {
    if (this.round) return
    this.endStroke()
    try {
      const world = parseWorld(text)
      const before = this.capture()
      restoreWorld(world, this.terrain, this.course, false)
      this.recordEdit(before)
      // Best scores alone may differ, which is not an edit but still needs saving.
      this.scheduleSave()
      this.say('Course loaded. Undo brings back the last one')
    } catch (error) {
      this.say(error instanceof Error ? error.message : 'That file could not be read')
    }
  }

  newIsland(): void {
    if (this.round) return
    this.endStroke()
    const before = this.capture()
    const seed = 1 + Math.floor(Math.random() * 1e6)
    this.terrain.generate(seed)
    this.course.restore([], [], false)
    this.plantTrees(seed)
    this.recordEdit(before)
    this.say('New island. Undo brings back the last one')
  }

  playHole(id: number): void {
    this.endStroke()
    const index = this.course.holes.findIndex((h) => h.id === id)
    const hole = this.course.holes[index]
    const tee = hole && this.course.objects.get(hole.teeId)
    const pin = hole && this.course.objects.get(hole.pinId)
    if (!hole || !tee || !pin) return
    this.tool = null
    this.turning.clear()
    this.round = new GolfRound(hole, index + 1, this.terrain, this.course.centerOf(tee), this.course.centerOf(pin), this.course.obstacles())
    this.renderer.setCursor(null)
    this.renderer.resetGolfer()
    this.frameShot(this.round)
    this.publish()
  }

  exitPlay(): void {
    this.round = null
    this.publish()
  }

  setClub(club: ClubId): void {
    this.round?.setClub(club)
    this.publish()
  }

  swing(): void {
    this.round?.press()
    this.publish()
  }

  /** Start or stop turning the aim while a button is held. */
  holdTurn(direction: 'left' | 'right', held: boolean): void {
    const key = direction === 'left' ? 'arrowleft' : 'arrowright'
    if (held) this.turning.add(key)
    else this.turning.delete(key)
  }

  rotateCamera(quarterTurns: number): void {
    this.renderer.rotate(quarterTurns)
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    clearTimeout(this.noticeTimer)
    this.endStroke()
    this.saveNow()
    this.abort.abort()
    this.listeners.clear()
    this.renderer.dispose()
  }

  // ---- Loop ----

  private tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick)
    const dt = Math.min((now - this.lastTime) / 1000, 0.05)
    this.lastTime = now
    if (this.round) this.updateRound(this.round, dt)
    else this.updateBuild(now)
    this.renderer.render(this.round)
  }

  private updateRound(round: GolfRound, dt: number): void {
    const left = this.turning.has('arrowleft') || this.turning.has('a')
    const right = this.turning.has('arrowright') || this.turning.has('d')
    if (left !== right) round.turn((right ? 1 : -1) * dt * 0.7)

    const phase = round.phase
    const event = round.update(dt)
    // A disabled button never sends its release, so drop held turns once aiming ends.
    if (!round.canAim) this.turning.clear()
    if (event === 'strike') this.renderer.clearTrail()
    if (event === 'splash') this.renderer.startSplash(round.sim.ball.x, round.sim.ball.z)
    if (event === 'holed') {
      this.course.recordScore(round.hole.id, round.strokes)
      this.scheduleSave()
    }
    if (event === 'next') {
      this.renderer.clearTrail()
      this.frameShot(round)
    }
    if (event || round.phase !== phase || round.yardsToPin !== this.view.play?.yardsToPin) this.publish()
  }

  /** Show the ball and the shot ahead, zooming in as the pin gets closer. */
  private frameShot(round: GolfRound): void {
    const { ball } = round.sim
    const reach = Math.min(round.tilesToPin, round.rangeOf(round.club))
    this.renderer.lookAt(ball.x + Math.cos(round.aim) * reach * 0.4, ball.z + Math.sin(round.aim) * reach * 0.4, Math.min(20, Math.max(5, reach * 0.8)))
  }

  private updateBuild(now: number): void {
    const hit = this.pointer && !this.panFrom ? this.renderer.pick(this.pointer.x, this.pointer.y) : null
    this.hover = hit?.tile ?? null
    if (this.stroke && this.hover) {
      const moved = this.hover.x !== this.stroke.tile.x || this.hover.z !== this.stroke.tile.z
      const repeats = this.tool?.kind === 'sculpt' && now - this.stroke.lastApplied > SCULPT_REPEAT_MS
      if (repeats || (moved && this.tool?.kind !== 'sculpt')) {
        this.stroke.tile = this.hover
        this.stroke.lastApplied = now
        this.applyTool(this.hover, false)
      }
    }
    if (!this.hover) {
      this.renderer.setCursor(null)
      return
    }
    const tool = this.tool
    if (tool?.kind === 'place') {
      this.renderer.setCursor(this.course.footprint(tool.object, this.hover), this.course.canPlace(tool.object, this.hover).ok ? 'valid' : 'invalid')
    } else {
      this.renderer.setCursor(this.brushRect(this.hover), tool ? 'valid' : 'neutral')
    }
  }

  private brushRect(tile: Tile): TileRect {
    return this.terrain.brush(tile, this.tool ? this.brush : 1)
  }

  private applyTool(tile: Tile, first: boolean): void {
    const tool = this.tool
    if (!tool) return
    let result: Result = { ok: true }
    if (tool.kind === 'sculpt') {
      const target = this.stroke?.target ?? 0
      result = this.course.editTerrain(() => this.terrain.sculpt(tool.op, this.brushRect(tile), target))
    } else if (tool.kind === 'paint') {
      this.terrain.paint(this.brushRect(tile), tool.surface)
    } else if (tool.kind === 'bulldoze') {
      this.course.clear(this.brushRect(tile))
    } else {
      // Dragging plants rows of trees. Everything else is placed one click at a time.
      const isTree = !OBJECT_DEFS[tool.object].protected
      if (!first && !isTree) return
      result = this.course.place(tool.object, tile)
      if (!result.ok && !first) return
      if (result.ok && tool.object === 'pin' && this.terrain.tileSurface(tile.x, tile.z) !== Surface.Green) {
        this.say('Paint a Putting Green around the pin so putts roll true')
      }
    }
    if (!result.ok) this.say(result.reason)
    this.publish()
  }

  // ---- Input ----

  private listen(): void {
    const { canvas } = this.renderer
    const options = { signal: this.abort.signal }

    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options)
    canvas.addEventListener('pointerdown', (e) => (e.pointerType === 'touch' ? this.onTouchDown(e) : this.onPointerDown(e)), options)
    canvas.addEventListener('pointermove', (e) => (e.pointerType === 'touch' ? this.onTouchMove(e) : this.onPointerMove(e)), options)
    canvas.addEventListener('pointerleave', () => (this.pointer = null), options)
    const release = () => {
      this.endStroke()
      this.panFrom = null
      canvas.style.cursor = ''
    }
    canvas.addEventListener('pointerup', (e) => (e.pointerType === 'touch' ? this.onTouchEnd(e, true) : release()), options)
    canvas.addEventListener('pointercancel', (e) => (e.pointerType === 'touch' ? this.onTouchEnd(e, false) : release()), options)
    // Safari zooms the whole page on a pinch unless this is stopped.
    document.addEventListener('gesturestart', (e) => e.preventDefault(), options)
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY
        this.renderer.zoomBy(Math.exp(Math.max(-200, Math.min(200, pixels)) * 0.0013), e.clientX, e.clientY)
      },
      { ...options, passive: false },
    )
    window.addEventListener('pagehide', () => this.saveNow(), options)
    document.addEventListener('visibilitychange', () => document.hidden && this.saveNow(), options)
    window.addEventListener('keydown', (e) => this.onKeyDown(e), options)
    window.addEventListener('keyup', (e) => this.turning.delete(e.key.toLowerCase()), options)
    window.addEventListener(
      'blur',
      () => {
        this.turning.clear()
        this.touches.clear()
        this.touchMode = 'none'
        release()
      },
      options,
    )
  }

  private onPointerDown(e: PointerEvent): void {
    const { canvas } = this.renderer
    canvas.setPointerCapture(e.pointerId)
    this.pointer = { x: e.clientX, y: e.clientY }
    if (e.button === 2 || e.button === 1) {
      e.preventDefault()
      this.panFrom = this.pointer
      this.endStroke()
      canvas.style.cursor = 'grabbing'
      return
    }
    if (e.button !== 0) return
    const hit = this.renderer.pick(e.clientX, e.clientY)
    if (!hit) return
    if (this.round) {
      this.round.aimAt(hit.x, hit.z)
      return
    }
    this.beginStroke(hit.tile)
  }

  private beginStroke(tile: Tile): void {
    if (!this.tool) return
    this.endStroke()
    this.stroke = {
      target: this.terrain.tileHeight(tile.x, tile.z),
      tile,
      lastApplied: performance.now(),
      before: this.capture(),
    }
    this.applyTool(tile, true)
  }

  // One finger uses the tool, aims, or moves the map when no tool is picked.
  // Two fingers always move and zoom the map.

  private onTouchDown(e: PointerEvent): void {
    const point = { x: e.clientX, y: e.clientY }
    this.renderer.canvas.setPointerCapture(e.pointerId)
    this.touches.set(e.pointerId, point)
    if (this.touches.size === 2) {
      this.cancelTouch(e.timeStamp)
      this.touchMode = 'pinch'
    }
    if (this.touches.size > 1) return
    // Event times are when the finger landed, so slow frames do not stretch the gap.
    this.touchStartedAt = e.timeStamp

    const hit = this.renderer.pick(point.x, point.y)
    if (this.round) {
      this.touchMode = 'aim'
      this.aimBeforeTouch = this.round.aim
      if (hit) this.round.aimAt(hit.x, hit.z)
    } else if (!this.tool) {
      this.touchMode = 'pan'
    } else {
      this.pointer = point
      // Buildings go down when the finger lifts, so the outline can be lined up first.
      this.touchMode = this.tool.kind === 'place' && OBJECT_DEFS[this.tool.object].protected ? 'place' : 'tool'
      if (this.touchMode === 'tool' && hit) this.beginStroke(hit.tile)
    }
  }

  private onTouchMove(e: PointerEvent): void {
    const last = this.touches.get(e.pointerId)
    if (!last) return
    const point = { x: e.clientX, y: e.clientY }
    const before = pinchOf(this.touches)
    this.touches.set(e.pointerId, point)
    if (this.touchMode === 'pan') {
      this.renderer.pan(point.x - last.x, point.y - last.y)
    } else if (this.touchMode === 'pinch') {
      const after = pinchOf(this.touches)
      this.renderer.pan(after.x - before.x, after.y - before.y)
      this.renderer.zoomBy(before.spread / after.spread, after.x, after.y, true)
    } else if (this.touchMode === 'aim') {
      const hit = this.renderer.pick(point.x, point.y)
      if (hit) this.round?.aimAt(hit.x, hit.z)
    } else if (this.touchMode !== 'spent') {
      this.pointer = point
    }
  }

  private onTouchEnd(e: PointerEvent, lifted: boolean): void {
    if (!this.touches.delete(e.pointerId)) return
    if (this.touchMode === 'place' && lifted) {
      const hit = this.renderer.pick(e.clientX, e.clientY)
      if (hit) this.beginStroke(hit.tile)
    }
    this.endStroke()
    this.pointer = null
    // After a pinch, the finger still down does nothing until it lifts too.
    this.touchMode = this.touches.size ? 'spent' : 'none'
  }

  /** Drop what the first finger began once a second finger shows it was a pinch. */
  private cancelTouch(now: number): void {
    if (this.touchMode === 'aim' && this.round?.canAim) this.round.aim = this.aimBeforeTouch
    if (this.stroke && now - this.touchStartedAt < PINCH_GRACE_MS) {
      restoreWorld(this.stroke.before, this.terrain, this.course)
      this.stroke = null
      this.publish()
    }
    this.endStroke()
    this.pointer = null
  }

  private onPointerMove(e: PointerEvent): void {
    this.pointer = { x: e.clientX, y: e.clientY }
    if (this.panFrom) {
      this.renderer.pan(e.clientX - this.panFrom.x, e.clientY - this.panFrom.y)
      this.panFrom = this.pointer
    } else if (this.round && e.buttons & 1) {
      const hit = this.renderer.pick(e.clientX, e.clientY)
      if (hit) this.round.aimAt(hit.x, hit.z)
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const key = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      e.preventDefault()
      if (key === 'y' || e.shiftKey) this.redo()
      else this.undo()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (!e.repeat && (key === 'q' || key === 'e')) this.rotateCamera(key === 'q' ? 1 : -1)

    if (this.round) {
      if (key === ' ') {
        // Drop focus so the space bar does not also press a focused button.
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur()
        if (!e.repeat) this.swing()
      } else if (['arrowleft', 'arrowright', 'a', 'd'].includes(key)) {
        e.preventDefault()
        this.turning.add(key)
      } else if (key === 'escape') this.exitPlay()
      else if (CLUB_ORDER[Number(key) - 1]) this.setClub(CLUB_ORDER[Number(key) - 1])
      return
    }
    if (key === 'escape') this.setTool(null)
    else if (BRUSHES[Number(key) - 1]) this.setBrush(BRUSHES[Number(key) - 1])
  }

  // ---- History and saving ----

  private capture(): WorldState {
    return captureWorld(this.terrain, this.course)
  }

  /** Close the current drag, so one press and release is one undo step. */
  private endStroke(): void {
    if (!this.stroke) return
    const { before } = this.stroke
    this.stroke = null
    this.recordEdit(before)
    this.publish()
  }

  private recordEdit(before: WorldState): void {
    if (this.history.record(before, this.capture())) this.scheduleSave()
  }

  private stepHistory(direction: 'undo' | 'redo'): void {
    if (this.round) return
    this.endStroke()
    const state = this.history[direction](this.capture())
    if (!state) return
    restoreWorld(state, this.terrain, this.course)
    this.scheduleSave()
    this.publish()
  }

  private plantTrees(seed: number): void {
    let s = seed
    this.course.plantStarterTrees(() => (s = (s * 48271) % 2147483647) / 2147483647)
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => this.saveNow(), AUTOSAVE_DELAY_MS)
  }

  /** Write any pending autosave. Does nothing when the course is already saved. */
  private saveNow(): void {
    if (this.saveTimer === null) return
    clearTimeout(this.saveTimer)
    this.saveTimer = null
    try {
      localStorage.setItem(AUTOSAVE_KEY, serializeWorld(this.capture()))
      this.saveFailed = false
    } catch {
      // Warn once per run of failures instead of after every edit.
      if (!this.saveFailed) this.say('Autosave is not working here. Use Save to keep your course')
      this.saveFailed = true
    }
  }

  /** Load the autosave. A damaged one is set aside, not overwritten. */
  private resume(): Result {
    let text: string | null = null
    try {
      text = localStorage.getItem(AUTOSAVE_KEY)
      if (!text) return { ok: false, reason: '' }
      restoreWorld(parseWorld(text), this.terrain, this.course, false)
      return { ok: true }
    } catch {
      if (!text) return { ok: false, reason: '' }
      try {
        localStorage.setItem(DAMAGED_KEY, text)
      } catch {
        // Storage is full or blocked. There is nowhere to keep a copy.
      }
      return { ok: false, reason: 'Your last course could not be opened, so this is a new island' }
    }
  }

  // ---- View state ----

  private say(text: string): void {
    if (this.notice?.text !== text) this.notice = { id: (this.notice?.id ?? 0) + 1, text }
    clearTimeout(this.noticeTimer)
    this.noticeTimer = window.setTimeout(() => {
      this.notice = null
      this.publish()
    }, 2800)
    this.publish()
  }

  private publish(): void {
    const { tee, pin } = this.course.unlinked()
    const r = this.round
    this.view = {
      tool: this.tool,
      brush: this.brush,
      holes: this.course.holes.map((h) => ({ ...h })),
      hasTee: tee !== null,
      hasPin: pin !== null,
      notice: this.notice,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      play: r && {
        holeId: r.hole.id,
        number: r.number,
        par: r.hole.par,
        strokes: r.strokes,
        yardsToPin: r.yardsToPin,
        lie: r.lieName,
        club: r.club,
        phase: r.phase,
        message: r.message,
        pinPower: r.pinPower,
      },
    }
    for (const listener of this.listeners) listener()
  }
}

/** Midpoint of the first two fingers and the distance between them. */
function pinchOf(touches: Map<number, Point>): Point & { spread: number } {
  const [a, b = a] = touches.values()
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }
}
