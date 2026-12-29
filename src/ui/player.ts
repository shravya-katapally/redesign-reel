/** Plays a plan on a canvas. Everything it shows comes from the plan, like the Motion output. */
import { css } from '../shared/color.ts'
import { drawModes, type DrawMode } from '../shared/draw.ts'
import type { FrameSpan } from '../shared/ink.ts'
import { sample, sampleColor, type Key } from '../shared/keyframes.ts'
import type { Plan, Role, Track } from '../shared/timeline.ts'
import type { Art, Comparison, Layer, RGBA, Tween } from '../shared/types.ts'
import { tint, type Album, type WordPicture } from './album.ts'
import { drawInk } from './draw-ink.ts'

export type Letters = Map<string, WordPicture & { scale: number }>

/** Part of a film, in seconds. */
export interface Range {
  start: number
  end: number
}

/** Changing looks at one moment. */
interface Look {
  fill?: RGBA
  stroke?: RGBA
  radius?: number
  weight?: number
}

/** Anything fainter is not drawn. */
const INVISIBLE = 0.002

/** Squares of the checkerboard behind transparent pictures. */
const CHECKER = 8

/** The background, until another one is chosen. */
const WHITE: RGBA = { r: 1, g: 1, b: 1, a: 1 }

/** Pixels of the screen per pixel of the window. At least two, so the preview is always sharp. */
const screenDensity = () => Math.max(2, devicePixelRatio || 1)

/** A canvas with a play button's worth of functions: load, play, pause and seek. */
export class Player {
  readonly canvas = document.createElement('canvas')
  time = 0
  playing = false
  onTick: (() => void) | null = null
  album: Album | null = null
  /** Behind the frame. */
  back: RGBA = WHITE
  /** Handwriting drawn by Figma for fonts that this window does not have. Black, colored while drawing. */
  letters: Letters | null = null
  /** Handwriting as pictures from Figma, only for a recording. Then see-through parts stay empty too. */
  words: Map<string, WordPicture> | null = null

  private readonly g = this.canvas.getContext('2d')!
  /** For pictures that get another color. */
  private readonly pad = document.createElement('canvas')
  private plan: Plan | null = null
  private cmp: Comparison | null = null
  private modes: Record<string, DrawMode> = {}
  private tracks = new Map<string, Track>()
  private range: Range = { start: 0, end: 0 }
  private lastTick = 0
  private request = 0

  constructor(width: number, height: number, density = screenDensity()) {
    this.resize(width, height, density)
  }

  get shown() {
    return this.plan
  }

  /** Changes the size of the canvas. `density` makes it sharper than its size on the page. */
  resize(width: number, height: number, density = screenDensity()) {
    this.canvas.width = Math.round(width * density)
    this.canvas.height = Math.round(height * density)
    this.canvas.style.width = `${width}px`
    this.canvas.style.height = `${height}px`
    this.draw()
  }

  /** Shows a plan or part of it. Keeps the current moment when it still fits. */
  load(cmp: Comparison, plan: Plan, range: Range = { start: 0, end: plan.duration }) {
    this.cmp = cmp
    this.plan = plan
    this.range = range
    this.modes = drawModes(cmp)
    this.tracks = new Map(plan.tracks.map((t) => [t.layer + t.role, t]))
    if (this.time < range.start || this.time > range.end) this.time = range.start
    this.draw()
  }

  /** Plays from the current moment, over and over. */
  play() {
    if (this.playing) return
    this.playing = true
    this.lastTick = performance.now()
    this.request = requestAnimationFrame(this.tick)
  }

  /** Stays at the current moment. */
  pause() {
    this.playing = false
    cancelAnimationFrame(this.request)
  }

  /** Shows one moment, in seconds. */
  seek(t: number) {
    this.time = Math.max(this.range.start, Math.min(this.range.end, t))
    this.draw()
    this.onTick?.()
  }

  private readonly tick = (now: number) => {
    if (!this.playing) return
    // After a pause of the browser, go on from where it stopped instead of jumping ahead.
    this.time += Math.min(0.1, (now - this.lastTick) / 1000)
    this.lastTick = now
    if (this.time >= this.range.end) this.time = this.range.start
    this.draw()
    this.onTick?.()
    this.request = requestAnimationFrame(this.tick)
  }

