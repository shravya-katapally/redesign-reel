/**
 * Turns the list of steps into one film: camera moves, keyframes for every layer, and ink.
 * The preview, the Motion output and the exported files all use this same plan, so they always match.
 */
import { Camera, PREVIEW_WIDTH, type CameraKeys } from './camera.ts'
import { union, type Point, type Rect, type Size } from './geometry.ts'
import { layoutInk } from './ink-layout.ts'
import type { Ink } from './ink.ts'
import { segment, type Key } from './keyframes.ts'
import { measure, type Measured, type Pair } from './measure.ts'
import { settle, State } from './settle.ts'
import type { Change, Comparison, ExportSettings, Layer, Prop, RGBA, Step, Tween } from './types.ts'

/** `before` is the layer from the first frame. `after` is the new version, laid on top of it. */
export type Role = 'before' | 'after'

/** Keyframes for one drawn layer. Positions are relative to the parent, in the frame's own pixels. */
export interface Track {
  layer: string
  role: Role
  x: Key[]
  y: Key[]
  w: Key[]
  h: Key[]
  opacity: Key[]
  looks: { field: Tween['field']; keys: Key<number | RGBA>[] }[]
}

/** The time that one step takes, in seconds. */
interface Tile {
  step: string
  start: number
  end: number
}

/** The whole film. Nothing else is needed to play it or to build it in Motion. */
export interface Plan {
  stage: Size
  screen: Point
  duration: number
  /** Where each step starts and ends, for the timeline. */
  tiles: Tile[]
  camera: CameraKeys
  tracks: Track[]
  inks: Ink[]
}

/** How long each part of a step takes at normal speed, in seconds. */
const TIME = {
  /** Before the first step. */
  lead: 0.5,
  /** The camera moves to the change. */
  pan: 0.35,
  /** The ink is drawn. */
  ink: 0.35,
  /** Time to read it. */
  read: 0.4,
  /** The change itself. */
  act: 0.6,
  /** The ink fades out. */
  out: 0.25,
  /** Between two steps. */
  rest: 0.15,
  /** After the last step. */
  tail: 0.9,
}

/** Makes the film, step by step. */
export function plan(cmp: Comparison, steps: Step[], set: ExportSettings): Plan {
  const root = cmp.layers[cmp.root]!
  const frame: Size = { w: Math.max(root.b!.w, root.a!.w), h: Math.max(root.b!.h, root.a!.h) }
  const camera = new Camera(frame, set)
  const { stage, screen } = camera
  const tracks = new Tracks(cmp)
  const inks: Ink[] = []
  const tiles: Tile[] = []

  const changes = new Map(cmp.changes.map((c) => [c.id, c]))
  const shown = steps.filter((s) => !s.hidden)
  // Changes the user hid are not explained, but they still happen. Otherwise the video would end on a design that
  // does not exist. They play quietly with the last step, or earlier when a layer would end up on top of another.
  const quiet = new Set(cmp.changes.map((c) => c.id))
  for (const step of shown) for (const id of step.changes) quiet.delete(id)

  let state = new State(cmp, new Set())
  let t = TIME.lead
  for (const step of shown) {
    // Where every layer is before and after this step.
    const start = t
    const list = step.changes.flatMap((id) => changes.get(id) ?? [])
    const last = step === shown[shown.length - 1]
    const s0 = state
    const s1 = settle(cmp, new Set([...s0.done, ...list.map((c) => c.id), ...(last ? quiet : [])]), quiet)
    state = s1

    // First the camera moves to the change.
    const inked = (step.comments && !!step.comment.trim()) || step.measurements
    const subject = subjectOf(cmp, step, list, s0, s1, screen)
    const view = camera.viewOf(focusOf(subject, camera.closes), step.style.side === 'right')
    if (view) {
      const pan = camera.closes ? TIME.pan * 1.3 : TIME.pan
      camera.moveTo(view, t, t + pan)
      t += pan
    }

    // Then the ink appears, and there is a moment to read it. Then the change itself, and the ink fades out.
    const inkIn = t
    if (inked) t += TIME.ink + TIME.read
    const act0 = t
    const act1 = t + TIME.act
    t = act1
    if (inked) t += TIME.out
    t += TIME.rest

    tracks.play(
      cmp.changes.filter((c) => s1.done.has(c.id) && !s0.done.has(c.id)),
      s0,
      s1,
      act0,
      act1,
    )

    if (inked) {
      const scale = stage.w / (set.view?.w ?? PREVIEW_WIDTH) / camera.view.s
      inks.push(
        layoutInk(
          {
            step,
            label: list[0]!.label,
            ...subject,
            screen,
            scale,
            frameWidth: frame.w,
            stageHeight: stage.h,
            visible: camera.visible(scale),
            beyond: camera.beyond(step.style.side === 'right'),
          },
          { in: inkIn, act0, act1, out: act1 + TIME.out },
        ),
      )
    }
    tiles.push({ step: step.id, start, end: t })
  }
  // The film ends with the whole frame, like it started.
  if (camera.mustReturn) {
    camera.moveTo(camera.overview(), t, t + TIME.pan * 1.6)
    t += TIME.pan * 1.6
  }

  const film = {
    stage,
    screen,
    duration: t + TIME.tail,
    tiles,
    camera: camera.keys,
    tracks: tracks.all,
    inks,
  }
  return atSpeed(film, set.speed)
}

