/** “Text size” works like Figma's own field: type, arrow keys, Shift for 10, or pick from the list (rule 18f). */
import { FONT_SIZES } from '../../shared/steps.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { openMenu } from '../menu.ts'

// Figma allows larger text, but more than this never fits beside a frame.
const SMALLEST = 1
const LARGEST = 400

/** Inside the limits, with two decimals at most. */
const tidy = (v: number) => Math.max(SMALLEST, Math.min(LARGEST, Math.round(v * 100) / 100))

/** The field with its arrow for the list. */
export function sizeField(value: number, set: (v: number) => void): HTMLElement {
  const input = h('input', {
    class: 'grow',
    value: String(value),
    inputmode: 'decimal',
    'aria-label': 'Text size',
    'data-keep': 'text-size',
    onfocus: () => input.select(),
  })

  /** Uses what was typed. Anything that is not a number brings the old value back. */
  const commit = () => {
    const v = parseFloat(input.value.replace(',', '.'))
    if (isFinite(v) && v > 0 && tidy(v) !== value) set(tidy(v))
    else input.value = String(value)
  }

  input.addEventListener('blur', () => {
    if (input.isConnected) commit()
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit()
      input.select()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      input.value = String(value)
      input.blur()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      set(tidy((parseFloat(input.value) || value) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)))
    }
  })

  const openSizes = () =>
    openMenu(
      box,
      FONT_SIZES.map((v) => ({ value: v, label: String(v) })),
      value,
      set,
    )

  const box: HTMLElement = h(
    'div',
    { class: 'select split' },
    input,
    h('button', { class: 'chev', 'aria-label': 'Text sizes', onclick: openSizes }, icon(icons.down)),
  )
  return box
}