  /** Draws one moment: the background, the camera, all layers and the ink. */
  draw() {
    const { g, plan, cmp, canvas, time: t } = this
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    g.clearRect(0, 0, canvas.width, canvas.height)
    if (!plan || !cmp) return
    const { stage, camera, screen } = plan
    // Other shapes, such as 9:16, are shown whole inside the window.
    const k = Math.min(canvas.width / stage.w, canvas.height / stage.h)
    const w = stage.w * k
    const h = stage.h * k
    const left = (canvas.width - w) / 2
    const top = (canvas.height - h) / 2
    if (this.back.a < 1 && !this.words) this.checkerboard(left, top, w, h)
    g.fillStyle = css(this.back)
    g.fillRect(left, top, w, h)

    g.save()
    g.beginPath()
    g.rect(left, top, w, h)
    g.clip()
    const s = sample(camera.s, t, 1)
    const cx = stage.w / 2
    const cy = stage.h / 2
    g.setTransform(
      k * s,
      0,
      0,
      k * s,
      left + k * (cx - s * cx + sample(camera.x, t, 0)),
      top + k * (cy - s * cy + sample(camera.y, t, 0)),
    )
    g.save()
    g.translate(screen.x, screen.y)
    this.drawLayer(cmp.layers[cmp.root]!, 1)
    g.restore()
    const root = cmp.layers[cmp.root]!
    const frame: FrameSpan = { x: screen.x, w: Math.max(root.b!.w, root.a!.w) }
    for (const ink of plan.inks)
      if (t >= ink.in && t <= ink.out)
        drawInk({ g, pad: this.pad, frame, words: this.words, letters: this.letters }, ink, t)
    g.restore()
  }

  /** Figma's checkerboard stands for see-through. */
  private checkerboard(left: number, top: number, w: number, h: number) {
    const { g } = this
    const size = CHECKER * (this.canvas.width / parseFloat(this.canvas.style.width))
    g.fillStyle = '#fff'
    g.fillRect(left, top, w, h)
    g.fillStyle = '#e1e1e1'
    for (let y = 0; y * size < h; y++)
      for (let x = y % 2; x * size < w; x += 2) {
        g.fillRect(
          left + x * size,
          top + y * size,
          Math.min(size, w - x * size),
          Math.min(size, h - y * size),
        )
      }
  }

  // --- Layers ---------------------------------------------------------------------------------------------

  private trackOf(l: Layer, role: Role): Track | undefined {
    return this.tracks.get(l.key + role)
  }

  /** The keyframes of one changing look, such as the fill. */
  private lookOf(track: Track | undefined, field: Tween['field']) {
    return track?.looks.find((q) => q.field === field)?.keys
  }

  /** `alpha` is the opacity of everything around it. */
  private drawLayer(l: Layer, alpha: number) {
    if (this.modes[l.key] === 'box') return this.drawBox(l, alpha)
    this.drawPicture(l, l.b ? 'before' : 'after', alpha)
    if (l.b && l.swap === 'whole') this.drawPicture(l, 'after', alpha)
  }

  /** A layer whose parts move on their own: its background, and then everything in it. */
  private drawBox(l: Layer, alpha: number) {
    const { g, time: t } = this
    const cmp = this.cmp!
    const isRoot = l.key === cmp.root
    const b = l.b!
    const track = this.trackOf(l, 'before')
    const w = Math.max(0, sample(track?.w ?? [], t, b.w))
    const h = Math.max(0, sample(track?.h ?? [], t, b.h))
    const opacity = alpha * sample(track?.opacity ?? [], t, b.opacity)
    if (opacity < INVISIBLE) return

    const number = (field: 'radius' | 'strokeWeight', rest: number) => {
      const keys = this.lookOf(track, field) as Key[] | undefined
      return keys && sample(keys, t, rest)
    }

    const color = (field: 'fill' | 'stroke') => {
      const keys = this.lookOf(track, field) as Key<RGBA>[] | undefined
      return keys && sampleColor(keys, t)
    }

    const radius = number('radius', 0)
    g.save()
    if (!isRoot) g.translate(sample(track?.x ?? [], t, b.x), sample(track?.y ?? [], t, b.y))
    if (b.art)
      this.drawArt(b.art, w, h, opacity, {
        fill: color('fill'),
        stroke: color('stroke'),
        radius,
        weight: number('strokeWeight', 1),
      })
    if (l.swap === 'background' && l.a?.art)
      this.drawArt(l.a.art, w, h, opacity * sample(this.trackOf(l, 'after')?.opacity ?? [], t, 0), {})
    if (b.clips || isRoot) {
      this.outline(w, h, radius === undefined ? (b.art?.radii ?? [0, 0, 0, 0]) : Array(4).fill(radius))
      g.clip()
    }
    for (const key of l.children) this.drawLayer(cmp.layers[key]!, opacity)
    g.restore()
  }

  /** A layer that stays in one piece, as the picture that Figma made of it. */
  private drawPicture(l: Layer, role: Role, alpha: number) {
    const entry = this.album?.pictures.get(l.key + role)
    if (!entry) return
    const { g, time: t } = this
    const { image, picture } = entry
    const s = role === 'before' ? l.b! : l.a!
    const track = this.trackOf(l, role)
    // The picture already has the layer's own opacity in it.
    const opacity = alpha * (s.opacity ? sample(track?.opacity ?? [], t, s.opacity) / s.opacity : 0)
    if (opacity < INVISIBLE) return
    const w = image.width / picture.scale
    const h = image.height / picture.scale
    const { seen, box } = picture
    // Pictures can be larger than the layer, for example with a shadow. Otherwise they lie in its middle.
    const isSeen = seen && Math.abs(seen.w - w) < 3 && Math.abs(seen.h - h) < 3
    const at = isSeen ? seen : { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2 }
    g.save()
    g.globalAlpha = Math.min(1, opacity)
    g.translate(sample(track?.x ?? [], t, s.x), sample(track?.y ?? [], t, s.y))
    g.scale(
      track?.w.length && s.w ? sample(track.w, t, s.w) / s.w : 1,
      track?.h.length && s.h ? sample(track.h, t, s.h) / s.h : 1,
    )
    const color = this.lookOf(track, 'fill') as Key<RGBA>[] | undefined
    g.drawImage(color ? tint(this.pad, image, css(sampleColor(color, t))) : image, at.x, at.y, w, h)
    g.restore()
  }

