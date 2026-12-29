/**
 * Finds out why layers move and change size. In a real design most of them only follow another layer: a banner
 * is removed, and everything below it moves up. This splits every movement into parts, and gives each part to the
 * change that caused it. So the steps can play in any order, and every layer still ends exactly at its place in
 * After (rule 6). Only layers that moved by themselves show up in the list of changes.
 */
import type { KindId } from '../kinds.ts'
import type { Axis, Contribution, Layer, Snap } from '../types.ts'
import { CLOSE, near, sizeOf, type Draft } from './draft.ts'

/** How many pixels of a movement each change is responsible for. The key is the layer that changed. */
type Causes = Map<string, number>

/** Everything is worked out sideways and up and down, one after the other. */
const AXES: Axis[] = ['x', 'y']

/** All pixels together. */
const sum = (causes: Causes) => [...causes.values()].reduce((a, b) => a + b, 0)

/** Adds causes to others, or a part of them. */
function add(into: Causes, from: Causes, part = 1): Causes {
  for (const [key, pixels] of from) into.set(key, (into.get(key) ?? 0) + pixels * part)
  return into
}

/** Puts whatever the known causes do not explain on the largest of them, so the parts always add up. */
function fitTo(causes: Causes, distance: number): Causes {
  if (!causes.size) return causes
  const largest = [...causes].sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]))[0]![0]
  causes.set(largest, causes.get(largest)! + distance - sum(causes))
  for (const [key, pixels] of causes) if (Math.abs(pixels) < 0.01) causes.delete(key)
  return causes
}

/** Whether the first layer lies inside the second. */
const inside = (s: Snap, q: Snap) =>
  s.x >= q.x - CLOSE && s.y >= q.y - CLOSE && s.x + s.w <= q.x + q.w + CLOSE && s.y + s.h <= q.y + q.h + CLOSE

/** Whether two layers overlap. */
const touch = (q: Snap, r: Snap) => q.x < r.x + r.w && r.x < q.x + q.w && q.y < r.y + r.h && r.y < q.y + q.h

/** Which auto layout settings of a container changed. */
function layoutKinds(layer: Layer): KindId[] {
  const before = layer.b!.layout
  const after = layer.a!.layout
  if (!before || !after) return []
  const kinds: KindId[] = []
  if (before.mode !== after.mode)
    kinds.push(before.mode === 'GRID' || after.mode === 'GRID' ? 'grid' : 'direction')
  if (!near(before.gap, after.gap)) kinds.push('gap')
  if (before.pad.some((v, i) => !near(v, after.pad[i]!))) kinds.push('padding')
  if (before.align !== after.align) kinds.push('alignment')
  if (before.wrap !== after.wrap) kinds.push('wrap')
  return kinds
}

/** Fills in the movement of every layer, and notes the layers that moved or were resized by themselves. */
export function explainMoves(draft: Draft) {
  const reasons = new Reasons(draft)
  for (const layer of Object.values(draft.layers)) {
    if (layer.status !== 'both') continue
    const parts: Contribution[] = []
    for (const axis of AXES) {
      for (const [change, d] of reasons.ofSize(layer, axis))
        parts.push({ prop: axis === 'x' ? 'w' : 'h', change, d })
      for (const [change, d] of reasons.ofPlace(layer, axis)) parts.push({ prop: axis, change, d })
    }
    layer.contrib = parts
    if (reasons.changedOrder(layer)) {
      draft.note(layer.key, 'order')
      if (layer.swap === 'none') layer.swap = 'whole'
    }
  }
}

/**
 * Answers why a layer moved or changed size. Often the answer is another layer, which gets the same
 * question.
 */
class Reasons {
  // Answers are kept, because layers ask for each other's reasons all the time.
  private readonly sizes = new Map<string, Causes>()
  private readonly places = new Map<string, Causes>()
  private readonly dragged = new Map<string, Set<string>>()
  /** Questions that are being answered right now. Stops two layers from asking each other forever. */
  private readonly busy = new Set<string>()

  constructor(private readonly draft: Draft) {}

  /** Why a layer changed its size in one direction. */
  ofSize(layer: Layer, axis: Axis): Causes {
    if (layer.status !== 'both') return new Map()
    const distance = sizeOf(layer.a!, axis) - sizeOf(layer.b!, axis)
    return this.answer(this.sizes, `size ${layer.key}${axis}`, distance, () =>
      this.findSize(layer, axis, distance),
    )
  }

  /** Why a layer moved in one direction. */
  ofPlace(layer: Layer, axis: Axis): Causes {
    if (layer.status !== 'both' || !layer.parent) return new Map()
    const distance = layer.a![axis] - layer.b![axis]
    const inLayout = this.draft.layer(layer.parent).a!.layout && layer.a!.inFlow && layer.b!.inFlow
    return this.answer(this.places, `place ${layer.key}${axis}`, distance, () =>
      inLayout ? this.findPlaceInLayout(layer, axis, distance) : this.findFreePlace(layer, axis, distance),
    )
  }

