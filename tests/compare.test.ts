import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from '../src/shared/compare.ts'
import type { Snap, Prop } from '../src/shared/types.ts'
import { auto, box, checkout, paint, text } from './helpers.ts'

const labels = (b: Snap, a: Snap) => compare(b, a).changes.map((c) => c.label)
const frame = (...children: Snap[]) => box('F', 0, 0, 400, 400, { children })

/** Whatever the causes are, the parts must add up to the real After. */
const landsOnAfter = (b: Snap, a: Snap) => {
  const r = compare(b, a)
  for (const l of Object.values(r.layers))
    if (l.status === 'both')
      for (const p of ['x', 'y', 'w', 'h'] as Prop[]) {
        if (l.key === r.root && (p === 'x' || p === 'y')) continue
        const got = l.b![p] + l.contrib.filter((c) => c.prop === p).reduce((s, c) => s + c.d, 0)
        assert.ok(Math.abs(got - l.a![p]) < 0.51, `${l.b!.name}.${p}: ${got} instead of ${l.a![p]}`)
      }
  for (const l of Object.values(r.layers))
    for (const c of l.contrib)
      assert.ok(
        r.changes.some((q) => q.id === c.change),
        `${(l.b ?? l.a)!.name} moves because of ${c.change}, which is not a listed change`,
      )
}

