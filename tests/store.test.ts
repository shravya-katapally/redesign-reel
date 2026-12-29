import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from '../src/shared/compare.ts'
import {
  canReset,
  edit,
  label,
  merge,
  move,
  newDoc,
  reordered,
  resetAll,
  resetOrder,
  setTransition,
  split,
  transitionOf,
  type Doc,
} from '../src/shared/store.ts'
import { picturesFor, drawModes } from '../src/shared/draw.ts'
import { checkout } from './helpers.ts'

const doc = () => newDoc(compare(checkout(1), checkout(2)))
const names = (d: Doc) => d.steps.map((s) => label(d, s))
const id = (d: Doc, i: number) => d.steps[i]!.id
const all = names(doc())

test('merge takes the place of the first ticked row and split gives everything back', () => {
  let d = doc()
  d = edit(d, id(d, 0), { comment: 'less clutter' })
  const m = merge(d, [id(d, 0), id(d, 2)])
  assert.deepEqual(names(m), [
    '2 merged: less clutter',
    'Title moved up',
    'Button text changed',
    'Frame height 844 to 780',
  ])
  assert.deepEqual([m.steps[0]!.comments, m.steps[0]!.measurements], [true, true])
  const changed = edit(m, id(m, 0), { comment: 'cleaner checkout' })
  assert.equal(names(changed)[0], '2 merged: cleaner checkout')
  const s = split(changed, id(changed, 0))
  assert.deepEqual(names(s), [
    'Promo banner removed',
    'Item spacing 8 to 16',
    'Title moved up',
    'Button text changed',
    'Frame height 844 to 780',
  ])
  assert.equal(s.steps[0]!.comment, 'less clutter')
})
test('merged steps can grow and join', () => {
  let d = doc()
  d = merge(d, [id(d, 0), id(d, 1)])
  d = merge(d, [id(d, 1), id(d, 2)])
  assert.equal(d.steps.length, 3)
  d = merge(d, [id(d, 0), id(d, 1)])
  assert.equal(d.steps[0]!.changes.length, 4)
  assert.deepEqual(names(resetAll(d)), all)
})
test('reset order keeps comments and hidden rows; the timeline reset keeps merged steps', () => {
  let d = doc()
  assert.equal(canReset(d), false)
  d = edit(d, id(d, 3), { hidden: true, comment: 'clearer' })
  d = move(d, 3, 0)
  assert.ok(reordered(d))
  assert.deepEqual(names(resetAll(d)), all)
  assert.equal(resetAll(d).steps[3]!.hidden && resetAll(d).steps[3]!.comment, 'clearer')
  d = merge(d, [id(d, 1), id(d, 2)])
  assert.equal(resetOrder(d).steps.length, 4)
  assert.ok(!reordered(resetOrder(d)) && canReset(resetOrder(d)))
})
test('a merged step shows Mixed when its changes differ', () => {
  let d = doc()
  d = setTransition(d, d.steps[0]!, 'fade')
  d = merge(d, [id(d, 0), id(d, 1)])
  assert.equal(transitionOf(d, d.steps[0]!), 'mixed')
  assert.equal(transitionOf(setTransition(d, d.steps[0]!, 'move'), d.steps[0]!), 'move')
})
test('the preview takes pictures of still parts and draws moving containers', () => {
  const { cmp } = doc()
  const at = (n: string) => Object.values(cmp.layers).find((l) => (l.b ?? l.a)!.name === n)!.key
  const m = drawModes(cmp)
  assert.deepEqual(
    [m[at('Items')], m[at('Button')], m[at('Title')], m[at('Notebook')]],
    ['box', 'box', 'picture', 'picture'],
  )
  assert.equal(picturesFor(cmp).filter((p) => p.key === at('Button text')).length, 2)
})

test('each change remembers its own numbers choice, also through merge and split', () => {
  let d = doc()
  assert.ok(d.steps.every((s) => s.numbers))
  const [a, b] = d.steps.filter((s) => s.measurements).map((s) => s.id) as [string, string]
  d = edit(d, a, { numbers: false })
  const one = merge(d, [a, b]).steps.find((s) => s.changes.length > 1)!
  assert.equal(one.numbers, true)
  const both = merge(edit(d, b, { numbers: false }), [a, b])
  assert.equal(both.steps.find((s) => s.changes.length > 1)!.numbers, false)
  const back = split(merge(d, [a, b]), one.id)
  assert.deepEqual(
    [a, b].map((id) => back.steps.find((s) => s.id === id)!.numbers),
    [false, true],
  )
})
