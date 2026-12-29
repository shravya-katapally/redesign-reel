import test from 'node:test'
import assert from 'node:assert/strict'
import { compare } from '../src/shared/compare.ts'
import { edit, merge, newDoc, setTransition } from '../src/shared/store.ts'
import { defaultBackground } from '../src/shared/steps.ts'
import { plan } from '../src/shared/timeline.ts'
import { buildOutput } from '../src/plugin/output.ts'
import type { Snap } from '../src/shared/types.ts'
import { checkout } from './helpers.ts'

/** A stand-in for Figma's layers that refuses what Figma refuses: bad sizes, and keyframes out of order or not finite. */
function fakeFigma() {
  const byId = new Map<string, any>()
  let tracks = 0
  let refused = 0

  const node = (type: string, s: Partial<Snap> & { kids?: any[] } = {}): any => {
    const n: any = {
      id: s.id ?? `n${byId.size}`,
      type,
      name: s.name ?? type,
      x: s.x ?? 0,
      y: s.y ?? 0,
      width: s.w ?? 100,
      height: s.h ?? 100,
      opacity: 1,
      fills: [],
      strokes: [],
      constraints: {},
      removed: false,
      children: s.kids ?? [],
      layoutMode: s.layout ? s.layout.mode : 'NONE',
      timelines: [{ id: 't', duration: 2 }],
      resize(w: number, h: number) {
        assert.ok(w >= 0.01 && h >= 0.01 && isFinite(w + h), `${this.name} ${w}x${h}`)
        this.width = w
        this.height = h
      },
      appendChild(c: any) {
        this.insertChild(this.children.length, c)
      },
      insertChild(i: number, c: any) {
        if (c.parent) c.parent.children = c.parent.children.filter((q: any) => q !== c)
        c.parent = this
        this.children.splice(i, 0, c)
      },
      remove() {
        this.removed = true
        if (this.parent) this.parent.children = this.parent.children.filter((q: any) => q !== this)
      },
      clone() {
        const copy = (q: any): any => {
          const c = node(q.type, { ...q, id: undefined, w: q.width, h: q.height, kids: q.children.map(copy) })
          c.layoutMode = q.layoutMode
          c.children.forEach((k: any) => (k.parent = c))
          return c
        }

        return copy(this)
      },
      setTimelineDuration(_: string, d: number) {
        this.duration = d
      },
      applyManualKeyframeTrack(f: any, t: any) {
        if (f.name === 'PATH_TRIM_END')
          for (const { data } of this.vectorPaths) {
            const n = data.match(/-?[\d.]+/g)
            const ends = [`${n[0]} ${n[1]}`]
            for (let i = 6; i + 1 < n.length; i += 6) ends.push(`${n[i]} ${n[i + 1]}`)
            if (new Set(ends).size < ends.length || data.lastIndexOf('M') > 0) {
              refused++
              throw new Error('Path trim animations are not supported on complex vector networks')
            }
          }
        tracks++
        let last = -1
        for (const k of t.keyframes) {
          assert.ok(k.timelinePosition > last, `${this.name} ${f.name} keys out of order`)
          last = k.timelinePosition
          const v = k.value.value
          assert.ok(typeof v !== 'number' || isFinite(v), `${this.name} ${f.name}`)
        }
      },
    }
    n.children.forEach((c: any) => (c.parent = n))
    byId.set(n.id, n)
    return n
  }
  ;(globalThis as any).figma = {
    createFrame: () => node('FRAME'),
    createText: () => node('TEXT'),
    createVector: () => node('VECTOR'),
    createRectangle: () => node('RECTANGLE'),
    loadFontAsync: async (f: any) => {
      if (f.family === 'Missing') throw new Error()
    },
    getNodeByIdAsync: async (id: string) => byId.get(id) ?? null,
    variables: {
      getVariableByIdAsync: async () => ({ id: 'v' }),
      setBoundVariableForPaint: (p: any) => ({ ...p, bound: true }),
    },
  }
  const real = (s: Snap): any => node(s.type, { ...s, kids: s.children.map(real) })
  return { real, page: node('PAGE'), tracks: () => tracks, refused: () => refused }
}