/** What a step is about, in places on the stage. */
interface Subject {
  /** The changed layers, before and after. */
  before: Rect[]
  after: Rect[]
  /** The spaces that are measured. */
  measured: Measured[]
}

/** Finds the changed layers and the measured spaces of one step. */
function subjectOf(
  cmp: Comparison,
  step: Step,
  list: Change[],
  s0: State,
  s1: State,
  screen: Point,
): Subject {
  const onStage = (r: Rect): Rect => ({ ...r, x: r.x + screen.x, y: r.y + screen.y })
  const pairOnStage = (p: Pair<Rect>): Pair<Rect> => [onStage(p[0]), onStage(p[1])]
  const place = (l: Layer, state: State) => onStage(state.rect(l))
  const layers = list.map((c) => cmp.layers[c.layer]!)
  // In a merged step, only changes that can be measured get a number.
  const toMeasure = step.measurements ? list.filter((c) => c.measurements || list.length === 1) : []
  return {
    // A new layer only has a place after its change, a removed one only before it.
    before: layers.map((l) => place(l, l.status === 'added' ? s1 : s0)),
    after: layers.map((l) => place(l, l.status === 'removed' ? s0 : s1)),
    measured: toMeasure
      .map((c) => measure(cmp, c, s0, s1))
      .map((m) => ({ ...m, target: pairOnStage(m.target), space: pairOnStage(m.space) })),
  }
}

/** The area that the camera has to show. */
function focusOf({ before, after, measured }: Subject, closes: boolean): Rect {
  const focus = union([...before, ...measured.flatMap((m) => m.space)])
  if (!closes) return focus
  // Sideways only the changed layers count. The measured space can be as wide as the frame.
  const { x, w } = union([...before, ...after])
  return { ...union([focus, ...after]), x, w }
}

/** Every time in the plan, divided by the speed. */
function atSpeed(film: Plan, speed: number): Plan {
  const slow = (keys: Key<unknown>[]) =>
    keys.forEach((k) => {
      k.t = Math.round((k.t / speed) * 1000) / 1000
    })
  ;[film.camera.s, film.camera.x, film.camera.y].forEach(slow)
  for (const k of film.tracks) {
    ;[k.x, k.y, k.w, k.h, k.opacity].forEach(slow)
    k.looks.forEach((l) => slow(l.keys))
  }
  for (const i of film.inks) {
    i.in /= speed
    i.act0 /= speed
    i.act1 /= speed
    i.out /= speed
  }
  for (const i of film.tiles) {
    i.start /= speed
    i.end /= speed
  }
  return { ...film, duration: Math.round((film.duration / speed) * 100) / 100 }
}

/** Collects the keyframes of all layers, step by step. */
class Tracks {
  private readonly map = new Map<string, Track>()
  private readonly layers: Layer[]
  /** Where every layer is once everything has played. */
  private readonly end: State

  constructor(private readonly cmp: Comparison) {
    this.layers = Object.values(cmp.layers)
    this.end = new State(cmp, new Set(cmp.changes.map((c) => c.id)))
    // The new version of a redrawn layer waits, invisible, for its own step.
    for (const l of this.layers) {
      if (l.status === 'added' || (l.status === 'both' && l.swap !== 'none'))
        this.of(l, 'after').opacity.push({ t: 0, v: 0, ease: 'move' })
    }
  }

  get all(): Track[] {
    return [...this.map.values()]
  }

  /** The keyframes of one layer. They are made the first time they are needed. */
  private of(l: Layer, role: Role): Track {
    const id = l.key + role
    let track = this.map.get(id)
    if (!track)
      this.map.set(id, (track = { layer: l.key, role, x: [], y: [], w: [], h: [], opacity: [], looks: [] }))
    return track
  }

