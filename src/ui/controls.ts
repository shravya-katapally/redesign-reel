/** Small building blocks that several screens share. They look like Figma's own controls. */
import { changeIcon } from './change-icon.ts'
import { h, icon } from './dom.ts'
import { icons } from './icons.ts'
import { isMerged } from '../shared/steps.ts'
import type { Doc } from '../shared/store.ts'
import type { Step } from '../shared/types.ts'

type Off = { disabled?: boolean }

/** A normal button with text. */
export const button = (text: string, kind: 'primary' | 'secondary', onclick: () => void, off: Off = {}) =>
  h('button', { class: `btn ${kind}`, onclick, ...off }, text)

/** Text with an icon after it, without a border. */
export const textButton = (text: string, svg: string, onclick: () => void, off: Off = {}) =>
  h('button', { class: 'textbtn', onclick, ...off }, text, icon(svg))

/** The arrow in the header that goes one screen back. */
export const backButton = (onclick: () => void) =>
  h('button', { class: 'iconbtn', 'aria-label': 'Back', onclick }, icon(icons.back))

/** Takes the place of a 24 px icon, so nothing in the button moves. */
export const spinner = (label: string) =>
  h('span', { class: 'icon wait', role: 'status', 'aria-label': label }, h('span', { class: 'spinner' }))

/** The title of a screen, with an optional button on either side. */
export const header = (title: string, left?: Node | null, right?: Node | null) =>
  h('header', { class: `header${left ? ' has-back' : ''}` }, left, h('h1', {}, title), right)

/** The buttons at the bottom of a screen. */
export const footer = (...children: (Node | false)[]) => h('footer', { class: 'footer' }, ...children)

/** `keep` holds the keyboard focus when the window is drawn again. */
export const checkbox = (
  text: string,
  on: boolean,
  change: (on: boolean) => void,
  { disabled, keep }: Off & { keep?: string } = {},
) =>
  h(
    'button',
    {
      class: 'check',
      role: 'checkbox',
      'aria-checked': String(on),
      disabled,
      'data-keep': keep,
      onclick: () => change(!on),
    },
    h('span', { class: 'tick' }, on && icon(icons.check)),
    text,
  )

/** A button with only an icon that can be on or off. */
export const toggle = (svg: string, name: string, on: boolean, onclick: () => void, label = name) =>
  h(
    'button',
    { class: on ? 'on' : '', title: name, 'aria-label': label, 'aria-pressed': String(on), onclick },
    icon(svg),
  )

/** The icon of a step. For a single change, it shows what kind of change it is. */
export function stepIcon(doc: Doc, s: Step): HTMLElement {
  if (isMerged(s)) return changeIcon('merged')
  const change = doc.cmp.changes.find((c) => c.id === s.changes[0])!
  return changeIcon(change.kind, change.kinds)
}