const run = async (change: (d: ReturnType<typeof newDoc>) => ReturnType<typeof newDoc>, back = false) => {
  const [b, a] = back ? [checkout(2), checkout(1)] : [checkout(1), checkout(2)]
  const f = fakeFigma()
  const before = f.real(b)
  const after = f.real(a)
  const d = change(newDoc(compare(b, a)))
  const out = await buildOutput(
    d.cmp,
    plan(d.cmp, d.steps, { background: defaultBackground(), speed: 1.5, size: '1:1', zoom: true }),
    { before, after },
    f.page,
  )
  return { out, f, before }
}

test('builds the whole animation without touching the chosen frames', async () => {
  const { out, f, before } = await run((d) => d)
  assert.equal(f.page.children.length, 1)
  assert.equal((out.frame as any).children[0].children.length, 6)
  assert.ok(f.tracks() > 40)
  assert.equal(before.children.find((c: any) => c.name === 'Items').layoutMode, 'VERTICAL')
})
test('builds with merged steps, Fade, every mark, a linked color and a missing font', async () => {
  for (const back of [false, true])
    for (const mark of ['circle', 'box', 'arrow'] as const) {
      const { out, f } = await run((d) => {
        d = d.steps.reduce(
          (q, s) =>
            edit(setTransition(q, s, 'fade'), s.id, {
              comments: true,
              measurements: true,
              mark,
              measure: { distance: true, outline: true, area: true, guide: true },
              style: {
                ...s.style,
                side: 'left',
                family: 'Missing',
                link: { kind: 'variable', id: 'v', name: 'Red' },
              },
            }),
          d,
        )
        return merge(d, [d.steps[1]!.id, d.steps[3]!.id])
      }, back)
      assert.deepEqual(out.missingFonts, ['Missing'])
      assert.equal(f.refused(), 0)
    }
})

test('Show measurement numbers only removes the numbers', async () => {
  const names = async (numbers: boolean) => {
    const { out } = await run((d) => d.steps.reduce((q, s) => edit(q, s.id, { numbers }), d))
    const all: string[] = []

    const walk = (n: any) => {
      all.push(n.name)
      n.children.forEach(walk)
    }

    walk(out.frame)
    return all
  }

  const on = await names(true)
  const off = await names(false)
  assert.ok(on.some((n) => n.startsWith('Number')))
  assert.deepEqual(
    off,
    on.filter((n) => !n.startsWith('Number')),
  )
})

test('the background is white, any color, or nothing', async () => {
  const d = newDoc(compare(checkout(1), checkout(2)))

  const make = async (background: any) => {
    const f = fakeFigma()
    const p = plan(d.cmp, d.steps, { background: defaultBackground(), speed: 1, size: 'auto', zoom: true })
    return (
      await buildOutput(
        d.cmp,
        p,
        { before: f.real(checkout(1)), after: f.real(checkout(2)) },
        f.page,
        background,
      )
    ).frame.fills as any
  }

  assert.deepEqual(await make(undefined), [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 }, opacity: 1 }])
  assert.deepEqual(await make({ color: { r: 1, g: 0, b: 0, a: 0.5 }, transparent: false }), [
    { type: 'SOLID', color: { r: 1, g: 0, b: 0 }, opacity: 0.5 },
  ])
  assert.deepEqual(await make({ color: { r: 1, g: 0, b: 0, a: 1 }, transparent: true }), [])
})

test('None leaves the comment without a mark, and the measurements without lines', async () => {
  const { out } = await run((d) =>
    d.steps.reduce(
      (q, s) =>
        edit(q, s.id, {
          comments: true,
          measurements: true,
          mark: 'none',
          measure: { distance: false, outline: false, area: false, guide: false },
        }),
      d,
    ),
  )
  const all: string[] = []

  const walk = (n: any) => {
    all.push(n.name)
    n.children.forEach(walk)
  }

  walk(out.frame)
  assert.ok(all.includes('Comment') && all.some((n) => n.startsWith('Number')))
  for (const n of ['Mark', 'Area', 'Outline', 'Guide', 'Distance']) assert.ok(!all.includes(n), n)
})
