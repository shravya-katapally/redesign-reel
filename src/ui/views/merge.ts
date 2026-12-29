/** “Merge changes” (2e and 2f on the Screens page, rules 7 to 9). */
import { label, merge } from '../../shared/store.ts'
import type { Step } from '../../shared/types.ts'
import { backButton, button, footer, header, stepIcon } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { loadSmall, small } from '../playback.ts'
import { go, render } from '../render.ts'
import { state } from '../state.ts'
import { fullscreenButton } from './full.ts'

/** The list with checkboxes, and a preview of the ticked changes together. */
export function mergeView() {
  const doc = state.doc!
  const count = state.ticked.length

  /** Merges the ticked changes, and selects the new step. */
  const apply = () => {
    const before = new Set(doc.steps.map((s) => s.id))
    state.doc = merge(doc, state.ticked)
    state.selected = state.doc.steps.find((s) => !before.has(s.id))!.id
    go('changes')
  }

  return [
    header(
      'Merge changes',
      backButton(() => go('changes')),
    ),
    h(
      'div',
      { class: 'stage' },
      ...(count > 1
        ? [small.canvas, fullscreenButton(false)]
        : [h('p', { class: 'nothing' }, 'Pick two or more changes to see them together')]),
    ),
    h('ul', { class: 'rows ticks', 'data-keep': 'rows', 'data-list': '' }, ...doc.steps.map(row)),
    h(
      'p',
      { class: 'muted help' },
      'Merged changes play together as a single animation, with one comment and one measurement indicator.',
    ),
    footer(
      button('Cancel', 'secondary', () => go('changes')),
      button(count > 1 ? `Merge (${count})` : 'Merge', 'primary', apply, { disabled: count < 2 }),
    ),
  ]
}

/** One change with its checkbox. */
function row(s: Step) {
  const on = state.ticked.includes(s.id)

  const tick = () => {
    state.ticked = on ? state.ticked.filter((id) => id !== s.id) : [...state.ticked, s.id]
    render()
    loadSmall(true)
  }

  return h(
    'li',
    {},
    h(
      'button',
      {
        class: 'check',
        role: 'checkbox',
        'aria-checked': String(on),
        'data-keep': `tick-${s.id}`,
        onclick: tick,
      },
      h('span', { class: 'tick' }, on && icon(icons.check)),
      stepIcon(state.doc!, s),
      h('span', { class: 'grow cut' }, label(state.doc!, s)),
    ),
  )
}
