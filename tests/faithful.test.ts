// The video must never show a design the user did not make (rule 5): it starts exactly on Before, ends exactly on
// After, and between two steps no layers lie on top of each other, or come apart, in a way neither frame shows.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compare } from '../src/shared/compare.ts'
import { merge, move, newDoc, type Doc } from '../src/shared/store.ts'
import { defaultBackground } from '../src/shared/steps.ts'
import type { Rect } from '../src/shared/geometry.ts'
import { sample } from '../src/shared/keyframes.ts'
import { plan, type Plan } from '../src/shared/timeline.ts'
import type { Comparison, ExportSettings, Layer, Snap } from '../src/shared/types.ts'
import { auto, box, checkout, paint } from './helpers.ts'

const set: ExportSettings = { background: defaultBackground(), speed: 1, size: 'auto', zoom: true }

const [first, second] = JSON.parse(
  readFileSync(new URL('./fixtures/review.json', import.meta.url), 'utf8'),
) as [Snap, Snap]

let seed = 1
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const int = (n: number) => Math.floor(rnd() * n)

/** What the keyframes really show, read from the tracks only, not from the engine's own idea of the state. */
function shown(p: Plan, l: Layer, t: number): (Rect & { seen: boolean }) | null {
  const after = l.status === 'added' || l.swap === 'whole'

  const pick = (role: 'before' | 'after') => {
    const s = role === 'before' ? l.b : l.a
    if (!s) return null
    const k = p.tracks.find((q) => q.layer === l.key && q.role === role)
    return {
      x: sample(k?.x ?? [], t, s.x),
      y: sample(k?.y ?? [], t, s.y),
      w: sample(k?.w ?? [], t, s.w),
      h: sample(k?.h ?? [], t, s.h),
      seen: sample(k?.opacity ?? [], t, s.opacity) > 0.01 || s.opacity < 0.01,
    }
  }

  const q = after ? pick('after') : null
  return q?.seen ? q : (pick('before') ?? q)
}

const close = (r: Rect, s: Rect, d: number) =>
  Math.abs(r.x - s.x) < d && Math.abs(r.y - s.y) < d && Math.abs(r.w - s.w) < d && Math.abs(r.h - s.h) < d

const over = (p: Rect, q: Rect) =>
  Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1.5 &&
  Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1.5

const holds = (p: Rect, q: Rect) =>
  q.x >= p.x - 1.5 && q.y >= p.y - 1.5 && q.x + q.w <= p.x + p.w + 1.5 && q.y + q.h <= p.y + p.h + 1.5

function check(cmp: Comparison, d: Doc, what: string) {
  const p = plan(d.cmp, d.steps, set)
  for (const l of Object.values(cmp.layers)) {
    const a = shown(p, l, 0)!
    const z = shown(p, l, p.duration)!
    if (l.status === 'added') assert.ok(!a.seen, `${what}: ${l.a!.name} is not there yet`)
    else assert.ok(a.seen && close(a, l.b!, 0.01), `${what}: ${l.b!.name} starts on Before`)
    if (l.status === 'removed') assert.ok(!z.seen, `${what}: ${l.b!.name} is gone`)
    else
      assert.ok(
        z.seen && close(z, l.a!, 0.02),
        `${what}: ${l.a!.name} ends on After, ${JSON.stringify(z)} instead of ${[l.a!.x, l.a!.y, l.a!.w, l.a!.h]}`,
      )
  }
  for (const tile of p.tiles)
    for (const parent of Object.values(cmp.layers)) {
      const now = parent.children
        .map((k) => cmp.layers[k]!)
        .map((l) => ({ l, r: shown(p, l, tile.end - 0.001)! }))
        .filter((q) => q.r.seen)
      for (const [i, u] of now.entries())
        for (const v of now.slice(i + 1)) {
          const both = [
            ...(u.l.b && v.l.b ? [[u.l.b, v.l.b]] : []),
            ...(u.l.a && v.l.a ? [[u.l.a, v.l.a]] : []),
          ] as [Snap, Snap][]
          const name = `${what}: ${(u.l.b ?? u.l.a)!.name} and ${(v.l.b ?? v.l.a)!.name} after ${tile.step}`
          if (over(u.r, v.r))
            assert.ok(
              both.some(([m, n]) => over(m, n) || close(m, n, 1)),
              `${name} overlap`,
            )
          if (both.length === 2 && both.every(([m, n]) => holds(m, n)))
            assert.ok(holds(u.r, v.r), `${name} come apart`)
          if (both.length === 2 && both.every(([m, n]) => holds(n, m)))
            assert.ok(holds(v.r, u.r), `${name} come apart`)
        }
    }
}

/** What a user can do with the list: reorder, merge and hide, in any combination. */
function shuffle(cmp: Comparison): Doc {
  let d = newDoc(cmp)
  for (let i = int(6); i > 0; i--) d = move(d, int(d.steps.length), int(d.steps.length))
  if (d.steps.length > 2 && rnd() < 0.5)
    d = merge(d, [d.steps[int(d.steps.length)]!.id, d.steps[int(d.steps.length)]!.id])
  d = { ...d, steps: d.steps.map((s) => ({ ...s, hidden: rnd() < 0.35 })) }
  if (d.steps.every((s) => s.hidden)) d = { ...d, steps: d.steps.map((s, i) => ({ ...s, hidden: i > 0 })) }
  return d
}

