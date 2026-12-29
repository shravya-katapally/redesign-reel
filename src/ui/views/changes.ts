/** “2. Changes” (2a to 2d on the Screens page). */
import { canReset, edit, label, move, resetAll, setTransition, transitionOf } from '../../shared/store.ts'
import type { Step } from '../../shared/types.ts'
import { backButton, button, footer, header, stepIcon, textButton } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { select } from '../menu.ts'
import { loadSmall, small } from '../playback.ts'
import { go, hold, render, update } from '../render.ts'
import { sortable } from '../sortable.ts'
import { currentStep, state } from '../state.ts'
import { fullscreenButton } from './full.ts'
import { settingsPanel } from './settings.ts'

/** The preview of one change, the list, and the settings of the selected change. */
export function changesView() {
  const doc = state.doc!
  const step = currentStep()!
  const rows = doc.steps.map((s) => row(s, s.id === step.id))
  const list = h('ul', { class: 'rows', 'data-keep': 'rows', 'data-list': '' }, ...rows)
  sortable(list, rows, {
    axis: 'y',
    handle: '.grip',
    onDrag: hold,
    onDrop: (from, to) => {
      state.selected = doc.steps[from]!.id
      update(move(doc, from, to))
    },
  })

  /** The selected change is already ticked there. */
  const openMerge = () => {
    state.ticked = [step.id]
    go('merge')
  }

  const transition = transitionOf(doc, step)
  return [
    header(
      '2. Changes',
      backButton(() => go('select')),
      textButton('Merge', icons.merge, openMerge, { disabled: doc.steps.length < 2 }),
    ),
    h('div', { class: 'stage' }, small.canvas, fullscreenButton(false)),
    list,
    h(
      'div',
      { class: 'under' },
      textButton('Reset order', icons.reset, () => update(resetAll(doc)), { disabled: !canReset(doc) }),
    ),
    h(
      'div',
      { class: 'body', 'data-keep': 'body-changes' },
      h(
        'section',
        { class: 'panel' },
        ...settingsPanel(step),
        h(
          'div',
          { class: 'setting' },
          h('span', { class: 'muted' }, 'Transition'),
          select<'move' | 'fade' | 'mixed'>(
            'Transition',
            [
              { value: 'move', label: 'Move' },
              { value: 'fade', label: 'Fade' },
            ],
            transition,
            (v) => {
              if (v !== 'mixed') update(setTransition(doc, step, v))
            },
            transition === 'mixed' ? 'Mixed' : undefined,
          ),
        ),
      ),
    ),
    footer(button('Preview', 'primary', () => go('preview'), { disabled: doc.steps.every((s) => s.hidden) })),
  ]
}

/** A change or a merged step: its handle, icon, name and eye. */
function row(s: Step, selected: boolean) {
  const doc = state.doc!
  const name = label(doc, s)

  const choose = () => {
    state.selected = s.id
    render()
    loadSmall(true)
  }

  return h(
    'li',
    { class: `row${selected ? ' on' : ''}${s.hidden ? ' off' : ''}` },
    h(
      'button',
      {
        class: 'grip',
        'aria-label': `Move ${name}. Use Alt and the arrow keys`,
        'data-keep': `grip-${s.id}`,
      },
      icon(icons.drag),
    ),
    h(
      'button',
      {
        class: 'pickrow',
        'aria-current': selected ? 'true' : undefined,
        'data-keep': `row-${s.id}`,
        onclick: choose,
      },
      stepIcon(doc, s),
      h('span', { class: 'grow cut', 'data-name': s.id }, name),
    ),
    h(
      'button',
      {
        class: 'iconbtn eye',
        'aria-label': `${s.hidden ? 'Show' : 'Hide'} ${name}`,
        title: s.hidden ? 'Show' : 'Hide',
        onclick: () => update(edit(doc, s.id, { hidden: !s.hidden })),
      },
      icon(s.hidden ? icons.eyeClosed : icons.eye),
    ),
  )
}
