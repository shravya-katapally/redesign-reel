/** What a new step looks like before the user changes anything. */
import { brand } from './brand.ts'
import { fromHex } from './color.ts'
import type { Background, Change, Comparison, InkStyle, RGBA, Step } from './types.ts'

/** The list of Figma's own text size field. */
export const FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 20, 24, 32, 36, 40, 48, 64, 96, 128]

/** Red handwriting to the right of the frame. */
const defaultStyle = (): InkStyle => ({
  side: 'right',
  textSize: 16,
  family: 'Caveat',
  fontStyle: 'Regular',
  color: { ...fromHex(brand.defaultInk)!, a: 1 },
})

/** White, not transparent. */
export const defaultBackground = (): Background => ({ color: { r: 1, g: 1, b: 1, a: 1 }, transparent: false })

/** What is really behind the frame. */
export const backing = (b: Background): RGBA => (b.transparent ? { ...b.color, a: 0 } : b.color)

/** The plugin already picks a comment or a measurement, whichever fits the change (rule 16a). */
export const newStep = (c: Change): Step => ({
  id: c.id,
  changes: [c.id],
  hidden: false,
  comments: c.comments,
  comment: c.label,
  mark: 'circle',
  measurements: c.measurements,
  measure: { distance: true, outline: true, area: true, guide: false },
  numbers: true,
  style: defaultStyle(),
})

/** One step for every change, in the detected order. */
export const detectedSteps = (cmp: Comparison): Step[] => cmp.changes.map(newStep)

/** Whether a step has more than one change. */
export const isMerged = (s: Step) => s.changes.length > 1

/** The name of a step in the list (rule 11). */
export const stepLabel = (s: Step, cmp: Comparison): string =>
  isMerged(s)
    ? `${s.changes.length} merged: ${s.comment}`
    : cmp.changes.find((c) => c.id === s.changes[0])!.label
