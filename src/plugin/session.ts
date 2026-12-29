/** What the plugin remembers while its window is open, and small helpers that every other file needs. */
import type { Picked, Slot, ToUi } from '../shared/messages.ts'
import type { Comparison } from '../shared/types.ts'

/** Shared by all files of this half. */
export const session = {
  /** The two fields on the first page. */
  picked: { before: null, after: null } as Record<Slot, Picked | null>,
  comparison: null as Comparison | null,
  /** The animation that the open settings come from (rule 15c). */
  base: null as { id: string; version: number } | null,
}

/** Sends a message to the window. */
export const send = (message: ToUi) => figma.ui.postMessage(message)

/** The short reason in an error, for messages to the user. */
export const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e ?? '')).slice(0, 160)

/** Shows an error in Figma, and writes the details to the console. */
export function fail(message: string, e?: unknown) {
  if (e) console.error(e)
  figma.notify(message, { error: true, timeout: 12000 })
}

/** Shown when a chosen frame was deleted. */
export const FRAME_GONE = 'A chosen frame is no longer in this file. Choose it again.'

/** Says which fonts were replaced (rule 18b). */
export function notifyMissing(fonts: string[]) {
  if (fonts.length) figma.notify(`${fonts.join(', ')} is not available here. The text uses Inter.`)
}

/** Puts the selection back only when it really changed: setting it makes the layers panel jump to it. */
export function restoreSelection(was: readonly SceneNode[]) {
  const now = figma.currentPage.selection
  const keep = was.filter((n) => !n.removed)
  if (now.length !== keep.length || keep.some((n) => !now.includes(n))) figma.currentPage.selection = keep
}
