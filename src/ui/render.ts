/** Draws the window from the state, and goes from screen to screen. */
import type { Doc } from '../shared/store.ts'
import { WINDOW } from '../shared/window.ts'
import { h } from './dom.ts'
import { isDropping, isOverCanvas, stopDropper } from './dropper.ts'
import { closeFull, isFull } from './fullscreen.ts'
import { closeMenu } from './menu.ts'
import { askLetters, big, drawTime, loadBig, loadSmall, replay, small } from './playback.ts'
import { picker, send, state, type Screen } from './state.ts'
import { changesView } from './views/changes.ts'
import { creatingView, readyView } from './views/finish.ts'
import { mergeView } from './views/merge.ts'
import { previewView, refreshPlayButton } from './views/preview.ts'
import { selectView } from './views/select.ts'
import { sideView } from './views/side.ts'

/** The function that draws each screen. */
const VIEWS: Record<Screen, () => (Node | null | false)[]> = {
  select: selectView,
  comparing: selectView,
  changes: changesView,
  merge: mergeView,
  preview: previewView,
  creating: creatingView,
  ready: readyView,
}

/** Three and a half rows. The list of changes does not get shorter than this. */
const SHORTEST_LIST = 108

/** Everything is drawn in here. */
const app = document.getElementById('app')!

/** Goes to a screen, and stops whatever was open or playing. */
export function go(screen: Screen) {
  closeFull()
  stopDropper()
  closeMenu()
  small.pause()
  big.pause()
  state.about = false
  state.screen = screen
  tallest = 0
  // The side panel stays open between 2. Changes and 3. Preview.
  if (state.style) state.style = screen === 'changes' || screen === 'preview' ? 'panel' : null
  if (screen === 'preview') {
    big.time = 0
    loadBig()
    big.play()
  }
  render()
  if (screen === 'changes' || screen === 'merge') loadSmall(true)
  askLetters()
}

/** Puts an edited list in place. Without `redraw`, only the preview changes, so a text field keeps its cursor. */
export function update(doc: Doc, redraw = true) {
  state.doc = doc
  if (!doc.steps.some((s) => s.id === state.selected)) state.selected = doc.steps[0]?.id ?? ''
  if (redraw) render()
  replay()
}

// --- When to draw ------------------------------------------------------------------------------------------
// While playing, the window is drawn again at every step. That must not happen in the middle of a click or a drag,
// because the pressed button would be replaced and the click would get lost.

/** Something is being dragged. */
let dragging = false

/** A mouse button is down. */
let pressed = false

/** A draw was asked for in the meantime. */
let waiting = false

/** Draws now if a draw was put off. */
const drawIfWaiting = () => {
  if (!dragging && !pressed && waiting) {
    waiting = false
    render()
  }
}

/** Drags call this at the start and at the end. */
export const hold = (on: boolean) => {
  dragging = on
  drawIfWaiting()
}

/** Whether something is being dragged. */
export const isHeld = () => dragging

/** A moment later than the event itself, so the click that belongs to it still arrives. */
const release = () =>
  setTimeout(() => {
    pressed = false
    drawIfWaiting()
  }, 0)

addEventListener(
  'pointerdown',
  () => {
    pressed = true
  },
  true,
)
for (const event of ['pointerup', 'pointercancel', 'blur']) addEventListener(event, release, true)

/** The window is being drawn right now. */
let drawing = false

/** Another draw was asked for while drawing. */
let again = false

/**
 * Draws the window. Call it after every change of the state. Replacing a field that has unsaved typing makes it
 * save, which asks for another draw. That one waits its turn.
 */
export function render() {
  if (dragging || pressed) {
    waiting = true
    return
  }
  if (drawing) {
    again = true
    return
  }
  drawing = true
  try {
    draw()
  } finally {
    drawing = false
  }
  if (again) {
    again = false
    render()
  }
}

/** Builds the whole window again from the state. */
function draw() {
  // The eyedropper belongs to an open color picker.
  const pickingColor = (state.style === 'color' || state.style === 'back') && picker.tab === 'custom'
  if (isDropping() && !pickingColor) {
    stopDropper()
    return
  }

  const putFocusBack = rememberFocus()
  const scrollBack = rememberScroll()
  const main = h('div', { class: 'main' }, ...VIEWS[state.screen]().filter((n): n is Node => !!n))
  const side = sideView()
  app.replaceChildren(...(side ? [side, main] : [main]))
  if (state.screen === 'preview') {
    refreshPlayButton()
    drawTime()
  }
  fitWindow(main, side)
  scrollBack()
  showSelectedRow(main)
  putFocusBack()
}

