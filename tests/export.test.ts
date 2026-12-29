import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBackground } from '../src/shared/steps.ts'
import { edit } from '../src/shared/store.ts'
import { start } from './fake.ts'

test('every export keeps its animated frame on the output page, where it can be edited again', async () => {
  const f = await start()
  const { figma, page, one, two, say, last, sent, notes, made } = f
  const settings = { background: defaultBackground(), speed: 1, size: 'auto', zoom: true }
  let went: any

  const save = async (d: any, format: string, s: any = settings) => {
    sent.length = 0
    await say({
      type: 'export',
      format,
      job: {
        steps: d.steps,
        own: d.own,
        settings: s,
        transitions: Object.fromEntries(d.cmp.changes.map((c: any) => [c.id, c.transition])),
      },
    })
    const how = last('exported') ? 'figma' : last('film') ? 'window' : 'failed'
    if (how !== 'failed') {
      const at = figma.currentPage
      await say({ type: 'saved', format, calm: true })
      went = {
        from: at,
        to: figma.currentPage,
        selected: figma.currentPage.selection[0],
        opened: last('opened'),
        note: notes.slice(-1)[0].text,
      }
      figma.currentPage = page
    }
    return how
  }

  let d = await f.compare(one, two)
  const mine = page.children.length
  const all = () => f.root.children[1].children

  assert.equal(await save(d, 'GIF'), 'figma')
  assert.equal(made(), 1)
  assert.equal(page.children.length, mine)
  assert.match(all()[0].name, /^v1 · /)
  // The ending is the same as after Open in Motion: the page, the selected frame and the last window. Not before the file is saved.
  assert.deepEqual(
    [went.from === page, went.to === f.root.children[1], went.selected === all()[0]],
    [true, true, true],
  )
  assert.deepEqual(went.opened, { type: 'opened', again: false, version: 1, from: undefined })
  assert.equal(went.note, 'GIF saved to your downloads')
  // Another format of the same animation is not another version, and leaves nothing behind.
  await save(d, 'MP4')
  await save(d, 'WebM')
  assert.equal(made(), 1)
  assert.equal(page.children.length, mine)
  assert.equal(went.selected, all()[0])
  assert.equal(went.opened.again, false)
  // An edit is.
  d = edit(d, d.steps[0]!.id, { comment: 'new words', comments: true })
  await save(d, 'GIF')
  assert.equal(made(), 2)
  assert.match(all()[1].name, /^v2 · /)
  assert.deepEqual([went.opened.version, went.opened.from], [2, 1])
  // The user has seen that frame, so Open in Motion says it is already there. A frame whose file failed is new to the user.
  assert.equal((await f.open(d)).again, true)
  figma.currentPage = page
  d = edit(d, d.steps[0]!.id, { comment: 'other words' })
  await say({
    type: 'export',
    format: 'GIF',
    job: {
      steps: d.steps,
      own: d.own,
      settings,
      transitions: Object.fromEntries(d.cmp.changes.map((c: any) => [c.id, c.transition])),
    },
  })
  await say({ type: 'film-failed', format: 'GIF', reason: 'x' })
  assert.equal(figma.currentPage, page)
  assert.equal(made(), 3)
  assert.deepEqual(await f.open(d), { type: 'opened', again: false, version: 3, from: undefined })
  assert.equal(made(), 3)
  figma.currentPage = page
  // A transparent file is made by the window, and has its frame too.
  assert.equal(
    await save(d, 'WebM', { ...settings, background: { ...defaultBackground(), transparent: true } }),
    'window',
  )
  assert.equal(made(), 4)
  // The kept frame can be edited again.
  const found = await f.move([all()[3]])
  assert.deepEqual([found.found.version, found.found.missing], [4, []])
  figma.currentPage = page
})
