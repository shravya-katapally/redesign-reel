import test from 'node:test'
import assert from 'node:assert/strict'
import { clearConfetti, confettiPageChanged, popConfetti, sweepConfetti } from '../src/plugin/confetti.ts'

/** Enough of Figma to run confetti. Like Figma, plugin data throws while the manifest has no ID. */
const fake = (broken = false) => {
  const page: any = {
    id: 'p1',
    children: [],
    appendChild(n: any) {
      if (!this.children.includes(n)) this.children.push(n)
    },
  }

  const node = (type: string) => {
    const n: any = {
      type,
      name: type,
      locked: false,
      removed: false,
      kids: [],
      resize() {},
      appendChild(k: any) {
        page.children = page.children.filter((c: any) => c !== k)
        this.kids.push(k)
      },
      remove() {
        this.removed = true
        page.children = page.children.filter((c: any) => c !== n)
      },
      setPluginData() {
        throw new Error('no plugin ID')
      },
      getPluginData() {
        throw new Error('no plugin ID')
      },
    }
    page.children.push(n)
    return n
  }
  ;(globalThis as any).figma = {
    currentPage: page,
    viewport: { zoom: 0.5, bounds: { x: 0, y: 0, width: 2000, height: 1200 } },
    createFrame: () => node('FRAME'),
    createRectangle: () => {
      if (broken) throw new Error('broken')
      return node('RECTANGLE')
    },
    createEllipse: () => node('ELLIPSE'),
  }
  return { page, node }
}

test('confetti works without a plugin ID and leaves nothing behind', async () => {
  const { page } = fake()
  popConfetti(10)
  assert.equal(page.children.length, 1)
  await new Promise((r) => setTimeout(r, 3300))
  assert.equal(page.children.length, 0)
})
test('a crash halfway is cleaned up', () => {
  const { page } = fake(true)
  assert.throws(() => popConfetti(10))
  clearConfetti()
  assert.equal(page.children.length, 0)
})
test("sweeping removes only old confetti, never the user's frames", () => {
  const { page, node } = fake()
  node('FRAME')
  popConfetti(4)
  sweepConfetti(page)
  assert.equal(page.children.length, 1)
  clearConfetti()
})

test('the late report of opening the output page does not wipe the confetti, but leaving that page does', () => {
  const { page } = fake()
  popConfetti(4)
  confettiPageChanged()
  assert.equal(page.children.length, 1)
  ;(globalThis as any).figma.currentPage = { id: 'p2' }
  confettiPageChanged()
  assert.equal(page.children.length, 0)
})
