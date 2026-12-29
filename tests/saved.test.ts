import test from 'node:test'
import assert from 'node:assert/strict'
import { brand } from '../src/shared/brand.ts'
import { compare } from '../src/shared/compare.ts'
import { fingerprint, marksOf, pack, PART, restore, unpack, type Saved } from '../src/shared/saved.ts'
import { defaultBackground, isMerged } from '../src/shared/steps.ts'
import { edit, label, merge, move, newDoc, setTransition, split, type Doc } from '../src/shared/store.ts'
import type { Snap } from '../src/shared/types.ts'
import { box, checkout } from './helpers.ts'
import { start } from './fake.ts'

const settings = {
  background: { ...defaultBackground(), transparent: true },
  speed: 2 as const,
  size: '1:1' as const,
  zoom: false,
}

const save = (d: Doc): Saved => ({
  v: 1,
  self: 'x',
  before: { id: 'b', name: 'B' },
  after: { id: 'a', name: 'A' },
  version: 1,
  made: 'today',
  recipe: '',
  marks: marksOf(d.cmp),
  job: {
    steps: d.steps,
    settings,
    transitions: Object.fromEntries(d.cmp.changes.map((c) => [c.id, c.transition])),
    own: d.own,
  },
})

const again = (s: Saved) => unpack(pack(s))!

/** Banner removed, title moved up, item spacing, button text, frame height. */
function styled(b: Snap, a: Snap) {
  let d = newDoc(compare(b, a))
  const [banner, title, gap, text] = d.steps.map((s) => s.id) as [string, string, string, string]
  d = edit(d, title, {
    comment: 'easier 👀 “to” scan',
    comments: true,
    mark: 'arrow',
    style: { ...d.steps[1]!.style, family: 'Kalam', textSize: 24 },
  })
  d = edit(d, text, { hidden: true })
  d = setTransition(d, d.steps[2]!, 'fade')
  d = move(d, 3, 0)
  return merge(d, [banner, gap])
}

test('saved settings come back exactly, also inside merged steps', () => {
  const b = checkout(1)
  const a = checkout(2)
  const d = styled(b, a)
  const r = restore(compare(b, a), again(save(d)))
  assert.deepEqual(r.doc, d)
  assert.deepEqual(r.settings, settings)
  assert.deepEqual([r.fresh, r.gone], [0, 0])
  const m = r.doc.steps.find(isMerged)!
  assert.deepEqual(split(r.doc, m.id), split(d, m.id))
})
test('when the original frames were edited, settings stay with their layers and new changes join the list', () => {
  const b = checkout(1)
  const a = checkout(2)
  const s = again(save(styled(b, a)))
  // The banner is back, the button says something else, and there is a new layer at the top.
  const now: Snap = structuredClone(a)
  now.children.unshift(box('New badge', 300, 4, 40, 40))
  now.children.push({ ...structuredClone(b.children.find((c) => c.name === 'Promo banner')!), id: 'other' })
  now.children.find((c) => c.name === 'Button')!.children[0]!.text!.chars = 'Pay now'
  const r = restore(compare(b, now), s)
  const names = r.doc.steps.map((q) => label(r.doc, q))
  assert.ok(names.includes('New badge added'))
  assert.ok(r.fresh >= 1)
  assert.equal(r.gone, 0)
  const title = r.doc.steps.find((q) => q.comment === 'easier 👀 “to” scan')!
  assert.deepEqual([title.mark, title.style.family, title.style.textSize], ['arrow', 'Kalam', 24])
  assert.ok(r.doc.steps.find((q) => label(r.doc, q) === 'Button text changed')!.hidden)
  // Every change is in the list exactly once, whatever happened.
  assert.deepEqual(r.doc.steps.flatMap((q) => q.changes).sort(), r.doc.cmp.changes.map((c) => c.id).sort())
})
test('a change that is gone is left out, a merged step with one change left is a normal one, and untouched words follow the change', () => {
  const b = checkout(1)
  const a = checkout(2)
  const s = again(save(styled(b, a)))
  const before = { ...b, children: b.children.filter((c) => c.name !== 'Promo banner') }
  const after = { ...a, h: 700 }
  const r = restore(compare(before, after), s)
  assert.equal(r.gone, 1)
  assert.ok(!r.doc.steps.some(isMerged))
  const height = r.doc.steps.find((q) => label(r.doc, q).startsWith('Frame height'))!
  assert.equal(height.comment, 'Frame height 844 to 700')
})
test('reversed frames keep their settings', () => {
  const b = checkout(1)
  const a = checkout(2)
  const r = restore(compare(a, b), again(save(styled(b, a))))
  assert.deepEqual([r.fresh, r.gone], [0, 0])
  assert.equal(r.doc.steps.filter(isMerged).length, 1)
})
test('long records are cut into parts Figma accepts, and damaged ones are ignored', () => {
  const d = newDoc(compare(checkout(1), checkout(2)))
  const s = save(edit(d, d.steps[0]!.id, { comment: '長い “text” '.repeat(20000) }))
  const parts = pack(s)
  assert.ok(parts.length > 1 && parts.every((p) => Buffer.byteLength(p) <= PART))
  assert.deepEqual(unpack(parts), JSON.parse(JSON.stringify(s)))
  assert.equal(unpack(parts.slice(1)), null)
  assert.equal(unpack(['{}']), null)
  assert.equal(unpack(['{"v":1}']), null)
  assert.equal(
    fingerprint({ a: 1, b: undefined, c: [{ x: 1, y: 2 }] }),
    fingerprint({ c: [{ y: 2, x: 1 }], a: 1 }),
  )
  assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: 2 }))
})