  /** Plays a set of changes at the same time. */
  play(changes: Change[], s0: State, s1: State, start: number, end: number) {
    const middle = start + (end - start) / 2
    for (const c of changes) this.redraw(c, s0, s1, start, middle, end)
    this.move(changes, s0, s1, start, middle, end)
  }

  /** Layers that appear, disappear or look different. */
  private redraw(c: Change, s0: State, s1: State, start: number, middle: number, end: number) {
    const fade = c.transition === 'fade'
    const l = this.cmp.layers[c.layer]!
    if (l.status === 'removed') {
      const track = this.of(l, 'before')
      const y = s0.value(l, 'y')
      const slide = Math.min(24, l.b!.h / 2)
      segment(track.opacity, start, end, l.b!.opacity, 0, 'move')
      if (!fade) segment(track.y, start, end, y, y - slide, 'move')
      return
    }
    if (l.status === 'added') {
      const track = this.of(l, 'after')
      const y = s1.value(l, 'y')
      const slide = Math.min(24, l.a!.h / 2)
      segment(track.opacity, start, end, 0, l.a!.opacity, 'move')
      if (!fade) segment(track.y, start, end, y - slide, y, 'move')
      return
    }
    if (l.swap !== 'none') {
      segment(
        this.of(l, 'after').opacity,
        fade ? middle : start,
        end,
        0,
        l.swap === 'background' ? 1 : l.a!.opacity,
        'move',
      )
      if (l.swap === 'whole')
        segment(this.of(l, 'before').opacity, start, fade ? middle : end, l.b!.opacity, 0, 'move')
    }
    for (const tween of l.tweens) {
      if (tween.change !== c.id) continue
      const track = this.of(l, 'before')
      if (tween.field === 'opacity') {
        segment(track.opacity, start, end, tween.from as number, tween.to as number, 'move')
        continue
      }
      const keys: Key<number | RGBA>[] = []
      segment(keys, fade ? middle : start, end, tween.from, tween.to, fade ? 'jump' : 'move')
      track.looks.push({ field: tween.field, keys })
    }
  }

  /** Layers that move or change their size, by themselves or because of another layer. */
  private move(changes: Change[], s0: State, s1: State, start: number, middle: number, end: number) {
    const { cmp } = this
    const playing = new Set(changes.map((c) => c.layer))
    const fades = new Set(changes.filter((c) => c.transition === 'fade').map((c) => c.id))

    const fadesHere = (l: Layer) =>
      l.contrib.some((c) => fades.has(c.change)) || l.tweens.some((q) => fades.has(q.change))

    for (const l of this.layers) {
      const isRoot = l.key === cmp.root
      const fade = fadesHere(l)
      if (fade && l.swap !== 'whole' && !isRoot && !this.insideFade(l, fadesHere)) {
        const { opacity } = this.of(l, 'before')
        const full = l.b!.opacity
        segment(opacity, start, middle, full, 0, 'move')
        segment(opacity, middle, end, 0, full, 'move')
      }
      // Added and removed layers get their own place in redraw().
      if (l.status !== 'both' && playing.has(l.key)) continue
      const roles: Role[] = []
      if (l.status !== 'added') roles.push('before')
      if (l.status === 'added' || (l.status === 'both' && l.swap !== 'none')) roles.push('after')
      for (const prop of ['x', 'y', 'w', 'h'] as Prop[]) {
        const isPlace = prop === 'x' || prop === 'y'
        if (isRoot && isPlace) continue
        const from = s0.value(l, prop)
        const to = s1.value(l, prop)
        if (Math.abs(from - to) < 0.01) continue
        for (const role of roles) {
          if (!isPlace && l.swap === 'whole') continue
          if (isPlace && l.swap === 'background' && role === 'after') continue
          // New versions are drawn at their After place, so shift them to match.
          const shift = role === 'after' && l.status === 'both' ? l.a![prop] - this.end.value(l, prop) : 0
          segment(
            this.of(l, role)[prop],
            fade ? middle : start,
            end,
            from + shift,
            to + shift,
            fade ? 'jump' : 'move',
          )
        }
      }
    }
  }

  /** A layer around it already fades, so this one must not fade twice. */
  private insideFade(l: Layer, fades: (l: Layer) => boolean): boolean {
    let up = l.parent ? this.cmp.layers[l.parent]! : null
    while (up && !fades(up)) up = up.parent ? this.cmp.layers[up.parent]! : null
    return !!up && up.key !== this.cmp.root
  }
}
