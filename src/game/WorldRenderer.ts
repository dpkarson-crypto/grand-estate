import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { tilesIn, toWorld } from './CourseManager'
import type { CourseManager } from './CourseManager'
import type { GolfRound } from './GolfRound'
import { MAX_HEIGHT, MIN_HEIGHT } from './TerrainManager'
import type { TerrainManager } from './TerrainManager'
import type { Guest, Person, Rally } from './AgentManager'
import { catalogEntry } from './catalog'
import { newPerson, rallyBall } from './AgentManager'
import { Daylight } from './Daylight'
import { Post } from './Post'
import { Sky, air, rainMesh } from './air'
import { scaffoldGeometry } from './scaffold'
import type { Weather } from './Weather'
import { SLIP_TERMS } from './GameBalanceConfig'
import type { BoatKind, MarinaManager } from './MarinaManager'
import type { SailingSimulator } from './SailingSimulator'
import { MIN_BUOYS } from './SailingSimulator'
import { LAMP, box, cylinder, modelMaterial, night, part } from './modelParts'
import { clock, loadPhotos } from './photos'
import { Flora } from './Flora'
import { Backdrop } from './Backdrop'
import { TERRAINS } from './Landforms'
import { bigPartsFirst, makeRoom } from './instances'
import { courtHalf } from './levels'
import { BoatYard, modelGeometry, pierGeometry, pinModel } from './meshes'
import type { ModelType } from './meshes'
import type { BoatModel } from './meshes'
import type { MiniScene } from './MiniGames'
import { buntingGeometry } from './bunting'
import { FoamRenderer } from './FoamRenderer'
import { ParticleRenderer } from './ParticleRenderer'
import type { Animal } from './PreserveManager'
import { WildlifeRenderer } from './WildlifeRenderer'
import { streetsOf } from './Streets'
import { CraftRenderer } from './CraftRenderer'
import type { Craft } from './Transport'
import { VehicleRenderer } from './VehicleRenderer'
import type { Vehicle } from './Traffic'
import { PeopleRenderer } from './PeopleRenderer'
import { padelPanes } from './sportMeshes'
import { glowMaterial, skyMaterial, surfacePalette, terrainMaterial, waterMaterial } from './shaders'
import type { TerrainUniforms } from './shaders'
import { CLUBS, GRID, OBJECT_DEFS, Surface, VERTS, isPaved, isSlip, isTree, isWild } from './types'
import type { Hole, PlacedObject, Tile, TileRect } from './types'

/** The map is seen from higher up as it zooms out. */
const elevationAt = (zoom: number) => THREE.MathUtils.lerp(0.5, 0.78, THREE.MathUtils.smoothstep(zoom, 4, 40))
const MIN_ZOOM = 5
const MAX_ZOOM = 88
/** Narrow screens may go further out than this, but no further. */
const FURTHEST = 210
const FOCUS_HEIGHT = 1
const BALL_RADIUS = 0.085
const MAX_CURSOR_TILES = 100
const MAX_FLOATERS = 14
/** The golfer in a round is drawn larger, to suit the size of the ball. */
const GOLFER_SCALE = 2
const FLOATER_SECONDS = 1.4
const TRAIL_POINTS = 600
/** A lens this narrow looks the same as the flat map camera. */
const FLAT_FOV = 26
/** Open sea by day, in linear light. */
const DEEP = new THREE.Color('#1c84ae')

export type CursorTone = 'neutral' | 'valid' | 'invalid'
const CURSOR_COLORS: Record<CursorTone, string> = { neutral: '#ffffff', valid: '#fff27a', invalid: '#ff4d4d' }


/** What to draw this frame besides the land and buildings. */
/** How far the main road is drawn past the edge of the map, and where its side lines run. */
const BEYOND = 90
const EDGE_LINE = 1.22

export interface Frame {
  round: GolfRound | null
  sail: { boat: SailingSimulator; slipId: number; flogging: boolean } | null
  guests: readonly Guest[]
  staff: readonly Person[]
  vehicles: readonly Vehicle[]
  crafts: readonly Craft[]
  /** The middle of the main road that came with the land: x, z, x, z. */
  highway: readonly number[]
  rallies: Iterable<Rally>
  animals: readonly Animal[]
  /** Time of day in hours. */
  hour: number
  mini: MiniScene | null
  weather: Weather
  /** How far along each building site is, 0 to 1, by object id. */
  sites: ReadonlyMap<number, number>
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
  /** North is towards the top of the screen, as it is on the maps in the resort list. */
  private azimuth = Math.PI * 0.64
  private azimuthGoal = this.azimuth

