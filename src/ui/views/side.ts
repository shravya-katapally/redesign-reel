/** “Style Animations”, the panel beside the window, with its pickers below the fields (2g to 2o on the Screens page). */
import { COLOR_FORMATS, colorText, sameColor, toHex } from '../../shared/color.ts'
import type { LibraryColor } from '../../shared/messages.ts'
import { backing } from '../../shared/steps.ts'
import { edit } from '../../shared/store.ts'
import type { Background, InkStyle, RGB } from '../../shared/types.ts'
import { h } from '../dom.ts'
import { isDropping, startDropper, stopDropper } from '../dropper.ts'
import { colorPicker } from '../pickers/color-picker.ts'
import { fontPicker } from '../pickers/font-picker.ts'
import { stylePanel } from '../pickers/style-panel.ts'
import { big, small } from '../playback.ts'
import { forgetSize, render, update } from '../render.ts'
import { currentStep, picker, send, state } from '../state.ts'

/** `final` is false while the user is still dragging in a picker. */
function changeStyle(patch: Partial<InkStyle>, final = true) {
  update(edit(state.doc!, state.selected, { style: { ...currentStep()!.style, ...patch } }), final)
}

/** Changes the background in both previews. */
function changeBackground(patch: Partial<Background>, final = true) {
  state.settings = { ...state.settings, background: { ...state.settings.background, ...patch } }
  for (const player of [small, big]) {
    player.back = backing(state.settings.background)
    player.draw()
  }
  if (final) render()
}

/** The panel and its open picker. Null when it is closed. */
export function sideView(): HTMLElement | null {
  const step = currentStep()
  const { background } = state.settings
  const open = state.style
  if (!open || !step || !(state.screen === 'changes' || state.screen === 'preview')) return null

  const closePicker = () => {
    state.style = 'panel'
    render()
  }

  // Clicking a field again closes its picker.
  const toggle = (which: 'font' | 'color' | 'back') => () => {
    state.style = open === which ? 'panel' : which
    // Asked again every time, so new fonts, color styles and variables show up. The old list stays until the answer comes.
    if (which === 'font') {
      picker.fontTop = null
      send({ type: 'fonts' })
    } else send({ type: 'colors' })
    if (which === 'back' && background.transparent) changeBackground({ transparent: false }, false)
    render()
  }

  return h(
    'aside',
    { class: 'side', 'data-keep': 'side' },
    stylePanel(step.style, background, open === 'panel' ? null : open, {
      font: toggle('font'),
      color: toggle('color'),
      back: toggle('back'),
      close: () => {
        state.style = null
        render()
      },
      changeStyle,
      setTransparent: (transparent) => {
        if (transparent && open === 'back') state.style = 'panel'
        changeBackground({ transparent })
      },
    }),
    open === 'font' && fontPicker(step.style, changeStyle, closePicker),
    open === 'color' && colorPicker(step.style, changeStyle, closePicker, toggleDropper),
    open === 'back' && colorPicker(background, changeBackground, closePicker, toggleDropper),
  )
}

// --- Eyedropper -----------------------------------------------------------------------------------------------

/** Puts a color where its picker is open. */
function putColor(patch: Pick<InkStyle, 'color' | 'link'>) {
  if (state.style === 'back') changeBackground({ ...patch, transparent: false })
  else if (state.style === 'color') changeStyle(patch)
}

/** The opacity stays. */
function putPicked(color: RGB) {
  const old = state.style === 'back' ? state.settings.background.color : currentStep()!.style.color
  putColor({ color: { ...color, a: old.a }, link: undefined })
}

/** A style or variable stays linked, so later changes to it carry over (rule 18d). */
export const putLinked = ({ kind, id, name, color }: LibraryColor) =>
  putColor({ color, link: { kind, id, name } })

/** Turns the eyedropper on or off, and connects it to the open color picker. */
function toggleDropper() {
  if (isDropping()) {
    stopDropper()
    return
  }
  // The picture stands still while a color is being picked.
  const playing = [small, big].filter((p) => p.playing)
  playing.forEach((p) => p.pause())
  picker.dropping = true
  startDropper({
    previews: [small.canvas, big.canvas],
    text: (c) => colorText(c, picker.format),
    nextFormat: () => {
      picker.format = COLOR_FORMATS[(COLOR_FORMATS.indexOf(picker.format) + 1) % COLOR_FORMATS.length]!
      render()
    },
    named: (c) => picker.colors?.find((q) => sameColor(q.color, c)),
    pick: (color, { link, create }) => {
      if (create) send({ type: 'create-variable', color, name: toHex(color) })
      else if (link) putLinked(link)
      else putPicked(color)
    },
    ended: () => {
      picker.dropping = false
      send({ type: 'dropper', on: false })
      if (state.screen === 'changes' || state.screen === 'preview') playing.forEach((p) => p.play())
      render()
    },
    closed: () => {
      forgetSize()
      render()
    },
  })
  send({ type: 'dropper', on: true, scale: Math.max(1, devicePixelRatio || 1) })
  render()
}
