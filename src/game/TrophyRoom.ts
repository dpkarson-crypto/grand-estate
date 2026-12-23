import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { slab, smoothMaterial } from './organic'
import { trophyParts } from './trophyModels'
import type { TrophyShape } from './Trophies'
import { SHELF_SIZE } from './EconomyManager'

export interface Exhibit {
  id: string
  shape: TrophyShape
  color: string
  place: number | null
}

interface Handlers {
  /** A trophy or an empty place was clicked. */
  onPick: (id: string | null, place: number) => void
  onMove: (id: string, place: number) => void
  /** The trophy under the pointer, with its place on screen. */
  onHover: (id: string | null, x: number, y: number) => void
}

const COLUMNS = 4
const SPACING = 1.06
/** Rows from the top: two on the wall, then two of pedestals. */
const ROWS = [{ y: 2.12, z: -1.36 }, { y: 1.42, z: -1.36 }, { y: 0.88, z: -0.55 }, { y: 0.66, z: 0.35 }]
const DRAG_PIXELS = 6
const MIDDLE = new THREE.Vector3(0, 1.52, -0.7)

function spot(place: number): THREE.Vector3 {
  const { y, z } = ROWS[Math.floor(place / COLUMNS)]
  return new THREE.Vector3(((place % COLUMNS) - (COLUMNS - 1) / 2) * SPACING, y, z)
}