test('the reported case: only the buttons and the title are shown, everything else is hidden', () => {
  for (const [b, a] of [
    [first, second],
    [second, first],
  ] as const) {
    const cmp = compare(b, a)
    const d = newDoc(cmp)
    const filters = cmp.changes.filter((c) => c.layerName === 'Filter').map((c) => c.id)
    const m = merge(d, filters)
    check(
      cmp,
      {
        ...m,
        steps: m.steps.map((s) => ({ ...s, hidden: s.changes.length < 2 && s.id !== cmp.changes[0]!.id })),
      },
      'review',
    )
  }
})
test('real frames, both directions, whatever the user does with the list', () => {
  for (const [b, a, n] of [
    [first, second, 'review'],
    [second, first, 'review reversed'],
    [checkout(1), checkout(2), 'checkout'],
    [checkout(2), checkout(1), 'checkout reversed'],
  ] as const) {
    const cmp = compare(b, a)
    check(cmp, newDoc(cmp), n)
    for (let i = 0; i < 150; i++) check(cmp, shuffle(cmp), `${n} ${i}`)
  }
})
test('the hint in a text box moves with the box, and is not listed as its own change', () => {
  const cmp = compare(first, second)
  assert.deepEqual(
    cmp.changes.map((c) => c.label),
    [
      'Text color F8F8F8 to 2C2C2C',
      'Corner radius 31.7 to 500',
      'Tell us more removed',
      'Rectangle 148 moved up',
      cmp.changes[4]!.label,
      cmp.changes[5]!.label,
    ],
  )
})
test('random designs, random edits, random lists', () => {
  const page = () => {
    const rows: Snap[] = []
    let y = 10 + int(30)
    for (let i = 0; i < 3 + int(6); i++) {
      const h = 20 + int(60)
      const two = rnd() < 0.3
      if (two)
        rows.push(
          box(`Left ${i}`, 20, y, 160, h, { fills: [paint('AABBCC')] }),
          box(`Right ${i}`, 200, y, 160, h, { fills: [paint('AABBCC')] }),
        )
      else rows.push(box(`Row ${i}`, 20, y, 340, h, { fills: [paint('DDEEFF')] }))
      if (rnd() < 0.3) rows.push(box(`Hint ${i}`, 30, y + 5, 80, 10))
      y += h + 6 + int(24)
    }
    return rows
  }

  const frame = (list: Snap[]) => box('Frame', 0, 0, 390, 900, { children: list })
  for (let i = 0; i < 400; i++) {
    const b = page()
    // The same rows with other sizes, spacing and order, some gone and some new.
    let y = 10 + int(30)
    const a: Snap[] = []
    const groups = [...new Set(b.map((s) => s.name.split(' ')[1]!))].filter(() => rnd() > 0.15)
    if (rnd() < 0.25) groups.reverse()
    for (const g of groups) {
      const own = b.filter((s) => s.name.split(' ')[1] === g)
      const h = rnd() < 0.5 ? own[0]!.h : 20 + int(80)
      for (const s of own)
        a.push({
          ...structuredClone(s),
          id: `a${s.id}`,
          y: s.name.startsWith('Hint') ? y + 5 : y,
          h: s.name.startsWith('Hint') ? s.h : h,
        })
      y += h + 6 + int(24)
      if (rnd() < 0.15) {
        a.push(box(`New ${i}`, 20, y, 340, 30))
        y += 40
      }
    }
    const cmp = compare(frame(b), frame(a))
    if (cmp.changes.length)
      for (let n = 0; n < 4; n++) check(cmp, n ? shuffle(cmp) : newDoc(cmp), `random ${i}.${n}`)
  }
})
test('random auto layout lists', () => {
  const list = (rows: [string, number][], gap: number, pad: number) => {
    let y = pad
    const children = rows.map(([n, h]) => {
      const s = box(n, pad, y, 300, h, { inFlow: true })
      y += h + gap
      return s
    })
    const h = y - gap + pad
    return box('Frame', 0, 0, 390, 1400, {
      children: [
        box('Head', 0, 0, 390, 50),
        box('List', 20, 70, 300 + pad * 2, h, {
          layout: auto('VERTICAL', gap, [pad, pad, pad, pad]),
          sizingV: 'HUG',
          sizingH: 'HUG',
          children,
        }),
        box('Foot', 20, 70 + h + 20, 300, 40),
      ],
    })
  }

  for (let i = 0; i < 300; i++) {
    const rows = Array.from({ length: 2 + int(5) }, (_, n) => [`Row ${n}`, 20 + int(50)] as [string, number])
    const next = rows
      .filter(() => rnd() > 0.2)
      .map(([n, h]) => [n, rnd() < 0.4 ? 20 + int(70) : h] as [string, number])
    if (rnd() < 0.3) next.splice(int(next.length + 1), 0, ['Extra', 30])
    if (rnd() < 0.2) next.push(...next.splice(0, 1))
    if (!next.length) continue
    const cmp = compare(list(rows, 4 + int(20), int(20)), list(next, 4 + int(20), int(20)))
    if (cmp.changes.length)
      for (let n = 0; n < 4; n++) check(cmp, n ? shuffle(cmp) : newDoc(cmp), `list ${i}.${n}`)
  }
})
