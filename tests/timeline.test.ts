import { guideLines, markLines, markPath, noteTop } from '../src/shared/ink.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from '../src/shared/compare.ts'
import { merge, newDoc } from '../src/shared/store.ts'
import { defaultBackground, detectedSteps } from '../src/shared/steps.ts'
import { spread } from '../src/shared/ink-layout.ts'
import { measure } from '../src/shared/measure.ts'
import { State } from '../src/shared/settle.ts'
import { plan } from '../src/shared/timeline.ts'
import type { ExportSettings } from '../src/shared/types.ts'
import { checkout } from './helpers.ts'

const set: ExportSettings = { background: defaultBackground(), speed: 1, size: 'auto', zoom: true }
const cmp = compare(checkout(1), checkout(2))
const steps = detectedSteps(cmp)
const by = (n: string) => Object.values(cmp.layers).find((l) => (l.b ?? l.a)!.name === n)!

test('every layer lands on After in any order', () => {
  for (const order of [
    steps,
    [...steps].reverse(),
    [steps[2]!, steps[4]!, steps[0]!, steps[3]!, steps[1]!],
  ]) {
    const p = plan(cmp, order, set)
    for (const t of p.tracks) {
      const l = cmp.layers[t.layer]!
      if (l.status === 'both' && t.y.length && t.role === 'before')
        assert.ok(Math.abs(t.y[t.y.length - 1]!.v - l.a!.y) < 0.51, l.b!.name)
    }
  }
})
test('key times never go backwards and stay inside the video', () => {
  for (const speed of [0.5, 1, 1.5, 2] as const) {
    const p = plan(cmp, steps, { ...set, speed })
    for (const t of p.tracks)
      for (const ks of [t.x, t.y, t.w, t.h, t.opacity])
        ks.reduce((prev, k) => {
          assert.ok(k.t >= prev && k.t <= p.duration)
          return k.t
        }, 0)
  }
  assert.ok(
    Math.abs(plan(cmp, steps, set).duration / plan(cmp, steps, { ...set, speed: 2 }).duration - 2) < 0.01,
  )
})
test('measurements show the space above the title and between items', () => {
  const s = (ids: string[]) => new State(cmp, new Set(ids))
  const [banner, title, gap] = cmp.changes
  assert.deepEqual(measure(cmp, title!, s([banner!.id]), s([banner!.id, title!.id])).value, [90, 22])
  assert.deepEqual(measure(cmp, gap!, s([]), s([gap!.id])).value, [8, 16])
})
test('a hidden step has no tile and no ink, but its layer still ends on After', () => {
  const p = plan(
    cmp,
    steps.map((s, i) => ({ ...s, hidden: i === 1 })),
    set,
  )
  assert.equal(p.tiles.length, 4)
  assert.ok(!p.inks.some((i) => i.step === steps[1]!.id))
  assert.equal(p.tracks.find((t) => t.layer === by('Title').key)!.y.slice(-1)[0]!.v, by('Title').a!.y)
})
test('merged steps play as one tile', () => {
  const m = [
    { ...steps[0]!, changes: [steps[0]!.changes[0]!, steps[1]!.changes[0]!], comment: 'cleaner checkout' },
    ...steps.slice(2),
  ]
  const p = plan(cmp, m, set)
  assert.equal(p.tiles.length, 4)
  assert.equal(p.inks[0]!.comment!.text, 'cleaner checkout')
})

test('a comment never touches the measurement number, before or after the move', () => {
  for (const [i, step] of steps.entries())
    for (const lines of [1, 2, 3]) {
      const p = plan(
        cmp,
        steps.map((s, n) =>
          n === i ? { ...s, comments: true, measurements: true, comment: 'Title moved up' } : s,
        ),
        set,
      )
      const ink = p.inks.find((k) => k.step === step.id)!
      const size = ink.size
      const tall = lines * size * 1.1
      const top = noteTop(ink.comment!, tall)
      ink.measures[0]!.space.forEach((r, n) => {
        const mid = r.y + r.h / 2
        const y = top + (n ? ink.comment!.drift.y : 0)
        const half = (size * 1.1) / 2
        assert.ok(y >= mid + half || y + tall <= mid - half, `${cmp.changes[i]!.label}, ${lines} lines`)
      })
    }
})

