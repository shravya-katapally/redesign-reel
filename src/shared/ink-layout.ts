/** Finds a place for the numbers and the comment of a step, so nothing overlaps or leaves the picture. */
import { middleX, middleY, union, type Point, type Rect } from './geometry.ts'
import { INK, markPath, type Ink, type Measure } from './ink.ts'
import type { Measured, Pair } from './measure.ts'
import type { Step } from './types.ts'

/** The smallest text, in preview pixels. */
const SMALLEST = 8

/** Splits a text into words. */
const SPACE = /\s+/

/** Everything that decides where the ink of one step can go. */
interface InkRoom {
  step: Step
  /** Used when the step has no comment. */
  label: string
  /** The changed layers, before and after. */
  before: Rect[]
  after: Rect[]
  measured: Measured[]
  screen: Point
  frameWidth: number
  stageHeight: number
  scale: number
  /** What the camera shows, from top to bottom. */
  visible: Pair<number>
  /** From the edge of the frame to the edge of the picture, on the side of the comment. */
  beyond: number
}

type InkTiming = Pick<Ink, 'in' | 'act0' | 'act1' | 'out'>

/** Works out the size and the place of all ink in one step. */
export function layoutInk(room: InkRoom, timing: InkTiming): Ink {
  const { step, screen, frameWidth, scale, measured, beyond } = room
  const [top, bottom] = room.visible
  const { family, side, textSize } = step.style
  const right = side === 'right'
  const text = step.comment.trim()
  const hasNote = step.comments && !!text

  // When the layer grows in place, such as longer text, the mark is drawn around both sizes at once.
  const [start, finish] = [
    markTarget(room.before, room.stageHeight),
    markTarget(room.after, room.stageHeight),
  ]
  const inPlace =
    Math.abs(middleX(start) - middleX(finish)) < 4 && Math.abs(middleY(start) - middleY(finish)) < 4
  const target = inPlace ? union([start, finish]) : start
  const end = inPlace ? target : finish

  // --- Text size: as asked, or smaller when the words would not fit --------------------------------
  /** Measuring lines beside the frame, and the room that is left for text next to them. */
  const column = (size: number) => {
    const { measures, lanes } = arrange(measured, scale, size, step.measure.distance)
    const upright = measures.filter((m) => m.axis === 'y' && !m.twin)
    // Next to a measuring line, the text starts where the number starts.
    const gap =
      (upright.length && (step.numbers || step.measure.distance) ? 12 + (lanes - 1) * INK.lane : 7) * scale
    return { measures, lanes, upright, gap, width: beyond - gap - 6 * scale }
  }

  /** Whether every word and every line fits beside the frame in this text size. */
  const fits = (size: number) => {
    const { upright, width } = column(size)
    const words = [
      ...(hasNote ? text.split(SPACE) : []),
      ...(step.numbers ? upright.flatMap((m) => m.value.map((v) => `${v} px`)) : []),
    ]
    const lines = (hasNote ? countLines(text, size, width, family) : 0) + (step.numbers ? upright.length : 0)
    return (
      words.every((word) => word.length * (size * letterWidth(family)) <= width) &&
      lines * (size * INK.lineHeight + 2 * scale) <= bottom - top
    )
  }

  const wanted = textSize * scale
  let size = wanted
  while (size > SMALLEST * scale && !fits(size)) size = Math.max(SMALLEST * scale, size * 0.94)
  size = Math.max(1, size === wanted ? Math.round(size) : Math.floor(size))

  // --- Places --------------------------------------------------------------------------------------
  const { measures, lanes, upright, gap, width } = column(size)
  const beside = upright[0] && step.numbers ? (upright[0].space.map(middleY) as Pair<number>) : null
  let noteY = beside ? beside[0] + size * 0.55 + 2 * scale : target.y + target.h / 2 - size * 0.6
  let drift = { x: 0, y: beside ? beside[1] - beside[0] : end.y + end.h / 2 - target.y - target.h / 2 }
  const several = step.numbers && upright.length > 1
  if (several) {
    const noteHeight = hasNote ? countLines(text, size, width, family) * size * INK.lineHeight + 2 * scale : 0
    // The middle of the comment, when its first line is next to the layer.
    const noteMiddle = (r: Rect) => middleY(r) + noteHeight / 2 - size * 0.6
    const boxes: ColumnBox[] = upright.map((m) => ({
      middle: m.space.map(middleY) as Pair<number>,
      height: size * INK.lineHeight + 2 * scale,
    }))
    if (noteHeight) boxes.push({ middle: [noteMiddle(target), noteMiddle(end)], height: noteHeight })
    const places = shareColumn(boxes, top, bottom)
    upright.forEach((m, i) => {
      m.number = places[i]!
    })
    if (noteHeight) {
      const [first, last] = places[upright.length]!
      noteY = first - noteHeight / 2 + scale
      drift = { x: 0, y: last - first }
    }
  }

  // The mark stays on the frame's side, so it never touches the lines, the numbers or the comment, also after moving.
  const dx = end.x + end.w / 2 - target.x - target.w / 2
  const crowded = upright.length > 0 && (step.measure.distance || step.numbers)
  const edge = (crowded ? 1.5 : 4) * scale
  const reach: Pair<number> = [
    screen.x - (right ? 1.5 * scale : edge) - Math.min(0, dx),
    screen.x + frameWidth + (right ? edge : 1.5 * scale) - Math.max(0, dx),
  ]
  return {
    step: step.id,
    label: text || room.label,
    ...timing,
    scale,
    size,
    setup: step,
    measures,
    lanes,
    comment: !hasNote
      ? null
      : {
          text,
          shape: step.mark,
          target,
          end,
          drift,
          over: beside ? beside[0] - size * 0.55 - 2 * scale : null,
          placed: several,
          floor: bottom,
          path: markPath(step.mark, target, right, reach, scale),
          note: { x: right ? screen.x + frameWidth + gap : screen.x - gap - width, y: noteY, w: width, h: 0 },
        },
  }
}

