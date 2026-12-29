/** Pictures of the user's layers for the preview, or sharper ones for a file that the window makes. */
import { drawModes, picturesFor } from '../shared/draw.ts'
import type { Point, Rect as Box } from '../shared/geometry.ts'
import type { Picture } from '../shared/messages.ts'
import type { Comparison, Layer } from '../shared/types.ts'
import type { SourcePair } from './snapshot.ts'

/** The normal preview needs no more pixels per frame pixel than this. */
const NORMAL_SCALE = 2

/** And no pictures wider than this. */
const NORMAL_WIDTH = 800

/** Pictures of layers, and the images used as fills, by Figma's own code for them. */
interface Shots {
  pictures: Picture[]
  images: Record<string, Uint8Array>
}

/** exportAsync only reads, so nothing appears on the canvas. */
export async function takePictures(cmp: Comparison, frames: SourcePair, sharp?: number): Promise<Shots> {
  const width = Math.max(frames.before.width, frames.after.width)
  const scale = Math.max(0.25, Math.min(4, sharp ?? Math.min(NORMAL_SCALE, NORMAL_WIDTH / width)))
  const pictures: Picture[] = []
  for (const { key, role, id } of picturesFor(cmp)) {
    const n = (await figma.getNodeByIdAsync(id)) as SceneNode | null
    const box = n?.absoluteBoundingBox
    if (!n || !box) continue
    try {
      const png = await n.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } })
      const frame = frames[role].absoluteBoundingBox!
      const parent = placeOf(cmp, cmp.layers[key]!, role === 'before' ? 'b' : 'a')
      const seen = 'absoluteRenderBounds' in n ? n.absoluteRenderBounds : null

      /** From a place on the canvas to a place inside the layer's parent. */
      const inParent = (r: Rect): Box => ({
        x: r.x - frame.x - parent.x,
        y: r.y - frame.y - parent.y,
        w: r.width,
        h: r.height,
      })

      pictures.push({ key, role, png, scale, seen: seen && inParent(seen), box: inParent(box) })
    } catch {
      /* An empty layer has no picture. */
    }
  }
  return { pictures, images: await imageFills(cmp) }
}

/** Where a layer's parent lies in the whole frame. */
function placeOf(cmp: Comparison, l: Layer, side: 'a' | 'b'): Point {
  let x = 0
  let y = 0
  for (let q = l; q.parent; q = cmp.layers[q.parent]!) {
    const snap = q[side] ?? q.b ?? q.a!
    x += snap.x
    y += snap.y
  }
  return { x, y }
}

/** The image files behind layers that are drawn as boxes. */
async function imageFills(cmp: Comparison): Promise<Record<string, Uint8Array>> {
  const images: Record<string, Uint8Array> = {}
  const modes = drawModes(cmp)
  const boxes = Object.values(cmp.layers).filter((l) => modes[l.key] === 'box')
  for (const fill of boxes.flatMap((l) => [l.b, l.a]).flatMap((s) => s?.art?.fills ?? [])) {
    if (fill.type !== 'IMAGE' || !fill.imageHash || images[fill.imageHash]) continue
    const bytes = await figma.getImageByHash(fill.imageHash)?.getBytesAsync()
    if (bytes) images[fill.imageHash] = bytes
  }
  return images
}
