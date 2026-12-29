/**
 * Everything drawn by hand on top of the design: marks, measuring lines, numbers and comments.
 * The preview (src/ui/draw-ink.ts) and the Motion output (src/plugin/motion-ink.ts) both draw from this file, so they match.
 */
import type { Rect } from './geometry.ts'
import type { Measured, Pair } from './measure.ts'
import type { MarkShape, Step } from './types.ts'

/** Sizes in preview pixels. Multiply them by `Ink.scale` to get frame pixels. */
export const INK = {
  /** Thickness of measuring lines and outlines. */
  line: 0.7,
  /** Thickness of the circle, box and arrow. */
  mark: 1.3,
  /** Length of the short line at each end of a measuring line. */
  cap: 5,
  /** Space between the frame, the measuring line and the number. */
  gap: 3.5,
  outlineDash: [2.2, 1.8],
  areaOpacity: 0.22,
  guide: { weight: 0.9, dash: [4, 2.6] },
  /** Distance between two measuring lines next to each other. */
  lane: 7,
  /** Compared to the text size. */
  lineHeight: 1.1,
} as const

/** The ink of one step, with its place and timing. */
export interface Ink {
  step: string
  label: string
  /** It appears at `in`, the change plays from `act0` to `act1`, and it is gone at `out`. */
  in: number
  act0: number
  act1: number
  out: number
  /** Frame pixels per preview pixel. Ink is sized for the 320 px preview, so it looks the same at any frame size and zoom. */
  scale: number
  comment: InkComment | null
  /** One size for the comment and the numbers. Smaller than asked only when they would run out of the picture. */
  size: number
  measures: Measure[]
  /** Columns of measuring lines. More than one when lines of a merged step would lie on top of each other. */
  lanes: number
  setup: Step
}

/** The comment, and the mark that belongs to it. */
interface InkComment {
  text: string
  shape: Step['mark']
  /** What the mark is drawn around, before and after. */
  target: Rect
  end: Rect
  note: Rect
  /** How far the text travels. Next to a measurement number it moves with the number, so they never meet. */
  drift: { x: number; y: number }
  /** Where the text must end when there is no room below the number. */
  over: number | null
  /** Its place was already worked out together with the numbers of a merged step. */
  placed: boolean
  /** The last line that still shows. */
  floor: number
  /** The mark, already drawn clear of the text. */
  path: string
}

/** A measurement, with the place of its line and its number. */
export interface Measure extends Measured {
  lane: number
  /** Upright lines: the middle of the number, before and after. Flat lines: how far the number is pushed down. */
  number: Pair<number>
  /** Another change in the same step already shows exactly this. */
  twin: boolean
}

/** The user's frame on the stage, as far as the ink needs it. */
export interface FrameSpan {
  x: number
  w: number
}

/** Where a measuring line lies: beside the frame for heights, below the space for widths. */
export function measureLineAt(m: Measure, ink: Ink, frame: FrameSpan): number {
  const k = ink.scale
  const right = ink.setup.style.side === 'right'
  const gap = INK.gap * k
  const cap = INK.cap * k
  if (m.axis === 'x') return Math.max(m.space[0].y + m.space[0].h, m.space[1].y + m.space[1].h) + gap
  return (right ? frame.x + frame.w + gap : frame.x - gap - cap) + (right ? 1 : -1) * m.lane * INK.lane * k
}

/** Numbers stand in one column, outside all measuring lines. */
export const numberShift = (m: Measure, ink: Ink): number =>
  (ink.setup.style.side === 'right' ? 1 : -1) * (ink.lanes - 1 - m.lane) * INK.lane * ink.scale

/** The top of the comment text, given how tall it turned out. Below the number, or above it near the bottom edge. */
export function noteTop(c: InkComment, height: number): number {
  if (c.placed) return c.note.y
  const lowest = c.floor - height - Math.max(0, c.drift.y)
  if (c.note.y <= lowest) return c.note.y
  return c.over !== null ? Math.max(0, c.over - height) : lowest
}

/** Guides mark where a space starts and ends. They reach past the frame, up to the measuring line on the other side. */
export function guideLines(m: Measure, ink: Ink, frame: FrameSpan): Pair<Rect>[] {
  const k = ink.scale
  const upright = m.axis === 'y'
  const right = ink.setup.style.side === 'right'
  const [a, b] = m.space
  const near = (INK.gap + INK.cap + m.lane * INK.lane) * k
  const far = 14 * k
  const bottom = Math.max(a.y + a.h, b.y + b.h) + (INK.gap + INK.cap) * k
  const top = Math.min(a.y, b.y) - far

  const line = (v: number): Rect =>
    upright
      ? { x: frame.x - (right ? far : near), y: v, w: frame.w + near + far, h: 0.01 }
      : { x: v, y: top, w: 0.01, h: bottom - top }

  return upright
    ? [
        [line(a.y), line(b.y)],
        [line(a.y + a.h), line(b.y + b.h)],
      ]
    : [
        [line(a.x), line(b.x)],
        [line(a.x + a.w), line(b.x + b.w)],
      ]
}