/** A number or a comment in the column beside the frame: where its middle wants to be, before and after. */
interface ColumnBox {
  middle: Pair<number>
  height: number
}

/**
 * The numbers and the comment of a merged step share one column. Each stays as close to its own place as it can.
 * Returns their middles, before and after, in the same order as `boxes`.
 */
function shareColumn(boxes: ColumnBox[], top: number, bottom: number): Pair<number>[] {
  const order = boxes
    .map((_, i) => i)
    .sort((p, q) => {
      const [a, b] = [boxes[p]!.middle, boxes[q]!.middle]
      return a[0] - b[0] || a[1] - b[1]
    })
  const heights = order.map((i) => boxes[i]!.height)

  const placesAt = (moment: 0 | 1) =>
    spread(
      order.map((i) => boxes[i]!.middle[moment]),
      heights,
      top,
      bottom,
    )

  const [first, last] = [placesAt(0), placesAt(1)]
  return boxes.map((_, i) => [first[order.indexOf(i)]!, last[order.indexOf(i)]!])
}

/** One mark per step: around everything when it is close together, otherwise around the first layer. */
function markTarget(rects: Rect[], stageHeight: number): Rect {
  const all = union(rects)
  return all.h < stageHeight * 0.7 ? all : rects[0]!
}

/** Gives lines that would lie on top of each other their own column, and keeps numbers under flat lines apart. */
function arrange(
  measured: Measured[],
  scale: number,
  size: number,
  lines: boolean,
): { measures: Measure[]; lanes: number } {
  const same = (p: Rect, q: Rect) =>
    Math.abs(p.x - q.x) + Math.abs(p.y - q.y) + Math.abs(p.w - q.w) + Math.abs(p.h - q.h) < 1

  const measures = measured.map((m, i): Measure => ({
    ...m,
    lane: 0,
    number: m.axis === 'y' ? (m.space.map(middleY) as Pair<number>) : [0, 0],
    twin: measured
      .slice(0, i)
      .some((q) => q.axis === m.axis && same(q.space[0], m.space[0]) && same(q.space[1], m.space[1])),
  }))
  const own = measures.filter((m) => !m.twin)

  let lanes = 1
  if (lines) {
    const placed: Measure[] = []
    const cross = (p: Rect, q: Rect) => p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5
    const long = (m: Measure) => Math.max(m.space[0].h, m.space[1].h)
    // Short lines stay next to the frame, long ones go outside.
    for (const m of own.filter((q) => q.axis === 'y').sort((p, q) => long(p) - long(q))) {
      while (
        m.lane < 3 &&
        placed.some(
          (q) => q.lane === m.lane && (cross(m.space[0], q.space[0]) || cross(m.space[1], q.space[1])),
        )
      )
        m.lane++
      placed.push(m)
      lanes = Math.max(lanes, m.lane + 1)
    }
  }

  const below: Point[] = []
  const numberWidth = size * 3
  const numberHeight = size * INK.lineHeight + 2 * scale
  for (const m of own.filter((q) => q.axis === 'x')) {
    const xs = m.space.map(middleX)
    const y = Math.max(...m.space.map((r) => r.y + r.h))
    let down = 0
    while (
      below.some(
        (q) => xs.some((x) => Math.abs(q.x - x) < numberWidth) && Math.abs(q.y - y - down) < numberHeight,
      )
    )
      down += numberHeight / 4
    m.number = [down, down]
    xs.forEach((x) => below.push({ x, y: y + down }))
  }
  return { measures, lanes }
}

