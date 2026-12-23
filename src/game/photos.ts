import * as THREE from 'three'

/** Photo textures shared by the ground, buildings and boats, kept as one stacked texture. */
export const LAYERS = ['grass', 'ground', 'paving', 'plaster', 'wood', 'stone', 'sand', 'asphalt', 'shingle', 'hedge'] as const
export const layer = (name: (typeof LAYERS)[number]) => `${LAYERS.indexOf(name)}.0`
const SIZE = 512

const blank = () => {
  const t = new THREE.DataArrayTexture(new Uint8Array(LAYERS.length * 4).fill(255), 1, 1, LAYERS.length)
  t.needsUpdate = true
  return t
}
export const photos = { value: blank() as THREE.DataArrayTexture }
/** Average colour of each photo. Dividing by it leaves only the detail, which then takes any tint. */
export const photoMeans = { value: LAYERS.map(() => new THREE.Vector3(1, 1, 1)) }
export const leaves = { value: null as THREE.Texture | null }
export const clock = { value: 0 }

export const PHOTO_PARS = /* glsl */ `
uniform highp sampler2DArray uPhotos;
uniform vec3 uMeans[${LAYERS.length}];
/** Detail of a photo around 1. */
vec3 photo(float layer, vec2 uv) { return texture(uPhotos, vec3(uv, layer)).rgb / uMeans[int(layer + 0.5)]; }
`

let started = false
/** Load the photos once. Everything is drawn in plain colours until they arrive. */
export function loadPhotos(): void {
  if (started) return
  started = true
  const root = `${import.meta.env.BASE_URL}tex/`
  const image = async (name: string) => createImageBitmap(await (await fetch(`${root}${name}.webp`)).blob())
  void Promise.all(LAYERS.map(image)).then((images) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const data = new Uint8Array(SIZE * SIZE * 4 * LAYERS.length)
    images.forEach((img, i) => {
      ctx.drawImage(img, 0, 0, SIZE, SIZE)
      const pixels = ctx.getImageData(0, 0, SIZE, SIZE).data
      data.set(pixels, i * SIZE * SIZE * 4)
      const mean = new THREE.Vector3()
      const linear = (v: number) => (v / 255) ** 2.2
      for (let k = 0; k < pixels.length; k += 64) mean.add(new THREE.Vector3(linear(pixels[k]), linear(pixels[k + 1]), linear(pixels[k + 2])))
      photoMeans.value[i].copy(mean.divideScalar(pixels.length / 64))
    })
    const t = new THREE.DataArrayTexture(data, SIZE, SIZE, LAYERS.length)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.generateMipmaps = true
    t.anisotropy = 8
    t.needsUpdate = true
    photos.value.dispose()
    photos.value = t
  }).catch((error) => console.error('The ground photos could not be loaded.', error))
}

export function leafTexture(): THREE.Texture {
  if (!leaves.value) {
    const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}tex/leaves.webp`)
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = false
    t.anisotropy = 4
    leaves.value = t
  }
  return leaves.value
}
