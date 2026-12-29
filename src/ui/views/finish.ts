/** “Creating your animation” and “Your animation is ready!” (4a and 4b on the Screens page). */
import { brand } from '../../shared/brand.ts'
import type { Format } from '../../shared/messages.ts'
import { button, footer, header, spinner } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { go } from '../render.ts'
import { send, state } from '../state.ts'
import { exportAs } from './preview.ts'

/** The progress bar while the animated frame is made. */
export function creatingView() {
  const { step, of } = state.progress
  const bar = h('i')
  bar.style.width = `${Math.max(8, (step / of) * 100)}%`
  return [
    header('Creating your animation'),
    h(
      'main',
      { class: 'content', 'aria-live': 'polite' },
      h('div', { class: 'bar' }, bar),
      h('p', { class: 'muted' }, `Adding step ${step} of ${of}`),
    ),
    footer(
      h('span', { class: 'spinner' }),
      button('Creating', 'primary', () => {}, { disabled: true }),
    ),
  ]
}

/** The last screen. When the file was already there, it can be exported once more (rule 34d). */
export function readyView() {
  const busy = !!state.exporting
  const mode = (svg: string, on = false) => h('span', { class: on ? 'on' : '' }, icon(svg))

  /** Starts again with two empty fields. */
  const chooseNew = () => {
    send({ type: 'clear', slot: 'before' })
    send({ type: 'clear', slot: 'after' })
    state.doc = null
    go('select')
  }

  return [
    header('🎉 Your animation is ready!'),
    h(
      'main',
      { class: 'content' },
      state.from
        ? h(
            'p',
            { class: 'muted' },
            `Saved as v${state.version} in a new frame. v${state.from} is still next to it.`,
          )
        : h(
            'p',
            { class: 'muted' },
            'The ',
            h('b', {}, brand.outputPageName),
            ' page is open and your frame is selected.',
          ),
      // A picture of the switch in Figma's own toolbar, not a button (rule 35a).
      h(
        'div',
        { class: 'hint' },
        h(
          'div',
          { class: 'modes', 'aria-hidden': 'true' },
          mode(icons.modeDraw),
          mode(icons.modeDesign),
          mode(icons.modeMotion, true),
          mode(icons.modeDev),
        ),
        h('p', {}, 'Click ', h('b', {}, 'Motion'), ' in the toolbar to edit your animation.'),
      ),
      state.file && exportAgain(state.file),
    ),
    footer(
      button('Choose New Frames', 'primary', chooseNew, { disabled: busy }),
      button('Done', 'secondary', () => send({ type: 'close' }), { disabled: busy }),
    ),
  ]
}

/** For someone who lost a file that was exported before (rule 34d). */
const exportAgain = (format: Format) =>
  h(
    'div',
    { class: 'setting lost' },
    h('span', { class: 'muted' }, 'Need the file again?'),
    h(
      'button',
      {
        class: 'use lead',
        disabled: !!state.exporting,
        'data-keep': 'export-again',
        onclick: () => exportAs(format, true),
      },
      state.exporting ? spinner(`Exporting ${format}`) : icon(icons.download),
      `Export ${format}`,
    ),
  )
