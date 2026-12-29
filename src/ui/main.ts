/**
 * Start of the plugin window. It shows everything the user sees, but cannot touch the Figma file. The plugin
 * (src/plugin/main.ts) does that, and both sides talk with messages (src/shared/messages.ts).
 */
import './style.css'
import type { ToUi } from '../shared/messages.ts'
import { newDoc } from '../shared/store.ts'
import type { Comparison, RGBA } from '../shared/types.ts'
import { Album, toBitmap } from './album.ts'
import { windowConfetti } from './confetti.ts'
import { placeScene, prepareScene } from './dropper.ts'
import { makeFile, saveFile } from './files.ts'
import { redrawFull } from './fullscreen.ts'
import { big, letters, small } from './playback.ts'
import { go, render } from './render.ts'
import { lessMotion, picker, send, state } from './state.ts'
import { useSharpAlbum } from './views/full.ts'
import { exportAs, refreshPlayButton, togglePlay } from './views/preview.ts'
import { openAbout } from './views/select.ts'
import { putLinked } from './views/side.ts'

window.onmessage = async (event: MessageEvent) => {
  const m = event.data?.pluginMessage as ToUi | undefined
  if (m && (await receive(m))) render()
}

/** Takes in one message. True when the window has to be drawn again. */
async function receive(m: ToUi): Promise<boolean> {
  switch (m.type) {
    // 1. Select Frames
    case 'selection':
      state.usable = m.usable
      state.found = m.found
      if (!m.found) state.about = false
      return state.screen === 'select'
    case 'frames':
      state.before = m.before
      state.after = m.after
      state.editing = m.editing
      return state.screen === 'select'
    case 'compared':
      await openComparison(m)
      return false
    case 'compare-failed':
      go('select')
      return false

    // Previews
    case 'sharp':
      useSharpAlbum(await Album.open(m.pictures, m.images))
      return false
    case 'letters':
      for (const word of m.words)
        letters.set(word.id, { word, scale: m.scale, image: await toBitmap(word.png) })
      small.draw()
      big.draw()
      redrawFull()
      return false

    // Fonts and colors
    case 'fonts': {
      const isNew = picker.fonts?.length !== m.families.length
      picker.fonts = m.families
      return isNew
    }
    case 'faces':
      for (const { name, svg } of m.faces) picker.faces.set(name, svg)
      picker.onFaces?.(m.faces.map((f) => f.name))
      return false
    case 'colors':
      picker.colors = m.colors
      return true
    case 'variable-created':
      picker.colors = [...(picker.colors ?? []), m.made]
      putLinked(m.made)
      return false
    case 'scene':
      if (await prepareScene(m)) send({ type: 'dropper-ready' })
      return false
    case 'scene-at':
      placeScene(m)
      return false

    // The finished animation
    case 'progress':
      state.progress = { step: m.step, of: m.of }
      return true
    case 'opened':
      state.version = m.version
      state.from = m.from
      state.file = m.file ?? null
      state.exporting = null
      go('ready')
      if (!m.again && !lessMotion.matches) windowConfetti()
      return false
    case 'open-failed':
      go('preview')
      big.pause()
      refreshPlayButton()
      return false
    case 'exported':
      saveFile(m.bytes, m.name, m.format)
      return true
    case 'film':
      return makeFile(m)
    case 'export-failed':
      state.exporting = null
      return true
    case 'export-again':
      exportAs(m.format, m.again)
      return false
    case 'clock':
      send({ type: 'clock', when: timeNow() })
      return false
  }
}

/** The date and time as the user's computer writes them, such as “Dec 27, 2026, 10:05 AM”. */
function timeNow(): string {
  const text = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(),
  )
  // Some languages use special spaces that look odd in a layer name.
  return text.replace(/\s/g, ' ')
}

/** Opens “2. Changes”, with new steps or with the saved ones of an animation that is edited again. */
async function openComparison({ cmp, pictures, images, again }: Extract<ToUi, { type: 'compared' }>) {
  small.album = big.album = await Album.open(pictures, images)
  const doc = again ? { cmp: again.cmp, steps: again.steps, own: again.own } : newDoc(cmp)
  if (again) state.settings = again.settings
  state.doc = doc
  state.selected = doc.steps[0]!.id
  picker.pageColors = colorsIn(cmp)
  picker.usedFonts = fontsIn(cmp)
  go('changes')
}

/** Every layer of both frames. */
const snapsIn = (cmp: Comparison) =>
  Object.values(cmp.layers)
    .flatMap((l) => [l.b, l.a])
    .filter((s) => !!s)

/** The colors in the chosen frames, for “On this page” in the color picker. */
function colorsIn(cmp: Comparison): RGBA[] {
  const colors = new Map<string, RGBA>()
  for (const s of snapsIn(cmp))
    for (const { key, color } of [...s.fills, ...s.strokes]) if (color) colors.set(key, color)
  return [...colors.values()]
}

/** The fonts in the chosen frames, for the filter in the font picker. */
function fontsIn(cmp: Comparison): string[] {
  const fonts = snapsIn(cmp)
    .map((s) => s.text?.family)
    .filter((f) => !!f && f !== 'mixed')
  return [...new Set(fonts as string[])]
}

addEventListener('keydown', (e) => {
  const target = e.target as HTMLElement
  if (e.key === 'Escape' && state.about) openAbout(false)
  else if (e.key === 'Escape' && state.style) {
    // First the open picker, then the side panel.
    state.style = state.style === 'panel' ? null : 'panel'
    render()
  } else if (e.key === ' ' && state.screen === 'preview' && !target.matches?.('input, button')) {
    e.preventDefault()
    togglePlay()
  }
})

render()
send({ type: 'ready' })
