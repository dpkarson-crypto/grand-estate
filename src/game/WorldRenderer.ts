import * as THREE from 'three'
import type { CourseManager } from './CourseManager'
import type { GolfRound } from './GolfRound'
import type { TerrainManager } from './TerrainManager'
import {
  clubhouseGeometry,
  golferModel,
  modelMaterial,
  palmGeometry,
  pierGeometry,
  pineGeometry,
  pinModel,
  teeGeometry,
} from './meshes'
import { surfacePalette, terrainMaterial, waterMaterial } from './shaders'
import type { TerrainUniforms } from './shaders'
import { GRID, Surface, VERTS } from './types'
import type { Hole, PlacedObject, Tile, TileRect } from './types'

/** atan(1/√2): the elevation at which a cube's three faces look equal. */
const ELEVATION = Math.atan(1 / Math.SQRT2)
const CAMERA_DISTANCE = 150
const MIN_ZOOM = 5
const MAX_ZOOM = 42
const FOCUS_HEIGHT = 1
const SKIRT_BOTTOM = -6
const BALL_RADIUS = 0.085
const MAX_CURSOR_TILES = 25
const TRAIL_POINTS = 600

export type CursorTone = 'neutral' | 'valid' | 'invalid'
const CURSOR_COLORS: Record<CursorTone, string> = { neutral: '#ffffff', valid: '#fff27a', invalid: '#ff4d4d' }

interface LinkView {
  line: THREE.Line
  label: THREE.Sprite
}