  /** Works out an answer once. No causes when nothing changed, or when the question is already being answered. */
  private answer(known: Map<string, Causes>, id: string, distance: number, find: () => Causes): Causes {
    const old = known.get(id)
    if (old) return old
    if (Math.abs(distance) < CLOSE || this.busy.has(id)) return new Map()
    this.busy.add(id)
    const causes = find()
    this.busy.delete(id)
    known.set(id, causes)
    return causes
  }

  // --- Size ---------------------------------------------------------------------------------------------

  private findSize(layer: Layer, axis: Axis, distance: number): Causes {
    const { draft } = this
    const a = layer.a!
    const itself: Causes = new Map([[layer.key, distance]])

    // A group is as large as what is in it.
    if (a.type === 'GROUP') {
      const causes: Causes = new Map()
      for (const child of draft.childrenOf(layer.key))
        add(add(causes, this.ofPlace(child, axis)), this.ofSize(child, axis))
      return causes.size ? fitTo(causes, distance) : itself
    }
    if (layer.swap === 'whole') return itself

    // Text that is as large as its words: either the words changed, or it got narrower and needs more lines.
    if (layer.b!.text && a.text && (axis === 'x' ? a.text.autoW : a.text.autoH)) {
      if (draft.kinds.get(layer.key)?.size) return itself
      const width = this.ofSize(layer, 'x')
      if (axis === 'y' && width.size) return fitTo(new Map(width), distance)
    }

    const sizing = axis === 'x' ? a.sizingH : a.sizingV
    const causes =
      (sizing === 'FILL' && this.fillsParent(layer, axis, distance)) ||
      (sizing === 'HUG' && this.hugsChildren(layer, axis, distance)) ||
      this.stretches(layer, axis, distance)
    if (causes) return causes

    draft.note(layer.key, axis === 'x' ? 'width' : 'height')
    return itself
  }

  /** “Fill container”: the container changed, or the other layers in it left more or less room. */
  private fillsParent(layer: Layer, axis: Axis, distance: number): Causes | null {
    const { draft } = this
    if (!layer.parent) return null
    const parent = draft.layer(layer.parent)
    const fromParent = this.ofSize(parent, axis)
    if (fromParent.size) return fitTo(new Map(fromParent), distance)
    const kinds = layoutKinds(parent)
    if (kinds.length) {
      kinds.forEach((kind) => draft.note(parent.key, kind))
      return new Map([[parent.key, distance]])
    }
    const causes = this.ofSiblings(parent, axis, layer)
    return causes.size ? fitTo(causes, distance) : null
  }

  /** “Hug contents”: its gap or padding changed, or the layers in it did. */
  private hugsChildren(layer: Layer, axis: Axis, distance: number): Causes | null {
    const { draft } = this
    const before = layer.b!.layout
    const after = layer.a!.layout
    if (!before || !after) return null
    const causes: Causes = new Map()
    const inFlow = draft.childrenOf(layer.key).filter((child) => (child.a ?? child.b)!.inFlow)
    /** Layers lie behind each other in this direction, so their sizes and gaps add up. */
    const isAlong = (after.mode === 'HORIZONTAL') === (axis === 'x')

    const kinds = layoutKinds(layer)
    if (kinds.length) {
      const sides = axis === 'x' ? [1, 3] : [0, 2]
      let own = sides.reduce((sum, side) => sum + after.pad[side]! - before.pad[side]!, 0)
      if (isAlong) {
        const gaps = inFlow.filter((child) => child.status !== 'added').length - 1
        own += gaps * (after.gap - before.gap)
      }
      if (own || kinds.includes('direction') || kinds.includes('wrap')) {
        causes.set(layer.key, own || distance)
        kinds.forEach((kind) => draft.note(layer.key, kind))
      }
    }

    if (isAlong)
      for (const child of inFlow) {
        if (child.status === 'both') add(causes, this.ofSize(child, axis))
        else causes.set(child.key, this.roomOf(child, layer, axis))
      }
    else if (!causes.size) {
      // Across, the container is as large as its largest layer.
      const [largest] = inFlow
        .map((child) =>
          child.status === 'both' ? this.ofSize(child, axis) : new Map([[child.key, distance]]),
        )
        .sort((p, q) => Math.abs(sum(q)) - Math.abs(sum(p)))
      if (largest) add(causes, largest)
    }
    return causes.size ? fitTo(causes, distance) : null
  }

