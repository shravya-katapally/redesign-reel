/**
 * Figma's eyedropper, rebuilt (rule 18d). Figma does not let plugins use its own tool or change the cursor outside
 * their window. So the window grows over the whole canvas and shows an exact picture of it, with the plugin still
 * in its place. Every pixel of the canvas and of the previews can be picked. See also src/plugin/eyedropper.ts.
 */
import { cssSolid } from '../shared/color.ts'
import { clamp, type Rect } from '../shared/geometry.ts'
import type { LibraryColor, Place, Scene } from '../shared/messages.ts'
import type { RGB } from '../shared/types.ts'
import { toBitmap } from './album.ts'
import { h, icon } from './dom.ts'
import { icons } from './icons.ts'

/** What the color picker gives to this tool, and what it wants to hear back. */
interface DropperSetup {
  /** The previews in the window. Their pixels can be picked too. */
  previews: HTMLCanvasElement[]
  /** The color as text, in the format the picker uses. */
  text: (c: RGB) => string
  /** Tab goes to the next format, as in Figma. */
  nextFormat: () => void
  /** The style or variable of this file that has exactly this color. */
  named: (c: RGB) => LibraryColor | undefined
  /** `link` when Shift was held on a style or variable. `create` for Shift and Command (Control on Windows). */
  pick: (c: RGB, how: { link?: LibraryColor; create?: boolean }) => void
  ended: () => void
  /** The window has its own size again. */
  closed: () => void
}

/** The magnifier shows this many pixels in a row. */
const CELLS = 7

/** The width of the magnifier on the screen. */
const LENS = 56

/** Between the cursor and the magnifier. */
const DISTANCE = 16

/** The key that creates a variable, as the user's keyboard shows it. */
const COMMAND = /mac/i.test(navigator.platform) ? '\u2318' : 'ctrl'

/** The tool, while it is on. */
let open: { stop: () => void; prepare: (s: Scene) => Promise<boolean>; place: (p: Place) => void } | null =
  null

/** The window is as large as the canvas now. */
let overCanvas = false

/** Whether the tool is on. */
export const isDropping = () => !!open

/** The canvas is shown behind the plugin, so the window must not change its size now. */
export const isOverCanvas = () => overCanvas

/** Turns the tool off. Safe to call when it is not on. */
export const stopDropper = () => open?.stop()

/** Takes the picture of the canvas. True when it is ready to be shown. */
export const prepareScene = async (s: Scene) => (await open?.prepare(s)) ?? false

/** Puts the picture and the plugin in their places in the large window. */
export const placeScene = (p: Place) => open?.place(p)

/** Figma's cursor for this tool: the icon in black, with a white edge. The tip is the point that picks. */
function setCursor() {
  const shape = icons.dropper.match(/<path.*?>/)![0]
  const svg = icons.dropper.slice(0, icons.dropper.indexOf('<path')).replace('currentColor', '#000')
  const edge = icons.dropper
    .slice(icons.dropper.indexOf('<path'))
    .replace('<path', '<path stroke="#fff" stroke-width="3.5" fill="#fff"')
    .replace('</svg>', '')
  const image = `${svg}${edge}${shape.replace('<path', '<path fill="#fff" stroke="#000"')}</svg>`.replace(
    '<svg',
    '<svg xmlns="http://www.w3.org/2000/svg"',
  )
  document.documentElement.style.setProperty(
    '--dropper',
    `url("data:image/svg+xml,${encodeURIComponent(image)}")`,
  )
}

setCursor()

