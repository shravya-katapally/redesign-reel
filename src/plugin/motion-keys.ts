/** Writes the keyframes of a plan into Figma Motion. */
import type { Key } from '../shared/keyframes.ts'
import type { RGBA } from '../shared/types.ts'

/** Figma's names for our four curves. */
const EASING: Record<Key['ease'], MotionEasing> = {
  move: { type: 'EASE_IN_AND_OUT' },
  out: { type: 'EASE_OUT' },
  in: { type: 'EASE_IN' },
  jump: { type: 'LINEAR' },
}

/** Two keys at one moment are an instant jump. Figma needs them slightly apart. */
function apart<V>(keys: Key<V>[]): Key<V>[] {
  const out: Key<V>[] = []
  for (const key of keys) {
    const last = out[out.length - 1]
    if (!last || key.t > last.t + 0.001) out.push({ ...key })
    else if (JSON.stringify(key.v) !== JSON.stringify(last.v)) out.push({ ...key, t: last.t + 0.01 })
  }
  return out
}

/** Writes the keyframes of one property, such as WIDTH or OPACITY. */
export function animate(node: SceneNode, name: KeyframePropertyFieldName, keys: Key[]) {
  if (!keys.length) return
  node.applyManualKeyframeTrack(
    { type: 'PROPERTY', name },
    {
      keyframes: apart(keys).map(({ t, v, ease }) => ({
        timelinePosition: t,
        easing: EASING[ease],
        value:
          name === 'SCALE_XY'
            ? { type: 'VECTOR' as const, value: { x: v, y: v } }
            : { type: 'FLOAT' as const, value: v },
      })),
    },
  )
}

/** Animates the color of one fill or stroke. */
export function animateColor(
  node: SceneNode,
  collection: 'fills' | 'strokes',
  index: number,
  keys: Key<RGBA>[],
) {
  node.applyManualKeyframeTrack(
    { type: 'INDEXED_ITEM', collection, index },
    {
      keyframes: apart(keys).map(({ t, v, ease }) => ({
        timelinePosition: t,
        easing: EASING[ease],
        value: { type: 'COLOR' as const, value: v },
      })),
    },
  )
}
