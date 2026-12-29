/** “3. Preview” (3a to 3f on the Screens page): the whole film, its timeline and the export settings. */
import type { Format } from '../../shared/messages.ts'
import { backing } from '../../shared/steps.ts'
import { label, move, reordered, resetOrder } from '../../shared/store.ts'
import type { Plan } from '../../shared/timeline.ts'
import type { Background, Comparison, ExportSettings, Step } from '../../shared/types.ts'
import { WINDOW } from '../../shared/window.ts'
import { backButton, checkbox, footer, spinner } from '../controls.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { openMenu, select } from '../menu.ts'
import { big, film, jumpTo, loadBig, tileAt, timeline, TIMELINE_START } from '../playback.ts'
import { go, hold, render } from '../render.ts'
import { sortable } from '../sortable.ts'
import { currentJob, currentStep, lessMotion, send, state } from '../state.ts'
import { fullscreenButton } from './full.ts'
import { settingsPanel } from './settings.ts'

/** The names in the Speed menu (rule 18). */
const SPEEDS = [
  { value: 0.5, label: '0.5x · Slow' },
  { value: 1, label: '1.0x · Normal' },
  { value: 1.5, label: '1.5x · Fast' },
  { value: 2, label: '2.0x · Faster' },
] as const

/** The names in the Output size menu. */
const SIZES = [
  { value: 'auto', label: 'Auto' },
  { value: '16:9', label: '16:9' },
  { value: '1:1', label: '1:1' },
  { value: '9:16', label: '9:16' },
] as const

/** The formats in the Export menu. */
const FORMATS: Format[] = ['GIF', 'MP4', 'WebM']

/** The whole screen, from top to bottom. */
export function previewView() {
  const step = currentStep()!
  return [
    h(
      'header',
      { class: 'header has-back tall' },
      backButton(() => go('changes')),
      h('h1', {}, '3. Preview'),
    ),
    h('div', { class: 'screen' }, big.canvas, fullscreenButton(true)),
    controls(step),
    timelineView(step),
    h(
      'div',
      { class: 'body', 'data-keep': 'body-preview' },
      h('section', { class: 'panel' }, ...settingsPanel(step)),
      exportSettings(),
    ),
    footer(
      exportButton(),
      h(
        'button',
        { class: 'btn primary arrow', disabled: !!state.exporting, onclick: openInMotion },
        'Open in Motion',
        icon(icons.arrow),
      ),
    ),
  ]
}

// --- Playing ------------------------------------------------------------------------------------------------

export function togglePlay() {
  if (big.playing) big.pause()
  else big.play()
  refreshPlayButton()
}

/** Shows pause while playing, and play while paused. */
export function refreshPlayButton() {
  const button = document.querySelector<HTMLElement>('.play')
  if (!button) return
  button.replaceChildren(icon(big.playing ? icons.pause : icons.play))
  button.setAttribute('aria-label', big.playing ? 'Pause' : 'Play')
}

/** The steps in the film, without the hidden ones. */
const shownSteps = (): Step[] => film!.tiles.map((t) => state.doc!.steps.find((s) => s.id === t.step)!)

/** Play, the time, the current step, and the length of the film. */
function controls(step: Step) {
  const doc = state.doc!
  const steps = shownSteps()

  const reset = () => {
    state.doc = resetOrder(doc)
    loadBig()
    jumpTo(step.id)
  }

  return h(
    'div',
    { class: 'controls' },
    h('button', { class: 'iconbtn play', onclick: togglePlay }),
    h('span', { class: 'time' }),
    h(
      'span',
      { class: 'muted grow' },
      `Step ${steps.findIndex((s) => s.id === step.id) + 1} of ${steps.length}`,
    ),
    reordered(doc) &&
      h(
        'button',
        { class: 'iconbtn', title: 'Reset order', 'aria-label': 'Reset order', onclick: reset },
        icon(icons.reset),
      ),
    h('span', { class: 'muted' }, `${Math.round(film!.duration)}s`),
  )
}

// --- Timeline -------------------------------------------------------------------------------------------------

/** A tile needs this much room for its handle and number. */
const THINNEST_TILE = 34

