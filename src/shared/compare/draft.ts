/** A comparison while it is being worked out. Every step in this folder adds something to it. */
import type { KindId } from '../kinds.ts'
import type { Axis, Layer, Snap } from '../types.ts'

/** Differences below half a pixel do not count. */
export const CLOSE = 0.5

/** Whether two numbers are the same for the eye. */
export const near = (a: number, b: number) => Math.abs(a - b) < CLOSE

/** The width or the height of a layer. */
export const sizeOf = (s: Snap, axis: Axis) => (axis === 'x' ? s.w : s.h)

/** Holds everything that is known so far. */
export class Draft {
  /** Every layer of both frames, by key. */
  readonly layers: Record<string, Layer> = {}
  /** What changed about each layer by itself. A layer that only follows another one is not in here. */
  readonly kinds = new Map<string, Set<KindId>>()
  /** Layers that got another name, and probably other content too. They fade instead of moving (rule 17d). */
  readonly renamed = new Set<string>()

  /** A layer by its key. */
  layer(key: string): Layer {
    return this.layers[key]!
  }

  /** The layers directly inside another one. */
  childrenOf(key: string): Layer[] {
    return this.layer(key).children.map((child) => this.layer(child))
  }

  /** Remembers that this layer changed in this way. */
  note(key: string, kind: KindId) {
    const kinds = this.kinds.get(key) ?? new Set()
    this.kinds.set(key, kinds.add(kind))
  }
}
