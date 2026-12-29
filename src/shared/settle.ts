/**
 * Keeps the design whole while the changes play one after another: no layer lands on another one in a way
 * that neither frame shows, the film starts exactly on Before, and it ends exactly on After (rules 5 and 6).
 */
import type { Point, Rect } from './geometry.ts'
import type { Comparison, Layer, Prop } from './types.ts'

/** How far a waiting layer moved to make room. */
type Push = Map<string, { x: number; y: number }>

/** Where every layer is once a set of changes has played. */
export class State {
  /** Everything has played, so every layer is exactly where After has it. */
  readonly whole: boolean

  /** `push` keeps layers clear of each other between two steps. It is always empty at the start and at the end. */
  constructor(
    readonly cmp: Comparison,
    readonly done: ReadonlySet<string>,
    readonly push: Push = new Map(),
  ) {
    this.whole = cmp.changes.every((c) => done.has(c.id))
  }

  /** One number of a layer, such as its width, at this moment. */
  value(l: Layer, p: Prop): number {
    return this.plain(l, p) + (p === 'x' || p === 'y' ? (this.push.get(l.key)?.[p] ?? 0) : 0)
  }

  /** The same without making room. */
  private plain(l: Layer, p: Prop): number {
    if (l.a && l.status === 'both' && this.whole) return l.a[p]
    if (l.b && l.status === 'both')
      return l.b[p] + l.contrib.reduce((s, c) => (c.prop === p && this.done.has(c.change) ? s + c.d : s), 0)
    const own = (l.b ?? l.a)!
    if (p !== 'y' || !l.parent) return own[p]
    // Added and removed layers sit below the layer above them, wherever that one is right now.
    const side = l.b ? 'b' : 'a'
    const endOf = (q: Layer) => q[side]!.y + q[side]!.h
    const [above] = this.cmp.layers[l.parent]!.children.map((key) => this.cmp.layers[key]!)
      .filter((q) => q.status === 'both' && endOf(q) <= own.y + 0.5)
      .sort((q, r) => endOf(r) - endOf(q))
    return above ? own.y + this.value(above, 'y') + this.value(above, 'h') - endOf(above) : own.y
  }

  /** Position inside the whole frame. */
  rect(l: Layer): Rect {
    let x = 0
    let y = 0
    for (let q: Layer | null = l; q && q.parent; q = this.cmp.layers[q.parent]!) {
      x += this.value(q, 'x')
      y += this.value(q, 'y')
    }
    return { x, y, w: this.value(l, 'w'), h: this.value(l, 'h') }
  }
}

/** Layers may overlap this many pixels before it counts. */
const TOUCH = 1

/** Whether two rectangles overlap. */
const over = (p: Rect, q: Rect) =>
  Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > TOUCH &&
  Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > TOUCH

/** Whether the second rectangle lies inside the first. */
const holds = (p: Rect, q: Rect) =>
  q.x >= p.x - TOUCH && q.y >= p.y - TOUCH && q.x + q.w <= p.x + p.w + TOUCH && q.y + q.h <= p.y + p.h + TOUCH

/** A layer's place inside its parent. */
const box = (s: State, l: Layer): Rect => ({
  x: s.value(l, 'x'),
  y: s.value(l, 'y'),
  w: s.value(l, 'w'),
  h: s.value(l, 'h'),
})

/** A layer with its first and last place. */
interface Item {
  layer: Layer
  before: Rect
  after: Rect
  /** Changes that move, resize, add or remove it. */
  causes: string[]
}

/** Layers that lie next to each other in the same parent. */
interface Group {
  parent: Layer
  items: Item[]
}

/** Kept as long as the comparison itself. */
const known = new WeakMap<Comparison['layers'], Group[]>()

/** All places where layers can get in each other's way. Worked out once, because it is the same for every step. */
function groupsOf(cmp: Comparison): Group[] {
  const old = known.get(cmp.layers)
  if (old) return old
  const ids = new Set(cmp.changes.map((c) => c.id))
  const start = new State(cmp, new Set())
  const end = new State(cmp, ids)

  const itemOf = (layer: Layer): Item => {
    const causes = layer.status === 'both' ? layer.contrib.map((c) => c.change) : [layer.key]
    return {
      layer,
      before: box(start, layer),
      after: box(end, layer),
      causes: [...new Set(causes)].filter((id) => ids.has(id)),
    }
  }

  const groups = Object.values(cmp.layers)
    .filter((parent) => parent.children.length > 1)
    .map((parent) => ({ parent, items: parent.children.map((key) => itemOf(cmp.layers[key]!)) }))
    .filter(({ items }) => items.some((item) => item.causes.length))
  known.set(cmp.layers, groups)
  return groups
}

/** Not at its last place yet, by itself or because the layer it stands next to still has to move. */
const isWaiting = (state: State, { layer, after, causes }: Item, now = box(state, layer)) =>
  causes.some((id) => !state.done.has(id)) ||
  (!!layer.a && Math.abs(now.x - after.x) + Math.abs(now.y - after.y) > 0.5)

/** Two layers that are in each other's way. `inner` when the second belongs inside the first, but came out. */
interface Clash {
  parent: Layer
  pair: [Item, Item]
  inner: boolean
}