test('finds exactly the five changes in the checkout example, in order', () => {
  assert.deepEqual(labels(checkout(1), checkout(2)), [
    'Promo banner removed',
    'Title moved up',
    'Item spacing 8 to 16',
    'Button text changed',
    'Frame height 844 to 780',
  ])
  landsOnAfter(checkout(1), checkout(2))
})
test('picks comments or measurements by the kind of change (rule 16a)', () => {
  assert.deepEqual(
    compare(checkout(1), checkout(2)).changes.map((c) => [c.comments, c.measurements]),
    [
      [true, false],
      [false, true],
      [false, true],
      [true, false],
      [false, true],
    ],
  )
})
test('works in reverse', () => {
  assert.deepEqual(labels(checkout(2), checkout(1)), [
    'Title moved down',
    'Promo banner added',
    'Item spacing 16 to 8',
    'Button text changed',
    'Frame height 780 to 844',
  ])
  landsOnAfter(checkout(2), checkout(1))
})
test('finds nothing in identical frames', () => assert.deepEqual(labels(checkout(1), checkout(1)), []))
test('names values for color, weight, size, border and radius', () => {
  assert.deepEqual(
    labels(
      frame(box('A', 0, 0, 9, 9, { fills: [paint('FF0000')] })),
      frame(box('A', 0, 0, 9, 9, { fills: [paint('00FF00')] })),
    ),
    ['Fill color FF0000 to 00FF00'],
  )
  assert.deepEqual(
    labels(frame(text('T', 'Hi', 0, 0, 20, 10)), frame(text('T', 'Hi', 0, 0, 22, 10, { weight: 'Bold' }))),
    ['Font weight Regular to Bold'],
  )

  const s = (w: number, r: string) =>
    frame(box('A', 0, 0, 9, 9, { strokes: [paint('000000')], strokeWeight: w, radius: r }))

  assert.deepEqual(labels(s(1, '4'), s(2, '4')), ['Border width 1 to 2'])
  assert.deepEqual(labels(s(1, '4'), s(1, '8')), ['Corner radius 4 to 8'])
})
test('one layer with several changes is one row, with the most noticeable icon', () => {
  const [c, ...rest] = compare(
    frame(text('T', 'Hi', 0, 0, 20, 10)),
    frame(text('T', 'Hello', 100, 0, 50, 12, { size: '20' })),
  ).changes
  assert.equal(rest.length, 0)
  assert.equal(c!.kind, 'textContent')
  assert.ok(c!.kinds.includes('fontSize') && c!.kinds.includes('moved'))
})
test('a renamed but identical layer still moves; a renamed and edited one fades', () => {
  const same = compare(frame(box('Old', 0, 0, 10, 10)), frame(box('New', 50, 0, 10, 10))).changes
  assert.deepEqual(
    same.map((c) => [c.label, c.transition]),
    [['Old moved right', 'move']],
  )
  const edit = compare(frame(box('Old', 0, 0, 10, 10)), frame(box('New', 0, 0, 20, 10))).changes
  assert.deepEqual(
    edit.map((c) => c.transition),
    ['fade', 'fade'],
  )
})
test('hidden layers are ignored, and hiding a layer is a change', () => {
  assert.deepEqual(labels(frame(box('A', 0, 0, 9, 9, { visible: false })), frame()), [])
  assert.deepEqual(labels(frame(box('A', 0, 0, 9, 9)), frame(box('A', 0, 0, 9, 9, { visible: false }))), [
    'A hidden',
  ])
})
test('adding a card to an auto layout list explains every move it causes', () => {
  const f = { inFlow: true }

  const list = (names: string[]) =>
    frame(
      box('List', 0, 0, 100, names.length * 50 - 10, {
        layout: auto('VERTICAL', 10),
        sizingV: 'HUG',
        children: names.map((n, i) => box(n, 0, i * 50, 100, 40, f)),
      }),
    )

  assert.deepEqual(labels(list(['A', 'B', 'C']), list(['A', 'X', 'B', 'C'])), ['X added'])
  landsOnAfter(list(['A', 'B', 'C']), list(['A', 'X', 'B', 'C']))
  assert.deepEqual(labels(list(['A', 'B', 'C', 'D']), list(['B', 'C', 'D', 'A'])), ['A moved down'])
  landsOnAfter(list(['A', 'B', 'C', 'D']), list(['B', 'C', 'D', 'A']))
})
test('longer text in a hugging button is one change', () => {
  const f = { inFlow: true }

  const b = (w: number, t: string) =>
    frame(
      box('Button', 200 - w - 20, 0, w + 20, 30, {
        layout: auto('HORIZONTAL', 0, [5, 10, 5, 10]),
        sizingH: 'HUG',
        children: [text('Label', t, 10, 5, w, 20, {}, f)],
      }),
    )

  assert.deepEqual(labels(b(40, 'Buy'), b(80, 'Buy it now')), ['Label changed'])
  landsOnAfter(b(40, 'Buy'), b(80, 'Buy it now'))
})
test('same words on two layers get the layer name', () => {
  const two = (h: string) =>
    frame(...['A', 'B'].map((n, i) => box(n, i * 20, 0, 9, 9, { fills: [paint(h)] })))

  assert.deepEqual(labels(two('FF0000'), two('0000FF')), [
    'A: fill color FF0000 to 0000FF',
    'B: fill color FF0000 to 0000FF',
  ])
})
test('random edits always land on After', () => {
  let s = 7
  const r = (n: number) => (s = (s * 16807) % 2147483647) % n
  const f = { inFlow: true }
  for (let i = 0; i < 400; i++) {
    const make = () => {
      const gap = r(3) * 8
      const pad = r(3) * 4
      let y = pad
      const cards = 'ABCDE'
        .split('')
        .filter(() => r(5) > 0)
        .map((n) => {
          const h = 20 + r(3) * 10
          const c = box(n, pad, y, 100, h, f)
          y += h + gap
          return c
        })
      return box('F', 0, 0, 300 + r(3) * 20, 300 + r(3) * 20, {
        children: [
          box('List', r(3) * 10, r(3) * 10, 100 + pad * 2, Math.max(1, y - gap + pad), {
            layout: auto('VERTICAL', gap, [pad, pad, pad, pad]),
            sizingV: 'HUG',
            sizingH: 'HUG',
            children: cards,
          }),
          box('Foot', r(2) * 50, 260 + r(3) * 10, 50, 20),
        ],
      })
    }

    landsOnAfter(make(), make())
  }
})
test('moving one layer of a group does not move the others', () => {
  const g = (x: number, kids: Snap[]) => frame(box('G', x, 0, 100, 20, { type: 'GROUP', children: kids }))
  const b = g(50, [box('A', 0, 0, 10, 10), box('B', 90, 0, 10, 10)])
  const a = g(20, [box('A', 0, 0, 10, 10), box('B', 120, 0, 10, 10)])
  assert.deepEqual(labels(b, a), ['A moved left'])
  assert.deepEqual(labels(b, g(20, [box('A', 0, 0, 10, 10), box('B', 90, 0, 10, 10)])), ['G moved left'])
})