  /** The constraints “Left and right” or “Scale”: it follows the size of its container. */
  private stretches(layer: Layer, axis: Axis, distance: number): Causes | null {
    const a = layer.a!
    const constraint = axis === 'x' ? a.constraintH : a.constraintV
    if (!layer.parent || a.inFlow || (constraint !== 'STRETCH' && constraint !== 'SCALE')) return null
    const causes = this.ofSize(this.draft.layer(layer.parent), axis)
    if (!causes.size || (constraint === 'STRETCH' && !near(sum(causes), distance))) return null
    return fitTo(new Map(causes), distance)
  }

  // --- Place --------------------------------------------------------------------------------------------

  /** Inside auto layout: the layers before it, the gaps and the padding push the layer. */
  private findPlaceInLayout(layer: Layer, axis: Axis, distance: number): Causes {
    const { draft } = this
    const parent = draft.layer(layer.parent!)
    if (this.draggedIn(parent).has(layer.key)) return this.movedItself(layer, distance)

    const before = parent.b!.layout
    const after = parent.a!.layout
    const kinds = layoutKinds(parent)
    let causes: Causes = new Map()
    if (before && after && (after.mode === 'HORIZONTAL') === (axis === 'x')) {
      causes = this.pushedBySiblings(layer, parent, axis)
    } else if (kinds.length) {
      causes.set(parent.key, distance)
    }

    if (!near(sum(causes), distance)) {
      // Centered or end aligned: explained by its own size, then by the container.
      if (!causes.size) add(causes, this.ofSize(layer, axis), -0.5)
      if (!causes.size || !near(sum(causes), distance)) add(causes, this.ofSize(parent, axis), 0.5)
      if (!causes.size && kinds.length) causes.set(parent.key, distance)
      if (!causes.size) causes = this.ofSiblings(parent, axis)
    }
    if (causes.has(parent.key)) kinds.forEach((kind) => draft.note(parent.key, kind))
    return causes.size ? fitTo(causes, distance) : this.movedItself(layer, distance)
  }

  /** Everything between the start of an auto layout list and this layer. */
  private pushedBySiblings(layer: Layer, parent: Layer, axis: Axis): Causes {
    const causes: Causes = new Map()
    const siblings = this.draft.childrenOf(parent.key)
    const dragged = this.draggedIn(parent)
    const placeIn = (side: 'a' | 'b', q: Layer) => parent[side]!.children.indexOf(q[side]!)
    /** Gaps before this layer that are there in both frames. */
    let gaps = 0

    // A sibling that was dragged past this layer frees or takes up its own space.
    for (const sibling of siblings) {
      if (!dragged.has(sibling.key)) continue
      const wasBefore = placeIn('b', sibling) < placeIn('b', layer)
      const isBefore = placeIn('a', sibling) < placeIn('a', layer)
      if (wasBefore && isBefore) {
        add(causes, this.ofSize(sibling, axis))
        gaps++
      } else if (isBefore) causes.set(sibling.key, sizeOf(sibling.a!, axis) + parent.a!.layout!.gap)
      else if (wasBefore) causes.set(sibling.key, -sizeOf(sibling.b!, axis) - parent.b!.layout!.gap)
    }
    for (const sibling of siblings) {
      if (sibling === layer) break
      if (!(sibling.a ?? sibling.b)!.inFlow || dragged.has(sibling.key)) continue
      if (sibling.status === 'both') {
        add(causes, this.ofSize(sibling, axis))
        gaps++
      } else causes.set(sibling.key, this.roomOf(sibling, parent, axis))
    }

    // What is left comes from the gap and the padding of the container.
    const before = parent.b!.layout!
    const after = parent.a!.layout!
    const start = axis === 'x' ? 3 : 0
    const own = gaps * (after.gap - before.gap) + after.pad[start] - before.pad[start]
    if (own) causes.set(parent.key, own)
    return causes
  }