  // --- Boxes ------------------------------------------------------------------------------------------------

  private outline(w: number, h: number, radii: number[], inset = 0) {
    const { g } = this
    const limit = Math.min(w / 2, h / 2)
    g.beginPath()
    g.roundRect(
      inset,
      inset,
      Math.max(0, w - 2 * inset),
      Math.max(0, h - 2 * inset),
      radii.map((r) => Math.max(0, Math.min(r, limit) - inset)),
    )
  }

  /** The background of a box: its fills, borders and shadows. `now` has the looks that are changing. */
  private drawArt(art: Art, w: number, h: number, opacity: number, now: Look) {
    if (opacity < INVISIBLE) return
    const { g } = this
    const radii = now.radius === undefined ? art.radii : [now.radius, now.radius, now.radius, now.radius]
    g.globalAlpha = Math.min(1, opacity)
    for (const [i, paint] of art.fills.entries()) {
      this.outline(w, h, radii)
      if (!i) for (const shadow of art.shadows) this.dropShadow(shadow)
      if (paint.type === 'IMAGE') {
        this.fillImage(paint, w, h, opacity)
        continue
      }
      const style = now.fill && art.fills.length === 1 ? css(now.fill) : this.paintStyle(paint, w, h)
      if (style) {
        g.fillStyle = style
        g.fill()
      }
    }
    for (const paint of art.strokes) {
      const style = now.stroke ? css(now.stroke) : this.paintStyle(paint, w, h)
      const weight = now.weight ?? art.weight
      if (!style || !weight) continue
      this.outline(
        w,
        h,
        radii,
        art.align === 'INSIDE' ? weight / 2 : art.align === 'OUTSIDE' ? -weight / 2 : 0,
      )
      g.strokeStyle = style
      g.lineWidth = weight
      g.stroke()
    }
    g.globalAlpha = 1
  }

  /** The shadow of the shape that was just outlined. */
  private dropShadow({ color, radius, offset }: DropShadowEffect) {
    const { g } = this
    g.save()
    // Canvas shadows ignore the zoom, so it is applied here.
    const zoom = g.getTransform().a
    g.shadowColor = css(color)
    g.shadowBlur = radius * zoom
    g.shadowOffsetX = offset.x * zoom
    g.shadowOffsetY = offset.y * zoom
    g.fillStyle = '#fff'
    g.fill()
    g.restore()
  }

  /** Fills the shape that was just outlined. */
  private fillImage(paint: ImagePaint, w: number, h: number, opacity: number) {
    const image = paint.imageHash ? this.album?.images.get(paint.imageHash) : null
    if (!image) return
    const { g } = this
    const k = (paint.scaleMode === 'FIT' ? Math.min : Math.max)(w / image.width, h / image.height)
    g.save()
    g.clip()
    g.globalAlpha = Math.min(1, opacity * (paint.opacity ?? 1))
    g.drawImage(
      image,
      (w - image.width * k) / 2,
      (h - image.height * k) / 2,
      image.width * k,
      image.height * k,
    )
    g.restore()
  }

  /** A plain color or a gradient for the canvas. Null for paints that cannot be drawn here. */
  private paintStyle(paint: Paint, w: number, h: number): string | CanvasGradient | null {
    const opacity = paint.opacity ?? 1
    if (paint.type === 'SOLID') return css({ ...paint.color, a: opacity })
    if (!('gradientStops' in paint)) return null
    // Figma stores how the layer maps to the gradient. This goes the other way, from the gradient to the layer.
    const [[a, c, e], [b, d, f]] = paint.gradientTransform
    const det = a * d - c * b || 1

    const inLayer = (x: number, y: number) => {
      const u = x - e
      const v = y - f
      return [((d * u - c * v) / det) * w, ((a * v - b * u) / det) * h] as const
    }

    const linear = paint.type === 'GRADIENT_LINEAR'
    const from = linear ? inLayer(0, 0.5) : inLayer(0.5, 0.5)
    const to = inLayer(1, 0.5)
    const gradient = linear
      ? this.g.createLinearGradient(...from, ...to)
      : this.g.createRadialGradient(
          ...from,
          0,
          ...from,
          Math.max(0.1, Math.hypot(to[0] - from[0], to[1] - from[1])),
        )
    for (const { position, color } of paint.gradientStops)
      gradient.addColorStop(Math.max(0, Math.min(1, position)), css(color, color.a * opacity))
    return gradient
  }
}
