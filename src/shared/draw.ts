/** Decides how the preview draws each layer. */
import type { Comparison, Layer } from './types.ts'

export type DrawMode = 'box' | 'picture'

/** Layers that can be drawn as a box. */
const BOXES = ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION', 'RECTANGLE', 'GROUP']

/**
 * How the preview draws each layer. Most are pictures of the real layer. A layer that changes size or
 * color, or that has something moving inside, is drawn as a box so its parts can move on their own.
 */
export function drawModes(cmp: Comparison): Record<string, DrawMode> {
  const out: Record<string, DrawMode> = {}

  /** Whether anything in this layer changes. */
  const busy = (l: Layer): boolean => {
    const inside = l.children.map((k) => busy(cmp.layers[k]!)).some(Boolean)
    const self =
      l.swap === 'background' ||
      l.tweens.some((t) => t.field !== 'opacity') ||
      l.contrib.some((c) => c.prop === 'w' || c.prop === 'h')
    const type = (l.b ?? l.a)!.type
    const canBeBox =
      l.status === 'both' && l.swap !== 'whole' && !l.b!.rotation && !l.a!.rotation && BOXES.includes(type)
    out[l.key] = l.key === cmp.root || (canBeBox && (inside || self)) ? 'box' : 'picture'
    return (
      inside ||
      self ||
      l.swap !== 'none' ||
      l.status !== 'both' ||
      l.contrib.length > 0 ||
      l.tweens.length > 0
    )
  }

  busy(cmp.layers[cmp.root]!)
  return out
}

/** A picture that has to be taken of a real layer. */
interface PictureNeed {
  key: string
  role: 'before' | 'after'
  id: string
}

/** Every picture that the preview needs. Layers inside a picture need none of their own. */
export function picturesFor(cmp: Comparison): PictureNeed[] {
  const modes = drawModes(cmp)
  const out: PictureNeed[] = []

  const go = (k: string) => {
    const l = cmp.layers[k]!
    if (modes[k] === 'box') {
      l.children.forEach(go)
      return
    }
    if (l.b) out.push({ key: k, role: 'before', id: l.b.id })
    if (l.a && (!l.b || l.swap === 'whole')) out.push({ key: k, role: 'after', id: l.a.id })
  }

  go(cmp.root)
  return out
}
