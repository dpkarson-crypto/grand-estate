import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { GolfRound } from './GolfRound'
import type { TerrainManager } from './TerrainManager'
import type { Guest, Person, Rally } from './AgentManager'
import { COURT_HALF, rallyBall } from './AgentManager'
import { Daylight } from './Daylight'
import { SLIP_TERMS } from './GameBalanceConfig'
import type { BoatKind, MarinaManager } from './MarinaManager'
import type { SailingSimulator } from './SailingSimulator'
import { MIN_BUOYS } from './SailingSimulator'
import { LAMP, box, cylinder, modelMaterial, night, part } from './modelParts'
import { BoatYard, MODELS, golferModel, pierGeometry, pinModel } from './meshes'
import type { BoatModel } from './meshes'
import type { MiniScene } from './MiniGames'
import { FoamRenderer } from './FoamRenderer'
import { PeopleRenderer } from './PeopleRenderer'
import { padelPanes } from './sportMeshes'
import { glowMaterial, skyMaterial, surfacePalette, terrainMaterial, waterMaterial } from './shaders'
import type { TerrainUniforms } from './shaders'
import { GRID, OBJECT_DEFS, Surface, VERTS, isSlip } from './types'
import type { Hole, PlacedObject, Tile, TileRect } from './types'

/** atan(1/√2): the elevation at which a cube's three faces look equal. */
const ELEVATION = Math.atan(1 / Math.SQRT2)
const CAMERA_DISTANCE = 300
const MIN_ZOOM = 5
const MAX_ZOOM = 58
const FOCUS_HEIGHT = 1
const SKIRT_BOTTOM = -6
const BALL_RADIUS = 0.085
const MAX_CURSOR_TILES = 40
const MAX_FLOATERS = 14
const FLOATER_SECONDS = 1.4
const TRAIL_POINTS = 600
/** A lens this narrow looks the same as the flat map camera. */
const FLAT_FOV = 1.2
/** Open sea by day, in linear light. */
const DEEP = new THREE.Color('#1c84ae')

export type CursorTone = 'neutral' | 'valid' | 'invalid'
const CURSOR_COLORS: Record<CursorTone, string> = { neutral: '#ffffff', valid: '#fff27a', invalid: '#ff4d4d' }

type ModelType = keyof typeof MODELS

/** What to draw this frame besides the land and buildings. */
export interface Frame {
  round: GolfRound | null
  sail: { boat: SailingSimulator; slipId: number; flogging: boolean } | null
  guests: readonly Guest[]
  staff: readonly Person[]
  rallies: Iterable<Rally>
  /** Time of day in hours. */
  hour: number
  mini: MiniScene | null
}

/** A close perspective view for the mini-games. The camera eases between this and the map. */
export interface Shot {
  /** What the camera looks at. */
  x: number
  y: number
  z: number
  /** From the target to the camera, clockwise from +x. */
  azimuth: number
  elevation: number
  distance: number
  fov: number
  /** Follow without easing, for aiming. */
  rigid?: boolean
}

interface Floater {
  element: HTMLSpanElement
  x: number
  z: number
  age: number
}

interface LinkView {
  line: THREE.Line
  label: THREE.Sprite
}

