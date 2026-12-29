import test from 'node:test'
import assert from 'node:assert/strict'
import { brand, isOutputPage } from '../src/shared/brand.ts'
import { compare } from '../src/shared/compare.ts'
import { asksOf } from '../src/shared/letters.ts'
import { defaultBackground, detectedSteps } from '../src/shared/steps.ts'
import { plan } from '../src/shared/timeline.ts'
import { byWeight, drawFontNames, offstage } from '../src/plugin/fonts.ts'
import { drawWord } from '../src/plugin/words.ts'
import { checkout } from './helpers.ts'

/** A file whose layers panel redraws whenever the plugin waits. `seen` holds every list of layers the user got to see. */
function file(names: string[]) {
  const seen: string[] = []

  const page = (name: string) => ({
    name,
    isPageDivider: false,
    children: [{ name: 'Design' }] as any[],
    loadAsync: async () => {},
    insertChild(i: number, n: any) {
      n.remove()
      n.parent = this
      this.children.splice(i, 0, n)
    },
    appendChild(n: any) {
      this.insertChild(this.children.length, n)
    },
  })

  const pages = names.map(page)
  const current = pages[0]!
  let selections = 0

  const look = async <T>(v: T): Promise<T> => {
    await null
    seen.push(current.children.map((n) => n.name).join())
    return v
  }
  ;(globalThis as any).figma = {
    root: { children: pages },
    get currentPage() {
      return Object.create(current, {
        selection: {
          get: () => [],
          set: () => {
            selections++
          },
        },
      })
    },
    loadFontAsync: () => look(undefined),
    createText() {
      const t: any = {
        name: 'temporary',
        characters: '',
        width: 40,
        height: 20,
        absoluteBoundingBox: { x: 0, y: 0 },
        absoluteRenderBounds: { x: 0, y: 0, width: 40, height: 20 },
        resize() {},
        remove() {
          if (this.parent) this.parent.children = this.parent.children.filter((n: any) => n !== this)
          this.parent = null
        },
        exportAsync: ({ format }: any) => look(format === 'PNG' ? new Uint8Array(1) : '<svg/>'),
      }
      current.children.push(t)
      t.parent = current
      return t
    },
  }
  Object.defineProperty((globalThis as any).figma, 'currentPage', { value: current })
  return { pages, seen, moved: () => selections }
}

const ask = { id: 'a', text: '90 px', family: 'Lora', fontStyle: 'Regular', size: 16 }

test('drawing font names and preview texts never shows in the layers panel', async () => {
  const f = file(['Page 1', 'Other', brand.outputPageName])
  assert.equal((await offstage())!.name, brand.outputPageName)
  assert.deepEqual(
    (await drawFontNames(['Lora', 'Abel'], () => ['Regular'])).map((q) => q.svg),
    ['<svg/>', '<svg/>'],
  )
  assert.ok(await drawWord(ask, { r: 0, g: 0, b: 0, a: 1 }, (await offstage())!, 2, new Set()))
  assert.ok(f.seen.length > 4 && f.seen.every((l) => l === 'Design'), f.seen.join(' | '))
  assert.ok(
    f.pages.every((p) => p.children.length === 1),
    'nothing stays behind',
  )
})
test('a file with one page keeps plain font names instead of adding layers', async () => {
  const f = file(['Page 1'])
  assert.deepEqual(await drawFontNames(['Lora'], () => ['Regular']), [{ name: 'Lora', svg: null }])
  assert.equal(f.seen.length, 0)
  // A preview text has no other place. It goes below everything, so the layers above it stay where they are.
  await drawWord(ask, { r: 0, g: 0, b: 0, a: 1 }, f.pages[0] as any, 2, new Set())
  assert.ok(f.seen.every((l) => l.endsWith('Design')))
  assert.equal(f.pages[0]!.children.length, 1)
})
test('asks Figma for every text once, and again when its look changes', () => {
  const cmp = compare(checkout(1), checkout(2))
  const steps = detectedSteps(cmp)

  const asks = (family: string) =>
    asksOf(
      plan(
        cmp,
        steps.map((s) => ({ ...s, comments: true, comment: 'Hi', style: { ...s.style, family } })),
        { background: defaultBackground(), speed: 1, size: 'auto', zoom: true },
      ),
    ).map((a) => a.id)

  const a = asks('Lora')
  assert.equal(new Set(a).size, a.length)
  assert.ok(a.some((id) => id.includes('90 px')) && !a.some((id) => asks('Pacifico').includes(id)))
})
test('weights are listed from thin to heavy, italics after their upright', () => {
  assert.deepEqual(
    ['Bold', 'Italic', 'Regular', 'SemiBold', 'Bold Italic', 'Extra Light', 'Condensed Bold', 'Medium'].sort(
      byWeight,
    ),
    ['Extra Light', 'Regular', 'Italic', 'Medium', 'SemiBold', 'Bold', 'Bold Italic', 'Condensed Bold'],
  )
})

test('the page for animations is found with and without its emoji', () => {
  const words = brand.outputPageName.replace(/^\S+ /, '')
  assert.notEqual(words, brand.outputPageName)
  assert.ok(isOutputPage({ name: brand.outputPageName }) && isOutputPage({ name: words }))
  assert.ok(!isOutputPage({ name: `${words} 2` }) && !isOutputPage({ name: 'Page 1' }))
})
