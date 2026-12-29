/** Keyframes, and their value at any moment. The curves match Figma Motion's own easing. */
import type { RGBA } from './types.ts'

/** `move` eases in and out, `out` and `in` ease on one side, and `jump` changes at once. */
type Ease = 'move' | 'out' | 'in' | 'jump'

/** One keyframe: a time in seconds, a value, and how to get there from the one before. */
export interface Key<T = number> {
  t: number
  v: T
  ease: Ease
}

/** Adds a change from one value to another. A jump happens at the start time. */
export function segment<V>(keys: Key<V>[], start: number, end: number, from: V, to: V, ease: Ease) {
  keys.push({ t: start, v: from, ease: 'move' }, { t: ease === 'jump' ? start : end, v: to, ease })
}

/** How far a movement is, from 0 to 1, when `k` of its time has passed. */
function curve(ease: Ease, k: number): number {
  if (ease === 'out') return 1 - (1 - k) * (1 - k)
  if (ease === 'in') return k * k
  if (ease === 'jump') return 1
  // Figma's "Ease in and out" lies between these two well-known curves.
  const cubic = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
  const smooth = k * k * (3 - 2 * k)
  return cubic * 0.35 + smooth * 0.65
}

/** The value of a track at one moment. `rest` is the value of a track without keyframes. */
export function sample(keys: Key[], t: number, rest: number): number {
  if (!keys.length) return rest
  if (t < keys[0]!.t) return keys[0]!.v
  let i = keys.length - 1
  while (i > 0 && keys[i]!.t > t) i--
  const from = keys[i]!
  const to = keys[i + 1]
  if (!to || to.t <= from.t) return from.v
  return from.v + (to.v - from.v) * curve(to.ease, (t - from.t) / (to.t - from.t))
}

/** The same for a color. Every channel changes by itself. */
export function sampleColor(keys: Key<RGBA>[], t: number): RGBA {
  const channel = (c: keyof RGBA) =>
    sample(
      keys.map((k) => ({ ...k, v: k.v[c] })),
      t,
      0,
    )

  return { r: channel('r'), g: channel('g'), b: channel('b'), a: channel('a') }
}
