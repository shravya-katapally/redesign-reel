/** Draws the ink of one step as real Motion layers: the mark, the comment, the measuring lines and the numbers. */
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
import type { Pair } from '../shared/measure.ts'
import type { Plan } from '../shared/timeline.ts'
import type { ColorLink, Comparison, RGBA } from '../shared/types.ts'
import { LINE_HEIGHT, loadFont } from './fonts.ts'
import { animate } from './motion-keys.ts'

/** The smallest size Figma accepts. Also the smallest movement worth a keyframe. */
const TINY = 0.01

/** `number` is the step's place in the film, for the layer name. */
export async function drawInk(
  camera: FrameNode,
  ink: Ink,
  number: number,
  plan: Plan,
  cmp: Comparison,
  missing: Set<string>,
) {
  const box = figma.createFrame()
  camera.appendChild(box)
  box.name = `Step ${number}: ${ink.label}`
  box.resize(plan.stage.w, plan.stage.h)
  box.fills = []
  box.clipsContent = false
  const root = cmp.layers[cmp.root]!
  const frame: FrameSpan = { x: plan.screen.x, w: Math.max(root.b!.w, root.a!.w) }
  const { family, fontStyle, color, link } = ink.setup.style
  const paint = await InkPaint.open(color, link)
  const pen = new Pen(box, ink, paint, await loadFont(family, fontStyle, missing))
  for (const m of ink.measures) await drawMeasure(pen, m, frame)
  await drawComment(pen)
}

/** The user's ink color. A picked style or variable stays linked, so later changes to it carry over (rule 18d). */
class InkPaint {
  private constructor(
    private readonly color: RGBA,
    private readonly link: ColorLink | undefined,
    private readonly variable: Variable | null,
  ) {}

  /** Looks up the variable first, because that takes a moment. */
  static async open(color: RGBA, link: ColorLink | undefined) {
    const variable =
      link?.kind === 'variable' ? await figma.variables.getVariableByIdAsync(link.id).catch(() => null) : null
    return new InkPaint(color, link, variable)
  }

  /** `strength` makes it lighter, for the shaded area. */
  solid(strength = 1): SolidPaint {
    const { a, ...color } = this.color
    const paint: SolidPaint = { type: 'SOLID', color, opacity: strength * a }
    return this.variable ? figma.variables.setBoundVariableForPaint(paint, 'color', this.variable) : paint
  }

  /** Links a layer to the picked color style. Does nothing for plain colors and variables. */
  async tie(n: GeometryMixin, to: 'fill' | 'stroke') {
    if (this.link?.kind !== 'style') return
    try {
      await (to === 'fill' ? n.setFillStyleIdAsync(this.link.id) : n.setStrokeStyleIdAsync(this.link.id))
    } catch {
      /* the style was deleted: keep the plain color */
    }
  }
}

/** Adds layers to a step, and gives them the timing of that step. */
class Pen {
  constructor(
    readonly box: FrameNode,
    readonly ink: Ink,
    readonly paint: InkPaint,
    private readonly font: FontName,
  ) {}

  /** Fades a layer in, keeps it, and fades it out with the rest of the step. */
  show(
    n: SceneNode,
    from = this.ink.in,
    to = this.ink.in + (this.ink.act0 - this.ink.in) * 0.4,
    end = this.ink.act1,
    gone = this.ink.out,
  ) {
    if ('opacity' in n) n.opacity = 0
    animate(n, 'OPACITY', [
      { t: from, v: 0, ease: 'move' },
      { t: to, v: 1, ease: 'out' },
      { t: end, v: 1, ease: 'move' },
      { t: gone, v: 0, ease: 'in' },
    ])
  }

  /** Changes a value while the change itself plays. */
  change(n: SceneNode, name: KeyframePropertyFieldName, from: number, to: number) {
    if (Math.abs(from - to) > TINY)
      animate(n, name, [
        { t: this.ink.act0, v: from, ease: 'move' },
        { t: this.ink.act1, v: to, ease: 'move' },
      ])
  }

  /** A rectangle that moves and resizes with the layer it belongs to. */
  bar(
    name: string,
    [a, b]: Pair<Rect>,
    fill: SolidPaint | null,
    dashed?: { weight: number; dash: readonly number[] },
  ) {
    const n = figma.createRectangle()
    this.box.appendChild(n)
    n.name = name
    n.fills = fill ? [fill] : []
    if (dashed) {
      n.strokes = [this.paint.solid()]
      n.strokeWeight = dashed.weight * this.ink.scale
      n.dashPattern = dashed.dash.map((d) => d * this.ink.scale)
    }
    n.x = a.x
    n.y = a.y
    n.resize(Math.max(TINY, a.w), Math.max(TINY, a.h))
    this.change(n, 'TRANSLATION_X', 0, b.x - a.x)
    this.change(n, 'TRANSLATION_Y', 0, b.y - a.y)
    this.change(n, 'WIDTH', Math.max(TINY, a.w), Math.max(TINY, b.w))
    this.change(n, 'HEIGHT', Math.max(TINY, a.h), Math.max(TINY, b.h))
    this.show(n)
  }

  /** Adds a text layer in the user's font. With a width, long text goes on to the next line. */
  write(name: string, text: string, width?: number): TextNode {
    const n = figma.createText()
    this.box.appendChild(n)
    n.name = name
    n.fontName = this.font
    n.fontSize = this.ink.size
    n.lineHeight = LINE_HEIGHT
    n.fills = [this.paint.solid()]
    if (width) {
      n.resize(Math.max(40, width), 20)
      n.textAutoResize = 'HEIGHT'
    }
    n.characters = text
    return n
  }
}

