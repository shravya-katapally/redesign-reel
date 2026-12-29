/** Confetti on the canvas, once, when an animation is ready (rule 34a). */
import { burst, CONFETTI_RGB } from '../shared/confetti.ts'

/** The layer's name. It is also how pieces that a crash left behind are found. */
const NAME = 'Confetti (removes itself)'

/** How long it plays, in milliseconds. */
const LIFE = 3000

/** Time between two movements, in milliseconds. About 30 per second. */
const PAUSE = 33

/** The frame with all pieces in it, while the confetti plays. */
let layer: FrameNode | null = null

/** Moves the pieces. Null when nothing plays. */
let timer: number | null = null

/** The page it plays on. */
let home = ''

/** Removes every piece at once. Safe to call at any time, also while the plugin is closing. */
export function clearConfetti() {
  if (timer !== null) clearInterval(timer)
  timer = null
  if (layer && !layer.removed) layer.remove()
  layer = null
}

/** Opening the output page also counts as a page change, and Figma reports it late, after the confetti started. */
export function confettiPageChanged() {
  if (figma.currentPage.id !== home) clearConfetti()
}

/** Removes pieces that a crash may have left behind. */
export function sweepConfetti(page: PageNode) {
  for (const n of [...page.children]) if (n.type === 'FRAME' && n.locked && n.name === NAME) n.remove()
}

/**
 * Two bursts from the lower corners of what the user sees, then a slow fall.
 * The pieces are temporary locked layers next to the output, never inside it.
 */
export function popConfetti(count = 80) {
  clearConfetti()
  home = figma.currentPage.id
  const { bounds: view, zoom } = figma.viewport
  /** One screen pixel, however far the user has zoomed. */
  const px = 1 / zoom
  const box = (layer = figma.createFrame())
  box.name = NAME
  box.fills = []
  box.clipsContent = false
  box.locked = true
  box.x = view.x
  box.y = view.y
  box.resize(Math.max(1, view.width), Math.max(1, view.height))
  figma.currentPage.appendChild(box)

  const pieces = Array.from({ length: count }, (_, i) => {
    const left = i % 2 === 0
    const round = i % 5 === 0
    const node = round ? figma.createEllipse() : figma.createRectangle()
    node.resize((round ? 8 : 6) * px, (round ? 8 : 13) * px)
    node.fills = [{ type: 'SOLID', color: CONFETTI_RGB[i % CONFETTI_RGB.length]! }]
    box.appendChild(node)
    const from = left ? -0.02 * view.width : 1.02 * view.width
    node.x = from
    node.y = view.height
    return {
      node,
      from,
      up: (0.85 + Math.random() * 0.75) * view.height,
      across: (0.1 + Math.random() * 0.95) * view.width * (left ? 1 : -1),
      spin: (Math.random() - 0.5) * 900,
      turn: Math.random() * 360,
      sway: Math.random() * 6,
    }
  })

  const start = Date.now()
  timer = setInterval(() => {
    const t = (Date.now() - start) / LIFE
    if (t >= 1 || box.removed || figma.currentPage.id !== home) return clearConfetti()
    const { rise, fall, opacity } = burst(t)
    for (const { node, from, up, across, spin, turn, sway } of pieces) {
      if (node.removed) continue
      node.x = from + across * (rise * 0.85 + t * 0.15) + Math.sin(t * 9 + sway) * 8 * px
      node.y = view.height - up * rise + fall * fall * view.height * 1.9
      // Figma takes angles from -180 to 180.
      node.rotation = ((((turn + spin * t) % 360) + 540) % 360) - 180
      if (opacity < 1) node.opacity = opacity
    }
  }, PAUSE) as unknown as number
}
