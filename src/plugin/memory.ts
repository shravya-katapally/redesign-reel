/** Finds and reads the settings that are saved in every animation (rules 15b to 15e). */
import type { Format } from '../shared/messages.ts'
import { pack, unpack, type Saved } from '../shared/saved.ts'
import { isSource, type SourceFrame } from './snapshot.ts'

/**
 * Shared plugin data, because it does not depend on the plugin's ID: animations made while testing can
 * still be edited after publishing. Never change these names, or older animations are forgotten.
 */
const SPACE = 'animated_before_after'

/** The settings. Long ones are saved in parts: `animation` has their number, `animation.0` is the first. */
const KEY = 'animation'

/** The formats this animation was exported in. */
const FILES = 'files'

/** Saves the settings in the animated frame itself. */
export function remember(frame: FrameNode, saved: Saved) {
  const parts = pack(saved)
  parts.forEach((p, i) => frame.setSharedPluginData(SPACE, `${KEY}.${i}`, p))
  frame.setSharedPluginData(SPACE, KEY, String(parts.length))
}

/** Reads the settings from a frame. Null when it was not made with this plugin. */
export function recall(n: BaseNode): Saved | null {
  if (n.type !== 'FRAME') return null
  const count = Math.min(50, +n.getSharedPluginData(SPACE, KEY) || 0)
  return count
    ? unpack(Array.from({ length: count }, (_, i) => n.getSharedPluginData(SPACE, `${KEY}.${i}`)))
    : null
}

/** The formats this animation was exported in, so the same file is not made twice by accident (rule 34d). */
export const filesOf = (frame: FrameNode) =>
  frame.getSharedPluginData(SPACE, FILES).split(',').filter(Boolean) as Format[]

/** Adds a format to the list of filesOf(). */
export function rememberFile(frame: FrameNode, format: Format) {
  frame.setSharedPluginData(SPACE, FILES, [...new Set([...filesOf(frame), format])].join(','))
}

/** An animated frame with the settings that made it. */
export interface Animation {
  frame: FrameNode
  saved: Saved
}

/** The animation around a layer. The outermost one, because a copy inside it may carry an older record. */
export function animationOf(n: BaseNode): Animation | null {
  let out: Animation | null = null
  for (let p: BaseNode | null = n; p && p.type !== 'PAGE' && p.type !== 'DOCUMENT'; p = p.parent) {
    const saved = recall(p)
    if (saved) out = { frame: p as FrameNode, saved }
  }
  return out
}

/** All animations that lie directly on a page. */
export const animationsOn = (page: PageNode): Animation[] =>
  page.children.flatMap((n) => {
    const saved = recall(n)
    return saved ? [{ frame: n as FrameNode, saved }] : []
  })

/** A frame by its id. Its page may not be loaded yet, and nothing in it can be read before that. */
export async function frameById(id: string): Promise<SourceFrame | null> {
  const n = await figma.getNodeByIdAsync(id)
  if (!isSource(n) || n.removed) return null
  let p: BaseNode | null = n
  while (p && p.type !== 'PAGE') p = p.parent
  await (p as PageNode | null)?.loadAsync()
  return n
}

/** One of the original frames. In a copy, the same id could be a stranger in another file, so the name must fit too. */
export async function original(
  { frame, saved }: Animation,
  slot: 'before' | 'after',
): Promise<SourceFrame | null> {
  const n = await frameById(saved[slot].id)
  return n && (frame.id === saved.self || n.name === saved[slot].name) ? n : null
}

/** Animations of the same two frames, in either order, are versions of each other. */
export const sameFrames = (p: Saved, b: string, a: string) =>
  (p.before.id === b && p.after.id === a) || (p.before.id === a && p.after.id === b)