/** Moves boxes apart, in the given order, as little as possible, inside two limits. Takes and returns their middles. */
export function spread(wanted: number[], heights: number[], low: number, high: number): number[] {
  // Boxes that would touch become one group, at the average of the places they want.
  const groups: { at: number; count: number; h: number; first: number }[] = []
  wanted.forEach((middle, i) => {
    groups.push({ at: middle - heights[i]! / 2, count: 1, h: heights[i]!, first: i })
    for (;;) {
      const last = groups[groups.length - 1]!
      const before = groups[groups.length - 2]
      if (!before || before.at + before.h <= last.at) break
      const count = before.count + last.count
      groups.splice(-2, 2, {
        at: (before.at * before.count + (last.at - before.h) * last.count) / count,
        count,
        h: before.h + last.h,
        first: before.first,
      })
    }
  })
  const tops: number[] = []
  for (const g of groups) {
    let y = g.at
    for (let i = g.first; i < g.first + g.count; i++) {
      tops[i] = y
      y += heights[i]!
    }
  }
  // Then everything moves inside the limits. The top wins when there is not enough room.
  for (let i = tops.length - 1, end = high; i >= 0; i--) {
    tops[i] = Math.min(tops[i]!, end - heights[i]!)
    end = tops[i]!
  }
  for (let i = 0, start = low; i < tops.length; i++) {
    tops[i] = Math.max(tops[i]!, start)
    start = tops[i]! + heights[i]!
  }
  return tops.map((y, i) => y + heights[i]! / 2)
}

/** About how wide one letter is, compared to the text size. */
const letterWidth = (family: string) => (family === 'Caveat' ? 0.44 : 0.58)

/** A careful guess, because the real text is only measured when it is drawn. */
function countLines(text: string, size: number, width: number, family: string): number {
  const perLine = Math.max(1, Math.floor(Math.max(40, width) / (size * letterWidth(family))))
  let lines = 1
  let used = 0
  for (const word of text.split(SPACE)) {
    if (used && used + 1 + word.length > perLine) {
      lines++
      used = 0
    }
    used += (used ? 1 : 0) + word.length
    if (used > perLine) {
      lines += Math.ceil(used / perLine) - 1
      used = used % perLine || perLine
    }
  }
  return lines
}