/** Turns the tool on. The magnifier follows the cursor until a color is picked, or until Esc. */
export function startDropper(o: DropperSetup) {
  stopDropper()
  const app = document.getElementById('app')!
  const canvas = h('canvas', { class: 'scene' })
  const loupe = createLoupe()
  let last: PointerEvent | null = null

  /** Shows the pixel under the cursor. */
  const look = (e: PointerEvent) => {
    last = e
    const spot = pixelAt(e, [canvas, ...o.previews])
    if (spot) loupe.show(e, spot, o.text(spot.color), o.named(spot.color))
    else loupe.hide()
  }

  /** Picks the pixel. Shift takes its style or variable, Shift and Command make a new variable. */
  const take = (at: PointerEvent, keys: MouseEvent | KeyboardEvent) => {
    const spot = pixelAt(at, [canvas, ...o.previews])
    if (!spot) return
    keys.preventDefault()
    keys.stopPropagation()
    const create = keys.shiftKey && (keys.metaKey || keys.ctrlKey)
    const link = keys.shiftKey && !create ? o.named(spot.color) : undefined
    stopDropper()
    o.pick(spot.color, { link, create })
  }

  const onDown = (e: PointerEvent) => {
    if (!e.button) take(e, e)
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && last) return take(last, e)
    if (e.key !== 'Escape' && e.key !== 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    if (e.key === 'Escape') return stopDropper()
    o.nextFormat()
    if (last) look(last)
  }

  /** The window has grown over the canvas. */
  let placed = false

  /** Turns the tool off, and gives the window its own size back. */
  const stop = () => {
    open = null
    removeEventListener('pointermove', look)
    removeEventListener('pointerdown', onDown, true)
    removeEventListener('keydown', onKey, true)
    document.removeEventListener('pointerleave', loupe.hide)
    loupe.element.remove()
    document.body.classList.remove('dropping')
    o.ended()
    if (!placed) return

    // The picture stays until the window is small again, so nothing jumps.
    const clear = () => {
      removeEventListener('resize', clear)
      clearTimeout(timer)
      canvas.remove()
      document.body.classList.remove('oncanvas')
      app.removeAttribute('style')
      overCanvas = false
      o.closed()
    }

    const timer = setTimeout(clear, 400)
    addEventListener('resize', clear)
  }

  open = {
    stop,
    /** The picture is ready before the window grows. False when the tool was closed in the meantime. */
    async prepare({ png, back }) {
      const image = await toBitmap(png).catch(() => null)
      if (!image || open?.stop !== stop) return false
      canvas.width = image.width
      canvas.height = image.height
      const g = canvas.getContext('2d', { willReadFrequently: true })!
      g.fillStyle = cssSolid(back)
      g.fillRect(0, 0, canvas.width, canvas.height)
      g.drawImage(image, 0, 0)
      return true
    },
    /** The window has grown, so the picture and the plugin get their places. */
    place(p) {
      placed = overCanvas = true
      const at = (r: Rect) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`
      canvas.style.cssText = at(p.canvas)
      app.style.cssText = at(p.app)
      document.body.prepend(canvas)
      document.body.classList.add('oncanvas')
    },
  }
  addEventListener('pointermove', look)
  addEventListener('pointerdown', onDown, true)
  addEventListener('keydown', onKey, true)
  document.addEventListener('pointerleave', loupe.hide)
  document.body.classList.add('dropping')
  document.body.append(loupe.element)
}

/** One pixel of a picture, and its color. */
interface Pixel {
  canvas: HTMLCanvasElement
  x: number
  y: number
  color: RGB
  /** Canvas pixels per screen pixel. */
  density: number
}

/** The pixel under the cursor, or null when it is not on one of the pictures. */
function pixelAt(e: PointerEvent, canvases: HTMLCanvasElement[]): Pixel | null {
  const canvas = canvases.find((c) => c === e.target)
  if (!canvas?.width) return null
  const box = canvas.getBoundingClientRect()
  const x = clamp(Math.floor(((e.clientX - box.left) / box.width) * canvas.width), 0, canvas.width - 1)
  const y = clamp(Math.floor(((e.clientY - box.top) / box.height) * canvas.height), 0, canvas.height - 1)
  const [r, g, b] = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, 1, 1).data
  return {
    canvas,
    x,
    y,
    color: { r: r! / 255, g: g! / 255, b: b! / 255 },
    density: Math.max(1, Math.round(canvas.width / box.width)),
  }
}

/** The magnifier next to the cursor, with the color as text and what the keys do. */
function createLoupe() {
  const lens = h('canvas', { width: LENS * 2, height: LENS * 2 })
  const g = lens.getContext('2d')!
  const chip = h('i', { class: 'swatch' })
  const code = h('span')
  const key = (name: string) => h('kbd', {}, name)
  const use = h('div', { class: 'loupeline' })
  const make = h(
    'div',
    { class: 'loupeline' },
    icon(icons.plus),
    h('span', { class: 'grow' }, 'Create variable'),
    key('shift'),
    key(COMMAND),
  )
  const element = h(
    'div',
    { class: 'loupe', 'aria-hidden': 'true' },
    lens,
    h('div', { class: 'grow' }, h('div', { class: 'loupeline muted' }, chip, code), use, make),
  )
  element.hidden = true

  const drawLens = ({ canvas, x, y, density }: Pixel) => {
    const size = lens.width
    const half = (CELLS - 1) / 2
    const cell = size / CELLS
    g.imageSmoothingEnabled = false
    g.clearRect(0, 0, size, size)
    g.drawImage(
      canvas,
      x - half * density,
      y - half * density,
      CELLS * density,
      CELLS * density,
      0,
      0,
      size,
      size,
    )
    g.lineWidth = 1
    g.strokeStyle = 'rgba(128,128,128,.35)'
    for (let i = 1; i < CELLS; i++) {
      g.beginPath()
      g.moveTo(i * cell, 0)
      g.lineTo(i * cell, size)
      g.moveTo(0, i * cell)
      g.lineTo(size, i * cell)
      g.stroke()
    }

    // The pixel in the middle is the one that gets picked.
    const frame = (out: number, width: number, color: string) => {
      g.lineWidth = width
      g.strokeStyle = color
      g.beginPath()
      g.roundRect(half * cell - out, half * cell - out, cell + out * 2, cell + out * 2, 3)
      g.stroke()
    }

    frame(3, 5, '#fff')
    frame(0, 2.5, '#000')
  }

  /** Below and right of the cursor, or on the other side near the edge of the window. */
  const beside = (cursor: number, size: number, room: number) =>
    cursor + DISTANCE + size > room - 4 ? Math.max(4, cursor - DISTANCE - size) : cursor + DISTANCE

  return {
    element,
    hide: () => {
      element.hidden = true
    },
    show(e: PointerEvent, spot: Pixel, text: string, named: LibraryColor | undefined) {
      element.hidden = false
      drawLens(spot)
      chip.style.setProperty('--c', cssSolid(spot.color))
      code.textContent = text
      use.hidden = !named
      if (named)
        use.replaceChildren(
          icon(named.kind === 'variable' ? icons.variable : icons.style),
          h('span', { class: 'grow cut' }, named.name),
          key('shift'),
        )
      element.style.left = `${beside(e.clientX, element.offsetWidth, innerWidth)}px`
      element.style.top = `${beside(e.clientY, element.offsetHeight, innerHeight)}px`
    },
  }
}
