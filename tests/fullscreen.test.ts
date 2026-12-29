import test from 'node:test'
import assert from 'node:assert/strict'

test('the window fills the canvas and goes back to its place on the screen, also after zooming', async () => {
  // A screen where canvas point 0,0 sits at `pan`, and the window has a place on that screen.
  const view = { zoom: 0.5, pan: { x: 0, y: 0 } }
  const win = { x: 900, y: 60, w: 0, h: 0 }
  const figma: any = {
    showUI(_: string, o: any) {
      win.w = o.width
      win.h = o.height
    },
    on() {},
    currentPage: { selection: [] },
    get viewport() {
      return {
        zoom: view.zoom,
        bounds: {
          x: -view.pan.x / view.zoom,
          y: -view.pan.y / view.zoom,
          width: 1400 / view.zoom,
          height: 900 / view.zoom,
        },
      }
    },
    ui: {
      postMessage() {},
      resize(w: number, h: number) {
        win.w = w
        win.h = h
      },
      getPosition: () => ({
        windowSpace: { x: win.x, y: win.y },
        canvasSpace: { x: (win.x - view.pan.x) / view.zoom, y: (win.y - view.pan.y) / view.zoom },
      }),
      reposition(x: number, y: number) {
        win.x = x * view.zoom + view.pan.x
        win.y = y * view.zoom + view.pan.y
      },
    },
  }
  Object.assign(globalThis, { figma, __html__: '' })
  await import('../src/plugin/main.ts')
  await figma.ui.onmessage({ type: 'resize', width: 320, height: 700 })
  const before = { ...win }
  await figma.ui.onmessage({ type: 'fullscreen', on: true })
  assert.deepEqual(win, { x: 12, y: 12, w: 1376, h: 836 })
  view.zoom = 1.25
  view.pan = { x: 300, y: -80 }
  await figma.ui.onmessage({ type: 'fullscreen', on: false })
  for (const k of ['x', 'y', 'w', 'h'] as const)
    assert.ok(Math.abs(win[k] - before[k]) < 0.01, `${k} ${win[k]} ${before[k]}`)
})