test('merged numbers and the comment never touch each other, for any merge', () => {
  const ids = steps.map((s) => s.id)
  for (let bits = 3; bits < 1 << ids.length; bits++) {
    const some = ids.filter((_, i) => bits & (1 << i))
    if (some.length < 2) continue
    const d = merge(newDoc(cmp), some)
    for (const size of ['auto', '1:1', '9:16'] as const) {
      const p = plan(
        cmp,
        d.steps.map((s) => ({ ...s, comments: true, comment: 'Promo banner removed' })),
        { ...set, size },
      )
      const ink = p.inks.find((k) => k.setup.changes.length > 1)!
      const up = ink.measures.filter((m) => m.axis === 'y' && !m.twin)
      if (up.length < 2) continue
      const s = ink.size
      const half = (s * 1.1) / 2
      for (const n of [0, 1] as const) {
        const boxes = up.map((m) => [m.number[n] - half, m.number[n] + half])
        const top = ink.comment!.note.y + (n ? ink.comment!.drift.y : 0)
        boxes.push([top, top + 2 * s * 1.1])
        boxes.sort((a, b) => a[0]! - b[0]!)
        boxes.forEach((b, i) => i && assert.ok(boxes[i - 1]![1]! <= b[0]! + 0.01, `${some} ${size} ${n}`))
      }
    }
  }
})
test('spreading keeps order, stays inside and leaves free boxes alone', () => {
  assert.deepEqual(spread([10, 50], [10, 10], 0, 100), [10, 50])
  assert.deepEqual(spread([50, 50, 50], [10, 10, 10], 0, 100), [40, 50, 60])
  assert.deepEqual(spread([2, 3], [10, 10], 0, 100), [5, 15])
  assert.deepEqual(spread([99, 99], [10, 10], 0, 100), [85, 95])
})

test('guides reach past the frame on both sides, so the shaded area cannot hide them', () => {
  const p = plan(cmp, steps, set)
  const ink = p.inks.find((k) => k.measures.some((m) => m.axis === 'y'))!
  const w = cmp.layers[cmp.root]!.b!.w
  const m = ink.measures[0]!
  for (const [a, b] of guideLines(m, ink, { x: p.screen.x, w }))
    for (const r of [a, b]) assert.ok(r.x < p.screen.x && r.x + r.w > p.screen.x + w)
  assert.equal(guideLines(m, ink, { x: 0, w })[1]![0].y, m.space[0].y + m.space[0].h)
})

/** All points of a path, close enough together to see where the ink goes. */
const inkOf = (path: string): [number, number][] =>
  markLines(path).flatMap(({ d }) => {
    const n = d.match(/-?[\d.]+/g)!.map(Number)
    const out: [number, number][] = []
    let p: [number, number] = [n[0]!, n[1]!]
    for (let i = 2; i + 5 < n.length; i += 6) {
      const c = [p, [n[i]!, n[i + 1]!], [n[i + 2]!, n[i + 3]!], [n[i + 4]!, n[i + 5]!]] as [number, number][]
      for (let t = 0; t <= 1; t += 0.1)
        out.push(
          [0, 1].map(
            (a) =>
              (1 - t) ** 3 * c[0]![a]! +
              3 * t * (1 - t) ** 2 * c[1]![a]! +
              3 * t * t * (1 - t) * c[2]![a]! +
              t ** 3 * c[3]![a]!,
          ) as [number, number],
        )
      p = c[3]!
    }
    return out
  })

