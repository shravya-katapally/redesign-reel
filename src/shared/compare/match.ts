/** Finds out which layer in Before is the same as which layer in After. */
import type { Layer, Snap } from '../types.ts'
import { near, type Draft } from './draft.ts'
import { isWholeSwap } from './looks.ts'

/** Layers that can hold other layers. They match each other, any other type only matches its own. */
const FRAMES = ['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION']

/** Whether two layers with the same name can be the same layer. */
const compatible = (b: Snap, a: Snap) =>
  b.type === a.type || (FRAMES.includes(b.type) && FRAMES.includes(a.type))

/** Everything about a layer except its name and position, to spot layers that were only renamed. */
const fingerprint = (s: Snap): string =>
  JSON.stringify([
    s.type,
    s.w,
    s.h,
    s.opacity,
    s.fills.map((f) => f.key),
    s.strokes.map((f) => f.key),
    s.strokeWeight,
    s.radius,
    s.shadow,
    s.blur,
    s.text?.chars,
    s.text?.size,
    s.children.map((c) => [c.x, c.y, fingerprint(c)]),
  ])

/**
 * Adds a layer and everything in it to the draft, and returns its key. `before` or `after` is null when the
 * layer is only in one of the frames.
 */
export function addLayer(
  draft: Draft,
  before: Snap | null,
  after: Snap | null,
  parent: string | null = null,
): string {
  const b = before
  const a = b?.type === 'GROUP' && after?.type === 'GROUP' ? settleGroup(b, after) : after
  const key = `L${Object.keys(draft.layers).length}`
  const layer: Layer = {
    key,
    parent,
    b,
    a,
    status: b && a ? 'both' : b ? 'removed' : 'added',
    contrib: [],
    tweens: [],
    swap: 'none',
    children: [],
  }
  draft.layers[key] = layer
  // Another component is replaced as a whole, so its parts do not matter.
  if (b && a && !isWholeSwap(b, a)) layer.children = addChildren(draft, b, a, key)
  return key
}

/** Matches the children of two layers, and adds them in the order of the layer list. */
function addChildren(draft: Draft, b: Snap, a: Snap, parent: string): string[] {
  const { pairs, unmatched, renamed } = matchChildren(b, a)
  const keys: string[] = []

  /** Hidden layers count as not there, so showing or hiding a layer is a change too. */
  const push = (before: Snap | null, after: Snap | null) => {
    const seenBefore = before?.visible ? before : null
    const seenAfter = after?.visible ? after : null
    if (!seenBefore && !seenAfter) return
    const key = addLayer(draft, seenBefore, seenAfter, parent)
    const inBoth = before && after
    if (!seenBefore) draft.note(key, inBoth ? 'shown' : 'added')
    if (!seenAfter) draft.note(key, inBoth ? 'hidden' : 'removed')
    if ((before && renamed.has(before)) || (after && renamed.has(after))) draft.renamed.add(key)
    keys.push(key)
  }

  // Follows the order of Before. New layers come right before the matched layer that they stand in front of.
  const placeInAfter = new Map(a.children.map((child, i) => [child, i]))
  let reached = -1
  for (const child of b.children) {
    const partner = pairs.get(child) ?? null
    if (partner) {
      const place = placeInAfter.get(partner)!
      for (const added of a.children.slice(reached + 1, place)) if (unmatched.delete(added)) push(null, added)
      reached = Math.max(reached, place)
    }
    push(child, partner)
  }
  for (const added of a.children) if (unmatched.delete(added)) push(null, added)
  return keys
}

/** `pairs` goes from Before to After. `unmatched` are the layers of After that nothing was found for. */
function matchChildren(b: Snap, a: Snap) {
  const pairs = new Map<Snap, Snap>()

  // First by name. Layers with the same name are matched in order.
  const byName = new Map<string, Snap[]>()
  for (const child of a.children) byName.set(child.name, [...(byName.get(child.name) ?? []), child])
  for (const child of b.children) {
    const sameName = byName.get(child.name)
    const i = sameName?.findIndex((q) => compatible(child, q)) ?? -1
    if (sameName && i >= 0) pairs.set(child, sameName.splice(i, 1)[0]!)
  }

  // A layer that was only renamed looks the same in both frames, so it can still move smoothly.
  const free = [...byName.values()].flat()
  for (const child of b.children) {
    if (pairs.has(child)) continue
    const i = free.findIndex((q) => q.type === child.type && fingerprint(q) === fingerprint(child))
    if (i >= 0) pairs.set(child, free.splice(i, 1)[0]!)
  }

  // Same place and type but another name: most likely renamed and edited. It fades (rule 17d).
  const renamed = new Set<Snap>()
  for (const child of b.children) {
    if (pairs.has(child)) continue
    const twin = free.find(
      (q) => q.type === child.type && !renamed.has(q) && near(q.x, child.x) && near(q.y, child.y),
    )
    if (twin) renamed.add(child).add(twin)
  }
  return { pairs, unmatched: new Set(free), renamed }
}

/**
 * A group has no size of its own: it wraps its layers. When only some of its layers moved, keep the
 * group still and give each layer its real move. Otherwise the untouched ones would seem to move.
 */
function settleGroup(b: Snap, a: Snap): Snap {
  const isSame =
    b.children.length === a.children.length &&
    b.children.every((child, i) => {
      const q = a.children[i]!
      return (
        child.name === q.name &&
        near(child.x, q.x) &&
        near(child.y, q.y) &&
        near(child.w, q.w) &&
        near(child.h, q.h)
      )
    })
  if (isSame) return a
  const { x, y, w, h } = b
  const children = a.children.map((child) => ({ ...child, x: child.x + a.x - x, y: child.y + a.y - y }))
  return { ...a, x, y, w, h, children }
}