// --- Size of the window ---------------------------------------------------------------------------------------

/** The size that was last asked for. */
let size = ''

/** “3. Preview” keeps its largest height, so it does not jump while playing. */
let tallest = 0

/** The next draw asks for its size again, even when it is the same. */
export const forgetSize = () => {
  size = ''
}

/**
 * The window asks for the height its content needs. Figma may give less, so the list shrinks first and then
 * the settings scroll. The header, preview, timeline and footer always stay in view (rule 17).
 */
function fitWindow(main: HTMLElement, side: HTMLElement | null) {
  const list = main.querySelector<HTMLElement>('[data-list]')
  if (list) list.style.minHeight = `${Math.min(SHORTEST_LIST, list.offsetHeight)}px`
  let height = Math.ceil(main.getBoundingClientRect().height)
  if (state.screen === 'preview') height = tallest = Math.max(tallest, height)
  // The side panel is as tall as the window, and makes a short window taller when a picker needs the room.
  if (side)
    height = Math.max(
      height,
      [...side.children].reduce((sum, e) => sum + (e as HTMLElement).offsetHeight, 0),
    )
  const limit = `min(${height}px, 100vh)`
  main.style.minHeight = limit
  if (side) side.style.height = limit
  main.classList.add('fit')

  const width = WINDOW.width + (side?.offsetWidth ?? 0)
  if (isFull() || isOverCanvas()) return
  if (size === `${width}x${height}` && innerHeight >= height) return
  size = `${width}x${height}`
  send({ type: 'resize', width, height })
}

// --- What stays the same when everything is drawn again ----------------------------------------------------------
// Elements with `data-keep` keep their scroll position and the keyboard focus. Others are found by their label.

const kept = (key: string | undefined) => document.querySelector<HTMLElement>(`[data-keep="${key}"]`)

/** Returns a function that puts all scroll positions back. */
function rememberScroll(): () => void {
  const places = [...document.querySelectorAll<HTMLElement>('[data-keep]')]
    .filter((e) => e.scrollTop || e.scrollLeft)
    .map((e) => [e.dataset.keep, e.scrollTop, e.scrollLeft] as const)
  return () => {
    for (const [key, top, left] of places) {
      const e = kept(key)
      if (e) {
        e.scrollTop = top
        e.scrollLeft = left
      }
    }
  }
}

/** Returns a function that puts the keyboard focus and the text cursor back. */
function rememberFocus(): () => void {
  const active = document.activeElement as HTMLElement | null
  const key = active?.dataset?.keep
  const label = active?.getAttribute('aria-label')
  const cursor =
    active instanceof HTMLInputElement ? ([active.selectionStart, active.selectionEnd] as const) : null

  const withLabel = () =>
    [...document.querySelectorAll<HTMLElement>('[aria-label]')].find(
      (e) => e.getAttribute('aria-label') === label,
    )

  return () => {
    const next = key ? kept(key) : label && withLabel()
    if (!next || next === document.activeElement) return
    next.focus({ preventScroll: true })
    if (cursor)
      try {
        ;(next as HTMLInputElement).setSelectionRange(...cursor)
      } catch {
        /* not a text field */
      }
  }
}

/** The row that was last brought into view. */
let shownRow = ''

/** The selected change stays in view, but only a new selection moves the list (rule 7a). */
function showSelectedRow(main: HTMLElement) {
  const list = main.querySelector<HTMLElement>('[data-list]')
  const chosen = `${state.screen}|${state.selected}|${state.doc?.steps.findIndex((s) => s.id === state.selected)}`
  const row =
    list &&
    chosen !== shownRow &&
    list.querySelector<HTMLElement>(state.screen === 'merge' ? '[aria-checked=true]' : '.on')
  shownRow = chosen
  if (!list || !row) return
  const r = row.getBoundingClientRect()
  const box = list.getBoundingClientRect()
  if (r.top < box.top) list.scrollTop += r.top - box.top
  else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom
}
