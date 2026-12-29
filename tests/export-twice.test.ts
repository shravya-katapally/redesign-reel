import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBackground } from '../src/shared/steps.ts'
import { start } from './fake.ts'

test('a file that was already exported is not made twice, unless the user asks for it', async () => {
  const f: any = await start()
  const { figma, one, two, say, last, sent, notes, made, page } = f
  const settings = { background: defaultBackground(), speed: 1, size: 'auto', zoom: true }
  let built = 0
  const make = figma.createFrame
  figma.createFrame = () => {
    built++
    return make()
  }

  /** Chooses the same frames again, like on another day, and exports. */
  const run = async (format: string, again = false) => {
    if (!again) f.d = await f.compare(one, two)
    sent.length = notes.length = built = 0
    const transitions = Object.fromEntries(f.d.cmp.changes.map((c: any) => [c.id, c.transition]))
    await say({
      type: 'export',
      format,
      again,
      job: { steps: f.d.steps, own: f.d.own, settings, transitions },
    })
    if (last('exported')) await say({ type: 'saved', format, calm: true })
    return { file: !!last('exported'), opened: last('opened'), note: notes.slice(-1)[0] }
  }

  const output = () => f.root.children[1]

  let r = await run('MP4')
  assert.deepEqual([r.file, made(), r.opened.file], [true, 1, undefined])
  assert.equal(r.note.text, 'MP4 saved to your downloads')
  assert.equal(r.note.o.button, undefined)
  const first = output().children[0]

  // The same again: nothing is made, and the user gets to the frame that is there.
  r = await run('MP4')
  assert.deepEqual([r.file, built, made()], [false, 0, 1])
  assert.equal(r.note.text, 'You already exported this animation as an MP4, so it is selected here.')
  assert.deepEqual(r.opened, { type: 'opened', again: true, version: 1, file: 'MP4' })
  assert.equal(figma.currentPage, output())
  assert.deepEqual(figma.currentPage.selection, [first])

  // “Export MP4” in the last window makes the file, and leaves everything else as it is.
  const offer = r.note
  r = await run('MP4', true)
  assert.deepEqual([r.file, made(), r.opened], [true, 1, undefined])
  assert.equal(offer.cancelled, true)
  assert.equal(r.note.text, 'MP4 saved to your downloads')
  assert.deepEqual(figma.currentPage.selection, [first])

  // Another format is a new file, but not a new frame.
  r = await run('GIF')
  assert.deepEqual([r.file, made(), r.opened.again, r.opened.file], [true, 1, false, undefined])
  assert.equal(r.note.text, 'GIF saved to your downloads. The animation was already here, so it is selected.')

  // “Duplicate Frame” only makes a frame. Exporting still finds the first one, which has the file.
  r = await run('GIF')
  sent.length = 0
  r.note.o.button.action()
  await new Promise((done) => setTimeout(done, 60))
  assert.equal(made(), 2)
  assert.match(output().children[1].name, /^v2 · /)
  assert.deepEqual([last('exported'), last('film')], [undefined, undefined])
  r = await run('GIF')
  assert.deepEqual([r.file, made()], [false, 2])
  assert.deepEqual(figma.currentPage.selection, [first])

  // The message stays long enough to be seen after the Save window, but not without the plugin.
  assert.equal(r.note.o.timeout, 30_000)
  figma.closed()
  assert.equal(r.note.cancelled, true)

  // When making it again fails, “Try again” does not end up at the message.
  figma.currentPage = page
  await run('MP4')
  const job = { steps: f.d.steps, own: f.d.own, settings, transitions: {} }
  await say({ type: 'export', format: 'MP4', again: true, job })
  await say({ type: 'film-failed', format: 'MP4', reason: 'x' })
  notes.slice(-1)[0].o.button.action()
  assert.deepEqual(last('export-again'), { type: 'export-again', format: 'MP4', again: true })
})