/** Everything that shows one measurement: the area, the outline, the guides, the line and the number. */
async function drawMeasure(pen: Pen, m: Measure, frame: FrameSpan) {
  const { ink, paint } = pen
  const { measure } = ink.setup
  if (measure.area) pen.bar('Area', m.space, paint.solid(INK.areaOpacity))
  if (measure.outline) pen.bar('Outline', m.target, null, { weight: INK.line, dash: INK.outlineDash })
  if (measure.guide) for (const line of guideLines(m, ink, frame)) pen.bar('Guide', line, null, INK.guide)
  if (measure.distance) drawDistance(pen, m, measureLineAt(m, ink, frame))
  if (ink.setup.numbers && !m.twin) await drawNumbers(pen, m, measureLineAt(m, ink, frame))
}

/** The measuring line, with a short line at both ends. */
function drawDistance(pen: Pen, m: Measure, line: number) {
  const k = pen.ink.scale
  const upright = m.axis === 'y'
  const cap = INK.cap * k
  const thick = INK.line * k
  const fill = pen.paint.solid()
  const both = (f: (r: Rect) => Rect): Pair<Rect> => [f(m.space[0]), f(m.space[1])]
  pen.bar(
    'Distance',
    both((r) =>
      upright
        ? { x: line + cap / 2 - thick / 2, y: r.y, w: thick, h: r.h }
        : { x: r.x, y: line + cap / 2 - thick / 2, w: r.w, h: thick },
    ),
    fill,
  )
  pen.bar(
    'Distance start',
    both((r) => (upright ? { x: line, y: r.y, w: cap, h: thick } : { x: r.x, y: line, w: thick, h: cap })),
    fill,
  )
  pen.bar(
    'Distance end',
    both((r) =>
      upright
        ? { x: line, y: r.y + r.h - thick, w: cap, h: thick }
        : { x: r.x + r.w - thick, y: line, w: thick, h: cap },
    ),
    fill,
  )
}

/** One number, or two that take over from each other halfway through the change. */
async function drawNumbers(pen: Pen, m: Measure, line: number) {
  const { ink } = pen
  const k = ink.scale
  const right = ink.setup.style.side === 'right'
  const upright = m.axis === 'y'
  const cap = INK.cap * k
  const gap = INK.gap * k
  const shift = numberShift(m, ink)
  const changes = m.value[0] !== m.value[1]
  const middle = (ink.act0 + ink.act1) / 2
  for (const [i, value] of m.value.entries()) {
    if (i && !changes) continue
    const text = pen.write(i ? 'Number after' : 'Number', `${value} px`)

    const placeOf = (n: number) => {
      const r = m.space[n]!
      return upright
        ? {
            x: (right ? line + cap + gap : line - gap - text.width) + shift,
            y: m.number[n]! - text.height / 2,
          }
        : { x: r.x + r.w / 2 - text.width / 2, y: line + cap + gap / 2 + m.number[0] }
    }

    const own = placeOf(i)
    const other = placeOf(1 - i)
    text.x = own.x
    text.y = own.y
    const [dx, dy] = [other.x - own.x, other.y - own.y]
    pen.change(text, 'TRANSLATION_Y', i ? dy : 0, i ? 0 : dy)
    pen.change(text, 'TRANSLATION_X', i ? dx : 0, i ? 0 : dx)
    if (!changes) pen.show(text)
    else if (i) pen.show(text, middle, middle + 0.08, ink.act1, ink.out)
    else pen.show(text, undefined, undefined, middle - 0.08, middle)
    await pen.paint.tie(text, 'fill')
  }
}

/** The mark, drawn in like by hand, and the words next to it. */
async function drawComment(pen: Pen) {
  const { ink, box, paint } = pen
  const { comment } = ink
  if (!comment) return
  const { target, end, note, shape, path, text } = comment
  const drawTime = (ink.act0 - ink.in) * 0.5
  const drawn = ink.in + drawTime
  const dx = end.x + end.w / 2 - target.x - target.w / 2
  const dy = end.y + end.h / 2 - target.y - target.h / 2
  for (const [i, { d, from, to }] of markLines(shape === 'none' ? '' : path).entries()) {
    const line = figma.createVector()
    box.appendChild(line)
    line.name = i ? 'Mark, arrowhead' : 'Mark'
    line.vectorPaths = [{ windingRule: 'NONE', data: d }]
    line.fills = []
    line.strokes = [paint.solid()]
    line.strokeWeight = INK.mark * ink.scale
    line.strokeCap = 'ROUND'
    line.strokeJoin = 'ROUND'
    await paint.tie(line, 'stroke')
    const start = ink.in + (drawn - ink.in) * from
    const stop = ink.in + (drawn - ink.in) * to
    // Drawing in is only decoration. If Figma refuses it for a line, the line fades in instead.
    try {
      animate(line, 'PATH_TRIM_END', [
        { t: start, v: 0, ease: 'move' },
        { t: stop, v: 1, ease: 'move' },
      ])
      pen.show(line, start, start + 0.01)
    } catch (e) {
      console.error(e)
      pen.show(line, start, stop)
    }
    pen.change(line, 'TRANSLATION_X', 0, dx)
    pen.change(line, 'TRANSLATION_Y', 0, dy)
  }
  const words = pen.write('Comment', text, note.w)
  await paint.tie(words, 'fill')
  if (ink.setup.style.side === 'left') words.textAlignHorizontal = 'RIGHT'
  words.x = note.x
  words.y = noteTop(comment, words.height)
  pen.change(words, 'TRANSLATION_Y', 0, comment.drift.y)
  pen.show(words, ink.in + 0.1, drawn)
}