  /** Placed freely: it may still follow another layer or the edge of its container. */
  private findFreePlace(layer: Layer, axis: Axis, distance: number): Causes {
    const b = layer.b!
    const a = layer.a!
    const parent = this.draft.layer(layer.parent!)
    const others = this.draft.childrenOf(parent.key).filter((s) => s !== layer && s.status === 'both')
    const across: Axis = axis === 'x' ? 'y' : 'x'
    const growth = sizeOf(a, axis) - sizeOf(b, axis)

    // Resized around its own center or far edge: part of the resize.
    if (!near(growth, 0) && (near(distance, -growth / 2) || near(distance, -growth))) {
      const causes = add(new Map(), this.ofSize(layer, axis), distance / growth)
      if (causes.size) return fitTo(causes, distance)
    }

    // Lies on a shape and moves exactly with it, such as the hint in a text box: it follows that shape.
    const areaOf = (s: Layer) => s.b!.w * s.b!.h
    const [shape] = others
      .filter((s) => areaOf(s) > areaOf(layer) && inside(b, s.b!) && inside(a, s.a!))
      .filter((s) => near(s.a![axis] - s.b![axis], distance))
      .sort((p, q) => areaOf(p) - areaOf(q))
    if (shape) {
      const causes = this.ofPlace(shape, axis)
      if (causes.size) return fitTo(new Map(causes), distance)
    }

    // Keeps its distance to the layer before it: it follows that layer.
    const endOf = (s: Snap) => s[axis] + sizeOf(s, axis)
    const [previous] = others
      .filter((s) => endOf(s.b!) <= b[axis] + CLOSE)
      .filter((s) => s.b![across] < b[across] + sizeOf(b, across))
      .filter((s) => s.b![across] + sizeOf(s.b!, across) > b[across])
      .sort((p, q) => endOf(q.b!) - endOf(p.b!))
    if (previous && near(b[axis] - endOf(previous.b!), a[axis] - endOf(previous.a!))) {
      const causes = add(add(new Map(), this.ofPlace(previous, axis)), this.ofSize(previous, axis))
      if (causes.size) return fitTo(causes, distance)
    }

    // Keeps its distance to the far edge, or its center, while the container changes size.
    const room = parent.b && parent.a ? sizeOf(parent.a, axis) - sizeOf(parent.b, axis) : 0
    if (!near(room, 0) && (near(distance + growth, room) || near(distance + growth / 2, room / 2))) {
      const causes = this.ofSize(parent, axis)
      if (causes.size) return fitTo(new Map(causes), distance)
    }
    return this.movedItself(layer, distance)
  }

  /** No other layer explains it, so the designer moved this one. */
  private movedItself(layer: Layer, distance: number): Causes {
    this.draft.note(layer.key, 'moved')
    return new Map([[layer.key, distance]])
  }

  // --- Helpers ------------------------------------------------------------------------------------------

  /** The space that a new layer takes up in an auto layout list, or that a removed one leaves behind. */
  private roomOf(layer: Layer, parent: Layer, axis: Axis): number {
    return layer.status === 'added'
      ? sizeOf(layer.a!, axis) + parent.a!.layout!.gap
      : -sizeOf(layer.b!, axis) - parent.b!.layout!.gap
  }

  /** The size changes of all layers in a container. New and removed layers count too, however little. */
  private ofSiblings(parent: Layer, axis: Axis, except?: Layer): Causes {
    const causes: Causes = new Map()
    for (const sibling of this.draft.childrenOf(parent.key)) {
      if (sibling === except) continue
      add(causes, sibling.status === 'both' ? this.ofSize(sibling, axis) : new Map([[sibling.key, 1]]))
    }
    return causes
  }

  // --- Order --------------------------------------------------------------------------------------------

  /**
   * Another place in the layer list. It only shows when the layer now lies above or below something it touches.
   * In auto layout the order is the place on the screen, so there it is a move.
   */
  changedOrder(layer: Layer): boolean {
    if (!layer.parent) return false
    const parent = this.draft.layer(layer.parent)
    if (parent.a!.layout || !this.draggedIn(parent).has(layer.key)) return false
    const placeIn = (side: 'a' | 'b', q: Layer) => parent[side]!.children.indexOf(q[side]!)
    // Layers of groups are copies here, so their place is not known. Better one change too many than one missed.
    if (placeIn('a', layer) < 0) return true
    return this.draft
      .childrenOf(parent.key)
      .filter((s) => s !== layer && s.status === 'both')
      .filter((s) => placeIn('b', s) < placeIn('b', layer) !== placeIn('a', s) < placeIn('a', layer))
      .some((s) => touch(s.a!, layer.a!) || touch(s.b!, layer.b!))
  }

  /**
   * Layers that were dragged to another place in the layer list, as few as possible. The longest row of layers
   * that kept their order stays, and all others were dragged.
   */
  private draggedIn(parent: Layer): Set<string> {
    const old = this.dragged.get(parent.key)
    if (old) return old
    const placeInAfter = new Map(parent.a!.children.map((child, i) => [child.id, i]))
    const both = this.draft.childrenOf(parent.key).filter((child) => child.status === 'both')
    const places = both.map((child) => placeInAfter.get(child.a!.id)!)

    /** For every layer: the longest row that ends with it, and the layer before it in that row. */
    const longest = places.map(() => 1)
    const previous = places.map(() => -1)
    let last = -1
    places.forEach((place, i) => {
      for (let j = 0; j < i; j++)
        if (places[j]! < place && longest[j]! + 1 > longest[i]!) {
          longest[i] = longest[j]! + 1
          previous[i] = j
        }
      if (last < 0 || longest[i]! > longest[last]!) last = i
    })

    const stayed = new Set<string>()
    for (let i = last; i >= 0; i = previous[i]!) stayed.add(both[i]!.key)
    const dragged = new Set(both.map((child) => child.key).filter((key) => !stayed.has(key)))
    this.dragged.set(parent.key, dragged)
    return dragged
  }
}
