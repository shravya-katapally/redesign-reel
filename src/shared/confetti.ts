/** What the confetti on the canvas and the one in front of the plugin window have in common (rule 34a). */
import { fromHex } from './color.ts'

/** Our red and five of Figma's own colors. */
export const CONFETTI_COLORS = ['#E5262B', '#0D99FF', '#14AE5C', '#FFCD29', '#9747FF', '#FF7237']

/** The same colors as Figma writes them. */
export const CONFETTI_RGB = CONFETTI_COLORS.map((c) => fromHex(c)!)

/** One burst, from 0 (start) to 1 (gone): how far the pieces rose, how far they fell back, and how visible they are. */
export const burst = (t: number) => ({
  rise: 1 - Math.pow(1 - Math.min(1, Math.max(0, t) / 0.3), 3),
  fall: Math.max(0, t - 0.22) / 0.78,
  opacity: t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1,
})
