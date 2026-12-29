import test from 'node:test'
import assert from 'node:assert/strict'
import { edit } from '../src/shared/store.ts'
import { start } from './fake.ts'

test('the same animation is selected instead of made twice, and any difference makes a new one', async () => {
  const { root, one, two, notes, say, compare, open, made } = await start()
  let d = await compare(one, two)
  assert.deepEqual(await open(d), { type: 'opened', again: false, version: 1, from: undefined })
  assert.equal(made(), 1)
  assert.deepEqual(await open(d), { type: 'opened', again: true, version: 1, from: undefined })
  assert.equal(made(), 1)
  // Asking for another one on purpose.
  const offer = notes.slice(-1)[0]
  assert.equal(offer.o.button.text, 'Duplicate Frame')
  offer.o.button.action()
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(made(), 2)
  // Its button works with the chosen frames, so the message goes away before they change.
  assert.equal(offer.cancelled, false)
  await say({ type: 'clear', slot: 'before' })
  assert.equal(offer.cancelled, true)
  d = await compare(one, two)
  // Another comment, the other order, or an edited frame is a new animation.
  await open(edit(d, d.steps[0]!.id, { comment: 'new words', comments: true }))
  assert.equal(made(), 3)
  d = await compare(two, one)
  await open(d)
  assert.equal(made(), 4)
  one.children[0].y = 150
  d = await compare(two, one)
  await open(d)
  assert.equal(made(), 5)
  // A deleted animation is made again.
  root.children[1].children.slice(-1)[0].remove()
  assert.equal(made(), 4)
  await open(d)
  assert.equal(made(), 5)
})
