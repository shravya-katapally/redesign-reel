/** Draws the ink of one step on the preview: measuring lines, numbers, the mark and the comment. */
import { css } from '../shared/color.ts'
import type { Rect } from '../shared/geometry.ts'
import {
  guideLines,
  INK,
  markLines,
  measureLineAt,
  noteTop,
  numberShift,
  type FrameSpan,
  type Ink,
  type Measure,
} from '../shared/ink.ts'
import { sample } from '../shared/keyframes.ts'
import { askComment, askNumber } from '../shared/letters.ts'
import type { Pair } from '../shared/measure.ts'
import type { InkStyle } from '../shared/types.ts'
import { tint, type WordPicture } from './album.ts'
import type { Letters } from './player.ts'

/** What the ink is drawn on, and pictures of handwriting to use instead of the window's own fonts. */
interface Paper {
  g: CanvasRenderingContext2D
  pad: HTMLCanvasElement
  frame: FrameSpan
  words: Map<string, WordPicture> | null
  letters: Letters | null
}

/** How far this step is at one moment. */
interface Moment {
  /** The change itself, from 0 to 1. */
  part: number
  /** 1 until the change is done, then it fades out. */
  staying: number
  /** Since the ink started to appear, compared to the time until the change starts. */
  drawn: number
  t: number
}

/** Everything of one step, at one moment. */
export function drawInk(paper: Paper, ink: Ink, t: number) {
  const { g } = paper
  const { in: start, act0, act1, out } = ink
  const lead = act0 - start
  const part = sample(
    [
      { t: act0, v: 0, ease: 'move' },
      { t: act1, v: 1, ease: 'move' },
    ],
    t,
    0,
  )
  const now: Moment = {
    t,
    part,
    staying: t > act1 ? 1 - (t - act1) / Math.max(0.01, out - act1) : 1,
    drawn: (t - start) / lead,
  }
  g.save()
  g.fillStyle = g.strokeStyle = css(ink.setup.style.color)
  for (const m of ink.measures) drawMeasure(paper, ink, m, now)
  if (ink.comment) drawComment(paper, ink, now)
  g.restore()
}

/** The rectangle halfway between before and after. */
const between = ([a, b]: Pair<Rect>, part: number): Rect => ({
  x: a.x + (b.x - a.x) * part,
  y: a.y + (b.y - a.y) * part,
  w: a.w + (b.w - a.w) * part,
  h: a.h + (b.h - a.h) * part,
})

/** Straight lines, each from one point to another. */
function line(g: CanvasRenderingContext2D, ...points: [number, number, number, number][]) {
  g.beginPath()
  for (const [x0, y0, x1, y1] of points) {
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
  }
  g.stroke()
}

/** Everything that shows one measurement: the area, the outline, the guides, the line and the number. */
function drawMeasure({ g, frame, ...paper }: Paper, ink: Ink, m: Measure, now: Moment) {
  const { measure, style, numbers } = ink.setup
  const k = ink.scale
  const upright = m.axis === 'y'
  const r = between(m.space, now.part)
  const target = between(m.target, now.part)
  const alpha = Math.min(1, now.drawn / 0.4) * now.staying
  if (measure.area) {
    g.globalAlpha = alpha * INK.areaOpacity
    g.fillRect(r.x, r.y, r.w, r.h)
  }
  g.globalAlpha = alpha
  g.lineWidth = INK.line * k
  g.setLineDash(INK.outlineDash.map((d) => d * k))
  if (measure.outline) g.strokeRect(target.x, target.y, target.w, target.h)
  if (measure.guide) {
    g.lineWidth = INK.guide.weight * k
    g.setLineDash(INK.guide.dash.map((d) => d * k))
    for (const guide of guideLines(m, ink, frame)) {
      const e = between(guide, now.part)
      line(g, [e.x, e.y, upright ? e.x + e.w : e.x, upright ? e.y : e.y + e.h])
    }
    g.lineWidth = INK.line * k
  }
  g.setLineDash([])

  // The measuring line, with a short line at both ends.
  const at = measureLineAt(m, ink, frame)
  const cap = INK.cap * k
  const middle = at + cap / 2
  const right = r.x + r.w
  const bottom = r.y + r.h
  if (measure.distance) {
    if (upright)
      line(g, [at, r.y, at + cap, r.y], [at, bottom, at + cap, bottom], [middle, r.y, middle, bottom])
    else line(g, [r.x, at, r.x, at + cap], [right, at, right, at + cap], [r.x, middle, right, middle])
  }
  if (!numbers || m.twin) return

  const gap = INK.gap * k
  const toRight = style.side === 'right'
  const value = m.value[now.part < 0.5 ? 0 : 1]
  const spot = upright
    ? {
        x: (toRight ? at + cap + gap : at - gap) + numberShift(m, ink),
        y: m.number[0] + (m.number[1] - m.number[0]) * now.part,
      }
    : { x: r.x + r.w / 2, y: at + cap + gap / 2 + m.number[0] }
  const picture = pictureOf(paper, `${ink.step}|${value}`, askNumber(ink, value).id)
  // Beside an upright line the number starts or ends at the spot, below a flat line it is centered.
  const besideLine = toRight ? 'left' : 'right'
  const align = upright ? besideLine : 'center'
  if (picture) {
    const { w, h } = picture.word
    const left = { left: spot.x, center: spot.x - w / 2, right: spot.x - w }[align]
    drawWord(g, paper.pad, picture, left, upright ? spot.y - h / 2 : spot.y, style)
    return
  }
  g.font = fontOf(style, ink.size)
  g.textBaseline = upright ? 'middle' : 'top'
  g.textAlign = align
  g.fillText(`${value} px`, spot.x, spot.y)
}

