/** The fields of “Style Animations” and, below them, the background of the whole video (rules 18 and 18g). */
import { toHex } from '../../shared/color.ts'
import type { Background, InkStyle } from '../../shared/types.ts'
import { checkbox } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { panelHead, swatch, type Paint } from './parts.ts'
import { sizeField } from './size-field.ts'

/** What happens when the user clicks or changes something. */
interface Actions {
  font: () => void
  color: () => void
  back: () => void
  close: () => void
  changeStyle: (patch: Partial<InkStyle>) => void
  setTransparent: (on: boolean) => void
}

/** `open` is the picker that is open now. */
export function stylePanel(
  style: InkStyle,
  background: Background,
  open: null | 'font' | 'color' | 'back',
  on: Actions,
): HTMLElement {
  /** A name with its control next to it. */
  const row = (label: string, control: Node) =>
    h('div', { class: 'poprow' }, h('span', { class: 'muted' }, label), control)

  const side = (value: InkStyle['side'], text: string) =>
    h(
      'button',
      {
        class: style.side === value ? 'on' : '',
        'aria-pressed': String(style.side === value),
        onclick: () => on.changeStyle({ side: value }),
      },
      text,
    )

  return h(
    'section',
    { class: 'style', 'aria-label': 'Style Animations' },
    panelHead('Style Animations', on.close),
    row('Side', h('div', { class: 'segments' }, side('left', 'Left'), side('right', 'Right'))),
    row(
      'Text size',
      sizeField(style.textSize, (textSize) => on.changeStyle({ textSize })),
    ),
    row(
      'Font',
      h(
        'button',
        {
          class: `select${open === 'font' ? ' on' : ''}`,
          'aria-label': `Font: ${style.family}`,
          title: style.family,
          'aria-expanded': String(open === 'font'),
          onclick: on.font,
        },
        h('span', { class: 'grow cut' }, style.family),
        icon(icons.down),
      ),
    ),
    row('Color', colorField('Color', style, open === 'color', on.color)),
    h(
      'div',
      { class: 'ground' },
      h('h2', {}, 'Background'),
      h('p', { class: 'muted' }, 'Affects all scenes across the whole video.'),
      row(
        'Color',
        colorField('Background color', background, open === 'back', on.back, background.transparent),
      ),
      checkbox('Transparent', background.transparent, on.setTransparent, { keep: 'transparent' }),
    ),
  )
}

/** Shows the color, its name or hex code, and its opacity. */
function colorField(label: string, { color, link }: Paint, open: boolean, onclick: () => void, none = false) {
  const name = link?.name ?? toHex(color)
  return h(
    'button',
    {
      class: `colorfield${open ? ' on' : ''}`,
      'aria-label': `${label}: ${none ? 'none' : name}`,
      'aria-expanded': String(open),
      onclick,
    },
    swatch(none ? null : color),
    h('span', { class: 'grow' }, none ? 'None' : name),
    !none && h('span', { class: 'muted' }, `${Math.round(color.a * 100)}%`),
  )
}