/** Draws the world from simulation data. Reads game state and never changes it. */
export class WorldRenderer {
  readonly canvas: HTMLCanvasElement
  private readonly gl: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 800)
  private readonly raycaster = new THREE.Raycaster()
  private readonly container: HTMLElement
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly resizeObserver: ResizeObserver
  private readonly timer = new THREE.Timer()

  // Camera rig. Values ease toward their goals every frame.
  private readonly focus = new THREE.Vector3(GRID / 2, FOCUS_HEIGHT, GRID / 2)
  private readonly focusGoal = this.focus.clone()
  private zoom = 36
  private zoomGoal = 36
  /** Pixels at the bottom of the screen covered by panels. The view centres on what is left. */
  private inset = 0
  private insetGoal = 0
  /** Radius last asked of lookAt, kept while the panel below changes size. Null once the player zooms. */
  private framed: number | null = null
  private azimuth = (Math.PI * 3) / 4
  private azimuthGoal = this.azimuth

  private readonly ground: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  private readonly skirt: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  private readonly water: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly heightTexture: THREE.DataTexture
  private readonly surfaceTexture: THREE.DataTexture
  private readonly uniforms: TerrainUniforms
  private seenHeights = -1
  private seenSurfaces = -1
  private seenCourse = -1

  private readonly cursor: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
  private readonly instanced: Record<ModelType, THREE.InstancedMesh>
  /** Object ids in instance order, for picking. */
  private readonly instanceIds = new Map<THREE.Object3D, number[]>()
  private readonly piers: THREE.InstancedMesh
  private readonly panes: THREE.InstancedMesh
  private readonly lanterns: THREE.InstancedMesh
  private readonly pools: THREE.InstancedMesh
  private readonly rallyBalls: THREE.InstancedMesh
  private readonly people: PeopleRenderer
  private readonly daylight: Daylight
  private readonly sky: THREE.Mesh
  private readonly eye = new THREE.PerspectiveCamera(50, 1, 0.1, 2000)
  /** 0 on the map and 1 fully in a close-up. */
  private closeness = 0
  private shot: Shot | null = null
  private close: Shot | null = null
  private readonly yard = new BoatYard()
  private readonly boatGroup = new THREE.Group()
  private readonly boats = new Map<string, { kind: BoatKind; model: BoatModel; seen: boolean }>()
  private readonly marina: MarinaManager
  private readonly regatta = new THREE.Group()
  private readonly nextGate: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly gateArrow: THREE.Mesh
  private readonly gates = new THREE.Group()
  private readonly foam = new FoamRenderer()
  private readonly floaters: Floater[] = []
  private readonly chart = { value: 0 }
  private chartGoal = 0
  private savedView: { focus: THREE.Vector3; zoom: number } | null = null
  private readonly pinGroup = new THREE.Group()
  private readonly pinKit = pinModel()
  private readonly flags: THREE.Object3D[] = []
  private readonly links: LinkView[] = []
  private readonly linkGroup = new THREE.Group()

  private readonly play = new THREE.Group()
  private readonly golfer = golferModel()
  private readonly ball: THREE.Mesh
  private readonly aimArrow = new THREE.Group()
  private readonly landing: THREE.Mesh
  private readonly trail: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>
  private trailCount = 0
  private readonly splash: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private splashAge = Infinity
  private swingAngle = 0

  constructor(container: HTMLElement, terrain: TerrainManager, course: CourseManager, marina: MarinaManager) {
    this.container = container
    this.terrain = terrain
    this.course = course
    this.marina = marina

    this.gl = new THREE.WebGLRenderer({ antialias: true })
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.canvas = this.gl.domElement
    this.canvas.style.display = 'block'
    this.canvas.style.touchAction = 'none'
    container.appendChild(this.canvas)
    // Phones have less graphics memory, and their small screens hide the difference.
    this.daylight = new Daylight(this.scene, window.matchMedia('(pointer: coarse)').matches ? 2048 : 4096)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skyMaterial({ value: this.daylight.air }))
    this.sky.renderOrder = -10
    this.sky.frustumCulled = false
    this.scene.add(this.sky)
    this.scene.background = new THREE.Color('#1c84ae')

    this.surfaceTexture = new THREE.DataTexture(new Uint8Array(GRID * GRID), GRID, GRID, THREE.RedFormat, THREE.UnsignedByteType)
    this.surfaceTexture.unpackAlignment = 1
    this.heightTexture = new THREE.DataTexture(new Uint16Array(VERTS * VERTS), VERTS, VERTS, THREE.RedFormat, THREE.HalfFloatType)
    this.heightTexture.unpackAlignment = 1
    this.heightTexture.magFilter = this.heightTexture.minFilter = THREE.LinearFilter

    this.uniforms = { uSurface: { value: this.surfaceTexture }, uPalette: { value: surfacePalette() }, uGrid: { value: 0.07 } }
    this.ground = new THREE.Mesh(gridGeometry(), terrainMaterial(this.uniforms))
    this.ground.castShadow = this.ground.receiveShadow = true
    this.skirt = new THREE.Mesh(skirtGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), waterMaterial(this.heightTexture, this.chart, { value: this.daylight.sea }))
    this.water.position.set(GRID / 2, 0, GRID / 2)
    this.water.renderOrder = 1
    this.scene.add(this.ground, this.skirt, this.water)

    const cursorGeometry = new THREE.BufferGeometry()
    cursorGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CURSOR_TILES * 8 * 3), 3))
    this.cursor = new THREE.LineSegments(cursorGeometry, new THREE.LineBasicMaterial({ transparent: true, depthTest: false }))
    this.cursor.frustumCulled = false
    this.cursor.renderOrder = 5
    this.cursor.visible = false
    this.scene.add(this.cursor)

    this.instanced = Object.fromEntries(
      Object.entries(MODELS).map(([type, build]) => {
        const [w, d] = OBJECT_DEFS[type as ModelType].size
        return [type, this.addInstanced(build(), Math.ceil((GRID * GRID) / (w * d)))]
      }),
    ) as Record<ModelType, THREE.InstancedMesh>
    this.piers = this.addInstanced(pierGeometry(), GRID * GRID)
    this.scene.add(this.pinGroup, this.linkGroup, this.boatGroup, this.regatta, this.gates, this.foam.mesh)

    this.people = new PeopleRenderer(container, (x, z) => terrain.groundAt(x, z) + courtLift(course, x, z))
    this.scene.add(this.people.group)

    this.panes = this.addInstanced(padelPanes(), 400)
    this.panes.material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false })
    this.panes.castShadow = false
    this.panes.renderOrder = 2
    this.lanterns = this.addInstanced(
      mergeGeometries([part(cylinder(0.025, 0.03, 0.55, 6), '#3a3f45', { at: [0, 0.27, 0] }), part(box(0.11, 0.13, 0.11), LAMP, { at: [0, 0.6, 0] }), part(box(0.15, 0.03, 0.15), '#3a3f45', { at: [0, 0.68, 0] })]),
      GRID * GRID,
    )
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glowMaterial(night), GRID * GRID)
    this.pools.frustumCulled = false
    this.pools.renderOrder = 2
    this.rallyBalls = this.addInstanced(new THREE.IcosahedronGeometry(1, 1), 200)
    this.rallyBalls.material = new THREE.MeshBasicMaterial({ color: '#eaff3b' })
    this.rallyBalls.castShadow = false
    this.scene.add(this.pools)

    this.nextGate = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 1.7, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, depthWrite: false }),
    )
    this.gateArrow = new THREE.Mesh(arrowGeometry(), new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.9, depthTest: false }))
    this.nextGate.renderOrder = 3
    this.gateArrow.renderOrder = 6
    this.nextGate.visible = this.gateArrow.visible = false
    this.scene.add(this.nextGate, this.gateArrow)

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 16, 12), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555' }))
    this.ball.castShadow = true
    const arrowMaterial = new THREE.MeshBasicMaterial({ color: '#ffe14d', depthTest: false, transparent: true, opacity: 0.92, side: THREE.DoubleSide })
    this.aimArrow.add(new THREE.Mesh(arrowGeometry(), arrowMaterial))
    this.landing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.46, 32).rotateX(-Math.PI / 2), arrowMaterial)
    this.aimArrow.children[0].renderOrder = this.landing.renderOrder = 6
    const trailGeometry = new THREE.BufferGeometry()
    trailGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3))
    this.trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }))
    this.trail.frustumCulled = false
    this.splash = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false }),
    )
    this.splash.renderOrder = 6
    this.splash.visible = false
    this.play.add(this.ball, this.aimArrow, this.landing, this.trail, this.splash, this.golfer.root)
    this.golfer.root.scale.setScalar(1.3)
    this.play.visible = false
    this.scene.add(this.play)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()
    // Narrow screens start further out, so the island still fits.
    this.zoom = this.zoomGoal = 36 / this.fit
    // Phones drop the graphics context in the background, and the shadow map with it.
    this.canvas.addEventListener('webglcontextrestored', () => (this.gl.shadowMap.needsUpdate = true))
  }

  // ---- Camera ----

  setBottomInset(pixels: number): void {
    this.insetGoal = pixels
    if (this.framed !== null) this.zoomGoal = this.framed / this.fit
  }

  /** Smaller side of the uncovered view as a fraction of its height, at most 1. */
  private get fit(): number {
    const { clientWidth: w, clientHeight: h } = this.container
    return Math.max(0.25, Math.min(w, h - this.insetGoal, h) / Math.max(1, h))
  }

  /** The camera in use. */
  private get view(): THREE.Camera {
    return this.closeness > 0 ? this.eye : this.camera
  }

  /** Direction from the camera through a point on screen, or through the middle of the clear view. */
  ray(clientX?: number, clientY?: number): { origin: THREE.Vector3; direction: THREE.Vector3 } {
    const rect = this.canvas.getBoundingClientRect()
    const x = clientX ?? rect.left + rect.width / 2
    const y = clientY ?? rect.top + (rect.height - this.inset) / 2
    this.raycaster.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2), this.view)
    return { origin: this.raycaster.ray.origin.clone(), direction: this.raycaster.ray.direction.clone() }
  }

  /** Half the height of the map view in tiles. */
  get mapZoom(): number {
    return this.zoom
  }

  get center(): { x: number; z: number } {
    return { x: this.focus.x, z: this.focus.z }
  }

  rotate(quarterTurns: number): void {
    this.azimuthGoal += (quarterTurns * Math.PI) / 2
  }

  /** Move the map with the pointer, by a drag measured in CSS pixels. */
  pan(dx: number, dy: number): void {
    const unitsPerPixel = (this.zoom * 2) / this.container.clientHeight
    const right = dx * unitsPerPixel
    const forward = (dy * unitsPerPixel) / Math.sin(ELEVATION)
    const c = Math.cos(this.azimuth)
    const s = Math.sin(this.azimuth)
    // The camera looks along (-c, -s) on the ground, and its right side is (s, -c).
    this.focusGoal.x += -right * s - forward * c
    this.focusGoal.z += right * c - forward * s
    this.clampFocus()
    // Follow the hand exactly instead of easing.
    this.focus.copy(this.focusGoal)
  }

  /** Zoom while keeping the ground under the pointer in place. */
  zoomBy(factor: number, clientX: number, clientY: number, instant = false): void {
    const before = this.zoomGoal
    this.framed = null
    this.zoomGoal = THREE.MathUtils.clamp(before * factor, MIN_ZOOM, MAX_ZOOM / this.fit)
    const rect = this.canvas.getBoundingClientRect()
    const px = clientX - rect.left - rect.width / 2
    const py = clientY - rect.top - (rect.height - this.inset) / 2
    const change = ((before - this.zoomGoal) * 2) / rect.height
    const forward = (-py * change) / Math.sin(ELEVATION)
    const c = Math.cos(this.azimuthGoal)
    const s = Math.sin(this.azimuthGoal)
    this.focusGoal.x += px * change * s - forward * c
    this.focusGoal.z += -px * change * c - forward * s
    this.clampFocus()
    if (instant) {
      this.zoom = this.zoomGoal
      this.focus.copy(this.focusGoal)
    }
  }

  /** Centre on a point and show at least this many tiles in every direction. */
  lookAt(x: number, z: number, radius: number): void {
    this.focusGoal.set(x, FOCUS_HEIGHT, z)
    this.framed = Math.min(MAX_ZOOM, radius)
    this.zoomGoal = this.framed / this.fit
  }

  /** Point on the land or the sea surface under the pointer, or null when off the map. */
  pick(clientX: number, clientY: number): { x: number; z: number; tile: Tile } | null {
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
    this.raycaster.setFromCamera(ndc, this.view)
    const hit = this.raycaster.intersectObject(this.ground, false)[0]?.point
    let point: THREE.Vector3 | null = hit ?? null
    if (!hit || hit.y < 0) {
      // Over water, select the tile at the surface rather than on the sea bed.
      point = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    }
    if (!point) return null
    const tile = { x: Math.floor(point.x), z: Math.floor(point.z) }
    return this.terrain.inBounds(tile.x, tile.z) ? { x: point.x, z: point.z, tile } : null
  }

  /** Position of a ground point in client pixels. */
  project(x: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, Math.max(0, this.terrain.groundAt(x, z)), z).project(this.view)
    const rect = this.canvas.getBoundingClientRect()
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }

  /** The building or slip drawn under the pointer, or null. */
  pickObject(clientX: number, clientY: number): number | null {
    const here = this.pick(clientX, clientY)
    const meshes = (Object.keys(MODELS) as ModelType[]).filter(inspectable).map((t) => this.instanced[t])
    // pick() has just aimed the raycaster.
    const hit = this.raycaster.intersectObjects(meshes, false)[0]
    if (hit?.instanceId !== undefined) return this.instanceIds.get(hit.object)?.[hit.instanceId] ?? null
    const o = here && this.course.objectAt(here.tile)
    return o && inspectable(o.type) ? o.id : null
  }

  /** Direction of a heading on screen, in radians clockwise from up. */
  screenAngle(heading: number): number {
    return Math.atan2(Math.sin(this.azimuth - heading), -Math.cos(this.azimuth - heading))
  }

  /** Remember the camera before a mini-game takes it over. */
  saveView(): void {
    this.savedView ??= { focus: this.focusGoal.clone(), zoom: this.zoomGoal }
  }

  restoreView(): void {
    if (!this.savedView) return
    this.focusGoal.copy(this.savedView.focus)
    this.zoomGoal = this.savedView.zoom
    this.framed = null
    this.savedView = null
  }

  // ---- Build mode ----

  setChart(on: boolean): void {
    this.chartGoal = on ? 1 : 0
  }

  /** Show money rising from a spot. Drops extras when the estate is busy. */
  floatMoney(x: number, z: number, amount: number): void {
    const newest = this.floaters.at(-1)
    if (this.floaters.length >= MAX_FLOATERS || (newest && newest.age < 0.12)) return
    const element = document.createElement('span')
    element.textContent = `+$${amount.toLocaleString('en-US')}`
    element.className = 'pointer-events-none absolute top-0 left-0 text-sm font-semibold text-[#7dff8a] [text-shadow:0_1px_2px_#06281b,0_0_4px_#06281b]'
    element.setAttribute('aria-hidden', 'true')
    this.container.appendChild(element)
    this.floaters.push({ element, x, z, age: 0 })
  }

  setCursor(area: TileRect | Tile[] | null, tone: CursorTone = 'neutral'): void {
    this.cursor.visible = area !== null
    if (!area) return
    const tiles = Array.isArray(area) ? area : [...tilesIn(area)]
    const pos = this.cursor.geometry.getAttribute('position') as THREE.BufferAttribute
    let n = 0
    const put = (x: number, z: number) => pos.setXYZ(n++, x, Math.max(this.terrain.vertexHeight(x, z), 0) + 0.03, z)
    for (const { x, z } of tiles.slice(0, MAX_CURSOR_TILES)) {
      if (!this.terrain.inBounds(x, z)) continue
      for (const [ax, az, bx, bz] of [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]]) {
        put(x + ax, z + az)
        put(x + bx, z + bz)
      }
    }
    pos.needsUpdate = true
    this.cursor.geometry.setDrawRange(0, n)
    this.cursor.material.color.set(CURSOR_COLORS[tone])
  }

  // ---- Play mode ----

  startSplash(x: number, z: number): void {
    this.splash.position.set(x, 0.05, z)
    this.splashAge = 0
  }

  clearTrail(): void {
    this.trailCount = 0
  }

  // ---- Frame ----

  render({ round, sail, guests, staff, rallies, hour, mini }: Frame): void {
    this.timer.update()
    const dt = Math.min(this.timer.getDelta(), 0.1)
    const time = this.timer.getElapsed()
    this.sync()
    this.updatePlay(round, dt)
    const shot = mini?.shot ?? null
    this.shot = shot
    if (this.daylight.update(hour)) this.gl.shadowMap.needsUpdate = true
    ;(this.scene.background as THREE.Color).copy(this.daylight.sea).multiply(DEEP)
    this.people.update([...guests, ...staff], time, mini?.actors, mini?.actorScale)
    for (const p of [...guests, ...(mini?.actors ?? [])]) if (p.pose === 'jetski' && p.moving) this.foam.emit(p.id, p.shownX - Math.cos(p.heading) * 0.35, p.shownZ - Math.sin(p.heading) * 0.35, 0.16)
    for (const b of this.marina.boats) if (b.speed > 0.4) this.foam.emit(-b.id, b.x - Math.cos(b.heading) * 0.6, b.z - Math.sin(b.heading) * 0.6, 0.2)
    if (sail && sail.boat.speed > 1.5) this.foam.emit(-1e6, sail.boat.x - Math.cos(sail.boat.heading) * 0.7, sail.boat.z - Math.sin(sail.boat.heading) * 0.7, 0.24)
    this.foam.update(dt)
    this.updateRallies(rallies, mini?.balls ?? [])
    this.updateBoats(sail, time)
    this.updateSail(sail, time)
    this.updateGuide(mini?.guide ?? null, time)
    this.updateCamera(dt)
    this.updateFloaters(dt)
    this.people.think(guests, (x, z) => this.project(x, z), !shot && this.zoom < 30)
    this.chart.value += (this.chartGoal - this.chart.value) * (1 - Math.exp(-dt * 8))
    if (Math.abs(this.chart.value - this.chartGoal) < 0.01) this.chart.value = this.chartGoal
    this.linkGroup.visible = !round && !sail && !shot
    this.regatta.visible = !round && !shot
    this.gates.visible = !round && !sail && !shot
    this.water.material.uniforms.uTime.value = time
    this.uniforms.uGrid.value = round || sail || shot ? 0 : 0.05
    this.flags.forEach((f, i) => (f.rotation.y = -this.azimuth + Math.PI / 2 + 0.35 * Math.sin(time * 2.1 + i)))
    // Keep hole labels the same size on screen at every zoom level.
    for (const { label } of this.links) label.scale.set(this.zoom * 0.4, this.zoom * 0.1, 1)
    if (round) this.gl.shadowMap.needsUpdate = true
    this.gl.render(this.scene, this.view)
  }

  dispose(): void {
    this.resizeObserver.disconnect()
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
      if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Sprite) {
        o.geometry.dispose()
        const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of materials) m.dispose()
      }
    })
    this.clearLinks()
    this.yard.dispose()
    this.people.dispose()
    for (const f of this.floaters) f.element.remove()
    this.pinKit.geometries.forEach((g) => g.dispose())
    this.pinKit.materials.forEach((m) => m.dispose())
    this.surfaceTexture.dispose()
    this.heightTexture.dispose()
    this.timer.dispose()
    this.gl.dispose()
    this.canvas.remove()
  }

  // ---- Internals ----

  private addInstanced(geometry: THREE.BufferGeometry, capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, modelMaterial(), capacity)
    mesh.count = 0
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    this.scene.add(mesh)
    return mesh
  }

  /** Copy changed simulation data to the GPU. */
  private sync(): void {
    const heightsChanged = this.seenHeights !== this.terrain.heightVersion
    const surfacesChanged = this.seenSurfaces !== this.terrain.surfaceVersion
    const courseChanged = this.seenCourse !== this.course.version
    if (!heightsChanged && !surfacesChanged && !courseChanged) return
    if (heightsChanged) this.syncHeights()
    if (surfacesChanged) this.syncSurfaces()
    if (heightsChanged || surfacesChanged) this.syncPiers()
    if (heightsChanged || courseChanged) this.syncObjects()
    this.syncLights()
    this.seenHeights = this.terrain.heightVersion
    this.seenSurfaces = this.terrain.surfaceVersion
    this.seenCourse = this.course.version
    this.gl.shadowMap.needsUpdate = true
  }

  private syncHeights(): void {
    const { heights } = this.terrain
    const pos = this.ground.geometry.getAttribute('position') as THREE.BufferAttribute
    const normal = this.ground.geometry.getAttribute('normal') as THREE.BufferAttribute
    const half = this.heightTexture.image.data as Uint16Array
    const n = new THREE.Vector3()
    for (let z = 0; z < VERTS; z++) {
      for (let x = 0; x < VERTS; x++) {
        const i = z * VERTS + x
        pos.setY(i, heights[i])
        half[i] = THREE.DataUtils.toHalfFloat(heights[i])
        const spanX = Math.min(x + 1, GRID) - Math.max(x - 1, 0)
        const spanZ = Math.min(z + 1, GRID) - Math.max(z - 1, 0)
        const gx = (this.terrain.vertexHeight(x + 1, z) - this.terrain.vertexHeight(x - 1, z)) / spanX
        const gz = (this.terrain.vertexHeight(x, z + 1) - this.terrain.vertexHeight(x, z - 1)) / spanZ
        n.set(-gx, 1, -gz).normalize()
        normal.setXYZ(i, n.x, n.y, n.z)
      }
    }
    pos.needsUpdate = normal.needsUpdate = this.heightTexture.needsUpdate = true
    this.ground.geometry.computeBoundingSphere()
    this.ground.geometry.computeBoundingBox()

    const edge = this.skirt.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < edge.count; i += 2) edge.setY(i, this.terrain.vertexHeight(edge.getX(i), edge.getZ(i)))
    edge.needsUpdate = true
  }

  private syncSurfaces(): void {
    const data = this.surfaceTexture.image.data as Uint8Array
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) data[z * GRID + x] = this.terrain.visibleSurface(x, z)
    }
    this.surfaceTexture.needsUpdate = true
  }

  private syncPiers(): void {
    const m = new THREE.Matrix4()
    let n = 0
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        if (this.terrain.tileSurface(x, z) !== Surface.Pier) continue
        this.piers.setMatrixAt(n++, m.makeTranslation(x + 0.5, this.terrain.deckHeight(x, z), z + 0.5))
      }
    }
    this.piers.count = n
    this.piers.instanceMatrix.needsUpdate = true
  }

  /** Lanterns along the piers and paths, and pools of light under them, the courts and the front doors. */
  private syncLights(): void {
    const m = new THREE.Matrix4()
    let lamps = 0
    let pools = 0
    const pool = (x: number, y: number, z: number, radius: number) => {
      if (pools < GRID * GRID) this.pools.setMatrixAt(pools++, m.makeScale(radius, 1, radius).setPosition(x, y, z))
    }
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const s = this.terrain.tileSurface(x, z)
        const pier = s === Surface.Pier
        if ((!pier && s !== Surface.Path && s !== Surface.CartPath) || (x * 2 + z * 3) % 5 || this.course.objectAt({ x, z })) continue
        // Stand at the corner, out of the way of anyone walking through.
        const y = pier ? this.terrain.deckHeight(x, z) : this.terrain.heightAt(x + 0.1, z + 0.1)
        if (!pier && y < 0.05) continue
        this.lanterns.setMatrixAt(lamps++, m.makeTranslation(x + 0.08, y, z + 0.08))
        pool(x + 0.1, y + 0.03, z + 0.1, 1.6)
      }
    }
    for (const o of this.course.objects.values()) {
      const def = OBJECT_DEFS[o.type]
      if (!def.building) continue
      const c = this.positionOf(o)
      if (COURT_HALF[o.type]) pool(c.x, c.y + 0.12, c.z, 3)
      else {
        const front = toWorld(o, 0, def.size[1] / 2 - 0.4)
        pool(front.x, c.y + 0.1, front.z, def.size[0] * 0.55)
      }
    }
    this.lanterns.count = lamps
    this.pools.count = pools
    this.lanterns.instanceMatrix.needsUpdate = this.pools.instanceMatrix.needsUpdate = true
  }

  private syncObjects(): void {
    const ids = new Map<ModelType, number[]>((Object.keys(MODELS) as ModelType[]).map((t) => [t, []]))
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    this.pinGroup.clear()
    this.flags.length = 0
    for (const o of this.course.objects.values()) {
      const p = this.positionOf(o)
      if (o.type === 'pin') {
        const pin = this.pinKit.root.clone()
        pin.position.copy(p)
        this.flags.push(pin.children[1])
        this.pinGroup.add(pin)
        continue
      }
      const tree = o.type === 'pine' || o.type === 'palm'
      // The object id gives each tree a stable size and heading.
      const vary = (o.id * 0.618034) % 1
      const scale = tree ? 0.85 + vary * 0.4 : 1
      q.setFromAxisAngle(up, tree ? vary * Math.PI * 2 : (-o.turn * Math.PI) / 2)
      const list = ids.get(o.type)!
      this.instanced[o.type].setMatrixAt(list.length, m.compose(p, q, new THREE.Vector3(scale, scale, scale)))
      list.push(o.id)
    }
    for (const [type, list] of ids) {
      const mesh = this.instanced[type]
      mesh.count = list.length
      mesh.instanceMatrix.needsUpdate = true
      // Picking caches this, and it is stale once anything moves.
      mesh.boundingSphere = null
      this.instanceIds.set(mesh, list)
    }
    this.panes.count = ids.get('padel')!.length
    for (let i = 0; i < this.panes.count; i++) {
      this.instanced.padel.getMatrixAt(i, m)
      this.panes.setMatrixAt(i, m)
    }
    this.panes.instanceMatrix.needsUpdate = true
    this.syncRegatta()
    this.syncGates()
    this.clearLinks()
    this.course.holes.forEach((hole, i) => this.addLink(hole, i + 1))
  }

  private positionOf(o: PlacedObject): THREE.Vector3 {
    const c = this.course.centerOf(o)
    return new THREE.Vector3(c.x, OBJECT_DEFS[o.type].marina ? 0 : this.terrain.heightAt(c.x, c.z), c.z)
  }

  private clearLinks(): void {
    for (const { line, label } of this.links) {
      line.geometry.dispose()
      ;(line.material as THREE.Material).dispose()
      label.material.map?.dispose()
      label.material.dispose()
    }
    this.links.length = 0
    this.linkGroup.clear()
  }

  /** Dashed line draped over the land from tee to pin, with a yardage label. */
  private addLink(hole: Hole, number: number): void {
    const tee = this.course.objects.get(hole.teeId)
    const pin = this.course.objects.get(hole.pinId)
    if (!tee || !pin) return
    const a = this.positionOf(tee)
    const b = this.positionOf(pin)
    const steps = Math.ceil(a.distanceTo(b) * 2)
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const p = a.clone().lerp(b, i / steps)
      p.y = Math.max(0, this.terrain.groundAt(p.x, p.z)) + 0.15
      return p
    })
    const material = new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: 0.7 })
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material).computeLineDistances()
    line.renderOrder = 3
    const label = labelSprite(`Hole ${number}  ·  ${hole.yards} yd  ·  Par ${hole.par}`)
    label.position.copy(points[Math.floor(points.length / 2)])
    label.position.y += 1.4
    this.linkGroup.add(line, label)
    this.links.push({ line, label })
  }

  private updateRallies(rallies: Iterable<Rally>, balls: MiniScene['balls']): void {
    const m = new THREE.Matrix4()
    let n = 0
    for (const r of rallies) {
      const court = this.course.objects.get(r.id)
      if (!court || r.players.length < 1) continue
      const half = COURT_HALF[court.type]!
      const ball = rallyBall(r.id, r.time)
      const p = toWorld(court, ball.along * half[0], ball.across * half[1])
      const beach = court.type === 'volleyball'
      this.rallyBalls.setMatrixAt(n++, m.makeScale(1, 1, 1).multiplyScalar(beach ? 0.08 : 0.045).setPosition(p.x, this.positionOf(court).y + 0.1 + ball.height * (beach ? 1.8 : 1), p.z))
    }
    for (const b of balls) this.rallyBalls.setMatrixAt(n++, m.makeScale(b.radius, b.radius, b.radius).setPosition(b.x, b.y, b.z))
    this.rallyBalls.count = n
    this.rallyBalls.instanceMatrix.needsUpdate = true
  }

  private boat(key: string, kind: BoatKind): BoatModel {
    let entry = this.boats.get(key)
    if (entry && entry.kind !== kind) {
      this.boatGroup.remove(entry.model.root)
      entry = undefined
    }
    if (!entry) {
      entry = { kind, model: this.yard.build(kind), seen: true }
      this.boats.set(key, entry)
      this.boatGroup.add(entry.model.root)
    }
    entry.seen = true
    return entry.model
  }

  /** Visitors, and the player's own boats in their slips. */
  private updateBoats(sail: Frame['sail'], time: number): void {
    for (const b of this.boats.values()) b.seen = false
    const pose = (model: BoatModel, x: number, z: number, heading: number, speed: number, seed: number) => {
      model.root.position.set(x, 0.03 * Math.sin(time * 1.3 + seed), z)
      model.root.rotation.set(0.025 * Math.sin(time * 1.1 + seed * 2), -heading, 0)
      model.wake.visible = speed > 0.2
      model.wake.scale.set(speed * 0.9, 1, 0.7 + speed * 0.25)
      for (const s of model.sails) s.visible = speed > 0.2
    }
    for (const b of this.marina.boats) {
      const model = this.boat(`visitor${b.id}`, b.kind)
      pose(model, b.x, b.z, b.heading, b.speed, b.id)
      setSails(model, b.speed > 0.2 ? 28 : 0, 1)
    }
    for (const slip of this.marina.slips) {
      if (!isSlip(slip.type) || !this.marina.owned.has(slip.id) || slip.id === sail?.slipId) continue
      const c = this.course.centerOf(slip)
      const model = this.boat(`mine${slip.id}`, SLIP_TERMS[slip.type].own)
      pose(model, c.x, c.z, this.marina.slipHeading(slip), 0, slip.id)
      setSails(model, 0, 1)
    }
    if (sail) {
      const { boat } = sail
      const model = this.boat('player', boat.kind)
      pose(model, boat.x, boat.z, boat.heading, boat.speed * 0.32, 0)
      for (const s of model.sails) s.visible = true
      const flap = sail.flogging ? Math.sin(time * 17) * 9 : 0
      setSails(model, boat.boom + flap, boat.sailSide)
      // Heel away from the wind, most when it is on the side.
      model.root.rotation.x += boat.sailSide * Math.min(0.32, boat.speed * 0.03) * Math.sin((boat.windAngle * Math.PI) / 180)
      if (boat.aground) model.root.rotation.z = 0.06
    }
    for (const [key, b] of this.boats) {
      if (b.seen) continue
      this.boatGroup.remove(b.model.root)
      this.boats.delete(key)
    }
  }

  /** Follow the boat and mark the next gate. */
  private updateSail(sail: Frame['sail'], time: number): void {
    const race = sail?.boat.race
    const gate = race && !race.finished ? race.gates[race.next] : null
    this.nextGate.visible = this.gateArrow.visible = Boolean(gate)
    if (!sail) return
    const { boat } = sail
    this.focusGoal.set(boat.x + Math.cos(boat.heading) * 3, FOCUS_HEIGHT, boat.z + Math.sin(boat.heading) * 3)
    if (!gate) return
    this.gateArrow.scale.setScalar(1)
    this.nextGate.position.set(gate.x, 0.06, gate.z)
    this.nextGate.scale.setScalar(1 + 0.05 * Math.sin(time * 4))
    this.gateArrow.position.set(boat.x, 0.12, boat.z)
    this.gateArrow.rotation.y = -Math.atan2(gate.z - boat.z, gate.x - boat.x)
    this.gateArrow.visible = Math.hypot(gate.x - boat.x, gate.z - boat.z) > 4
  }

  /** Ring the spot a mini-game wants to point out. */
  private updateGuide(guide: MiniScene['guide'], time: number): void {
    if (!guide) return
    this.nextGate.visible = true
    this.nextGate.position.set(guide.x, guide.y, guide.z)
    this.nextGate.scale.setScalar(guide.size * (1 + 0.05 * Math.sin(time * 4)))
    if (!guide.from) return
    this.gateArrow.scale.setScalar(0.5)
    this.gateArrow.position.set(guide.from.x, 0.12, guide.from.z)
    this.gateArrow.rotation.y = -Math.atan2(guide.z - guide.from.z, guide.x - guide.from.x)
    this.gateArrow.visible = Math.hypot(guide.x - guide.from.x, guide.z - guide.from.z) > 4
  }

  /** Numbers over the slalom gates, in riding order. */
  private syncGates(): void {
    clearSprites(this.gates)
    const gates = [...this.course.objects.values()].filter((o) => o.type === 'slalom')
    gates.forEach((o, i) => {
      const c = this.course.centerOf(o)
      const label = labelSprite(gates.length < 2 ? 'Slalom 1' : i === 0 ? 'Slalom Start' : i === gates.length - 1 ? 'Slalom Finish' : `Slalom ${i + 1}`)
      label.position.set(c.x, 1.7, c.z)
      label.scale.set(5, 1.25, 1)
      this.gates.add(label)
    })
  }

  /** Chevrons from buoy to buoy, and a number over each. */
  private syncRegatta(): void {
    this.regatta.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      } else if (o instanceof THREE.Sprite) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
    this.regatta.clear()
    const { buoys } = this.marina
    const outline = [[-0.3, -0.42], [0.32, 0], [-0.3, 0.42], [-0.06, 0]].map(([x, y]) => new THREE.Vector2(x, y))
    const shapes: THREE.BufferGeometry[] = []
    buoys.forEach((b, i) => {
      const name = buoys.length < MIN_BUOYS ? `Buoy ${i + 1}` : i === 0 ? 'Start' : i === buoys.length - 1 ? 'Finish' : `Gate ${i + 1}`
      const label = labelSprite(name)
      label.position.set(b.x, 1.9, b.z)
      label.scale.set(6, 1.5, 1)
      this.regatta.add(label)
      const next = buoys[i + 1]
      if (!next) return
      const length = Math.hypot(next.x - b.x, next.z - b.z)
      for (let d = 1.6; d < length - 1; d += 2) {
        const g = new THREE.ShapeGeometry(new THREE.Shape(outline)).rotateX(-Math.PI / 2).rotateY(-Math.atan2(next.z - b.z, next.x - b.x))
        shapes.push(g.translate(b.x + ((next.x - b.x) * d) / length, 0.05, b.z + ((next.z - b.z) * d) / length))
      }
    })
    if (!shapes.length) return
    const chevrons = new THREE.Mesh(mergeGeometries(shapes), new THREE.MeshBasicMaterial({ color: '#ffe9a0', transparent: true, opacity: 0.6, depthWrite: false }))
    chevrons.renderOrder = 2
    this.regatta.add(chevrons)
  }

  private updateFloaters(dt: number): void {
    const box = this.container.getBoundingClientRect()
    for (const f of this.floaters) {
      f.age += dt
      const { x, y } = this.project(f.x, f.z)
      f.element.style.transform = `translate(${x - box.left}px, ${y - box.top - 26 - f.age * 26}px) translateX(-50%)`
      f.element.style.opacity = String(Math.min(1, (FLOATER_SECONDS - f.age) * 2.5))
    }
    while (this.floaters.length && this.floaters[0].age > FLOATER_SECONDS) this.floaters.shift()!.element.remove()
  }

  private updatePlay(round: GolfRound | null, dt: number): void {
    this.play.visible = round !== null
    if (!round) return
    const { ball } = round.sim
    this.ball.visible = round.phase !== 'holed' && round.sim.state !== 'water'
    this.ball.position.set(ball.x, ball.y + BALL_RADIUS + (round.atTee ? 0.05 : 0), ball.z)

    const aiming = round.phase === 'power' || round.phase === 'accuracy'
    this.aimArrow.visible = aiming
    this.landing.visible = aiming
    if (aiming) {
      this.aimArrow.position.copy(this.ball.position)
      this.aimArrow.rotation.y = -round.aim
      const range = round.rangeOf(round.club)
      const x = ball.x + Math.cos(round.aim) * range
      const z = ball.z + Math.sin(round.aim) * range
      this.landing.position.set(x, Math.max(0, this.terrain.groundAt(x, z)) + 0.08, z)
    }

    // The golfer stays where the ball was struck, then walks to the new lie.
    const swinging = round.phase === 'swing'
    if (aiming || swinging) {
      const walk = swinging ? 1 : 1 - Math.exp(-dt * 7)
      this.golfer.root.position.lerp(new THREE.Vector3(ball.x, ball.y, ball.z), this.golfer.root.userData.placed ? walk : 1)
      this.golfer.root.userData.placed = true
      this.golfer.root.rotation.y = -round.aim
    }
    const backswing = -2.3
    let angle = 0
    if (round.phase === 'accuracy') angle = backswing * Math.max(0.35, round.power)
    else if (round.phase === 'flight' || swinging) angle = 2.2
    this.swingAngle += (angle - this.swingAngle) * (1 - Math.exp(-dt * (angle > 0 ? 16 : 9)))
    this.golfer.swing.rotation.z = this.swingAngle

    if (round.phase === 'flight') {
      this.focusGoal.set(ball.x, FOCUS_HEIGHT, ball.z)
      if (this.trailCount < TRAIL_POINTS) {
        const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute
        pos.setXYZ(this.trailCount++, ball.x, ball.y + BALL_RADIUS, ball.z)
        pos.needsUpdate = true
      }
    }
    this.trail.geometry.setDrawRange(0, this.trailCount)

    this.splashAge += dt
    this.splash.visible = this.splashAge < 0.9
    this.splash.scale.setScalar(0.2 + this.splashAge * 1.8)
    this.splash.material.opacity = Math.max(0, 1 - this.splashAge / 0.9)
  }

  resetGolfer(): void {
    this.golfer.root.userData.placed = false
    this.swingAngle = 0
    this.splashAge = Infinity
    this.clearTrail()
  }

  private updateCamera(dt: number): void {
    const ease = 1 - Math.exp(-dt * 9)
    this.focus.lerp(this.focusGoal, ease)
    this.zoom += (this.zoomGoal - this.zoom) * ease
    this.azimuth += (this.azimuthGoal - this.azimuth) * ease
    if (Math.abs(this.azimuthGoal - this.azimuth) < 1e-4) this.azimuth = this.azimuthGoal

    const flat = Math.cos(ELEVATION) * CAMERA_DISTANCE
    this.camera.position.set(
      this.focus.x + Math.cos(this.azimuth) * flat,
      this.focus.y + Math.sin(ELEVATION) * CAMERA_DISTANCE,
      this.focus.z + Math.sin(this.azimuth) * flat,
    )
    this.camera.lookAt(this.focus)
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight)
    this.camera.left = -this.zoom * aspect
    this.camera.right = this.zoom * aspect
    this.inset += (this.insetGoal - this.inset) * ease
    const shift = (this.zoom * this.inset) / Math.max(1, this.container.clientHeight)
    this.camera.top = this.zoom - shift
    this.camera.bottom = -this.zoom - shift
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    this.updateEye(dt, aspect)
  }

  /**
   * Blend from the flat map view to a close-up. The map view is matched by a camera very far away with a very narrow lens,
   * which then moves in and widens, so there is no cut.
   */
  private updateEye(dt: number, aspect: number): void {
    const goal = this.shot ? 1 : 0
    this.closeness += Math.sign(goal - this.closeness) * Math.min(Math.abs(goal - this.closeness), dt / 1.1)
    this.sky.visible = this.closeness > 0
    if (this.shot) this.close = this.close && !this.shot.rigid ? easeShot(this.close, this.shot, 1 - Math.exp(-dt * 7)) : { ...this.shot }
    if (!this.closeness || !this.close) {
      this.close = null
      return
    }
    const t = this.closeness * this.closeness * (3 - 2 * this.closeness)
    const s = this.close
    // Narrow screens stand further back, so the sides still fit.
    const wide = s.rigid ? 1 : THREE.MathUtils.clamp(1.15 / aspect, 1, 1.9)
    const mix = (a: number, b: number) => a + (b - a) * t
    const half = (degrees: number) => Math.tan((degrees * Math.PI) / 360)
    const fov = Math.exp(mix(Math.log(FLAT_FOV), Math.log(s.fov)))
    const height = Math.exp(mix(Math.log(this.zoom), Math.log(s.distance * wide * half(s.fov))))
    const distance = height / half(fov)
    const turn = Math.atan2(Math.sin(s.azimuth - this.azimuth), Math.cos(s.azimuth - this.azimuth))
    const azimuth = this.azimuth + turn * t
    const elevation = mix(ELEVATION, s.elevation)
    const target = new THREE.Vector3(mix(this.focus.x, s.x), mix(this.focus.y, s.y), mix(this.focus.z, s.z))
    const flat = Math.cos(elevation) * distance
    this.eye.position.set(target.x + Math.cos(azimuth) * flat, target.y + Math.sin(elevation) * distance, target.z + Math.sin(azimuth) * flat)
    // Stay above the ground on the way in.
    if (t < 1) this.eye.position.y = Math.max(this.eye.position.y, this.terrain.groundAt(this.eye.position.x, this.eye.position.z) + 0.3)
    this.eye.lookAt(target)
    this.eye.fov = fov
    this.eye.aspect = aspect
    this.eye.near = Math.max(0.05, distance - 260)
    this.eye.far = distance + 900
    const { clientWidth: w, clientHeight: h } = this.container
    this.eye.setViewOffset(w, h, 0, this.inset / 2, w, h)
    this.eye.updateMatrixWorld()
    this.sky.position.copy(this.eye.position)
    this.sky.scale.setScalar(this.eye.near * 2 + 5)
  }

  private clampFocus(): void {
    this.focusGoal.x = THREE.MathUtils.clamp(this.focusGoal.x, 0, GRID)
    this.focusGoal.z = THREE.MathUtils.clamp(this.focusGoal.z, 0, GRID)
  }

  private resize(): void {
    this.gl.setSize(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight))
  }
}

