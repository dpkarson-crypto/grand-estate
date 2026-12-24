import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { TERRAINS } from '../game/Landforms'
import type { TerrainKind } from '../game/Landforms'
import { Mark, SHADES, readSketch } from '../game/mapSketch'
import { surfaceColor } from '../game/shaders'
import { Surface } from '../game/types'

/** A small shaded map drawn from its text form. */
export function LandMap({ map, kind, className }: { map: string; kind: TerrainKind; className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const size = Math.round(Math.sqrt(map.length)) || 1
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx || !map) return
    const [r, g, b] = TERRAINS[kind].water
    const sea = (red: number, green: number, blue: number) => `rgb(${Math.round(red * r)}, ${Math.round(green * g)}, ${Math.round(blue * b)})`
    const colors: Record<number, string> = {
      [Mark.Deep]: sea(22, 78, 104), [Mark.Shallow]: sea(52, 138, 142), [Mark.Sand]: surfaceColor(kind, Surface.Beach), [Mark.Grass]: surfaceColor(kind, Surface.Grass), [Mark.Dirt]: surfaceColor(kind, Surface.Dirt),
      [Mark.Rock]: TERRAINS[kind].cliff, [Mark.Snow]: '#eef2f6', [Mark.Trees]: kind === 'desert' ? '#6d7a48' : '#3d5430', [Mark.Lawn]: '#8fc05c', [Mark.Built]: '#f4ead2',
    }
    const image = ctx.createImageData(size, size)
    const color = new THREE.Color()
    readSketch(map).forEach(({ mark, shade }, i) => {
      const light = mark === Mark.Built || mark <= Mark.Shallow ? 1 : 0.66 + (shade / (SHADES - 1)) * 0.72
      color.setStyle(colors[mark] ?? '#000', THREE.SRGBColorSpace).convertLinearToSRGB()
      image.data.set([color.r, color.g, color.b, 1].map((v, k) => v * 255 * (k < 3 ? light : 1)), i * 4)
    })
    ctx.putImageData(image, 0, 0)
  }, [map, kind, size])
  return <canvas ref={canvas} width={size} height={size} aria-hidden className={`rounded-lg bg-club ${className}`} />
}