/** The hall in the Grand Clubhouse: eight wall ledges and eight pedestals, drawn in its own canvas. */
export class TrophyRoom {
  private readonly gl: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40)
  private readonly container: HTMLElement
  private readonly handlers: Handlers
  private readonly shown = new Map<string, THREE.Group>()
  private readonly markers: THREE.Mesh[] = []
  private readonly pads: THREE.Mesh[] = []
  private readonly observer: ResizeObserver
  private readonly abort = new AbortController()
  private readonly raycaster = new THREE.Raycaster()
  private readonly coat = smoothMaterial('coat')
  private readonly metals = new Map<string, THREE.MeshStandardMaterial>()
  private selected: string | null = null
  private grab: { id: string; x: number; y: number; moved: boolean } | null = null
  private sway = 0
  private swayGoal = 0
  private frame = 0

  constructor(container: HTMLElement, handlers: Handlers) {
    this.container = container
    this.handlers = handlers
    this.gl = new THREE.WebGLRenderer({ antialias: true })
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.gl.shadowMap.enabled = true
    this.gl.toneMapping = THREE.ACESFilmicToneMapping
    this.gl.toneMappingExposure = 1.05
    this.gl.domElement.className = 'block touch-none'
    container.appendChild(this.gl.domElement)
    const pmrem = new THREE.PMREMGenerator(this.gl)
    const room = new RoomEnvironment()
    this.scene.environment = pmrem.fromScene(room, 0.03).texture
    this.scene.environmentIntensity = 0.42
    room.dispose()
    pmrem.dispose()
    this.build()
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(container)
    this.resize()
    this.listen()
    this.draw()
  }

  private build(): void {
    const loader = new THREE.TextureLoader()
    const photo = (name: string, x: number, y: number, color: string, roughness: number) => {
      const map = loader.load(`${import.meta.env.BASE_URL}tex/${name}.webp`)
      map.wrapS = map.wrapT = THREE.RepeatWrapping
      map.repeat.set(x, y)
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 8
      return new THREE.MeshStandardMaterial({ map, color, roughness })
    }
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.receiveShadow = true
      this.scene.add(mesh)
      return mesh
    }
    const wood = photo('wood', 1, 1, '#8a5a38', 0.45)
    const floor = add(new THREE.PlaneGeometry(14, 9), photo('wood', 7, 5, '#9a6a44', 0.28), 0, 0, 2)
    floor.rotation.x = -Math.PI / 2
    add(new THREE.PlaneGeometry(14, 5), photo('plaster', 6, 2, '#1d4a37', 0.9), 0, 2.5, -1.55)
    for (const s of [-1, 1]) add(new THREE.PlaneGeometry(9, 5), photo('plaster', 4, 2, '#1d4a37', 0.9), s * 4.6, 2.5, 2).rotation.y = -s * Math.PI / 2
    // Panelled dado, rail and cornice.
    add(new THREE.BoxGeometry(14, 0.95, 0.05), wood, 0, 0.475, -1.53)
    for (let x = -4.4; x <= 4.4; x += 0.8) add(new THREE.BoxGeometry(0.62, 0.62, 0.03), photo('wood', 0.5, 0.5, '#6f452a', 0.45), x, 0.5, -1.5)
    add(new THREE.BoxGeometry(14, 0.06, 0.1), wood, 0, 0.98, -1.5)
    add(new THREE.BoxGeometry(14, 0.16, 0.16), wood, 0, 3.05, -1.48)
    const rug = add(new THREE.PlaneGeometry(4.9, 2.7), photo('plaster', 8, 5, '#7a2328', 1), 0, 0.006, 0.1)
    rug.rotation.x = -Math.PI / 2
    const edge = add(new THREE.PlaneGeometry(5.1, 2.9), photo('plaster', 8, 5, '#c39a4e', 1), 0, 0.003, 0.1)
    edge.rotation.x = -Math.PI / 2

    const brass = new THREE.MeshStandardMaterial({ color: '#c9a04e', metalness: 1, roughness: 0.3 })
    const stone = photo('plaster', 1, 1, '#e9e3d6', 0.5)
    const glow = new THREE.MeshBasicMaterial({ color: '#f2b632', transparent: true, opacity: 0.5, depthWrite: false })
    for (let i = 0; i < SHELF_SIZE; i++) {
      const at = spot(i)
      if (i < COLUMNS * 2) {
        const ledge = add(slab([0.56, 0.035, 0.26], [0, 0, 0], '#5b3520', 0.01), smoothMaterial('paint'), at.x, at.y - 0.018, at.z - 0.03)
        ledge.castShadow = true
        add(new THREE.BoxGeometry(0.6, 0.62, 0.012), photo('plaster', 1, 1, '#24604a', 0.9), at.x, at.y + 0.28, -1.54)
      } else {
        const column = add(new THREE.BoxGeometry(0.36, at.y - 0.05, 0.36), stone, at.x, (at.y - 0.05) / 2, at.z)
        column.castShadow = true
        for (const [w, h, y] of [[0.44, 0.045, at.y - 0.022], [0.44, 0.09, 0.045]]) add(new THREE.BoxGeometry(w, h, w), stone, at.x, y, at.z).castShadow = true
        add(new THREE.BoxGeometry(0.2, 0.06, 0.01), brass, at.x, at.y - 0.18, at.z + 0.182)
      }
      const marker = add(new THREE.RingGeometry(0.11, 0.135, 40).rotateX(-Math.PI / 2), glow, at.x, at.y + 0.006, at.z)
      marker.receiveShadow = false
      this.markers.push(marker)
      // Unseen target, so an empty place is easy to hit.
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.3), new THREE.MeshBasicMaterial())
      pad.position.copy(at).add(new THREE.Vector3(0, 0.26, 0))
      pad.updateMatrixWorld()
      pad.userData.place = i
      this.pads.push(pad)
    }

    this.scene.background = new THREE.Color('#0f211a')
    this.scene.add(new THREE.HemisphereLight('#ffe9c8', '#3a2618', 0.5))
    for (const x of [-1.6, 0, 1.6]) {
      const lamp = new THREE.SpotLight('#ffdfae', 46, 9, 0.62, 0.7, 1.8)
      lamp.position.set(x, 4.1, 2.4)
      lamp.target.position.set(x, 1.1, -0.8)
      lamp.castShadow = x === 0
      lamp.shadow.mapSize.set(1024, 1024)
      lamp.shadow.bias = -0.0006
      lamp.shadow.radius = 5
      this.scene.add(lamp, lamp.target)
    }
  }

  private metal(color: string): THREE.MeshStandardMaterial {
    let m = this.metals.get(color)
    if (!m) this.metals.set(color, (m = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.2, envMapIntensity: 2.6 })))
    return m
  }

  show(exhibits: readonly Exhibit[], selected: string | null): void {
    this.selected = selected
    const keep = new Set<string>()
    for (const e of exhibits) {
      if (e.place === null) continue
      keep.add(e.id)
      let group = this.shown.get(e.id)
      if (!group) {
        group = new THREE.Group()
        const { metal, other } = trophyParts(e.shape)
        for (const [geometry, material] of [[metal, this.metal(e.color)], [other, this.coat]] as const) {
          if (!geometry) continue
          const mesh = new THREE.Mesh(geometry, material)
          mesh.castShadow = mesh.receiveShadow = true
          mesh.userData.id = e.id
          group.add(mesh)
        }
        this.shown.set(e.id, group)
        this.scene.add(group)
      }
      group.userData.place = e.place
      if (this.grab?.id !== e.id) group.position.copy(spot(e.place))
    }
    for (const [id, group] of this.shown) {
      if (keep.has(id)) continue
      this.scene.remove(group)
      this.shown.delete(id)
    }
    const used = new Set([...this.shown.values()].map((g) => g.userData.place as number))
    const mine = selected ? (this.shown.get(selected)?.userData.place ?? null) : null
    this.markers.forEach((m, i) => (m.visible = i === mine || (selected !== null && !used.has(i))))
  }

  private aim(x: number, y: number): void {
    const rect = this.gl.domElement.getBoundingClientRect()
    this.raycaster.setFromCamera(new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2), this.camera)
  }

  private trophyAt(x: number, y: number): string | null {
    this.aim(x, y)
    return (this.raycaster.intersectObjects([...this.shown.values()], true)[0]?.object.userData.id as string | undefined) ?? null
  }

  private placeAt(x: number, y: number): number | null {
    this.aim(x, y)
    return (this.raycaster.intersectObjects(this.pads, false)[0]?.object.userData.place as number | undefined) ?? null
  }

  private listen(): void {
    const { domElement: canvas } = this.gl
    const options = { signal: this.abort.signal }
    canvas.addEventListener('pointerdown', (e) => {
      const id = this.trophyAt(e.clientX, e.clientY)
      if (id) {
        canvas.setPointerCapture(e.pointerId)
        this.grab = { id, x: e.clientX, y: e.clientY, moved: false }
      } else {
        const place = this.placeAt(e.clientX, e.clientY)
        if (place !== null) this.handlers.onPick(null, place)
      }
    }, options)
    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect()
      this.swayGoal = ((e.clientX - rect.left) / rect.width - 0.5) * 0.5
      const { grab } = this
      if (!grab) {
        if (e.pointerType === 'touch') return
        const id = this.trophyAt(e.clientX, e.clientY)
        canvas.style.cursor = id ? 'grab' : ''
        return this.handlers.onHover(id, e.clientX - rect.left, e.clientY - rect.top)
      }
      if (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < DRAG_PIXELS) return
      grab.moved = true
      canvas.style.cursor = 'grabbing'
      this.handlers.onHover(null, 0, 0)
      // Carry it in front of everything, at a fixed distance from the eye.
      this.aim(e.clientX, e.clientY)
      const group = this.shown.get(grab.id)
      const depth = this.camera.position.distanceTo(MIDDLE) * 0.72
      group?.position.copy(this.raycaster.ray.at(depth, new THREE.Vector3())).add(new THREE.Vector3(0, -0.2, 0))
    }, options)
    const drop = (e: PointerEvent, done: boolean) => {
      const { grab } = this
      this.grab = null
      canvas.style.cursor = ''
      if (!grab) return
      const group = this.shown.get(grab.id)
      if (!group) return
      const from = group.userData.place as number
      group.position.copy(spot(from))
      if (!done) return
      const place = grab.moved ? this.placeAt(e.clientX, e.clientY) : null
      if (!grab.moved) this.handlers.onPick(grab.id, from)
      else if (place !== null && place !== from) this.handlers.onMove(grab.id, place)
    }
    canvas.addEventListener('pointerup', (e) => drop(e, true), options)
    canvas.addEventListener('pointercancel', (e) => drop(e, false), options)
    canvas.addEventListener('pointerleave', () => this.handlers.onHover(null, 0, 0), options)
  }

  private draw = (): void => {
    this.frame = requestAnimationFrame(this.draw)
    this.sway += (this.swayGoal - this.sway) * 0.06
    const { aspect } = this.camera
    // Stand back far enough to fit four columns, however narrow the screen.
    const half = Math.tan((this.camera.fov * Math.PI) / 360)
    const distance = Math.max(1.5 / half, 2.45 / (half * aspect))
    this.camera.position.set(this.sway, MIDDLE.y + distance * 0.13, MIDDLE.z + distance)
    this.camera.lookAt(MIDDLE)
    if (this.selected && !this.grab) this.markers.forEach((m) => ((m.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(performance.now() / 260) * 0.25))
    this.gl.render(this.scene, this.camera)
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.gl.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    this.abort.abort()
    this.observer.disconnect()
    this.scene.environment?.dispose()
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      // Trophy shapes are kept for the next visit.
      if (!o.userData.id) o.geometry.dispose()
      const m = o.material as THREE.MeshStandardMaterial
      m.map?.dispose()
      m.dispose()
    })
    this.gl.dispose()
    this.gl.forceContextLoss()
    this.gl.domElement.remove()
  }
}
