/** Saves the settings of an animation, and puts them back when it is edited again. */
import type { Job } from './messages.ts'
import { newStep, defaultBackground } from './steps.ts'
import type { Doc } from './store.ts'
import type { Change, Comparison, ExportSettings, Step } from './types.ts'

/** What an animation remembers, so it can be edited again on another day (rules 15b to 15e). */
export interface Saved {
  v: 1
  /** The animation's own layer id. A copy has another one, and may be in another file. */
  self: string
  before: { id: string; name: string }
  after: { id: string; name: string }
  version: number
  /** Date and time as the user saw them. */
  made: string
  /** The same recipe gives the same animation (rule 34b). */
  recipe: string
  /** How to find each change again after the original frames were edited. */
  marks: Record<string, Mark>
  job: Job
}

/** What a change is recognized by. */
interface Mark {
  ids: string[]
  name: string
  kind: string
  label: string
}

/** The marks of all changes. */
export const marksOf = (cmp: Comparison): Record<string, Mark> =>
  Object.fromEntries(cmp.changes.map((c) => [c.id, markOf(cmp, c)]))

/** The layers a change belongs to, and its name in case they were replaced. */
const markOf = (cmp: Comparison, c: Change): Mark => {
  const l = cmp.layers[c.layer]!
  return {
    ids: [l.b?.id, l.a?.id].filter((i): i is string => !!i),
    name: c.layerName,
    kind: c.kind,
    label: c.label,
  }
}

/**
 * Puts saved settings on a new comparison of the same two frames. Changes are found by their layers, in either
 * order of the frames. Changes that are gone are left out, and new ones come after the change before them.
 */
export function restore(
  cmp: Comparison,
  saved: Saved,
): { doc: Doc; settings: ExportSettings; fresh: number; gone: number } {
  const now = marksOf(cmp)
  const found = new Map<string, string>()
  const free = new Set(cmp.changes.map((c) => c.id))
  const { job } = saved

  const find = (fits: (p: Mark, q: Mark) => boolean) => {
    for (const [old, p] of Object.entries(saved.marks)) {
      if (found.has(old)) continue
      const hits = [...free].filter((id) => fits(p, now[id]!))
      if (hits.length === 1) {
        found.set(old, hits[0]!)
        free.delete(hits[0]!)
      }
    }
  }

  find((p, q) => p.ids.length === q.ids.length && p.ids.every((i) => q.ids.includes(i)))
  find((p, q) => p.ids.some((i) => q.ids.includes(i)))
  // A layer that was replaced by a new one with the same name and the same kind of change.
  find((p, q) => p.name === q.name && p.kind === q.kind)

  const change = (id: string) => cmp.changes.find((c) => c.id === id)!

  /** Saved fields over the usual ones, so an older or damaged record still gives a complete step. */
  const put = (s: Step, changes: string[]): Step => {
    const base = newStep(change(changes[0]!))
    const was = saved.marks[s.changes[0]!]?.label
    return {
      ...base,
      ...s,
      id: changes.length > 1 ? `M${changes.join('_')}` : changes[0]!,
      changes,
      // A comment nobody typed follows the change it describes.
      comment: s.comment === was ? base.comment : (s.comment ?? base.comment),
      measure: { ...base.measure, ...s.measure },
      style: { ...base.style, ...s.style },
    }
  }

  const steps: Step[] = []
  const own: Record<string, Step> = Object.fromEntries(cmp.changes.map((c) => [c.id, newStep(c)]))
  for (const [old, s] of Object.entries(job.own ?? {}))
    if (found.has(old)) own[found.get(old)!] = put(s, [found.get(old)!])
  for (const s of job.steps) {
    const ids = s.changes.flatMap((id) => found.get(id) ?? [])
    if (!ids.length) continue
    const step = put(s, ids)
    steps.push(step)
    if (ids.length === 1) own[step.id] = step
  }
  const fresh = cmp.changes.filter((c) => free.has(c.id))
  for (const c of fresh) {
    const rank = cmp.changes.indexOf(c)
    let at = 0
    for (let i = rank - 1; i >= 0 && !at; i--)
      at = steps.findIndex((s) => s.changes.includes(cmp.changes[i]!.id)) + 1
    steps.splice(at, 0, own[c.id]!)
  }
  const old = new Map([...found].map(([p, q]) => [q, p]))
  const changes = cmp.changes.map((c) => ({
    ...c,
    transition: job.transitions[old.get(c.id) ?? ''] ?? c.transition,
  }))
  const s = job.settings
  return {
    doc: { cmp: { ...cmp, changes }, steps, own },
    settings: { ...s, background: { ...defaultBackground(), ...s.background } },
    fresh: fresh.length,
    gone: Object.keys(saved.marks).length - found.size,
  }
}

/** The same text for the same content, whatever the order of the fields. */
function steady(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(steady)
  if (!v || typeof v !== 'object') return v
  const fields = Object.entries(v)
    .filter(([, value]) => value !== undefined)
    .sort(([p], [q]) => (p < q ? -1 : 1))
  return Object.fromEntries(fields.map(([name, value]) => [name, steady(value)]))
}

/** A short fingerprint, because the whole recipe is far too long to keep. */
export function fingerprint(v: unknown): string {
  const text = JSON.stringify(steady(v))
  let p = 0xdeadbeef
  let q = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    p = Math.imul(p ^ c, 2654435761)
    q = Math.imul(q ^ c, 1597334677)
  }
  p = Math.imul(p ^ (p >>> 16), 2246822507) ^ Math.imul(q ^ (q >>> 13), 3266489909)
  q = Math.imul(q ^ (q >>> 16), 2246822507) ^ Math.imul(p ^ (p >>> 13), 3266489909)
  return `${text.length.toString(36)}-${(p >>> 0).toString(36)}${(q >>> 0).toString(36)}`
}

/** Figma takes 100 kB per entry, so a long record is cut into parts. Only plain characters, so one is one byte. */
export const PART = 90000

/** From settings to the texts that are saved. */
export function pack(s: Saved): string[] {
  const text = JSON.stringify(s).replace(
    /[\u007f-\uffff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  )
  const out: string[] = []
  for (let i = 0; i < text.length; i += PART) out.push(text.slice(i, i + PART))
  return out
}

/** Null for anything that is not a complete record. */
export function unpack(parts: string[]): Saved | null {
  try {
    const s = JSON.parse(parts.join('')) as Saved
    return s.v === 1 &&
      s.before.id &&
      s.after.id &&
      s.version > 0 &&
      typeof s.made === 'string' &&
      Array.isArray(s.job.steps) &&
      s.job.steps.every((q) => Array.isArray(q.changes) && q.changes.length) &&
      s.job.settings &&
      s.job.transitions &&
      s.marks
      ? s
      : null
  } catch {
    return null
  }
}