/** Things worth clicking on. Trees and flowers are not. */
const inspectable = (t: PlacedObject['type']) => OBJECT_DEFS[t].building !== undefined || OBJECT_DEFS[t].marina !== undefined || ['tee', 'pin', 'shed', 'gate', 'feeder'].includes(t)

/** Courts and decks sit a little above the ground they stand on. */
function courtLift(course: CourseManager, x: number, z: number): number {
  const o = course.objectAt({ x: Math.floor(x), z: Math.floor(z) })
  return o && OBJECT_DEFS[o.type].building && o.type !== 'volleyball' ? (o.type === 'treestand' ? 1.52 : o.type === 'duckblind' ? 0.16 : 0.06) : 0
}

function easeShot(from: Shot, to: Shot, ease: number): Shot {
  const mix = (a: number, b: number) => a + (b - a) * ease
  const turn = Math.atan2(Math.sin(to.azimuth - from.azimuth), Math.cos(to.azimuth - from.azimuth))
  return {
    x: mix(from.x, to.x), y: mix(from.y, to.y), z: mix(from.z, to.z), azimuth: from.azimuth + turn * ease,
    elevation: mix(from.elevation, to.elevation), distance: mix(from.distance, to.distance), fov: mix(from.fov, to.fov),
  }
}

/** Swing the sails out to one side, by an angle in degrees. */
function setSails(model: BoatModel, degrees: number, side: number): void {
  const angle = (side * degrees * Math.PI) / 180
  if (model.boom) model.boom.rotation.y = angle
  for (const s of model.sails) s.scale.z = side
  if (model.jib) model.jib.rotation.set(0, angle * 0.4, model.jib.userData.rake)
}