/** The mark and the words of one step. */
function drawComment({ g, ...paper }: Paper, ink: Ink, now: Moment) {
  const { target, end, note, path, text, drift } = ink.comment!
  const { style } = ink.setup
  // The mark is drawn like by hand, and moves with its layer.
  g.save()
  g.globalAlpha = now.staying
  g.translate(
    (end.x + end.w / 2 - target.x - target.w / 2) * now.part,
    (end.y + end.h / 2 - target.y - target.h / 2) * now.part,
  )
  g.lineWidth = INK.mark * ink.scale
  g.lineCap = g.lineJoin = 'round'
  const drawn = Math.min(1, now.drawn / 0.5)
  for (const { d, from, to } of markLines(path)) {
    const part = Math.min(1, (drawn - from) / (to - from))
    if (part <= 0.01) continue
    const long = lengthOf(d)
    g.setLineDash([long * part * part * (3 - 2 * part), long * 2])
    g.stroke(new Path2D(d))
  }
  g.restore()

  // The words fade in a moment later.
  const lead = ink.act0 - ink.in
  g.globalAlpha =
    Math.max(0, Math.min(1, (now.t - ink.in - 0.1) / Math.max(0.05, lead * 0.5 - 0.1))) * now.staying
  const topOf = (height: number) => noteTop(ink.comment!, height) + drift.y * now.part
  const picture = pictureOf(paper, `${ink.step}|comment`, askComment(ink).id)
  if (picture) {
    drawWord(g, paper.pad, picture, note.x, topOf(picture.word.h), style)
    return
  }
  const lineHeight = ink.size * INK.lineHeight
  const toRight = style.side === 'right'
  g.font = fontOf(style, ink.size)
  g.textBaseline = 'top'
  g.textAlign = toRight ? 'left' : 'right'
  const lines = wrap(g, text, Math.max(40, note.w))
  const top = topOf(lines.length * lineHeight)
  lines.forEach((words, i) => g.fillText(words, toRight ? note.x : note.x + note.w, top + i * lineHeight))
}

// --- Handwriting -------------------------------------------------------------------------------------------------

/** A picture of handwriting. `black` when it still needs the ink color. */
type Written = WordPicture & { black: boolean }

/** Uses Figma's own picture of a text when there is one: from a recording, or for a font this window does not have. */
function pictureOf(
  { words, letters }: Pick<Paper, 'words' | 'letters'>,
  wordId: string,
  letterId: string,
): Written | null {
  const word = words?.get(wordId)
  if (word) return { ...word, black: false }
  const letter = letters?.get(letterId)
  return letter ? { ...letter, black: true } : null
}

/** Puts a picture of handwriting in its place. */
function drawWord(
  g: CanvasRenderingContext2D,
  pad: HTMLCanvasElement,
  { image, word: { seen }, black }: Written,
  x: number,
  y: number,
  style: InkStyle,
) {
  g.drawImage(black ? tint(pad, image, css(style.color)) : image, x + seen.x, y + seen.y, seen.w, seen.h)
}

/** A Figma font in the way a canvas wants it. */
function fontOf({ family, fontStyle }: InkStyle, size: number): string {
  let weight = 400
  if (/medium/i.test(fontStyle)) weight = 500
  if (/bold/i.test(fontStyle)) weight = 700
  const slant = /italic/i.test(fontStyle) ? 'italic ' : ''
  return `${slant}${weight} ${size}px "${family.replace(/"/g, '')}", Inter, sans-serif`
}

/** Splits text into lines that fit. The user's own line breaks stay. */
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  for (const part of text.split('\n')) {
    let current = ''
    for (const word of part.split(/\s+/)) {
      const longer = current ? `${current} ${word}` : word
      if (current && g.measureText(longer).width > width) {
        lines.push(current)
        current = word
      } else current = longer
    }
    lines.push(current)
  }
  return lines
}

/** Lengths that were already measured, by path. */
const lengths = new Map<string, number>()

/** The length of a mark. Kept, because it is needed for every picture while the mark is drawn. */
function lengthOf(d: string): number {
  let length = lengths.get(d)
  if (length === undefined) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', d)
    if (lengths.size > 500) lengths.clear()
    lengths.set(d, (length = path.getTotalLength()))
  }
  return length
}