test('no mark ever touches the comment, the numbers or the measuring line', () => {
  for (const mark of ['circle', 'box', 'arrow'] as const)
    for (const side of ['left', 'right'] as const)
      for (const measurements of [true, false])
        for (const size of ['auto', '16:9', '1:1', '9:16'] as const)
          for (const textSize of [16, 32]) {
            const p = plan(
              cmp,
              steps.map((s) => ({
                ...s,
                comments: true,
                measurements,
                mark,
                style: { ...s.style, side, textSize },
              })),
              { ...set, size },
            )
            for (const ink of p.inks) {
              const c = ink.comment!
              const k = ink.scale
              const W = cmp.layers[cmp.root]!.b!.w
              const upright = ink.measures.some((m) => m.axis === 'y')
              const dx = c.end.x + c.end.w / 2 - c.target.x - c.target.w / 2
              const wall =
                measurements && upright
                  ? side === 'right'
                    ? p.screen.x + W + 3.5 * k
                    : p.screen.x - 3.5 * k
                  : side === 'right'
                    ? c.note.x
                    : c.note.x + c.note.w
              for (const [x] of inkOf(c.path))
                for (const at of [x, x + dx]) {
                  const clear = side === 'right' ? wall - at : at - wall
                  assert.ok(
                    clear > 0.65 * k,
                    `${ink.label} ${mark} ${side} ${size} ${measurements}: ${clear / k}`,
                  )
                }
            }
          }
})
test('comment and numbers share one size, and large text shrinks instead of running out of the picture', () => {
  const one = (textSize: number) =>
    plan(
      cmp,
      merge(newDoc(cmp), [steps[1]!.id, steps[2]!.id]).steps.map((s) => ({
        ...s,
        comments: true,
        style: { ...s.style, textSize },
      })),
      set,
    ).inks.find((k) => k.setup.changes.length > 1)!

  assert.equal(one(16).size, Math.round(16 * one(16).scale))
  assert.ok(one(64).size < 64 * one(64).scale)
  assert.ok(one(20).size >= one(16).size)
})

test('no line of a mark passes through one point twice, because Motion cannot draw that in', () => {
  for (const shape of ['circle', 'box', 'arrow'] as const)
    for (const right of [true, false])
      for (const w of [20, 190, 400]) {
        const lines = markLines(markPath(shape, { x: 100, y: 100, w, h: 26 }, right, [0, 600], 2.4))
        assert.equal(lines.length, shape === 'arrow' ? 2 : 1)
        assert.equal(lines[lines.length - 1]!.to, 1)
        for (const { d } of lines) {
          const n = d.match(/-?[\d.]+/g)!
          const ends = [`${n[0]} ${n[1]}`]
          for (let i = 6; i + 1 < n.length; i += 6) ends.push(`${n[i]} ${n[i + 1]}`)
          assert.equal(new Set(ends).size, ends.length, `${shape} ${d}`)
        }
      }
})

test('square and tall pictures zoom in like Auto, and keep the change and its comment in view', () => {
  for (const size of ['1:1', '9:16'] as const)
    for (const side of ['left', 'right'] as const)
      for (const mark of ['circle', 'arrow'] as const) {
        const st = steps
          .slice(0, 4)
          .map((s) => ({ ...s, comments: true, measurements: true, mark, style: { ...s.style, side } }))
        const p = plan(cmp, st, { ...set, size })
        const wideShot = p.camera.s[0]!.v
        for (const i of p.inks) {
          const at = (v: 's' | 'x' | 'y') => p.camera[v].filter((k) => k.t <= i.act0 + 1e-6).slice(-1)[0]!.v
          const s = at('s')

          const show = (x: number, y: number) =>
            [
              p.stage.w / 2 + s * (x - p.stage.w / 2) + at('x'),
              p.stage.h / 2 + s * (y - p.stage.h / 2) + at('y'),
            ] as const

          assert.ok(s / wideShot > 1.34 && s / wideShot < 2.21, `${size} ${i.label} zooms ${s / wideShot}`)
          const c = i.comment!
          for (const r of [c.target, c.end, { ...c.note, h: 1 }]) {
            const a = show(r.x, r.y)
            const b = show(r.x + r.w, r.y + r.h)
            assert.ok(
              a[0] >= -1 && a[1] >= -1 && b[0] <= p.stage.w + 1 && b[1] <= p.stage.h + 1,
              `${size} ${side} ${i.label} ${a} ${b}`,
            )
          }
          assert.ok(
            c.note.w > 35 * i.scale,
            `${size} ${i.label} leaves ${c.note.w / i.scale} px for the comment`,
          )
        }
        assert.ok(Math.abs(p.camera.s[p.camera.s.length - 1]!.v - wideShot) < 0.001)
        const off = plan(cmp, st, { ...set, size, zoom: false })
        assert.equal(off.camera.s.length <= 1, true)
      }
})
