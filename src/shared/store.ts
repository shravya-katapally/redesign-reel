/** Reorder, merge, split and reset: everything the user can do with the list on “2. Changes”. */
import { detectedSteps, isMerged, stepLabel } from './steps.ts'
import type { Change, Comparison, Step, Transition } from './types.ts'

/** Everything the user can change about the list. All functions return new arrays and leave the old ones alone. */
export interface Doc {
  cmp: Comparison
  steps: Step[]
  /** Each change's own settings, kept while it is inside a merged step, so Split can give them back. */
  own: Record<string, Step>
}

/** A fresh list, right after comparing. */
export const newDoc = (cmp: Comparison): Doc => {
  const steps = detectedSteps(cmp)
  return { cmp, steps, own: Object.fromEntries(steps.map((s) => [s.id, s])) }
}

/** The place of a step in the detected order. */
const rank = (d: Doc, s: Step) =>
  Math.min(...s.changes.map((c) => d.cmp.changes.findIndex((q) => q.id === c)))

/** A change by its id. */
const change = (d: Doc, id: string): Change => d.cmp.changes.find((c) => c.id === id)!

/** The name of a step in the list. */
export const label = (d: Doc, s: Step) => stepLabel(s, d.cmp)

/** Changes the settings of one step. */
export const edit = (d: Doc, id: string, patch: Partial<Step>): Doc => {
  const steps = d.steps.map((s) => (s.id === id ? { ...s, ...patch } : s))
  const s = steps.find((q) => q.id === id)!
  return { ...d, steps, own: isMerged(s) ? d.own : { ...d.own, [id]: s } }
}

/** Puts a step in another place. */
export const move = (d: Doc, from: number, to: number): Doc => {
  const steps = [...d.steps]
  const [s] = steps.splice(from, 1)
  if (s) steps.splice(Math.max(0, Math.min(steps.length, to)), 0, s)
  return { ...d, steps }
}

/** Joins the ticked rows into one step, in the place of the first ticked row (rules 7 to 9). */
export function merge(d: Doc, ids: string[]): Doc {
  const picked = d.steps.filter((s) => ids.includes(s.id))
  if (picked.length < 2) return d
  // An earlier merged step keeps its comment, indicator and style when more is added to it.
  const lead = picked.find(isMerged) ?? picked.find((s) => s.comments) ?? picked[0]!
  const changes = picked.flatMap((s) => s.changes)
  const cs = changes.map((id) => change(d, id))
  const step: Step = {
    ...lead,
    id: `M${changes.join('_')}`,
    changes,
    hidden: false,
    comments: picked.some((s) => s.comments) || cs.some((c) => c.comments),
    measurements: picked.some((s) => s.measurements) || cs.some((c) => c.measurements),
    // Numbers stay off only when every measured change had them off.
    numbers: picked.every((s) => !s.measurements) || picked.some((s) => s.measurements && s.numbers),
  }
  const at = d.steps.indexOf(picked[0]!)
  const steps = d.steps.filter((s) => !picked.includes(s))
  steps.splice(at, 0, step)
  return { ...d, steps }
}

/** The steps that a merged step is made of. */
const apart = (d: Doc, s: Step): Step[] =>
  isMerged(s)
    ? [...s.changes]
        .sort((p, q) => rank(d, d.own[p]!) - rank(d, d.own[q]!))
        .map((id) => (s.hidden ? { ...d.own[id]!, hidden: true } : d.own[id]!))
    : [s]

/** Takes one merged step apart (rule 12). */
export const split = (d: Doc, id: string): Doc => ({
  ...d,
  steps: d.steps.flatMap((s) => (s.id === id ? apart(d, s) : [s])),
})

/** Splits everything and restores the detected order. Comments, indicators and hidden rows stay (rule 14). */
export const resetAll = (d: Doc): Doc => {
  const steps = d.steps.flatMap((s) => apart(d, s))
  return { ...d, steps: steps.sort((p, q) => rank(d, p) - rank(d, q)) }
}

/** Restores the detected order and keeps merged steps together (rule 26). */
export const resetOrder = (d: Doc): Doc => ({
  ...d,
  steps: [...d.steps].sort((p, q) => rank(d, p) - rank(d, q)),
})

/** Whether the user changed the order. */
export const reordered = (d: Doc) => d.steps.some((s, i) => i > 0 && rank(d, d.steps[i - 1]!) > rank(d, s))

/** Whether “Reset order” has something to do (rule 13). */
export const canReset = (d: Doc) => reordered(d) || d.steps.some(isMerged)

/** `mixed` when the changes in a merged step do not agree. */
export const transitionOf = (d: Doc, s: Step): Transition | 'mixed' => {
  const ts = new Set(s.changes.map((c) => change(d, c).transition))
  return ts.size > 1 ? 'mixed' : [...ts][0]!
}

/** Chooses Move or Fade for every change in a step. */
export const setTransition = (d: Doc, s: Step, t: Transition): Doc => ({
  ...d,
  cmp: {
    ...d.cmp,
    changes: d.cmp.changes.map((c) => (s.changes.includes(c.id) ? { ...c, transition: t } : c)),
  },
})
