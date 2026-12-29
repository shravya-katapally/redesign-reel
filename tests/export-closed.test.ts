import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBackground } from '../src/shared/steps.ts'
import { start } from './fake.ts'

test('when Figma cannot make a file from a page that is not open, a short-lived copy on the open page is used', async () => {
  const f = await start()
  const { figma, one, two, say, last, sent } = f
  const d: any = await f.compare(one, two)
  const page = f.page
  const mine = page.children.length
  const seen: string[] = []
  const make = figma.createFrame
  figma.createFrame = () => {
    const n = make()
    n.exportAsync = async function () {
      let p: any = this
      while (p.type !== 'PAGE') p = p.parent
      const open = p === figma.currentPage
      seen.push(open ? 'open' : 'closed')
      if (!open) throw new Error('not here')
      return new Uint8Array(1)
    }
    return n
  }

  const run = async () => {
    sent.length = 0
    await say({
      type: 'export',
      format: 'GIF',
      job: {
        steps: d.steps,
        own: {},
        settings: { background: defaultBackground(), speed: 2, size: 'auto', zoom: true },
        transitions: {},
      },
    })
  }

  await run()
  assert.ok(last('exported'))
  assert.deepEqual(seen, ['closed', 'open'])
  assert.equal(page.children.length, mine)
  // It does not try in vain again.
  await run()
  assert.ok(last('exported'))
  assert.deepEqual(seen, ['closed', 'open', 'open'])
  assert.equal(page.children.length, mine)
})