/** The first two layers that touch, or come apart, in a way neither frame shows. Only layers that still wait count. */
function findClash(groups: Group[], state: State): Clash | null {
  // Added layers are there after their change, removed ones until then.
  const isThere = ({ status, key }: Layer) =>
    status === 'both' || (status === 'removed') !== state.done.has(key)

  for (const { parent, items } of groups) {
    const present = items
      .filter((item) => isThere(item.layer))
      .map((item) => {
        const now = box(state, item.layer)
        return { item, now, waits: isWaiting(state, item, now) }
      })
    if (!present.some((q) => q.waits)) continue
    for (const [i, first] of present.entries())
      for (const second of present.slice(i + 1)) {
        if (!first.waits && !second.waits) continue
        const [u, v] = [first.item, second.item]
        const bothBefore = !!u.layer.b && !!v.layer.b
        const bothAfter = !!u.layer.a && !!v.layer.a
        const mayOverlap = (bothBefore && over(u.before, v.before)) || (bothAfter && over(u.after, v.after))
        if (over(first.now, second.now) && !mayOverlap) return { parent, pair: [u, v], inner: false }
        if (!bothBefore || !bothAfter) continue
        if (holds(u.before, v.before) && holds(u.after, v.after) && !holds(first.now, second.now))
          return { parent, pair: [u, v], inner: true }
        if (holds(v.before, u.before) && holds(v.after, u.after) && !holds(second.now, first.now))
          return { parent, pair: [v, u], inner: true }
      }
  }
  return null
}

/**
 * The picture between two steps, without breaking the design (rule 5). When a layer that has already changed would
 * land on one that has not, in a way neither frame shows, the waiting layer makes room and keeps the space it had.
 * Where there is no room, or when the waiting change is hidden, that change plays along right away.
 * Every round lets at least one more change play, so in the worst case this ends exactly on After.
 */
export function settle(cmp: Comparison, done: Set<string>, quiet: ReadonlySet<string> = new Set()): State {
  const groups = groupsOf(cmp)
  for (;;) {
    const push: Push = new Map()
    let along: string[] = []
    for (let round = 0; !along.length; round++) {
      const state = new State(cmp, done, push)
      const clash = state.whole ? null : findClash(groups, state)
      if (!clash) return state
      const waiting = changesBehind(cmp, clash, done)
      const hidden = waiting.filter((id) => quiet.has(id))
      if (hidden.length) along = hidden
      else if (!waiting.length) along = cmp.changes.map((c) => c.id).filter((id) => !done.has(id))
      // After many rounds, two layers may keep pushing each other. Then the change simply plays.
      else if (round > 40 || !makeRoom(state, clash, push)) along = waiting
    }
    done = new Set([...done, ...along])
  }
}

/** The changes that would end a clash, and have not played yet. */
function changesBehind(cmp: Comparison, { parent, pair }: Clash, done: ReadonlySet<string>): string[] {
  const notYet = (ids: string[]) => [...new Set(ids)].filter((id) => !done.has(id))
  const own = notYet(pair.flatMap((item) => item.causes))
  if (own.length) return own
  // A new layer waits for the ones around it.
  const around = parent.children.map((key) => cmp.layers[key]!).filter((l) => l.status === 'both')
  return notYet(around.flatMap((l) => l.contrib.map((c) => c.change)))
}

/** Moves the waiting layer just far enough. When both wait, the one further along moves. False without room. */
function makeRoom(state: State, { parent, pair: [u, v], inner }: Clash, push: Push): boolean {
  const both = (side: 'b' | 'a') => u.layer[side] && v.layer[side]
  const side = both('b') ? 'before' : both('a') ? 'after' : null
  if (!side) return false
  const area = { x: 0, y: 0, w: state.value(parent, 'w'), h: state.value(parent, 'h') }
  const tries: [Item, Item][] = []
  if (isWaiting(state, v)) tries.push([v, u])
  if (isWaiting(state, u) || !tries.length) tries.push([u, v])
  for (const [mover, other] of tries) {
    const now = box(state, mover.layer)
    const beside = box(state, other.layer)
    const to = { ...now, ...keepDistance(now, beside, mover[side], other[side], inner) }
    // A layer that was inside its parent must stay there.
    if (holds(area, mover[side]) && !holds(area, to)) continue
    const old = push.get(mover.layer.key) ?? { x: 0, y: 0 }
    push.set(mover.layer.key, { x: old.x + to.x - now.x, y: old.y + to.y - now.y })
    return true
  }
  return false
}

/** Where a layer has to be, to lie next to another one as it did in the design (`own` and `next`). */
function keepDistance(now: Rect, beside: Rect, own: Rect, next: Rect, inner: boolean): Point {
  const { x, y } = now
  if (inner) return { x: beside.x + own.x - next.x, y: beside.y + own.y - next.y }
  // Below it, above it, to its right, or to its left.
  if (own.y >= next.y + next.h - TOUCH) return { x, y: beside.y + beside.h + own.y - next.y - next.h }
  if (next.y >= own.y + own.h - TOUCH) return { x, y: beside.y - (next.y - own.y - own.h) - now.h }
  if (own.x > next.x) return { x: beside.x + beside.w + own.x - next.x - next.w, y }
  return { x: beside.x - (next.x - own.x - own.w) - now.w, y }
}

/** The detected order: reading order, but a change that needs room comes after the change that makes it. */
export function calmOrder(cmp: Comparison): Comparison {
  // Each check looks at the whole frame, so very long lists stay in reading order. Steps are kept clear either way.
  if (cmp.changes.length > 80) return cmp
  const groups = groupsOf(cmp)
  const left = [...cmp.changes]
  const out: Comparison['changes'] = []
  const done = new Set<string>()
  while (left.length) {
    const calm = left.findIndex((c) => !findClash(groups, new State(cmp, new Set([...done, c.id]))))
    // Without a calm one, simply the next one.
    const [next] = left.splice(Math.max(0, calm), 1)
    out.push(next!)
    done.add(next!.id)
  }
  return { ...cmp, changes: out }
}