  /** The map in square pieces, so that only those in view are drawn. They share their heights and normals. */
  private readonly ground: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]
  private readonly backdrop: Backdrop
  private readonly water: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly heightTexture: THREE.DataTexture
  private readonly surfaceTexture: THREE.DataTexture
  private readonly pavedTexture: THREE.DataTexture
  private readonly marksTexture: THREE.DataTexture
  private readonly uniforms: TerrainUniforms
  private readonly waterTint = { value: new THREE.Vector3(1, 1, 1) }
  private readonly tone = new THREE.Color()
  private seenLand: unknown = null
  /** How far the view is tipped to see over high ground. */
  private tilt = 0
  private seenHeights = -1
  private seenSurfaces = -1
  private seenCourse = -1

  /** See-through model of the building about to go up. */
  private readonly ghost = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.72 }))
  /** Tiles about to be paved or planted. */
  private readonly crafts = new CraftRenderer()
  private readonly lines = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: '#e8e4d4', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  private linesFor = ''
  private readonly marks = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  private marked: Tile[] | null = null
  private readonly cursor: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
  /** One mesh for each type and level in use, built the first time it is needed. Keys are `type/level`. */
  private readonly instanced = new Map<string, THREE.InstancedMesh>()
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
  readonly particles = new ParticleRenderer()
  private readonly wildlife: WildlifeRenderer
  private readonly cars: VehicleRenderer
  private readonly floaters: Floater[] = []
  private readonly chart = { value: 0 }
  /** Direction to the sun or moon. */
  private readonly sunward = { value: new THREE.Vector3(0, 1, 0) }
  private readonly preview: THREE.Line
  private readonly flora: Flora
  readonly clouds = new Sky()
  private readonly rain = rainMesh()
  private readonly post: Post
  /** Draw the finishing passes. Given up first when a device is slow. */
  rich = true
  private readonly scaffolds = new THREE.Group()
  private readonly scaffoldMaterial = modelMaterial(true)
  private sitesDrawn = ''
  private chartGoal = 0
  private savedView: { focus: THREE.Vector3; zoom: number } | null = null
  private readonly pinGroup = new THREE.Group()
  private readonly pinKit = pinModel()
  private readonly flags: THREE.Object3D[] = []
  private readonly links: LinkView[] = []
  private readonly linkGroup = new THREE.Group()

  private readonly play = new THREE.Group()
  private readonly golfer: Person = { ...newPerson(0, 0, 0, '#2f6fd0', ''), pose: 'golf', prop: 'club' }
  private golferPlaced = false
  private readonly ball: THREE.Mesh
  private readonly ballShade = new THREE.Mesh(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a1208', transparent: true, opacity: 0.38, depthWrite: false }))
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

    this.gl = new THREE.WebGLRenderer({ antialias: true, stencil: true })
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 0.92
    this.gl.shadowMap.enabled = true
    loadPhotos()
    const coarse = window.matchMedia('(pointer: coarse)').matches
    this.post = new Post(this.gl, coarse ? 2 : 4)
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.canvas = this.gl.domElement
    this.canvas.style.display = 'block'
    this.canvas.style.touchAction = 'none'
    container.appendChild(this.canvas)
    // Phones have less graphics memory, and their small screens hide the difference.
    this.daylight = new Daylight(this.scene, coarse ? 2048 : 4096)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skyMaterial({ value: this.daylight.air }, this.sunward, { value: this.daylight.sun.color }, clock))
    this.sky.renderOrder = -10
    this.sky.frustumCulled = false
    this.scene.add(this.sky)
    this.scene.background = new THREE.Color('#1c84ae')

    this.surfaceTexture = new THREE.DataTexture(new Uint8Array(GRID * GRID), GRID, GRID, THREE.RedFormat, THREE.UnsignedByteType)
    this.surfaceTexture.unpackAlignment = 1
    this.pavedTexture = new THREE.DataTexture(new Uint8Array(GRID * GRID * 4), GRID, GRID)
    this.marksTexture = new THREE.DataTexture(new Uint8Array(GRID * GRID * 4), GRID, GRID)
    for (const map of [this.pavedTexture, this.marksTexture]) map.magFilter = map.minFilter = THREE.LinearFilter
    this.heightTexture = new THREE.DataTexture(new Uint16Array(VERTS * VERTS), VERTS, VERTS, THREE.RedFormat, THREE.HalfFloatType)
    this.heightTexture.unpackAlignment = 1
    this.heightTexture.magFilter = this.heightTexture.minFilter = THREE.LinearFilter

    this.uniforms = { uSurface: { value: this.surfaceTexture }, uPaved: { value: this.pavedTexture }, uMarks: { value: this.marksTexture }, uPalette: { value: surfacePalette(terrain.land.kind) }, uGrid: { value: 0.07 }, uWild: { value: 0 }, uSnow: { value: 99 }, uStrata: { value: 0 }, uCliff: { value: new THREE.Color() } }
    const soil = terrainMaterial(this.uniforms)
    this.ground = gridGeometries().map((g) => {
      const piece = new THREE.Mesh(g, soil)
      piece.castShadow = piece.receiveShadow = true
      return piece
    })
    this.backdrop = new Backdrop(soil)
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000).rotateX(-Math.PI / 2), waterMaterial(this.heightTexture, this.backdrop.far, this.waterTint, this.chart, { value: this.daylight.sea }, { value: this.daylight.air }, this.sunward, { value: this.daylight.sun.color }))
    this.water.position.set(GRID / 2, 0, GRID / 2)
    this.water.renderOrder = 1
    this.flora = new Flora(terrain, course, coarse)
    this.scene.add(...this.ground, this.backdrop.mesh, this.water, this.flora.group)

    const cursorGeometry = new THREE.BufferGeometry()
    cursorGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CURSOR_TILES * 8 * 3), 3))
    this.cursor = new THREE.LineSegments(cursorGeometry, new THREE.LineBasicMaterial({ transparent: true, depthTest: false }))
    this.cursor.frustumCulled = false
    this.cursor.renderOrder = 5
    this.cursor.visible = false
    this.scene.add(this.cursor)
    this.ghost.visible = false
    this.ghost.renderOrder = 4
    this.scene.add(this.ghost)
    this.lines.frustumCulled = false
    this.lines.receiveShadow = true
    this.marks.visible = false
    this.marks.frustumCulled = false
    this.marks.renderOrder = 3
    this.scene.add(this.marks)

    this.piers = this.addInstanced(pierGeometry(), 16)
    this.scene.add(this.rain, this.scaffolds)
    this.scene.add(this.pinGroup, this.linkGroup, this.boatGroup, this.regatta, this.gates, this.foam.mesh)

    this.people = new PeopleRenderer(container, (x, z) => terrain.groundAt(x, z) + courtLift(course, x, z))
    this.wildlife = new WildlifeRenderer((x, z) => terrain.groundAt(x, z))
    this.cars = new VehicleRenderer((x, z) => terrain.groundAt(x, z))
    this.scene.add(this.lines, this.crafts.group)
    this.scene.add(this.cars.group, this.people.group, this.wildlife.group, this.particles.group)

    this.panes = this.addInstanced(padelPanes(), 400)
    this.panes.material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false })
    this.panes.castShadow = false
    this.panes.renderOrder = 2
    this.lanterns = this.addInstanced(
      mergeGeometries([part(cylinder(0.025, 0.03, 0.55, 6), '#3a3f45', { at: [0, 0.27, 0] }), part(box(0.11, 0.13, 0.11), LAMP, { at: [0, 0.6, 0] }), part(box(0.15, 0.03, 0.15), '#3a3f45', { at: [0, 0.68, 0] })]),
      16,
    )
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glowMaterial(night), 16)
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
    const arc = new THREE.BufferGeometry()
    arc.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3))
    this.preview = new THREE.Line(arc, new THREE.LineDashedMaterial({ color: '#fff3c4', dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.9 }))
    this.preview.frustumCulled = false
    this.play.add(this.preview, this.ball, this.ballShade, this.aimArrow, this.landing, this.trail, this.splash)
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
    if (this.framed !== null) this.zoomGoal = Math.min(this.furthest, this.framed / this.fit)
  }

  /** Smaller side of the uncovered view as a fraction of its height, at most 1. */
  private get fit(): number {
    const { clientWidth: w, clientHeight: h } = this.container
    return Math.max(0.25, Math.min(w, h - this.insetGoal, h) / Math.max(1, h))
  }

  private get furthest(): number {
    return Math.min(FURTHEST, MAX_ZOOM / this.fit)
  }

  private get view(): THREE.Camera {
    return this.eye
  }

  /** Direction from the camera through a point on screen, or through the middle of the clear view. */
  ray(clientX?: number, clientY?: number): { origin: THREE.Vector3; direction: THREE.Vector3; at: { x: number; y: number } } {
    const rect = this.canvas.getBoundingClientRect()
    const x = clientX ?? rect.left + rect.width / 2
    const y = clientY ?? rect.top + (rect.height - this.inset) / 2
    this.raycaster.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2), this.view)
    return { origin: this.raycaster.ray.origin.clone(), direction: this.raycaster.ray.direction.clone(), at: { x: ((x - rect.left) / rect.width) * 2 - 1, y: 1 - ((y - rect.top) / rect.height) * 2 } }
  }

  /** Height of the middle of the uncovered view, in pixels from the top. */
  get middle(): number {
    return (this.container.clientHeight - this.inset) / 2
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
  pan(fromX: number, fromY: number, toX: number, toY: number): void {
    const from = this.under(fromX, fromY, this.zoom, this.azimuth)
    const to = this.under(toX, toY, this.zoom, this.azimuth)
    this.focusGoal.x += from.x - to.x
    this.focusGoal.z += from.z - to.z
    this.clampFocus()
    // Follow the hand exactly instead of easing.
    this.focus.set(this.focusGoal.x, this.focus.y, this.focusGoal.z)
  }

  /** Zoom while keeping the ground under the pointer in place. */
  zoomBy(factor: number, clientX: number, clientY: number, instant = false): void {
    const before = this.zoomGoal
    this.framed = null
    this.zoomGoal = THREE.MathUtils.clamp(before * factor, MIN_ZOOM, this.furthest)
    const held = this.under(clientX, clientY, before, this.azimuthGoal)
    const now = this.under(clientX, clientY, this.zoomGoal, this.azimuthGoal)
    this.focusGoal.x += held.x - now.x
    this.focusGoal.z += held.z - now.z
    this.clampFocus()
    if (instant) {
      this.zoom = this.zoomGoal
      this.focus.set(this.focusGoal.x, this.focus.y, this.focusGoal.z)
    }
  }

  /** Centre on a point and show at least this many tiles in every direction. */
  lookAt(x: number, z: number, radius: number): void {
    this.focusGoal.set(x, FOCUS_HEIGHT, z)
    this.framed = Math.min(MAX_ZOOM, radius)
    this.zoomGoal = Math.min(this.furthest, this.framed / this.fit)
  }

  /** Point on the land or the sea surface under the pointer, or null when off the map. */
  pick(clientX: number, clientY: number): { x: number; z: number; tile: Tile } | null {
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
    this.raycaster.setFromCamera(ndc, this.view)
    const hit = this.castGround()
    let point: THREE.Vector3 | null = hit
    if (!hit || hit.y < 0) {
      // Over water, select the tile at the surface rather than on the sea bed.
      point = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    }
    if (!point) return null
    const tile = { x: Math.floor(point.x), z: Math.floor(point.z) }
    return this.terrain.inBounds(tile.x, tile.z) ? { x: point.x, z: point.z, tile } : null
  }

  /** Finish any camera move at once. */
  jump(): void {
    this.focusGoal.y = Math.max(FOCUS_HEIGHT, this.terrain.heightAt(this.focusGoal.x, this.focusGoal.z) * 0.9)
    this.focus.copy(this.focusGoal)
    this.zoom = this.zoomGoal
  }

  /** Where the raycaster's ray first meets the land. Much quicker than testing every triangle. */
  private castGround(): THREE.Vector3 | null {
    const { origin, direction } = this.raycaster.ray
    const height = (t: number) => origin.y + direction.y * t - this.terrain.heightAt(origin.x + direction.x * t, origin.z + direction.z * t)
    // Only the stretch over the map and below the highest peak can hit.
    let [from, to] = [0, 5000]
    const within = (at: number, way: number, low: number, high: number) => {
      if (Math.abs(way) < 1e-9) return at >= low && at <= high ? undefined : void (to = -1)
      const [a, b] = [(low - at) / way, (high - at) / way]
      from = Math.max(from, Math.min(a, b))
      to = Math.min(to, Math.max(a, b))
    }
    within(origin.x, direction.x, 0, GRID)
    within(origin.z, direction.z, 0, GRID)
    within(origin.y, direction.y, MIN_HEIGHT - 0.1, MAX_HEIGHT + 0.1)
    if (from > to || height(from) < 0) return null
    for (let t = from; t < to; ) {
      const next = Math.min(to, t + 0.35)
      if (height(next) <= 0) {
        let [a, b] = [t, next]
        for (let i = 0; i < 14; i++) {
          const mid = (a + b) / 2
          if (height(mid) > 0) a = mid
          else b = mid
        }
        return origin.clone().addScaledVector(direction, b)
      }
      t = next
    }
    return null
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
    const meshes = [...this.instanced].filter(([key, mesh]) => mesh.count && inspectable(key.split('/')[0] as ModelType)).map(([, mesh]) => mesh)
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

  /** Show a building where it would stand, red where it does not fit. Moving the cursor puts it away. */
  setGhost(o: PlacedObject, fits: boolean): void {
    if (o.type === 'pin' || isTree(o.type) || isWild(o.type)) return
    const { geometry } = this.modelOf(o.type, 1)
    this.ghost.geometry = geometry
    this.ghost.material.color.set(fits ? '#ffffff' : '#ff6a55')
    const at = this.positionOf(o)
    this.ghost.position.set(at.x, Math.max(at.y, 0), at.z)
    this.ghost.rotation.y = (-o.turn * Math.PI) / 2
    this.ghost.visible = true
  }

  /** Colour in tiles on the ground. Moving the cursor puts them away. Pass the same list again to keep it cheap. */
  setMarks(tiles: Tile[], color: string): void {
    this.marks.visible = tiles.length > 0
    this.marks.material.color.set(color)
    if (tiles === this.marked) return
    this.marked = tiles
    const pos = new Float32Array(tiles.length * 18)
    let n = 0
    for (const { x, z } of tiles) {
      for (const [dx, dz] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) {
        pos[n++] = x + dx
        pos[n++] = Math.max(this.terrain.vertexHeight(x + dx, z + dz), 0) + 0.04
        pos[n++] = z + dz
      }
    }
    this.marks.geometry.dispose()
    this.marks.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3))
  }

  setCursor(area: TileRect | Tile[] | null, tone: CursorTone = 'neutral'): void {
    this.ghost.visible = this.marks.visible = false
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

  /** Poles, bunting and banners around the places an event uses, or none. */
  dressEvent(areas: TileRect[]): void {
    this.scene.remove(this.festoon)
    this.festoon.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose())
    this.festoon.clear()
    if (areas.length) {
      const mesh = new THREE.Mesh(buntingGeometry(areas, (x, z) => this.terrain.groundAt(x, z)), this.buntingMaterial)
      mesh.castShadow = true
      this.festoon.add(mesh)
    }
    this.scene.add(this.festoon)
    this.gl.shadowMap.needsUpdate = true
  }

  get listener(): { x: number; z: number; zoom: number } {
    return { x: this.focus.x, z: this.focus.z, zoom: this.zoom }
  }

  /** Confetti over the cup. */
  celebrate(x: number, z: number): void {
    const y = Math.max(0, this.terrain.groundAt(x, z)) + 0.3
    for (const color of ['#f2b632', '#d8463c', '#2c5a8c', '#ffffff']) this.particles.burst(x, y, z, color, 14, 1.6)
  }

  /** How strongly each kind of place is in earshot, 0 to 1. */
  surroundings(): { coast: number; woods: number; near: number } {
    const at = this.closeness > 0.5 && this.close ? this.close : this.focus
    const near = this.closeness > 0.5 ? 1 : THREE.MathUtils.clamp(1.25 - this.zoom / 40, 0.12, 1)
    let water = 0
    let trees = 0
    let n = 0
    for (let dz = -9; dz <= 9; dz += 3) {
      for (let dx = -9; dx <= 9; dx += 3) {
        const [x, z] = [Math.floor(at.x + dx), Math.floor(at.z + dz)]
        n++
        if (!this.terrain.inBounds(x, z)) {
          if (this.terrain.beyond(x, z) < 0) water++
          continue
        }
        if (this.terrain.heightAt(x + 0.5, z + 0.5) < 0) water++
        const type = this.course.objectAt({ x, z })?.type
        if (isTree(type)) trees++
      }
    }
    return { coast: Math.min(1, (water / n) * 2.4) * near, woods: Math.min(1, (trees / n) * 5) * near, near }
  }

  startSplash(x: number, z: number): void {
    for (const size of [0.35, 0.7, 1.1]) this.particles.ring(x, z, size)
    this.particles.burst(x, 0.05, z, '#e8f4f8', 16, 1.3)

    this.splash.position.set(x, 0.05, z)
    this.splashAge = 0
  }

  clearTrail(): void {
    this.trailCount = 0
  }

  // ---- Frame ----

  /** Draw fewer pixels on devices that cannot keep up. */
  adaptive = true
  private sharpness = 1
  /** Sharpness that proved too slow, so it is not tried again. */
  private tooSharp = Infinity
  private pace = { frames: 0, seconds: 0, smooth: 0 }

  private keepPace(seconds: number): void {
    // A long gap means the tab was hidden.
    if (seconds > 1) return
    const p = this.pace
    p.frames++
    p.seconds += seconds
    if (p.seconds < 1.5 || p.frames < 6) return
    const each = p.seconds / p.frames
    p.frames = p.seconds = 0
    if (each > 1 / 34 && this.rich) {
      // The finishing passes go before any sharpness does.
      this.rich = false
      this.post.dispose()
    } else if (each > 1 / 34 && this.sharpness > 0.5) {
      this.tooSharp = this.sharpness
      this.setSharpness(this.sharpness * 0.8)
    } else if (each < 1 / 55 && this.sharpness < 1 && this.sharpness * 1.25 < this.tooSharp * 0.99 && ++p.smooth > 6) {
      p.smooth = 0
      this.setSharpness(Math.min(1, this.sharpness * 1.25))
    }
  }

  private setSharpness(value: number): void {
    this.sharpness = Math.max(0.5, value)
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.sharpness)
  }

  render({ round, sail, guests, staff, vehicles, crafts, highway, rallies, animals, hour, mini, weather, sites }: Frame): void {
    this.timer.update()
    const dt = Math.min(this.timer.getDelta(), 0.1)
    if (this.adaptive) this.keepPace(this.timer.getDelta())
    const time = this.timer.getElapsed()
    this.sync()
    this.updatePlay(round, dt)
    const shot = mini?.shot ?? (round && this.golfClose ? this.golfShot(round) : null)
    this.shot = shot
    this.clouds.update(weather, dt, this.daylight.air)
    if (this.daylight.update(hour, weather, this.clouds.flash)) this.gl.shadowMap.needsUpdate = true
    ;(this.scene.background as THREE.Color).copy(this.daylight.sea).multiply(DEEP)
    ;(this.scene.background as THREE.Color).multiply(this.tone.setRGB(...TERRAINS[this.terrain.land.kind].water))
    this.sunward.value.copy(this.daylight.sun.position).sub(this.daylight.sun.target.position).normalize()
    clock.value = time
    // Draw plants and shadows for what is in view.
    const close = shot !== null || this.closeness > 0.4
    const [ax, az] = close && this.close ? [this.close.x, this.close.z] : [this.focus.x, this.focus.z]
    const wide = this.zoom * Math.max(1, this.container.clientWidth / Math.max(1, this.container.clientHeight))
    const reach = close ? 95 : Math.min(190, wide * 1.35 + 8)
    if (this.flora.look(ax, az, reach, close || this.zoom < 22, this.sharpness > 0.55 && (this.zoom < 24 || close), !close && this.zoom > 48)) this.gl.shadowMap.needsUpdate = true
    this.lookAtObjects(ax, az, close ? 170 : reach + 6, !close && this.zoom > 48)
    this.updateSites(sites)
    const span = close ? 42 : Math.min(118, wide * 1.15 + 6)
    if (this.daylight.cover(ax, Math.max(0, this.terrain.groundAt(ax, az)), az, span)) {
      this.gl.shadowMap.needsUpdate = true
      this.daylight.update(hour, weather, this.clouds.flash)
    }
    this.people.humans.light.value.copy(this.daylight.sun.target.position).sub(this.daylight.sun.position).normalize()
    this.people.humans.shade.value = Math.min(0.42, this.daylight.sun.intensity * 0.16)
    const golfer = round ? [this.golfer] : []
    // Life size from behind the player, larger from the air so they can be seen.
    const near = this.golfClose && round !== null
    // Keep bystanders off a court while a match is on it.
    const court = mini && mini.actors.length > 1 ? mini.shot : null
    const clear = court ? { x: court.x, z: court.z, reach: 2.4 } : near ? { x: round.sim.ball.x, z: round.sim.ball.z, reach: 1.6 } : null
    const crowd = clear ? [...guests, ...staff].filter((p) => Math.hypot(p.shownX - clear.x, p.shownZ - clear.z) > clear.reach) : [...guests, ...staff]
    this.people.update(crowd, time, this.view, this.container.clientHeight, mini?.actors ?? golfer, mini ? mini.actorScale : near ? 1 : GOLFER_SCALE)
    for (const p of [...guests, ...(mini?.actors ?? [])]) if (p.pose === 'jetski' && p.moving) this.foam.emit(p.id, p.shownX - Math.cos(p.heading) * 0.35, p.shownZ - Math.sin(p.heading) * 0.35, 0.16)
    for (const b of this.marina.boats) if (b.speed > 0.4) this.foam.emit(-b.id, b.x - Math.cos(b.heading) * 0.6, b.z - Math.sin(b.heading) * 0.6, 0.2)
    if (sail && sail.boat.speed > 1.5) this.foam.emit(-1e6, sail.boat.x - Math.cos(sail.boat.heading) * 0.7, sail.boat.z - Math.sin(sail.boat.heading) * 0.7, 0.24)
    this.foam.update(dt)
    this.updateRallies(rallies, mini?.balls ?? [])
    this.updateBoats(sail, time)
    this.updateSail(sail, time)
    this.updateGuide(mini?.guide ?? null, time)
    this.updateCamera(dt)
    this.cars.update(vehicles)
    this.crafts.update(crafts, time, (c) => {
      const o = c.type === 'airport' && this.course.objects.get(c.id)
      const at = o && this.course.centerOf(o)
      return at ? this.terrain.heightAt(at.x, at.z) + 0.06 : 0
    })
    for (const c of crafts) if (c.type === 'ferryport' && c.speed > 0.4 && c.shown > 0.5) this.foam.emit(-2e6 - c.id, c.x - Math.cos(c.heading) * 2.4, c.z - Math.sin(c.heading) * 2.4, 0.34)
    this.paintLines(highway)
    this.wildlife.update(animals, time, mini?.clay ?? null, this.closeness === 1 ? (mini?.weapon ?? null) : null, this.eye)
    this.particles.update(dt)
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
    const falling = air.uRain.value > 0.02
    this.rain.visible = falling
    if (falling) {
      const { uniforms } = this.rain.material
      const at = this.closeness > 0.5 ? this.eye.position : this.focus
      uniforms.uTime.value = time
      uniforms.uSize.value = THREE.MathUtils.lerp(this.zoom, 5, this.closeness)
      uniforms.uMiddle.value.copy(at)
    }
    if (this.rich) this.post.render(this.scene, this.eye, { mist: weather.mist, haze: this.closeness, flash: this.clouds.flash * 0.5, air: this.daylight.air, night: night.value })
    else {
      this.gl.setRenderTarget(null)
      this.gl.render(this.scene, this.view)
    }
  }

  /** Raise buildings behind their scaffolding. */
  private updateSites(sites: ReadonlyMap<number, number>): void {
    // Twenty steps are enough to see it grow.
    const key = [...sites].map(([id, p]) => `${id}:${Math.floor(p * 20)}`).join() + (sites.size || this.sitesDrawn ? `/${this.course.version}` : '')
    if (key === this.sitesDrawn) return
    this.sitesDrawn = key
    for (const child of this.scaffolds.children) (child as THREE.Mesh).geometry.dispose()
    this.scaffolds.clear()
    for (const [mesh, ids] of this.instanceIds) {
      const cut = (mesh as THREE.InstancedMesh).geometry.getAttribute('aCut') as THREE.InstancedBufferAttribute | undefined
      if (!cut) continue
      ids.forEach((id, i) => cut.setX(i, sites.has(id) && !this.renovated(id) ? 0.08 + sites.get(id)! * (modelHeight((mesh as THREE.InstancedMesh).geometry) + 0.1) : 0))
      cut.needsUpdate = true
    }
    for (const id of sites.keys()) {
      const o = this.course.objects.get(id)
      if (!o || o.type === 'pin' || isTree(o.type) || isWild(o.type)) continue
      const [w, d] = OBJECT_DEFS[o.type].size
      const mesh = new THREE.Mesh(scaffoldGeometry(w, d, Math.max(0.4, modelHeight(this.modelOf(o.type, o.level ?? 1).geometry) - 0.25)), this.scaffoldMaterial)
      mesh.position.copy(this.positionOf(o))
      mesh.rotation.y = (-o.turn * Math.PI) / 2
      mesh.castShadow = mesh.receiveShadow = true
      this.scaffolds.add(mesh)
    }
    this.gl.shadowMap.needsUpdate = true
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
    this.crafts.dispose()
    for (const f of this.floaters) f.element.remove()
    this.pinKit.geometries.forEach((g) => g.dispose())
    this.pinKit.materials.forEach((m) => m.dispose())
    this.surfaceTexture.dispose()
    this.pavedTexture.dispose()
    this.marksTexture.dispose()
    this.heightTexture.dispose()
    this.timer.dispose()
    this.backdrop.dispose()
    this.post.dispose()
    this.gl.dispose()
    this.canvas.remove()
  }

  // ---- Internals ----

  /** Going up a level, so the old building still stands behind the scaffolding. */
  private renovated(id: number): boolean {
    const o = this.course.objects.get(id)
    return o !== undefined && this.course.levelOf(o) < (o.level ?? 1)
  }

  private modelOf(type: ModelType, level: number): THREE.InstancedMesh {
    const key = `${type}/${level}`
    let mesh = this.instanced.get(key)
    if (!mesh) {
      mesh = this.addInstanced(modelGeometry(type, level), 4)
      mesh.geometry.setAttribute('aCut', new THREE.InstancedBufferAttribute(new Float32Array(4), 1))
      this.instanced.set(key, mesh)
      this.plainly.set(mesh, bigPartsFirst(mesh.geometry, 0.3))
    }
    return mesh
  }

  private addInstanced(geometry: THREE.BufferGeometry, capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, modelMaterial(true), capacity)
    mesh.count = 0
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    this.scene.add(mesh)
    return mesh
  }

  /** Paint a broken line down the middle of the main road and a solid one along each side, as far as the road still runs. */
  private paintLines(road: readonly number[]): void {
    const key = `${road.length}/${road[0]}/${road[1]}/${this.terrain.surfaceVersion}/${this.terrain.heightVersion}`
    if (key === this.linesFor) return
    this.linesFor = key
    const pos: number[] = []
    const points: { x: number; z: number }[] = []
    for (let i = 0; i < road.length; i += 2) points.push({ x: road[i], z: road[i + 1] })
    if (points.length > 1) {
      // The road is seen to run on into the country.
      const [a, b] = points
      const far = Math.hypot(a.x - b.x, a.z - b.z)
      const out = Array.from({ length: BEYOND / 2 }, (_, k) => ({ x: a.x + ((a.x - b.x) / far) * (BEYOND - k * 2), z: a.z + ((a.z - b.z) / far) * (BEYOND - k * 2) }))
      points.unshift(...out)
    }
    const { terrain } = this
    const isRoad = (x: number, z: number) => !terrain.inBounds(Math.floor(x), Math.floor(z)) || terrain.tileSurface(Math.floor(x), Math.floor(z)) === Surface.Road
    const height = (x: number, z: number) => (terrain.inBounds(Math.floor(x), Math.floor(z)) ? terrain.heightAt(x, z) : terrain.beyond(x, z)) + 0.022
    let run = 0
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]]
      const [before, after] = [points[Math.max(0, i - 2)], points[Math.min(points.length - 1, i + 1)]]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < 1e-3) continue
      const across = (p: { x: number; z: number }, q: { x: number; z: number }) => {
        const l = Math.hypot(q.x - p.x, q.z - p.z) || 1
        return { x: -(q.z - p.z) / l, z: (q.x - p.x) / l }
      }
      // Shared normals keep each line whole round a bend.
      const [na, nb] = [across(before, b), across(a, after)]
      const steps = Math.max(1, Math.round(length / 0.5))
      for (let k = 0; k < steps; k++) {
        const [f, g] = [k / steps, (k + 1) / steps]
        const dash = (run + length * f) % 3 < 1.6
        for (const off of dash ? [-EDGE_LINE, 0, EDGE_LINE] : [-EDGE_LINE, EDGE_LINE]) {
          const at = (t: number, w: number) => ({ x: a.x + (b.x - a.x) * t + (na.x + (nb.x - na.x) * t) * w, z: a.z + (b.z - a.z) * t + (na.z + (nb.z - na.z) * t) * w })
          const mid = at((f + g) / 2, off)
          // Leave gaps where another road or a path joins.
          const beside = at((f + g) / 2, off * 1.75)
          const joined = off !== 0 && terrain.inBounds(Math.floor(beside.x), Math.floor(beside.z)) && isPaved(terrain.tileSurface(Math.floor(beside.x), Math.floor(beside.z)))
          if (!isRoad(mid.x, mid.z) || joined) continue
          const w = off ? 0.03 : 0.04
          const [p, q, r, s] = [at(f, off - w), at(f, off + w), at(g, off - w), at(g, off + w)]
          for (const v of [p, q, r, r, q, s]) pos.push(v.x, height(v.x, v.z), v.z)
        }
      }
      run += length
    }
    this.lines.geometry.dispose()
    this.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    this.lines.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    this.lines.visible = pos.length > 0
  }

  /** Copy changed simulation data to the GPU. */
  private sync(): void {
    const heightsChanged = this.seenHeights !== this.terrain.heightVersion
    const surfacesChanged = this.seenSurfaces !== this.terrain.surfaceVersion
    const courseChanged = this.seenCourse !== this.course.version
    if (!heightsChanged && !surfacesChanged && !courseChanged) return
    if (this.seenLand !== this.terrain.land) this.syncLand()
    this.flora.sync()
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

  private syncLand(): void {
    const { land } = this.terrain
    this.seenLand = land
    const def = TERRAINS[land.kind]
    this.uniforms.uPalette.value = surfacePalette(land.kind)
    this.uniforms.uWild.value = def.wild
    this.uniforms.uSnow.value = def.snow
    this.uniforms.uStrata.value = def.strata
    this.uniforms.uCliff.value.set(def.cliff)
    this.waterTint.value.set(...def.water)
  }

  private syncHeights(): void {
    const { heights } = this.terrain
    const pos = this.ground[0].geometry.getAttribute('position') as THREE.BufferAttribute
    const normal = this.ground[0].geometry.getAttribute('normal') as THREE.BufferAttribute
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
    this.backdrop.sync(this.terrain)
  }

  private syncSurfaces(): void {
    const data = this.surfaceTexture.image.data as Uint8Array
    const paved = this.pavedTexture.image.data as Uint8Array
    const marks = this.marksTexture.image.data as Uint8Array
    const { crossing, axes } = streetsOf(this.terrain)
    const lane = (x: number, z: number) => this.terrain.inBounds(x, z) && this.terrain.tileSurface(x, z) === Surface.BikeLane
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const s = this.terrain.visibleSurface(x, z)
        const i = z * GRID + x
        const channel = s === Surface.Path ? 0 : s === Surface.CartPath ? 1 : s === Surface.Road ? 2 : s === Surface.Sidewalk ? 3 : s === Surface.BikeLane ? 4 : -1
        for (let c = 0; c < 4; c++) paved[i * 4 + c] = c === channel ? 255 : 0
        marks[i * 4] = channel === 4 ? 255 : 0
        // A bicycle is painted every few tiles, where the lane runs straight.
        const along = channel !== 4 || (x + z) % 7 ? 0 : lane(x - 1, z) && lane(x + 1, z) ? 3 : lane(x, z - 1) && lane(x, z + 1) ? 4 : 0
        marks[i * 4 + 1] = (crossing[i] ? axes[crossing[i]] + 1 : along) * 50
        data[i] = channel < 0 ? s : this.groundBeside(x, z)
      }
    }
    this.surfaceTexture.needsUpdate = this.pavedTexture.needsUpdate = this.marksTexture.needsUpdate = true
  }

  /** What shows round the rounded edge of a paved tile: the commonest ground nearby. */
  private groundBeside(x: number, z: number): Surface {
    const count = new Map<Surface, number>()
    let best: Surface = TERRAINS[this.terrain.land.kind].wild as Surface
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!this.terrain.inBounds(x + dx, z + dz)) continue
        const s = this.terrain.visibleSurface(x + dx, z + dz)
        if (isPaved(s)) continue
        const n = (count.get(s) ?? 0) + (Math.abs(dx) < 2 && Math.abs(dz) < 2 ? 3 : 1)
        count.set(s, n)
        if (n > (count.get(best) ?? 0)) best = s
      }
    }
    return best
  }

  private syncPiers(): void {
    const m = new THREE.Matrix4()
    let n = 0
    makeRoom(this.piers, this.terrain.surfaces.reduce((sum, s) => sum + (s === Surface.Pier ? 1 : 0), 0))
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
    const paved = this.terrain.surfaces.reduce((sum, s) => sum + (isPaved(s as Surface) ? 1 : 0), 0)
    makeRoom(this.lanterns, paved)
    makeRoom(this.pools, paved + this.course.objects.size)
    const pool = (x: number, y: number, z: number, radius: number) => {
      this.pools.setMatrixAt(pools++, m.makeScale(radius, 1, radius).setPosition(x, y, z))
    }
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const s = this.terrain.tileSurface(x, z)
        const pier = s === Surface.Pier
        // Street lamps stand along the edge of a road, not down the middle.
        // With sidewalks, they stand there instead.
        if (s === Surface.BikeLane || (s === Surface.Road && streetsOf(this.terrain).kept[z * GRID + x])) continue
        if (s === Surface.Road && x && z && this.terrain.tileSurface(x - 1, z) === s && this.terrain.tileSurface(x, z - 1) === s) continue
        if (!isPaved(s) || (x + z * 2) % 5 || this.course.objectAt({ x, z })) continue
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
      if (courtHalf(o.type)) pool(c.x, c.y + 0.12, c.z, 3)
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
    this.standing = []
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const one = new THREE.Vector3(1, 1, 1)
    this.pinGroup.clear()
    this.flags.length = 0
    for (const o of this.course.objects.values()) {
      if (isTree(o.type) || isWild(o.type)) continue
      const p = this.positionOf(o)
      if (o.type === 'pin') {
        const pin = this.pinKit.root.clone()
        pin.position.copy(p)
        this.flags.push(pin.children[1])
        this.pinGroup.add(pin)
        continue
      }
      q.setFromAxisAngle(up, (-o.turn * Math.PI) / 2)
      const mesh = this.modelOf(o.type, this.course.levelOf(o))
      this.standing.push({ id: o.id, mesh, matrix: new THREE.Matrix4().compose(p, q, one), x: p.x, z: p.z })
    }
    this.shown.reach = 0
    this.syncRegatta()
    this.syncGates()
    this.clearLinks()
    this.course.holes.forEach((hole, i) => this.addLink(hole, i + 1))
  }

  /** Draw what stands near the view. A margin around it means small moves cost nothing. */
  private lookAtObjects(x: number, z: number, reach: number, plain: boolean): void {
    const s = this.shown
    if (s.reach && s.plain === plain && Math.hypot(s.x - x, s.z - z) < 18 && reach <= s.reach && s.reach < reach * 1.7 + 30) return
    const margin = reach + 24
    this.shown = { x, z, reach: margin, plain }
    const ids = new Map<THREE.InstancedMesh, typeof this.standing>([...this.instanced.values()].map((mesh) => [mesh, []]))
    for (const o of this.standing) if (Math.hypot(o.x - x, o.z - z) < margin) ids.get(o.mesh)!.push(o)
    for (const [mesh, list] of ids) {
      makeRoom(mesh, list.length)
      list.forEach((o, i) => mesh.setMatrixAt(i, o.matrix))
      mesh.visible = list.length > 0
      mesh.count = list.length
      mesh.geometry.setDrawRange(0, plain ? this.plainly.get(mesh)! : Infinity)
      mesh.instanceMatrix.needsUpdate = true
      // Picking caches this, and it is stale once anything moves.
      mesh.boundingSphere = null
      this.instanceIds.set(mesh, list.map((o) => o.id))
    }
    const padel = ids.get(this.instanced.get('padel/1')!) ?? []
    this.panes.count = padel.length
    padel.forEach((o, i) => this.panes.setMatrixAt(i, o.matrix))
    this.panes.instanceMatrix.needsUpdate = true
    // Building sites are cut by their place in the list.
    if (this.sitesDrawn) this.sitesDrawn = 'moved'
    this.gl.shadowMap.needsUpdate = true
  }
  private standing: { id: number; mesh: THREE.InstancedMesh; matrix: THREE.Matrix4; x: number; z: number }[] = []
  private shown = { x: 0, z: 0, reach: 0, plain: false }
  /** How much of each model to draw from high up. */
  private readonly plainly = new Map<THREE.InstancedMesh, number>()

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
      const half = courtHalf(court.type)!
      const ball = rallyBall(r.id, r.time)
      const p = toWorld(court, ball.along * half[0], ball.across * half[1])
      const beach = court.type === 'volleyball' || court.type === 'beachtennis'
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

  /** The first part of the flight the current power would give. False for a putt. */
  private showArc(round: GolfRound): boolean {
    const { loftDeg } = CLUBS[round.club]
    if (!loftDeg) return false
    const loft = (loftDeg * Math.PI) / 180
    const reach = round.rangeOf(round.club) * (round.phase === 'accuracy' ? round.power : Math.max(0.08, round.meter))
    const { ball } = round.sim
    const pos = this.preview.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const d = (i / (pos.count - 1)) * 0.32 * reach
      // A thrown arc that lands at full reach.
      pos.setXYZ(i, ball.x + Math.cos(round.aim) * d, ball.y + 0.06 + d * Math.tan(loft) * (1 - d / Math.max(0.01, reach)), ball.z + Math.sin(round.aim) * d)
    }
    pos.needsUpdate = true
    this.preview.computeLineDistances()
    return true
  }

  private updatePlay(round: GolfRound | null, dt: number): void {
    this.play.visible = round !== null
    if (!round) return
    const { ball } = round.sim
    this.ball.visible = round.phase !== 'holed' && round.sim.state !== 'water'
    const size = this.golfClose && round.phase !== 'flight' ? 0.3 : this.golfClose ? 0.6 : 1
    this.ball.scale.setScalar(size)
    this.ball.position.set(ball.x, ball.y + BALL_RADIUS * size + (round.atTee ? 0.05 : 0), ball.z)

    // The ball carries its own small shadow, so a shot does not redraw everyone else's.
    const ground = Math.max(0, this.terrain.groundAt(ball.x, ball.z))
    this.ballShade.visible = this.ball.visible
    this.ballShade.position.set(ball.x, ground + 0.02, ball.z)
    this.ballShade.scale.setScalar(BALL_RADIUS * size * (1.1 + Math.min(1.5, (ball.y - ground) * 0.12)))

    const aiming = round.phase === 'power' || round.phase === 'accuracy'
    this.aimArrow.visible = aiming
    this.landing.visible = aiming
    this.preview.visible = aiming && this.showArc(round)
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
      const { golfer } = this
      const t = this.golferPlaced ? walk : 1
      golfer.shownX += (ball.x - golfer.shownX) * t
      golfer.shownZ += (ball.z - golfer.shownZ) * t
      golfer.y = Math.max(0, ball.y)
      golfer.heading = round.aim
      this.golferPlaced = true
    }
    const backswing = -1
    let angle = 0
    if (round.phase === 'accuracy') angle = backswing * Math.max(0.35, round.power)
    else if (round.phase === 'flight' || swinging) angle = 1
    this.swingAngle += (angle - this.swingAngle) * (1 - Math.exp(-dt * (angle > 0 ? 16 : 9)))
    this.golfer.swing = this.swingAngle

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

  private readonly festoon = new THREE.Group()
  private readonly buntingMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })

  /** Golf from behind the player, or from the air. */
  golfClose = true

  /** Stand behind the ball to aim, then follow it. */
  private golfShot(round: GolfRound): Shot {
    const { ball } = round.sim
    const flying = round.phase === 'flight'
    const putting = round.club === 'putter'
    const back = flying ? 5.5 : putting ? 2.1 : 2.6
    const ahead = flying ? 0 : 1.2
    return {
      x: ball.x + Math.cos(round.aim) * ahead, y: ball.y + (flying ? 0.35 : 0.5), z: ball.z + Math.sin(round.aim) * ahead,
      azimuth: round.aim + Math.PI, elevation: flying ? 0.26 : putting ? 0.3 : 0.17, distance: back + ahead, fov: 46,
    }
  }

  resetGolfer(): void {
    this.golferPlaced = false
    this.swingAngle = 0
    this.splashAge = Infinity
    this.clearTrail()
  }

  private updateCamera(dt: number): void {
    const ease = 1 - Math.exp(-dt * 9)
    // Ride over the hills instead of looking through them.
    this.focusGoal.y = Math.max(FOCUS_HEIGHT, this.terrain.heightAt(this.focusGoal.x, this.focusGoal.z) * 0.9)
    this.focus.lerp(this.focusGoal, ease)
    this.zoom += (this.zoomGoal - this.zoom) * ease
    this.azimuth += (this.azimuthGoal - this.azimuth) * ease
    if (Math.abs(this.azimuthGoal - this.azimuth) < 1e-4) this.azimuth = this.azimuthGoal

    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight)
    this.inset += (this.insetGoal - this.inset) * ease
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
    if (!this.closeness) this.close = null
    const t = this.closeness * this.closeness * (3 - 2 * this.closeness)
    const s = this.close ?? { x: 0, y: 0, z: 0, azimuth: this.azimuth, elevation: 0, distance: 1, fov: FLAT_FOV, rigid: true }
    // Narrow screens stand further back, so the sides still fit.
    const wide = s.rigid ? 1 : THREE.MathUtils.clamp(1.15 / aspect, 1, 1.9)
    const mix = (a: number, b: number) => a + (b - a) * t
    const half = (degrees: number) => Math.tan((degrees * Math.PI) / 360)
    const fov = Math.exp(mix(Math.log(FLAT_FOV), Math.log(s.fov)))
    const height = Math.exp(mix(Math.log(this.zoom), Math.log(s.distance * wide * half(s.fov))))
    const distance = height / half(fov)
    const turn = Math.atan2(Math.sin(s.azimuth - this.azimuth), Math.cos(s.azimuth - this.azimuth))
    const azimuth = this.azimuth + turn * t
    this.tilt += (this.clearAngle() - this.tilt) * (1 - Math.exp(-dt * 5))
    const elevation = mix(elevationAt(this.zoom) + this.tilt, s.elevation)
    const target = new THREE.Vector3(mix(this.focus.x, s.x), mix(this.focus.y, s.y), mix(this.focus.z, s.z))
    const flat = Math.cos(elevation) * distance
    this.eye.position.set(target.x + Math.cos(azimuth) * flat, target.y + Math.sin(elevation) * distance, target.z + Math.sin(azimuth) * flat)
    // Stay above the ground on the way in.
    if (t < 1) this.eye.position.y = Math.max(this.eye.position.y, this.terrain.groundAt(this.eye.position.x, this.eye.position.z) + 0.3)
    this.eye.lookAt(target)
    this.eye.fov = fov
    this.eye.aspect = aspect
    this.eye.near = this.closeness ? 0.05 : distance * 0.12
    this.eye.far = distance + 700
    const { clientWidth: w, clientHeight: h } = this.container
    this.eye.setViewOffset(w, h, 0, this.inset / 2, w, h)
    this.eye.updateMatrixWorld()
    this.sky.position.copy(this.eye.position)
    this.sky.scale.setScalar(this.eye.near * 2 + 5)
  }

  /** How much higher the camera must look from to see over any ridge between it and the middle of the view. */
  private clearAngle(): number {
    const base = elevationAt(this.zoom)
    const distance = this.zoom / Math.tan((FLAT_FOV * Math.PI) / 360)
    let need = base
    for (let i = 1; i <= 20; i++) {
      const d = 2 + (Math.cos(base) * distance * i) / 20
      const h = this.terrain.groundAt(this.focus.x + Math.cos(this.azimuth) * d, this.focus.z + Math.sin(this.azimuth) * d) + 0.6 - this.focus.y
      if (h > 0) need = Math.max(need, Math.atan2(h, d) + 0.07)
    }
    return Math.min(need, 1.2) - base
  }

  /** Where the ground under a screen point lies, measured from the middle of the view. */
  private under(clientX: number, clientY: number, zoom: number, azimuth: number): { x: number; z: number } {
    const rect = this.canvas.getBoundingClientRect()
    const half = Math.tan((FLAT_FOV * Math.PI) / 360)
    const scale = (2 * half) / rect.height
    const right = (clientX - rect.left - rect.width / 2) * scale
    const up = ((rect.height - this.inset) / 2 - (clientY - rect.top)) * scale
    const elevation = elevationAt(zoom) + this.tilt
    const [sin, cos] = [Math.sin(elevation), Math.cos(elevation)]
    const distance = zoom / half
    // Points close to the horizon would run away, so they are held back.
    const reach = (sin * distance) / Math.max(0.15, sin - up * cos)
    const ahead = reach * (cos + up * sin) - cos * distance
    const across = reach * right
    const [c, s] = [Math.cos(azimuth), Math.sin(azimuth)]
    return { x: across * s - ahead * c, z: -across * c - ahead * s }
  }

  private clampFocus(): void {
    this.focusGoal.x = THREE.MathUtils.clamp(this.focusGoal.x, 0, GRID)
    this.focusGoal.z = THREE.MathUtils.clamp(this.focusGoal.z, 0, GRID)
  }

  private resize(): void {
    this.gl.setSize(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight))
  }
}

