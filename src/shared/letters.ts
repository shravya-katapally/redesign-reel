/** Asks Figma to draw handwriting in fonts that the plugin window does not have. */
import type { Ink } from './ink.ts'
import type { Plan } from './timeline.ts'

/** One piece of handwriting that Figma draws, because the plugin window cannot load Figma's fonts itself. */
export interface Ask {
  id: string
  text: string
  family: string
  fontStyle: string
  size: number
  width?: number
  right?: boolean
}

/** Two decimals are enough to tell sizes apart. */
const round = (v: number) => Math.round(v * 100) / 100

/** Everything that decides how the picture looks, so the same words are only drawn once. */
const withId = (a: Omit<Ask, 'id'>): Ask => ({
  ...a,
  id: [a.family, a.fontStyle, round(a.size), round(a.width ?? 0), a.right ? 1 : 0, a.text].join('|'),
})

/** The comment of a step. */
export function askComment({ comment, setup, size }: Ink): Ask {
  const { family, fontStyle, side } = setup.style
  return withId({
    text: comment!.text,
    family,
    fontStyle,
    size,
    width: comment!.note.w,
    right: side === 'left',
  })
}

/** One measurement number of a step. */
export function askNumber({ setup, size }: Ink, value: number): Ask {
  const { family, fontStyle } = setup.style
  return withId({ text: `${value} px`, family, fontStyle, size })
}

/** All handwriting in a film. */
export function asksOf(p: Plan): Ask[] {
  const out = new Map<string, Ask>()
  const add = (a: Ask) => out.set(a.id, a)
  for (const i of p.inks) {
    if (i.comment) add(askComment(i))
    if (i.setup.numbers) for (const m of i.measures) if (!m.twin) m.value.forEach((v) => add(askNumber(i, v)))
  }
  return [...out.values()]
}
