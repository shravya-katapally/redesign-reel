/** “Add Animations”, the same on “2. Changes” and “3. Preview” (rules 16 to 16c). */
import { isMerged } from '../../shared/steps.ts'
import { edit, label, split } from '../../shared/store.ts'
import type { MeasureTypes, Step } from '../../shared/types.ts'
import { changeIcon } from '../change-icon.ts'
import { checkbox, stepIcon, textButton, toggle } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { big } from '../playback.ts'
import { render, update } from '../render.ts'
import { currentStep, state } from '../state.ts'
import { refreshPlayButton } from './preview.ts'

/** All four indicators off. That is the same as None. */
const NO_MEASURE: MeasureTypes = { distance: false, outline: false, area: false, guide: false }

/** The name of the step, its comment, and its measurements. */
export function settingsPanel(step: Step) {
  const canSplit = isMerged(step) && state.screen === 'changes'
  const change = (patch: Partial<Step>) => update(edit(state.doc!, step.id, patch))
  return [
    h('h2', {}, 'Add Animations'),
    selectedStep(step, canSplit),
    canSplit && mergedChanges(step),
    h(
      'div',
      { class: 'group' },
      checkbox('Show Comments', step.comments, (comments) => change({ comments })),
      step.comments && commentSettings(step, change),
    ),
    h(
      'div',
      { class: 'group' },
      checkbox('Show Measurements', step.measurements, (measurements) => change({ measurements })),
      step.measurements && measureSettings(step, change),
    ),
  ]
}

/** The name of the step, with Split for a merged one, and the button for the side panel. */
function selectedStep(step: Step, canSplit: boolean) {
  const doc = state.doc!

  const undoMerge = () => {
    state.selected = step.changes[0]!
    update(split(state.doc!, step.id))
  }

  const togglePanel = () => {
    state.style = state.style ? null : 'panel'
    render()
  }

  return h(
    'div',
    { class: 'picked muted' },
    stepIcon(doc, step),
    h('span', { class: 'grow cut', 'data-name': step.id }, label(doc, step)),
    canSplit && textButton('Split', icons.split, undoMerge),
    h(
      'button',
      {
        class: `iconbtn${state.style ? ' active' : ''}`,
        'aria-label': 'Style Animations',
        title: 'Style Animations',
        'aria-expanded': String(!!state.style),
        onclick: togglePanel,
      },
      icon(icons.sidebar),
    ),
  )
}

/** The changes inside a merged step, in a small box (rule 10). */
function mergedChanges(step: Step) {
  const { changes } = state.doc!.cmp
  return h(
    'ul',
    {
      class: 'inside',
      tabindex: step.changes.length > 3 ? '0' : undefined,
      'aria-label': 'Merged changes',
      'data-keep': 'inside',
    },
    ...step.changes.map((id) => {
      const c = changes.find((q) => q.id === id)!
      return h('li', { class: 'muted' }, changeIcon(c.kind, c.kinds), h('span', { class: 'cut' }, c.label))
    }),
  )
}

type Edit = (patch: Partial<Step>) => void

/** The text of the comment, and the mark around the change. */
function commentSettings(step: Step, change: Edit) {
  // Clicking the chosen indicator again also removes it.
  const mark = (value: Step['mark'], svg: string, name: string) =>
    toggle(svg, name, step.mark === value, () => change({ mark: step.mark === value ? 'none' : value }))

  const pausePreview = () => {
    if (state.screen === 'preview' && big.playing) {
      big.pause()
      refreshPlayButton()
    }
  }

  const text = h('input', {
    class: 'input',
    value: step.comment,
    'aria-label': 'Comment',
    'data-keep': 'comment',
    onfocus: pausePreview,
  })
  text.addEventListener('input', () => {
    // The window is not drawn again while typing, so the names of merged steps are changed by hand.
    update(edit(state.doc!, step.id, { comment: text.value }), false)
    document.querySelectorAll(`[data-name="${step.id}"]`).forEach((e) => {
      e.textContent = label(state.doc!, currentStep()!)
    })
  })
  return h(
    'div',
    { class: 'pair' },
    h('label', {}, h('span', { class: 'label' }, 'Add text:'), text),
    h(
      'div',
      {},
      h('span', { class: 'label' }, 'Choose indicator type:'),
      h(
        'div',
        { class: 'segments' },
        mark('circle', icons.circle, 'Circle'),
        mark('box', icons.box, 'Box'),
        mark('arrow', icons.arrow, 'Arrow'),
        mark('none', icons.none, 'None'),
      ),
    ),
  )
}

/** The four indicators, None, and the checkbox for the numbers. */
function measureSettings(step: Step, change: Edit) {
  const { measure } = step

  const kind = (key: keyof MeasureTypes, svg: string, name: string) =>
    toggle(svg, name, measure[key], () => change({ measure: { ...measure, [key]: !measure[key] } }))

  const none = !Object.values(measure).some(Boolean)
  return h(
    'div',
    {},
    h('span', { class: 'label' }, 'Choose type of indicators to display:'),
    h(
      'div',
      { class: 'toggles' },
      kind('distance', icons.measure, 'Distance'),
      kind('outline', icons.outline, 'Outline'),
      kind('area', icons.fill, 'Area'),
      kind('guide', icons.guide, 'Guides'),
      toggle(icons.none, 'None', none, () => change({ measure: NO_MEASURE }), 'No measurement indicators'),
    ),
    checkbox('Show measurement numbers', step.numbers, (numbers) => change({ numbers })),
  )
}
