/** Pieces that the side panel and its pickers share. */
import { css } from '../../shared/color.ts'
import type { InkStyle, RGBA } from '../../shared/types.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'

/** A color, and the style or variable it comes from. */
export type Paint = Pick<InkStyle, 'color' | 'link'>

/** `final` is false while the user is still dragging. */
export type ChangePaint = (patch: Paint, final?: boolean) => void

/** The title of a panel, with a button to close it. */
export const panelHead = (title: Node | string, close: () => void) =>
  h(
    'div',
    { class: 'pophead' },
    typeof title === 'string' ? h('h2', {}, title) : title,
    h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: close }, icon(icons.close)),
  )

/** A small square with the color. Null for no color. */
export const swatch = (color: RGBA | null) =>
  h('i', { class: 'swatch', style: `--c:${color ? css(color) : 'transparent'}` })