/** Indexed grid. Heights and normals are filled in by the first sync. */
function gridGeometry(): THREE.BufferGeometry {
  const pos = new Float32Array(VERTS * VERTS * 3)
  const index: number[] = []
  for (let z = 0; z < VERTS; z++) {
    for (let x = 0; x < VERTS; x++) {
      const i = z * VERTS + x
      pos[i * 3] = x
      pos[i * 3 + 2] = z
      // Same diagonal as TerrainManager.heightAt.
      if (x < GRID && z < GRID) index.push(i, i + VERTS, i + 1, i + 1, i + VERTS, i + VERTS + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3))
  g.setIndex(index)
  return g
}

/** Earth walls around the map edge. Even vertices follow the terrain and odd ones sit at the base. */
function skirtGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const normal: number[] = []
  const color: number[] = []
  const index: number[] = []
  const top = new THREE.Color('#a97c4b')
  const base = new THREE.Color('#6d4a2c')
  const edges: [(i: number) => [number, number], [number, number]][] = [
    [(i) => [i, 0], [0, -1]],
    [(i) => [i, GRID], [0, 1]],
    [(i) => [0, i], [-1, 0]],
    [(i) => [GRID, i], [1, 0]],
  ]
  for (const [at, [nx, nz]] of edges) {
    const start = pos.length / 3
    for (let i = 0; i < VERTS; i++) {
      const [x, z] = at(i)
      pos.push(x, 0, z, x, SKIRT_BOTTOM, z)
      normal.push(nx, 0, nz, nx, 0, nz)
      color.push(top.r, top.g, top.b, base.r, base.g, base.b)
      if (i < GRID) {
        const v = start + i * 2
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setIndex(index)
  return g
}

/** Flat arrow along +x, starting just ahead of the ball. */
function arrowGeometry(): THREE.BufferGeometry {
  const w = 0.07
  const outline = [[0.35, -w], [2.1, -w], [2.1, -0.26], [2.75, 0], [2.1, 0.26], [2.1, w], [0.35, w]]
  return new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2)
}

function clearSprites(group: THREE.Group): void {
  for (const o of group.children) {
    if (!(o instanceof THREE.Sprite)) continue
    o.material.map?.dispose()
    o.material.dispose()
  }
  group.clear()
}

function labelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 160
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.font = '600 50px "Fredoka Variable", system-ui, sans-serif'
    const width = Math.min(620, ctx.measureText(text).width + 64)
    ctx.fillStyle = 'rgba(16, 58, 44, 0.88)'
    ctx.beginPath()
    ctx.roundRect(320 - width / 2, 40, width, 80, 40)
    ctx.fill()
    ctx.fillStyle = '#fff8e4'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 320, 82)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true }))
  sprite.renderOrder = 4
  return sprite
}
