/** What a measurement shows for a change: which space, in which direction, and its size before and after. */
import type { Rect } from './geometry.ts'
import type { State } from './settle.ts'
import type { Change, Comparison, Layer } from './types.ts'

export type Pair<T> = [T, T]

/** One measurement of one change. */
export interface Measured {
  /** The changed layer, before and after. */
  target: Pair<Rect>
  /** The space that is measured, before and after. */
  space: Pair<Rect>
  axis: 'x' | 'y'
  value: Pair<number>
}

/** Picks the space that explains a change best, such as the gap for a new item spacing. */
export function measure(cmp: Comparison, change: Change, s0: State, s1: State): Measured {
  const layer = cmp.layers[change.layer]!
  const both = (f: (s: State) => Rect): Pair<Rect> => [f(s0), f(s1)]
  const target = both((s) => s.rect(layer))

  const result = (axis: 'x' | 'y', space: Pair<Rect>): Measured => ({
    target,
    space,
    axis,
    value: space.map((r) => Math.round(axis === 'x' ? r.w : r.h)) as Pair<number>,
  })

  const has = (k: Change['kind']) => change.kinds.includes(k)

  // Item spacing: the space between the first two layers that stay.
  if (change.kind === 'gap' || (has('gap') && !has('moved'))) {
    const [p, q] = layer.children.map((k) => cmp.layers[k]!).filter((l) => l.status === 'both' && l.a!.inFlow)
    if (p && q) {
      const sideways = layer.a!.layout!.mode === 'HORIZONTAL'
      return result(
        sideways ? 'x' : 'y',
        both((s) => {
          const u = s.rect(p)
          const v = s.rect(q)
          return sideways
            ? { x: u.x + u.w, y: u.y, w: Math.max(0, v.x - u.x - u.w), h: u.h }
            : { x: u.x, y: u.y + u.h, w: u.w, h: Math.max(0, v.y - u.y - u.h) }
        }),
      )
    }
  }

  // Padding: the first side that changed. Figma's order is top, right, bottom, left.
  if (has('padding') && !has('moved')) {
    const pads = [layer.b!.layout!.pad, layer.a!.layout!.pad] as const
    const side = pads[0].findIndex((v, i) => Math.abs(v - pads[1][i]!) > 0.4)

    const strip = (n: 0 | 1): Rect => {
      const r = target[n]
      const v = pads[n][side]!
      return [
        { ...r, h: v },
        { ...r, x: r.x + r.w - v, w: v },
        { ...r, y: r.y + r.h - v, h: v },
        { ...r, w: v },
      ][side]!
    }

    return result(side % 2 ? 'x' : 'y', [strip(0), strip(1)])
  }

  // Moved: the space to the layer before it, or to the edge of its container.
  const parent = layer.parent ? cmp.layers[layer.parent]! : null
  if (has('moved') && parent) {
    const [u, v] = target
    const sideways = Math.abs(v.x - u.x) > Math.abs(v.y - u.y)
    const near = neighbor(cmp, layer, parent, target, s0, s1, sideways)
    const from = near ?? parent
    return result(
      sideways ? 'x' : 'y',
      both((s) => {
        const own = s.rect(layer)
        const other = s.rect(from)
        if (sideways) {
          const start = near ? other.x + other.w : other.x
          return { x: start, y: own.y, w: Math.max(0, own.x - start), h: own.h }
        }
        const start = near ? other.y + other.h : other.y
        return { x: other.x, y: start, w: other.w, h: Math.max(0, own.y - start) }
      }),
    )
  }

  const wide =
    has('width') ||
    (has('widthHeight') && Math.abs(target[1].w - target[0].w) > Math.abs(target[1].h - target[0].h))
  return result(wide ? 'x' : 'y', target)
}

/** The closest layer before this one in both frames, above it or to its left. */
function neighbor(
  cmp: Comparison,
  layer: Layer,
  parent: Layer,
  [u, v]: Pair<Rect>,
  s0: State,
  s1: State,
  sideways: boolean,
): Layer | undefined {
  const end = (r: Rect) => (sideways ? r.x + r.w : r.y + r.h)
  return parent.children
    .map((k) => cmp.layers[k]!)
    .filter((l) => l !== layer && l.status === 'both')
    .filter((l) => {
      const r = s0.rect(l)
      const q = s1.rect(l)
      return sideways
        ? r.x + r.w <= u.x + 0.5 && q.x + q.w <= v.x + 0.5 && r.y < u.y + u.h && r.y + r.h > u.y
        : r.y + r.h <= u.y + 0.5 && q.y + q.h <= v.y + 0.5 && r.x < u.x + u.w && r.x + r.w > u.x
    })
    .sort((p, q) => {
      const a = s0.rect(p)
      const b = s0.rect(q)
      return sideways ? end(b) - a.x - a.w : end(b) - a.y - a.h
    })[0]
}
