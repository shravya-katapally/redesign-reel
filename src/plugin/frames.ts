/** The first page: choosing two frames, or an animation to edit again, and comparing them. */
import { compare } from '../shared/compare.ts'
import type { Picked, Slot } from '../shared/messages.ts'
import { restore } from '../shared/saved.ts'
import { animationOf, frameById, original, recall, type Animation } from './memory.ts'
import { takePictures } from './pictures.ts'
import { fail, FRAME_GONE, send, session } from './session.ts'
import { isSource, snapshot, type SourceFrame, type SourcePair } from './snapshot.ts'

/** The two fields, in the order they are shown. */
const SLOTS = ['before', 'after'] as const

/** The longest side of the pictures in the two fields. */
const THUMB = 260

/** The animation whose checkbox is ticked, and the frames that were chosen before that (rule 15c). */
let editing: { id: string; was: typeof session.picked } | null = null

/** True while two frames are compared, so a change of selection does not stop it halfway. */
let comparing = false

/** Counts selections, so a slow answer about an earlier one is dropped. */
let asked = 0

/** Tells the window which frames are chosen. */
export const sendFrames = () => send({ type: 'frames', ...session.picked, editing: !!editing })

/** The one selected frame, or null. */
function selectedFrame(): SourceFrame | null {
  const [node, more] = figma.currentPage.selection
  return !more && isSource(node) ? node : null
}

/** An animation made with this plugin, when only that or something in it is selected (rule 15b). */
function selectedAnimation(): Animation | null {
  const [first, ...rest] = figma.currentPage.selection.map(animationOf)
  return first && rest.every((a) => a?.frame.id === first.frame.id) ? first : null
}

/** Tells the window what is selected, so it can offer the right buttons. */
export async function sendSelection() {
  const mine = ++asked
  const animation = selectedAnimation()
  if (editing && editing.id !== animation?.frame.id && !comparing) stopEditing()
  if (!animation) return send({ type: 'selection', usable: !!selectedFrame(), found: null })
  const { version, made } = animation.saved
  const missing: string[] = []
  for (const slot of SLOTS) if (!(await original(animation, slot))) missing.push(animation.saved[slot].name)
  if (mine === asked) send({ type: 'selection', usable: false, found: { version, made, missing } })
}

/** What the window needs to show a chosen frame, with a small picture of it. */
const toPicked = async (n: SourceFrame): Promise<Picked> => ({
  id: n.id,
  name: n.name,
  thumb: await n.exportAsync({
    format: 'PNG',
    constraint: { type: n.width > n.height ? 'WIDTH' : 'HEIGHT', value: THUMB },
  }),
})

/** “Use Selected Frame”: puts the selected frame in a field. */
export async function pick(slot: Slot) {
  const n = selectedFrame()
  if (!n) {
    figma.notify('Select one frame on the canvas first.')
    return
  }
  if (session.picked[slot === 'before' ? 'after' : 'before']?.id === n.id) {
    figma.notify('That frame is already chosen. Pick a different one.')
    return
  }
  session.picked[slot] = await toPicked(n)
  sendFrames()
}

/** Empties a field. */
export function clear(slot: Slot) {
  session.picked[slot] = null
  editing = null
  sendFrames()
}

/** Before becomes After, and the other way around. */
export function reverse() {
  const { picked } = session
  ;[picked.before, picked.after] = [picked.after, picked.before]
  sendFrames()
}

/** The checkbox “Edit this animation”. Ticking it fills in both original frames (rule 15c). */
export async function edit(on: boolean) {
  if (!on) return stopEditing()
  const animation = selectedAnimation()
  const [before, after] = animation
    ? [await original(animation, 'before'), await original(animation, 'after')]
    : [null, null]
  if (!animation || !before || !after) return sendSelection()
  const now = { before: await toPicked(before), after: await toPicked(after) }
  // Something else may have been selected in the meantime.
  if (selectedAnimation()?.frame.id !== animation.frame.id) return
  editing = { id: animation.frame.id, was: { ...session.picked } }
  Object.assign(session.picked, now)
  sendFrames()
}

/** Unticks “Edit this animation”, and brings back the frames that were chosen before. */
function stopEditing() {
  if (!editing) return
  Object.assign(session.picked, editing.was)
  editing = null
  sendFrames()
}

/** Both chosen frames, or null when one of them was deleted. */
export async function chosenFrames(): Promise<SourcePair | null> {
  const { before, after } = session.picked
  const b = before && (await frameById(before.id))
  const a = after && (await frameById(after.id))
  return b && a ? { before: b, after: a } : null
}

/** Compare, or Edit Animation when the checkbox is ticked. */
export async function runCompare() {
  comparing = true
  try {
    await compareFrames()
  } finally {
    comparing = false
  }
}

/** Checks both frames, compares them, and sends the result with pictures to the window. */
async function compareFrames() {
  const old = editing && (await figma.getNodeByIdAsync(editing.id))
  const saved = old && recall(old)
  if (editing && !saved) {
    stopEditing()
    send({ type: 'compare-failed' })
    return fail('That animation is no longer in this file.')
  }
  const frames = await chosenFrames()
  if (!frames) {
    for (const slot of SLOTS)
      if (session.picked[slot] && !(await frameById(session.picked[slot]!.id))) session.picked[slot] = null
    editing = null
    sendFrames()
    send({ type: 'compare-failed' })
    return fail(FRAME_GONE)
  }
  try {
    const cmp = (session.comparison = compare(await snapshot(frames.before), await snapshot(frames.after)))
    if (!cmp.changes.length) {
      send({ type: 'compare-failed' })
      figma.notify('These two frames look the same. Nothing to animate.')
      return
    }
    const shots = await takePictures(cmp, frames)
    const again = saved ? restore(cmp, saved) : null
    session.base = old && saved ? { id: old.id, version: saved.version } : null
    // From here on these are normally chosen frames. Going back and ticking the box again starts from the saved settings.
    editing = null
    sendFrames()
    send({
      type: 'compared',
      cmp,
      ...shots,
      again: again ? { ...again.doc, settings: again.settings } : undefined,
    })
    if (again) notifyChanged(again.fresh, again.gone)
  } catch (e) {
    send({ type: 'compare-failed' })
    fail('The frames could not be compared.', e)
  }
}

/** The list alone does not show what is different since the animation was made (rule 15c). */
function notifyChanged(fresh: number, gone: number) {
  if (!fresh && !gone) return
  const parts = [
    fresh && `${fresh} new ${fresh > 1 ? 'changes were' : 'change was'} added`,
    gone && `${gone} no longer ${gone > 1 ? 'exist' : 'exists'}`,
  ].filter(Boolean)
  figma.notify(`The original frames were changed. ${parts.join(', and ')}.`, { timeout: 8000 })
}