// --- Hand-drawn marks ------------------------------------------------------------------------------

const round = (v: number) => Math.round(v * 100) / 100

/** One point of an SVG path. */
const at = (x: number, y: number) => `${round(x)} ${round(y)}`

/**
 * Hand-drawn marks as SVG paths with absolute M, L and C commands, which Figma and the browser both read.
 * `reach` is how far the mark may go to the left and right. Beyond it are the measuring lines, the numbers and the comment.
 */
export function markPath(
  shape: MarkShape,
  target: Rect,
  fromRight: boolean,
  reach: Pair<number>,
  scale: number,
): string {
  if (shape === 'none') return ''
  if (shape === 'arrow') return arrowPath(target, fromRight, reach, scale)
  const pad = 10
  // The circle is drawn a little wider than its box, so it gets a little more room.
  const spill = shape === 'circle' ? (target.w + pad * 2) * 0.045 : 3
  const x = Math.max(target.x - pad, Math.min(target.x + target.w / 2, reach[0] + spill))
  const y = target.y - pad * 0.8
  const w = Math.max(8, Math.min(target.x + target.w + pad, reach[1] - spill) - x)
  const h = target.h + pad * 1.6
  return shape === 'box' ? boxPath(x, y, w, h) : circlePath(x, y, w, h)
}

/** Four strokes that do not quite meet, like a quick box by hand. */
const boxPath = (x: number, y: number, w: number, h: number) =>
  [
    `M ${at(x + 3, y - 2)}`,
    `C ${at(x + w * 0.3, y - 4)} ${at(x + w * 0.7, y + 1)} ${at(x + w + 1, y)}`,
    `C ${at(x + w - 1, y + h * 0.4)} ${at(x + w + 2, y + h * 0.7)} ${at(x + w, y + h)}`,
    `C ${at(x + w * 0.6, y + h + 3)} ${at(x + w * 0.3, y + h - 1)} ${at(x, y + h + 1)}`,
    `C ${at(x + 2, y + h * 0.6)} ${at(x - 2, y + h * 0.3)} ${at(x + 1, y - 5)}`,
  ].join(' ')

/** One turn and a bit, a little uneven, starting at the top left like a pen would. */
function circlePath(x: number, y: number, w: number, h: number): string {
  const cx = x + w / 2
  const cy = y + h / 2
  const parts = 14
  const turn = Math.PI * 2 * 1.13
  const start = -2.2

  const point = (i: number) => {
    const angle = start + (turn * i) / parts
    const wobble = 1 + 0.035 * Math.sin(angle * 2 + 0.6) + 0.07 * (i / parts - 0.5)
    return [cx + (w / 2) * wobble * Math.cos(angle), cy + (h / 2) * wobble * Math.sin(angle)] as const
  }

  let path = `M ${at(...point(0))}`
  for (let i = 0; i < parts; i++) {
    // A smooth curve through all points (Catmull-Rom, written as Bezier curves).
    const [p0, p1, p2, p3] = [point(i - 1), point(i), point(i + 1), point(i + 2)]
    path += ` C ${at(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${at(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${at(...p2)}`
  }
  return path
}

/** Two lines, the shaft and the head, because Motion cannot draw in a line that passes through one point twice. */
function arrowPath(target: Rect, fromRight: boolean, reach: Pair<number>, scale: number): string {
  const dir = fromRight ? 1 : -1
  const unit = scale * 0.42
  // The tail stops before the text. Without enough room next to the layer, the tip points into it.
  const tail = fromRight ? reach[1] : reach[0]
  const side = (fromRight ? target.x + target.w : target.x) + 6 * dir
  const room = (tail - side) * dir
  const long = Math.max(20 * scale, Math.min(54 * unit, room))
  const tipX = room >= 20 * scale ? side : tail - long * dir
  const tipY = target.y + target.h / 2
  const endX = tipX + long * dir
  const endY = tipY + 14 * unit
  const head = (dx: number, dy: number) => at(tipX + dx * unit * dir, tipY + dy * unit)
  return [
    `M ${at(endX, endY)}`,
    `C ${at(endX - long * 0.26 * dir, endY + 6 * unit)} ${at(tipX + long * 0.41 * dir, tipY + 8 * unit)} ${at(tipX, tipY)}`,
    `M ${head(11, -10)}`,
    `C ${head(7, -6)} ${head(3, -3)} ${head(0, 0)}`,
    `C ${head(5, 3)} ${head(8, 8)} ${head(10, 12)}`,
  ].join(' ')
}

/** The lines of a mark, and which part of the drawing time each one gets. */
export function markLines(path: string): { d: string; from: number; to: number }[] {
  const lines = path
    .split(/(?=M)/)
    .map((d) => d.trim())
    .filter(Boolean)
  if (lines.length < 2) return lines.map((d) => ({ d, from: 0, to: 1 }))
  return lines.map((d, i) => (i ? { d, from: 0.65, to: 1 } : { d, from: 0, to: 0.65 }))
}