/** Height of a model above its floor, found once. */
function modelHeight(g: THREE.BufferGeometry): number {
  if (!g.boundingBox) g.computeBoundingBox()
  return g.boundingBox!.max.y
}

/** Things worth clicking on. Trees and flowers are not. */
const inspectable = (t: PlacedObject['type']) => catalogEntry(t) !== undefined || OBJECT_DEFS[t].building !== undefined || OBJECT_DEFS[t].marina !== undefined || ['tee', 'pin', 'shed', 'gate', 'feeder', 'garden', 'vineyard', 'laundry', 'storehouse'].includes(t)

/** Courts and decks sit a little above the ground they stand on. */
function courtLift(course: CourseManager, x: number, z: number): number {
  const o = course.objectAt({ x: Math.floor(x), z: Math.floor(z) })
  return o && OBJECT_DEFS[o.type].building && o.type !== 'volleyball' ? (o.type === 'treestand' || o.type === 'boxblind' ? 1.52 : o.type === 'duckblind' ? 0.16 : 0.06) : 0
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

/** Tiles along each side of a piece of ground. */
const PIECE = 40

/** The ground in pieces that share one set of points. Heights and normals are filled in by the first sync. */
function gridGeometries(): THREE.BufferGeometry[] {
  const pos = new Float32Array(VERTS * VERTS * 3)
  for (let i = 0; i < VERTS * VERTS; i++) {
    pos[i * 3] = i % VERTS
    pos[i * 3 + 2] = Math.floor(i / VERTS)
  }
  const position = new THREE.BufferAttribute(pos, 3)
  const normal = new THREE.BufferAttribute(new Float32Array(pos.length), 3)
  const out: THREE.BufferGeometry[] = []
  for (let z0 = 0; z0 < GRID; z0 += PIECE) {
    for (let x0 = 0; x0 < GRID; x0 += PIECE) {
      const index: number[] = []
      for (let z = z0; z < Math.min(GRID, z0 + PIECE); z++) {
        for (let x = x0; x < Math.min(GRID, x0 + PIECE); x++) {
          const i = z * VERTS + x
          // Same diagonal as TerrainManager.heightAt.
          index.push(i, i + VERTS, i + 1, i + 1, i + VERTS, i + VERTS + 1)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', position)
      g.setAttribute('normal', normal)
      g.setIndex(index)
      // Tall enough for any height the land can have.
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + PIECE / 2, (MIN_HEIGHT + MAX_HEIGHT) / 2, z0 + PIECE / 2), Math.hypot(PIECE / 2, PIECE / 2, (MAX_HEIGHT - MIN_HEIGHT) / 2))
      out.push(g)
    }
  }
  return out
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
