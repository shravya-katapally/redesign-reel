/**
 * Shows a preview as large as the plugin window can get (rule 18h). It lies over the normal window,
 * which stays as it is underneath, so closing it brings everything back exactly.
 */
import { clamp } from '../shared/geometry.ts'
import type { Plan } from '../shared/timeline.ts'
import type { Comparison, RGBA } from '../shared/types.ts'
import type { Album } from './album.ts'
import { h, icon } from './dom.ts'
import { icons } from './icons.ts'
import { Player, type Letters, type Range } from './player.ts'

/** What to play, and what to tell the rest of the window. */
export interface Show {
  cmp: Comparison
  plan: Plan
  album: Album | null
  back: RGBA
  letters: Letters
  /** Only this part plays, for one change. */
  range?: Range
  time: number
  playing: boolean
  /** The text at the end of the bar. */
  nameAt: (t: number) => string
  /** Tells how sharp the layer pictures should be for this size. */
  onSize: (scale: number) => void
  onClose: (time: number) => void
}

/** How far the arrow keys move, in seconds. */
const SKIP: Record<string, number> = { ArrowLeft: -0.5, ArrowRight: 0.5 }

/** The large preview, while it is open. */
let shown: { close: () => void; sharpen: (album: Album) => void; redraw: () => void } | null = null

/** Whether the large preview is open. */
export const isFull = () => !!shown

/** Closes it. Safe to call when it is not open. */
export const closeFull = () => shown?.close()

/** Draws it again, for example when handwriting has arrived. */
export const redrawFull = () => shown?.redraw()

/** Replaces the layer pictures by sharper ones. */
export const sharpenFull = (album: Album) => shown?.sharpen(album)

/** Seconds as minutes and seconds, such as “01:05”. */
const clock = (t: number) => [t / 60, t % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':')

/** Opens the large preview, with its own buttons and keys. */
export function openFull(o: Show) {
  if (shown) return
  const app = document.getElementById('app')!
  const focused = document.activeElement as HTMLElement | null
  const { start, end } = o.range ?? { start: 0, end: o.plan.duration }
  const length = Math.max(0.01, end - start)
  const film = new Player(16, 16)
  film.album = o.album
  film.back = o.back
  film.letters = o.letters
  film.load(o.cmp, o.plan, o.range)

  const play = h('button', { class: 'iconbtn', onclick: () => toggle() })
  const time = h('span', { class: 'time wide' })
  const name = h('span', { class: 'muted grow cut' })
  const done = h('i')
  const knob = h('b')
  const bar = h(
    'div',
    {
      class: 'seek',
      role: 'slider',
      tabindex: '0',
      'aria-label': 'Position',
      'aria-valuemin': '0',
      'aria-valuemax': String(Math.round(length)),
    },
    done,
    knob,
  )
  const exit = h(
    'button',
    { class: 'iconbtn', title: 'Exit fullscreen', 'aria-label': 'Exit fullscreen', onclick: () => close() },
    icon(icons.collapse),
  )
  const stage = h('div', { class: 'fullstage' }, film.canvas)
  const box = h(
    'div',
    { class: 'full', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Fullscreen preview' },
    stage,
    h('div', { class: 'fullbar' }, play, time, bar, name, exit),
  )

  /** Shows pause while playing, and play while paused. */
  const refreshPlay = () => {
    play.replaceChildren(icon(film.playing ? icons.pause : icons.play))
    play.setAttribute('aria-label', film.playing ? 'Pause' : 'Play')
  }

  /** Plays or pauses. */
  const toggle = () => {
    if (film.playing) film.pause()
    else film.play()
    refreshPlay()
  }

  film.onTick = () => {
    const t = Math.max(0, film.time - start)
    const place = `${Math.min(1, t / length) * 100}%`
    // One change is only a few seconds long, so it shows tenths.
    time.textContent =
      length < 10 && o.range ? `${t.toFixed(1)}s / ${length.toFixed(1)}s` : `${clock(t)} / ${clock(length)}`
    done.style.width = place
    knob.style.left = place
    bar.setAttribute('aria-valuenow', String(Math.round(t)))
    bar.setAttribute('aria-valuetext', time.textContent)
    const text = o.nameAt(film.time)
    if (name.textContent !== text) name.textContent = text
  }

  /** As large as the window allows, in the shape of the film. */
  const fit = () => {
    const w = stage.clientWidth
    const height = stage.clientHeight
    if (w < 20 || height < 20) return
    const k = Math.min(w / o.plan.stage.w, height / o.plan.stage.h)
    film.resize(Math.floor(o.plan.stage.w * k), Math.floor(o.plan.stage.h * k))
    o.onSize(k * Math.max(1, ...o.plan.camera.s.map((q) => q.v)) * Math.max(1, devicePixelRatio || 1))
  }

  bar.addEventListener('pointerdown', (down) => {
    const wasPlaying = film.playing
    film.pause()
    bar.setPointerCapture(down.pointerId)

    const seek = (e: PointerEvent) => {
      const r = bar.getBoundingClientRect()
      film.seek(start + clamp((e.clientX - r.left) / r.width, 0, 1) * length)
    }

    seek(down)
    refreshPlay()

    const stop = () => {
      bar.removeEventListener('pointermove', seek)
      if (wasPlaying && shown) film.play()
      refreshPlay()
    }

    bar.addEventListener('pointermove', seek)
    for (const event of ['pointerup', 'pointercancel']) bar.addEventListener(event, stop, { once: true })
  })

  /** Space plays and pauses, the arrows move through the film, Tab stays inside, and Esc closes. */
  const onKey = (e: KeyboardEvent) => {
    // Nothing reaches the window underneath.
    e.stopPropagation()
    const skip = SKIP[e.key]
    if (e.key === 'Escape') close()
    else if (skip) {
      film.pause()
      film.seek(film.time + skip)
      refreshPlay()
    } else if (e.key === ' ' && !(e.target as HTMLElement).matches?.('button')) toggle()
    else if (e.key === 'Tab') {
      const stops = [play, bar, exit]
      const at = stops.indexOf(document.activeElement as HTMLButtonElement)
      stops[(at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length]!.focus()
    } else return
    e.preventDefault()
  }

  /** Puts everything back as it was. */
  const close = () => {
    film.pause()
    removeEventListener('resize', fit)
    removeEventListener('keydown', onKey, true)
    box.remove()
    app.inert = false
    shown = null
    o.onClose(film.time)
    if (focused?.isConnected) focused.focus({ preventScroll: true })
  }

  shown = {
    close,
    redraw: () => film.draw(),
    sharpen: (album) => {
      film.album = album
      film.draw()
    },
  }
  app.inert = true
  document.body.append(box)
  addEventListener('resize', fit)
  addEventListener('keydown', onKey, true)
  fit()
  film.seek(clamp(o.time, start, end))
  if (o.playing) film.play()
  refreshPlay()
  play.focus({ preventScroll: true })
}
