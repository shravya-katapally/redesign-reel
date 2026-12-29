/** The two players: the small preview of one change, and the large preview of the whole film. */
import { asksOf } from '../shared/letters.ts'
import { merge, type Doc } from '../shared/store.ts'
import { plan, type Plan } from '../shared/timeline.ts'
import type { Step } from '../shared/types.ts'
import { WINDOW } from '../shared/window.ts'
import { hasFont } from './has-font.ts'
import { Player, type Letters } from './player.ts'
import { isHeld, render } from './render.ts'
import { currentStep, lessMotion, send, state } from './state.ts'

/** Plays one change, on “2. Changes” and “Merge changes”. */
export const small = new Player(WINDOW.small.w, WINDOW.small.h)

/** Plays the whole film, on “3. Preview”. */
export const big = new Player(WINDOW.large.w, WINDOW.large.h)
small.canvas.className = 'mini'

/** The film in the large preview. */
export let film: Plan | null = null

/**
 * What the small preview is about: the selected change, or on “Merge changes” the ticked ones as one step.
 * Null when there is nothing to play. A hidden change can still be looked at.
 */
export function previewed(): { doc: Doc; step: Step } | null {
  let doc = state.doc
  let step = currentStep()
  if (doc && state.screen === 'merge') {
    if (state.ticked.length < 2) return null
    const before = new Set(doc.steps.map((s) => s.id))
    doc = merge(doc, state.ticked)
    step = doc.steps.find((s) => !before.has(s.id)) ?? null
  }
  if (!doc || !step) return null
  const shown = { ...step, hidden: false }
  return { doc: { ...doc, steps: doc.steps.map((s) => (s.id === shown.id ? shown : s)) }, step: shown }
}

/** Shows the selected change in the small preview. `restart` plays it from its beginning. */
export function loadSmall(restart = false) {
  const now = previewed()
  if (!now) {
    small.pause()
    return
  }
  const { doc, step } = now
  const p = plan(doc.cmp, doc.steps, {
    ...state.settings,
    speed: 1,
    size: 'auto',
    zoom: true,
    view: WINDOW.small,
  })
  const tile = p.tiles.find((t) => t.step === step.id)
  small.load(doc.cmp, p, tile)
  if (restart && tile) small.time = tile.start
  if (lessMotion.matches) small.seek(tile ? tile.start + (tile.end - tile.start) * 0.5 : 0)
  else small.play()
}

/** Makes the film again, and shows it in the large preview. */
export function loadBig() {
  const { cmp, steps } = state.doc!
  film = plan(cmp, steps, state.settings)
  big.load(cmp, film)
}

/** After an edit: whatever is on screen shows the new version. */
export function replay() {
  if (state.screen === 'preview') {
    loadBig()
    drawTime()
  } else if (state.screen === 'changes' || state.screen === 'merge') loadSmall()
  askLetters()
}

/** The step that plays at a moment. */
export const tileAt = (t: number) => film?.tiles.find((q) => t < q.end) ?? film?.tiles[film.tiles.length - 1]

/** Selects a step and shows its start. */
export function jumpTo(id: string) {
  const tile = film?.tiles.find((t) => t.step === id)
  big.pause()
  state.selected = id
  if (tile) big.seek(tile.start + 0.001)
  render()
}

// While playing, the selection follows the film.
big.onTick = () => {
  drawTime()
  const id = tileAt(big.time)?.step
  if (id && id !== state.selected && !isHeld()) {
    state.selected = id
    render()
  }
}

// --- Time and playhead ------------------------------------------------------------------------------------

/** Space before the first second of the timeline. */
export const TIMELINE_START = 16

/** How the timeline is drawn now. `scale` is the number of pixels per second. */
export const timeline = { scale: 40 }

/** Only moves what changes with the time, so the window is not drawn again for every picture. */
export function drawTime() {
  const t = big.time
  const two = (n: number) => String(n).padStart(2, '0')
  const text = document.querySelector('.time')
  const playhead = document.querySelector<HTMLElement>('.playhead')
  if (text)
    text.textContent = `${two(Math.floor(t / 60))}:${two(Math.floor(t % 60))}:${String(Math.floor((t % 1) * 1000)).padStart(3, '0')}`
  if (playhead) playhead.style.left = `${TIMELINE_START + t * timeline.scale}px`
}

// --- Handwriting in fonts that this window does not have, drawn by Figma ------------------------------------

export const letters: Letters = new Map()
small.letters = big.letters = letters

/** The sharpness that was already asked for, by text. */
const asked = new Map<string, number>()

/** Styles that a browser can make by itself, when it has the font. */
const SIMPLE_STYLE = /^(regular|medium|bold)?( ?italic)?$/i

/** Waits for a break in the typing. */
let timer = 0

/** Asks for all handwriting on the screen that is missing or not sharp enough. */
export function askLetters() {
  clearTimeout(timer)
  // Typing and dragging change a lot at once, so wait for a short break.
  timer = window.setTimeout(() => {
    const player = state.screen === 'preview' ? big : small
    const shown = player.shown
    if (!shown) return
    const scale = Math.min(
      6,
      (player.canvas.width / shown.stage.w) * Math.max(1, ...shown.camera.s.map((k) => k.v)),
    )
    const need = asksOf(shown).filter(
      (a) =>
        (!hasFont(a.family) || !SIMPLE_STYLE.test(a.fontStyle)) &&
        Math.max(letters.get(a.id)?.scale ?? 0, asked.get(a.id) ?? 0) < scale * 0.7,
    )
    need.forEach((a) => asked.set(a.id, scale))
    if (need.length) send({ type: 'letters', asks: need, scale })
  }, 200)
}