/** One tile for every step. Tiles can be clicked and dragged (rules 19 to 25). */
function timelineView(step: Step) {
  const { tiles: spans, duration } = film!
  const doc = state.doc!
  const steps = shownSteps()
  // With many steps the timeline gets wider than the window and scrolls (rule 25).
  const scale = (timeline.scale = Math.max(
    280 / duration,
    THINNEST_TILE / Math.min(...spans.map((t) => t.end - t.start)),
  ))
  const tiles = spans.map((t, i) => {
    const name = label(doc, steps[i]!)
    return h(
      'button',
      {
        class: `tile${t.step === step.id ? ' on' : ''}`,
        title: name,
        'aria-label': `Step ${i + 1}, ${name}. Use Alt and the arrow keys to move`,
        'data-keep': `tile-${t.step}`,
        style: `left:${TIMELINE_START + t.start * scale}px;width:${(t.end - t.start) * scale - 4}px`,
        onclick: () => jumpTo(t.step),
      },
      icon(icons.drag),
      String(i + 1),
    )
  })
  const row = h('div', { class: 'tiles' }, ...tiles)
  sortable(row, tiles, {
    axis: 'x',
    line: true,
    onDrag: hold,
    onDrop: (from, to) => {
      // Hidden steps are not on the timeline, so move next to the tile that was there.
      const placeOf = (s: Step) => doc.steps.findIndex((q) => q.id === s.id)
      state.doc = move(doc, placeOf(steps[from]!), placeOf(steps[to]!))
      loadBig()
      jumpTo(steps[from]!.id)
    },
  })
  const width = Math.max(WINDOW.width, TIMELINE_START + duration * scale + 24)
  return h(
    'div',
    { class: 'track', 'data-keep': 'track' },
    h(
      'div',
      { class: 'long', style: `width:${width}px` },
      ruler(duration, scale),
      row,
      h('i', { class: 'playhead' }),
    ),
  )
}

/** Seconds, with enough space between them. Dragging along it moves through the film. */
function ruler(duration: number, scale: number) {
  const every = [1, 2, 5, 10, 20, 60].find((n) => n * scale >= 26)!
  const marks: Node[] = []
  for (let n = 0; n <= duration - every * 0.4; n += every)
    marks.push(h('span', { class: 'sec', style: `left:${TIMELINE_START + n * scale}px` }, `${n}s`))
  const box = h('div', { class: 'ruler' }, ...marks)
  box.addEventListener('pointerdown', (down) => {
    const seek = (e: PointerEvent) =>
      big.seek((e.clientX - box.getBoundingClientRect().left - TIMELINE_START) / scale)

    big.pause()
    refreshPlayButton()
    hold(true)
    seek(down)
    addEventListener('pointermove', seek)
    addEventListener(
      'pointerup',
      () => {
        removeEventListener('pointermove', seek)
        hold(false)
        const tile = tileAt(big.time)
        if (tile) state.selected = tile.step
        render()
      },
      { once: true },
    )
  })
  return box
}

// --- Export -----------------------------------------------------------------------------------------------------

/** Changes a setting, and stays at the same moment of the same step. */
function changeSettings(patch: Partial<ExportSettings>) {
  const tileOf = () => film!.tiles.find((t) => t.step === state.selected)
  const before = tileOf()
  const part = before ? (big.time - before.start) / (before.end - before.start) : 0
  state.settings = { ...state.settings, ...patch }
  loadBig()
  const after = tileOf()
  if (after) big.seek(after.start + part * (after.end - after.start))
  render()
}

/** Speed, output size and zoom, for the whole video. */
function exportSettings() {
  const { speed, size, zoom } = state.settings

  const setting = (name: string, control: Node) =>
    h('div', { class: 'setting' }, h('span', { class: 'muted' }, name), control)

  return h(
    'section',
    { class: 'panel export' },
    h('h2', {}, 'Export Settings'),
    setting(
      'Speed',
      select<ExportSettings['speed']>('Speed', [...SPEEDS], speed, (v) => changeSettings({ speed: v })),
    ),
    setting(
      'Output size',
      select<ExportSettings['size']>('Output size', [...SIZES], size, (v) => changeSettings({ size: v })),
    ),
    checkbox('Zoom to changes', zoom, (v) => changeSettings({ zoom: v })),
  )
}

/** “Export” with its menu. It shows a spinner while a file is made. */
function exportButton() {
  const busy = state.exporting
  const seeThrough = backing(state.settings.background).a < 1
  const formats = FORMATS.map((f) => ({
    value: f,
    label: f,
    off: f === 'MP4' && seeThrough ? 'Not transparent' : undefined,
  }))
  const button: HTMLButtonElement = h(
    'button',
    {
      class: 'btn secondary lead drop',
      disabled: !!busy,
      'aria-haspopup': 'menu',
      title: 'Save as GIF, MP4 or WebM',
      'data-keep': 'export',
      onclick: () => openMenu(button, formats, null, (f) => exportAs(f)),
    },
    busy ? spinner(`Exporting ${busy}`) : icon(icons.download),
    'Export',
    icon(icons.down),
  )
  return button
}

/** What is being exported. Later edits do not change it. */
export let exported: { cmp: Comparison; plan: Plan; background: Background } | null = null

/** `again` also makes a file that was made before. */
export function exportAs(format: Format, again = false) {
  big.pause()
  state.exporting = format
  exported = { cmp: state.doc!.cmp, plan: film!, background: state.settings.background }
  render()
  send({ type: 'export', job: currentJob(), format, again })
}

/** Builds the animated frame in Figma, and shows the progress. */
function openInMotion() {
  state.progress = { step: 1, of: film!.tiles.length }
  const job = currentJob()
  go('creating')
  send({ type: 'open-in-motion', job, calm: lessMotion.matches })
}
