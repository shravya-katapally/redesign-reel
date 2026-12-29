/** Just enough of Figma to press the plugin's own buttons. One per test file, because the plugin starts once. */
export async function start() {
  let clock = 0
  const byId = new Map<string, any>()
  const sent: any[] = []
  const notes: any[] = []

  const node = (type: string, more: any = {}): any => {
    const n: any = {
      id: `n${byId.size}`,
      type,
      name: type,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      visible: true,
      opacity: 1,
      fills: [],
      strokes: [],
      children: [],
      removed: false,
      timelines: [{ id: 't', duration: 1 }],
      relativeTransform: [
        [1, 0, 0],
        [0, 1, 0],
      ],
      constraints: { horizontal: 'MIN', vertical: 'MIN' },
      layoutMode: 'NONE',
      resize(w: number, h: number) {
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
        byId.delete(this.id)
        this.parent.children = this.parent.children.filter((q: any) => q !== this)
      },
      clone() {
        const { id, parent, children, ...rest } = this
        const c = node(type, { ...rest })
        for (const k of children) c.appendChild(k.clone())
        return c
      },
      exportAsync: async () => new Uint8Array(1),
      applyManualKeyframeTrack() {},
      setTimelineDuration() {},
      getSharedPluginData(ns: string, k: string) {
        return this.data[`${ns}/${k}`] ?? ''
      },
      setSharedPluginData(ns: string, k: string, v: string) {
        if (v.length > 100000) throw new Error('too large')
        this.data[`${ns}/${k}`] = v
      },
      loadAsync: async () => {},
      ...more,
    }
    n.children = []
    n.data = { ...more.data }
    byId.set(n.id, n)
    return n
  }

  const page = node('PAGE', { name: 'Work', selection: [] })
  const root = node('DOCUMENT')
  root.appendChild(page)

  const screen = (y: number) => {
    const f = node('FRAME', { name: 'Screen', width: 390, height: 800 })
    const r = node('RECTANGLE', { name: 'Card', y })
    f.appendChild(r)
    page.appendChild(f)
    return f
  }

  const one = screen(100)
  const two = screen(300)
  const figma: any = {
    root,
    currentPage: page,
    showUI() {},
    on(name: string, f: any) {
      if (name === 'selectionchange') figma.changed = f
      if (name === 'close') figma.closed = f
    },
    viewport: { bounds: { x: 0, y: 0, width: 1000, height: 1000 }, zoom: 1, scrollAndZoomIntoView() {} },
    ui: {
      postMessage: (m: any) => {
        sent.push(m)
        if (m.type === 'clock')
          setTimeout(() => figma.ui.onmessage({ type: 'clock', when: `Dec 27, 2026, 10:0${clock++} AM` }))
      },
      resize() {},
    },
    notify: (text: string, o: any) => {
      const note = { text, o, cancelled: false }
      notes.push(note)
      return {
        cancel() {
          note.cancelled = true
        },
      }
    },
    getNodeByIdAsync: async (id: string) => byId.get(id) ?? null,
    setCurrentPageAsync: async (p: any) => {
      figma.currentPage = p
    },
    createPage: () => {
      const p = node('PAGE', { selection: [] })
      root.appendChild(p)
      return p
    },
    createFrame: () => node('FRAME'),
    createRectangle: () => node('RECTANGLE'),
    createVector: () => node('VECTOR'),
    createText: () => node('TEXT'),
    loadFontAsync: async () => {},
  }
  Object.assign(globalThis, { figma, __html__: '' })
  await import('../src/plugin/main.ts')
  const { newDoc } = await import('../src/shared/store.ts')
  const { defaultBackground } = await import('../src/shared/steps.ts')
  const say = (m: any) => figma.ui.onmessage(m)

  const compare = async (b: any, a: any) => {
    figma.currentPage = page
    await say({ type: 'clear', slot: 'before' })
    await say({ type: 'clear', slot: 'after' })
    page.selection = [b]
    await say({ type: 'pick', slot: 'before' })
    page.selection = [a]
    await say({ type: 'pick', slot: 'after' })
    await say({ type: 'compare' })
    return newDoc(sent.filter((m) => m.type === 'compared').slice(-1)[0].cmp)
  }

  const last = (type: string) => sent.filter((m) => m.type === type).slice(-1)[0]

  const open = async (
    d: any,
    settings: any = { background: defaultBackground(), speed: 1, size: 'auto', zoom: true },
  ) => {
    await say({
      type: 'open-in-motion',
      calm: true,
      job: {
        steps: d.steps,
        own: d.own,
        settings,
        transitions: Object.fromEntries(d.cmp.changes.map((c: any) => [c.id, c.transition])),
      },
    })
    return sent.slice(-1)[0]
  }

  const made = () => root.children[1].children.length

  return {
    figma,
    root,
    page,
    one,
    two,
    node,
    sent,
    notes,
    say,
    compare,
    open,
    made,
    last,
    move: async (n: any[]) => {
      figma.currentPage.selection = n
      await figma.changed()
      await new Promise((r) => setTimeout(r, 5))
      return last('selection')
    },
  }
}