test('an animation can be opened again: detect, tick, edit, and save as the next version', async () => {
  const f = await start()
  const { one, two, say, last, open } = f
  let d = await f.compare(one, two)
  d = edit(d, d.steps[0]!.id, { comment: 'less clutter', comments: true, mark: 'box' })
  await open(d, settings)
  const page = f.root.children[1]
  const v1 = page.children[0]
  const name = new RegExp(`^v1 · Dec 27, 2026, 10:0\\d AM · Screen ${brand.outputFrameSuffix}$`)
  assert.match(v1.name, name)

  // Another day: nothing is chosen. A layer inside the animation counts too, other frames do not.
  await say({ type: 'clear', slot: 'before' })
  await say({ type: 'clear', slot: 'after' })
  assert.equal((await f.move([])).found, null)
  assert.equal((await f.move([v1.children[0]])).found.version, 1)
  const found = await f.move([v1])
  assert.deepEqual([found.usable, found.found.version, found.found.missing], [false, 1, []])
  await say({ type: 'edit', on: true })
  assert.deepEqual(
    [last('frames').editing, last('frames').before.id, last('frames').after.id],
    [true, one.id, two.id],
  )
  await say({ type: 'edit', on: false })
  assert.deepEqual([last('frames').editing, last('frames').before], [false, null])
  await say({ type: 'edit', on: true })
  await f.move([])
  assert.deepEqual([last('frames').editing, last('frames').after], [false, null])
  await f.move([v1])
  await say({ type: 'edit', on: true })
  await say({ type: 'compare' })
  const back = last('compared').again
  assert.deepEqual(
    [back.steps[0].comment, back.steps[0].mark, back.settings],
    ['less clutter', 'box', settings],
  )

  // Nothing edited: the same animation. Something edited: a new frame, and the old one stays as it is.
  const { settings: kept, ...doc } = back
  assert.equal((await open(doc, kept)).again, true)
  assert.equal(f.made(), 1)
  const was = v1.name
  const v2 = await open(edit(doc, doc.steps[0].id, { comment: 'cleaner' }), kept)
  assert.deepEqual([v2.version, v2.from, v2.again], [2, 1, false])
  assert.equal(f.made(), 2)
  assert.equal(v1.name, was)
  assert.match(page.children[1].name, /^v2 · /)
  // v1 again: the next free number is 3.
  await f.move([v1])
  await say({ type: 'edit', on: true })
  await say({ type: 'compare' })
  assert.equal(
    (await open(edit(last('compared').again, doc.steps[0].id, { comment: 'third' }), kept)).version,
    3,
  )

  // A normal comparison has no saved settings.
  await f.compare(one, two)
  assert.equal(last('compared').again, undefined)

  // A copy still works here. In another file the same ids are strangers, which the names give away.
  f.figma.currentPage = page
  const copy = v1.clone()
  copy.data = { ...v1.data }
  page.appendChild(copy)
  assert.deepEqual((await f.move([copy])).found.missing, [])
  two.name = 'Stranger'
  assert.deepEqual((await f.move([copy])).found.missing, ['Screen'])
  assert.deepEqual((await f.move([v1])).found.missing, [])
  // A deleted original frame.
  one.remove()
  assert.deepEqual((await f.move([v1])).found.missing, ['Screen'])
  await say({ type: 'edit', on: true })
  assert.equal(last('frames').editing, false)
})
