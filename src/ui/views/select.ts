/** “1. Select Frames” (1a to 1g on the Screens page). */
import type { Found, Picked, Slot } from '../../shared/messages.ts'
import { button, checkbox, footer, header, textButton } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { go, render } from '../render.ts'
import { send, state } from '../state.ts'

/** The names above the two fields. */
const FIELD_NAMES: Record<Slot, string> = { before: 'Frame 1 (Before)', after: 'Frame 2 (After)' }

/** The two fields, the help text, and the checkbox for a selected animation. */
export function selectView() {
  const { found, before, after } = state
  const busy = state.screen === 'comparing'

  const compare = () => {
    go('comparing')
    send({ type: 'compare' })
  }

  const action = state.editing ? 'Edit Animation' : 'Compare'
  return [
    header(
      '1. Select Frames',
      null,
      textButton('Reverse', icons.swap, () => send({ type: 'reverse' }), { disabled: busy }),
    ),
    h(
      'main',
      { class: 'content' },
      h('div', { class: 'frames' }, frameField('before', '1', busy), frameField('after', '2', busy)),
      h(
        'p',
        { class: 'muted' },
        'Layers are matched and animated by name. Renamed layers fade instead of moving smoothly.',
      ),
      found && editRow(found, busy),
    ),
    footer(
      busy && h('span', { class: 'spinner' }),
      button(busy ? 'Comparing...' : action, 'primary', compare, {
        disabled: busy || !before || !after,
      }),
    ),
    ...(found && state.about ? aboutNote() : []),
  ]
}

/** Addresses of pictures that were already shown, so they are not made twice. */
const pictures = new WeakMap<Uint8Array, string>()

/** An address that an image element can show. */
function pictureUrl({ thumb }: Picked): string {
  let url = pictures.get(thumb)
  if (!url)
    pictures.set(thumb, (url = URL.createObjectURL(new Blob([thumb as BlobPart], { type: 'image/png' }))))
  return url
}

/** One field: empty with a button, or a chosen frame with its picture. */
function frameField(slot: Slot, number: string, busy: boolean) {
  const picked = state[slot]
  const name = FIELD_NAMES[slot]
  return h(
    'div',
    { class: 'slot' },
    h(
      'div',
      { class: `thumb ${picked ? 'filled' : 'empty'}` },
      picked ? h('img', { src: pictureUrl(picked), alt: '' }) : icon(icons.frame),
    ),
    h('span', { class: 'badge', 'aria-hidden': 'true' }, number),
    h('span', { class: 'label' }, name),
    picked
      ? h(
          'button',
          {
            class: 'field',
            title: `Remove ${picked.name}`,
            'aria-label': `${name}: ${picked.name}. Remove`,
            disabled: busy,
            onclick: () => send({ type: 'clear', slot }),
          },
          icon(icons.frame),
          h('span', { class: 'name' }, picked.name),
          icon(icons.close),
        )
      : h(
          'button',
          {
            class: 'use',
            'aria-label': `Use selected frame as ${name}`,
            disabled: !state.usable,
            onclick: () => send({ type: 'pick', slot }),
          },
          'Use Selected Frame',
        ),
  )
}

// --- An animation made with the plugin is selected, so it can be edited again (rules 15b to 15e) --------------------

/** The checkbox, and which version it is about. Off when an original frame is missing. */
function editRow({ version, made, missing }: Found, busy: boolean) {
  const names = missing.map((n) => `“${n}”`).join(' and ')
  return h(
    'div',
    { class: 'again' },
    h(
      'div',
      { class: 'line' },
      checkbox('Edit this animation', state.editing, (on) => send({ type: 'edit', on }), {
        disabled: busy || missing.length > 0,
      }),
      h(
        'button',
        {
          class: 'iconbtn',
          'aria-label': 'About editing',
          title: 'About editing',
          'aria-expanded': String(state.about),
          onclick: () => openAbout(!state.about),
        },
        icon(icons.info),
      ),
    ),
    h(
      'p',
      { class: 'muted' },
      missing.length
        ? `${names} ${missing.length > 1 ? 'are' : 'is'} not in this file`
        : `v${version}, made ${made}`,
    ),
  )
}

/** The questions and answers in “Before you edit”. */
const NOTES = [
  ['You get a new version.', 'Your edits are saved in a new frame, such as v2. This one stays as it is.'],
  [
    'Changed the original frames?',
    'They are compared again. Previous settings remain as is and new changes are listed.',
  ],
  ['Deleted an original frame?', 'The animation can only be edited in a file that has both original frames.'],
  ['Edited by hand in Motion?', 'Those edits stay in this frame. They are not added to the new version.'],
] as const

/** Closes with the X, a click outside it, or Esc. */
const aboutNote = () => [
  h('div', { class: 'back', onclick: () => openAbout(false) }),
  h(
    'div',
    { class: 'about', role: 'dialog', 'aria-label': 'Before you edit' },
    h(
      'div',
      { class: 'top' },
      icon(icons.info),
      h('h2', { class: 'grow' }, 'Before you edit'),
      h(
        'button',
        { class: 'iconbtn', 'aria-label': 'Close', onclick: () => openAbout(false) },
        icon(icons.close),
      ),
    ),
    ...NOTES.map(([title, text]) => h('div', {}, h('h2', {}, title), h('p', { class: 'muted' }, text))),
  ),
]

/** Opens or closes “Before you edit”. */
export function openAbout(on: boolean) {
  state.about = on
  render()
  // The keyboard focus goes into the note, and back to its button.
  setTimeout(
    () =>
      document
        .querySelector<HTMLElement>(on ? '.about .iconbtn' : '.again .iconbtn')
        ?.focus({ preventScroll: true }),
    20,
  )
}