/** Draws the world from simulation data. Reads game state and never changes it. */
export class WorldRenderer {
  readonly canvas: HTMLCanvasElement
  private readonly gl: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400)
  private readonly raycaster = new THREE.Raycaster()
  private readonly container: HTMLElement
  private readonly terrain: TerrainManager
  private readonly course: CourseManager
  private readonly resizeObserver: ResizeObserver
  private readonly timer = new THREE.Timer()

  // Camera rig. Values ease toward their goals every frame.
  private readonly focus = new THREE.Vector3(33, FOCUS_HEIGHT, 31)
  private readonly focusGoal = this.focus.clone()
  private zoom = 25
  private zoomGoal = 25
  /** Pixels at the bottom of the screen covered by panels. The view centres on what is left. */
  private inset = 0
  private insetGoal = 0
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
  private readonly instanced: Record<'pine' | 'palm' | 'pier' | 'tee' | 'clubhouse', THREE.InstancedMesh>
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

  constructor(container: HTMLElement, terrain: TerrainManager, course: CourseManager) {
    this.container = container
    this.terrain = terrain
    this.course = course

    this.gl = new THREE.WebGLRenderer({ antialias: true })
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.canvas = this.gl.domElement
    this.canvas.style.display = 'block'
    this.canvas.style.touchAction = 'none'
    container.appendChild(this.canvas)
    this.scene.background = new THREE.Color('#1c84ae')

    this.addLights()

    this.surfaceTexture = new THREE.DataTexture(new Uint8Array(GRID * GRID), GRID, GRID, THREE.RedFormat, THREE.UnsignedByteType)
    this.surfaceTexture.unpackAlignment = 1
    this.heightTexture = new THREE.DataTexture(new Uint16Array(VERTS * VERTS), VERTS, VERTS, THREE.RedFormat, THREE.HalfFloatType)
    this.heightTexture.unpackAlignment = 1
    this.heightTexture.magFilter = this.heightTexture.minFilter = THREE.LinearFilter

    this.uniforms = { uSurface: { value: this.surfaceTexture }, uPalette: { value: surfacePalette() }, uGrid: { value: 0.07 } }
    this.ground = new THREE.Mesh(gridGeometry(), terrainMaterial(this.uniforms))
    this.ground.castShadow = this.ground.receiveShadow = true
    this.skirt = new THREE.Mesh(skirtGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), waterMaterial(this.heightTexture))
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

    this.instanced = {
      pine: this.addInstanced(pineGeometry(), GRID * GRID),
      palm: this.addInstanced(palmGeometry(), GRID * GRID),
      pier: this.addInstanced(pierGeometry(), GRID * GRID),
      tee: this.addInstanced(teeGeometry(), GRID * GRID),
      clubhouse: this.addInstanced(clubhouseGeometry(), Math.ceil((GRID * GRID) / 15)),
    }
    this.scene.add(this.pinGroup, this.linkGroup)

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
    this.zoom = this.zoomGoal = 25 / this.fit
    // Phones drop the graphics context in the background, and the shadow map with it.
    this.canvas.addEventListener('webglcontextrestored', () => (this.gl.shadowMap.needsUpdate = true))
  }

  // ---- Camera ----

  setBottomInset(pixels: number): void {
    this.insetGoal = pixels
  }

  /** Smaller side of the uncovered view as a fraction of its height, at most 1. */
  private get fit(): number {
    const { clientWidth: w, clientHeight: h } = this.container
    return Math.max(0.25, Math.min(w, h - this.insetGoal, h) / Math.max(1, h))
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
    this.zoomGoal = Math.min(MAX_ZOOM, radius) / this.fit
  }

  /** Point on the land or the sea surface under the pointer, or null when off the map. */
  pick(clientX: number, clientY: number): { x: number; z: number; tile: Tile } | null {
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2)
    this.raycaster.setFromCamera(ndc, this.camera)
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
    const v = new THREE.Vector3(x, Math.max(0, this.terrain.groundAt(x, z)), z).project(this.camera)
    const rect = this.canvas.getBoundingClientRect()
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
  }

  // ---- Build mode ----

  setCursor(rect: TileRect | null, tone: CursorTone = 'neutral'): void {
    this.cursor.visible = rect !== null
    if (!rect) return
    const pos = this.cursor.geometry.getAttribute('position') as THREE.BufferAttribute
    let n = 0
    const put = (x: number, z: number) => pos.setXYZ(n++, x, Math.max(this.terrain.vertexHeight(x, z), 0) + 0.03, z)
    for (let z = rect.z; z < rect.z + rect.d; z++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        if (!this.terrain.inBounds(x, z)) continue
        for (const [ax, az, bx, bz] of [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]]) {
          put(x + ax, z + az)
          put(x + bx, z + bz)
        }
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

  render(round: GolfRound | null): void {
    this.timer.update()
    const dt = Math.min(this.timer.getDelta(), 0.1)
    const time = this.timer.getElapsed()
    this.sync()
    this.updatePlay(round, dt)
    this.updateCamera(dt)
    this.water.material.uniforms.uTime.value = time
    this.uniforms.uGrid.value = round ? 0 : 0.07
    this.flags.forEach((f, i) => (f.rotation.y = -this.azimuth + Math.PI / 2 + 0.35 * Math.sin(time * 2.1 + i)))
    // Keep hole labels the same size on screen at every zoom level.
    for (const { label } of this.links) label.scale.set(this.zoom * 0.4, this.zoom * 0.1, 1)
    if (round) this.gl.shadowMap.needsUpdate = true
    this.gl.render(this.scene, this.camera)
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
    this.pinKit.geometries.forEach((g) => g.dispose())
    this.pinKit.materials.forEach((m) => m.dispose())
    this.surfaceTexture.dispose()
    this.heightTexture.dispose()
    this.timer.dispose()
    this.gl.dispose()
    this.canvas.remove()
  }

  // ---- Internals ----

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight('#e4f4ff', '#a8b780', 1.45))
    const sun = new THREE.DirectionalLight('#fff1d2', 3.1)
    sun.position.set(GRID / 2 - 44, 42, GRID / 2 - 10)
    sun.target.position.set(GRID / 2, 0, GRID / 2)
    sun.castShadow = true
    // Phones have less graphics memory, and their small screens hide the difference.
    const size = window.matchMedia('(pointer: coarse)').matches ? 2048 : 4096
    sun.shadow.mapSize.set(size, size)
    sun.shadow.radius = 2
    sun.shadow.normalBias = 0.05
    sun.shadow.bias = -0.0004
    Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 140 })
    this.scene.add(sun, sun.target)
  }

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
        this.instanced.pier.setMatrixAt(n++, m.makeTranslation(x + 0.5, this.terrain.deckHeight(x, z), z + 0.5))
      }
    }
    this.instanced.pier.count = n
    this.instanced.pier.instanceMatrix.needsUpdate = true
  }

  private syncObjects(): void {
    const counts = { pine: 0, palm: 0, tee: 0, clubhouse: 0 }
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
      q.setFromAxisAngle(up, tree ? vary * Math.PI * 2 : 0)
      this.instanced[o.type].setMatrixAt(counts[o.type]++, m.compose(p, q, new THREE.Vector3(scale, scale, scale)))
    }
    for (const type of ['pine', 'palm', 'tee', 'clubhouse'] as const) {
      this.instanced[type].count = counts[type]
      this.instanced[type].instanceMatrix.needsUpdate = true
    }
    this.clearLinks()
    this.course.holes.forEach((hole, i) => this.addLink(hole, i + 1))
  }

  private positionOf(o: PlacedObject): THREE.Vector3 {
    const c = this.course.centerOf(o)
    return new THREE.Vector3(c.x, this.terrain.heightAt(c.x, c.z), c.z)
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

  private updatePlay(round: GolfRound | null, dt: number): void {
    this.play.visible = round !== null
    this.linkGroup.visible = round === null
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
  }

  private clampFocus(): void {
    this.focusGoal.x = THREE.MathUtils.clamp(this.focusGoal.x, 0, GRID)
    this.focusGoal.z = THREE.MathUtils.clamp(this.focusGoal.z, 0, GRID)
  }

  private resize(): void {
    this.gl.setSize(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight))
  }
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

function labelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 160
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = 'rgba(16, 58, 44, 0.88)'
    ctx.beginPath()
    ctx.roundRect(20, 40, 600, 80, 40)
    ctx.fill()
    ctx.fillStyle = '#fff8e4'
    ctx.font = '600 50px "Fredoka Variable", system-ui, sans-serif'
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
