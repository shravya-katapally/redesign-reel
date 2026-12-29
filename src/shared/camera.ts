/** The stage around the user's frame, and the camera that moves over it (rules 27 and 27a). */
import { clamp, type Point, type Rect, type Size } from './geometry.ts'
import type { Key } from './keyframes.ts'
import type { ExportSettings } from './types.ts'

/** Width of the preview. Comments and lines are sized for it, so they look the same at any frame size. */
export const PREVIEW_WIDTH = 320

/** Together with the width, this is the shape of “Auto”. */
const PREVIEW_HEIGHT = 184

/** Width divided by height, for every output size. */
const RATIOS = { auto: PREVIEW_WIDTH / PREVIEW_HEIGHT, '16:9': 16 / 9, '1:1': 1, '9:16': 9 / 16 }

/** Space above and below the frame. */
const PADDING = 24

/** Room for the measuring line, the numbers and the comment beside the frame, in preview pixels. */
const GUTTER = 84

/** The closest the camera goes, compared to the whole frame. The same as Auto on a phone screen. */
const CLOSEST = 2.2

/** Scale, and how far the stage is shifted. */
export interface View {
  s: number
  x: number
  y: number
}

export type CameraKeys = Record<keyof View, Key[]>

/** The three things the camera can change. */
const AXES = ['s', 'x', 'y'] as const

/** Works out what the camera shows at every step, and keeps the keyframes for it. */
export class Camera {
  readonly stage: Size
  /** Where the user's frame lies on the stage. */
  readonly screen: Point
  readonly keys: CameraKeys = { s: [], x: [], y: [] }
  /** What the camera shows now. */
  view: View
  /** The scale at which the whole frame fits. */
  readonly fit: number
  /** Tall frames do not fit at full width, so the camera moves along them. */
  private readonly pans: boolean
  /** Square and tall pictures show the whole frame anyway, so there the camera goes closer than the frame's width. */
  readonly closes: boolean
  private readonly centerY: number

  constructor(
    private readonly frame: Size,
    set: ExportSettings,
  ) {
    const margin = Math.max(150, Math.min(frame.w * 0.47, 320))
    const ratio = set.view ? set.view.w / set.view.h : RATIOS[set.size]
    let w = frame.w + 2 * margin
    let h = w / ratio
    const tall = frame.h + 2 * PADDING > h
    if (tall && !set.zoom) {
      h = frame.h + 2 * PADDING
      w = Math.max(w, h * ratio)
      h = w / ratio
    }
    this.stage = { w: Math.round(w), h: Math.round(h) }
    this.screen = {
      x: Math.round((this.stage.w - frame.w) / 2),
      y: tall ? PADDING : Math.round((this.stage.h - frame.h) / 2),
    }
    this.pans = tall && set.zoom
    this.fit = this.pans ? (this.stage.h - 2 * PADDING) / frame.h : 1
    this.closes = set.zoom && !set.view && (set.size === '1:1' || set.size === '9:16')
    this.centerY = this.stage.h / 2
    this.view = this.overview()
  }

  /** The whole frame. */
  overview(): View {
    const { fit, screen, frame, centerY } = this
    return { s: fit, x: 0, y: this.pans ? -fit * (screen.y + frame.h / 2 - centerY) : 0 }
  }

  /** The best view of the changed area, or null when the camera should stay where it is. */
  viewOf(focus: Rect, commentRight: boolean): View | null {
    if (this.closes) {
      const to = this.closeUp(focus, commentRight)
      return AXES.some((k) => Math.abs(to[k] - this.view[k]) > (k === 's' ? 0.001 : 1)) ? to : null
    }
    if (!this.pans) return null
    const { stage, screen, frame, centerY } = this
    const to =
      focus.h > stage.h - 2 * PADDING
        ? this.overview()
        : {
            s: 1,
            x: 0,
            y: clamp(centerY - (focus.y + focus.h / 2), stage.h - (screen.y + frame.h + PADDING), 0),
          }
    return Math.abs(to.y - this.view.y) > 1 || to.s !== this.view.s ? to : null
  }

  /** As close as the change and its comment allow. The side without the comment may leave the picture. */
  private closeUp(focus: Rect, right: boolean): View {
    const { stage, screen, frame, fit, view, centerY } = this
    const unit = 1 / PREVIEW_WIDTH
    const across =
      (right ? screen.x + frame.w - focus.x : focus.x + focus.w - screen.x) / (1 - (GUTTER + 14) * unit)
    const down = focus.h / (stage.h / stage.w - 44 * unit)
    let s = stage.w / Math.max(across, down, stage.w / (CLOSEST * fit))
    // Almost the same distance as before: stay there, so the picture stays calm.
    if (view.s > fit * 1.05 && s >= view.s && s < view.s * 1.12) s = view.s
    if (s < fit * 1.08) return this.overview()
    const seenW = stage.w / s
    const seenH = stage.h / s
    const side = Math.max(GUTTER * seenW * unit, (seenW - frame.w) / 2)
    const x = right ? screen.x + frame.w + side - seenW / 2 : screen.x - side + seenW / 2
    const top = screen.y - PADDING
    const bottom = screen.y + frame.h + PADDING
    const y =
      seenH >= bottom - top
        ? (top + bottom) / 2
        : clamp(focus.y + focus.h / 2, top + seenH / 2, bottom - seenH / 2)
    return { s, x: -s * (x - stage.w / 2), y: -s * (y - centerY) }
  }

  /** Moves the camera during a part of the film. */
  moveTo(to: View, start: number, end: number) {
    for (const k of AXES) {
      if (!this.keys[k].length) this.keys[k].push({ t: 0, v: this.view[k], ease: 'move' })
      if (Math.abs(to[k] - this.view[k]) > 0.001)
        this.keys[k].push({ t: start, v: this.view[k], ease: 'move' }, { t: end, v: to[k], ease: 'move' })
    }
    this.view = to
  }

  /** The film ends with the whole frame, like it started. */
  get mustReturn() {
    return this.pans || (this.closes && Math.abs(this.view.s - this.fit) > 0.001)
  }

  /** The top and bottom of what the camera shows now, a little inside the picture. */
  visible(scale: number): [number, number] {
    const { stage, view, centerY } = this
    return [
      centerY - (centerY + view.y) / view.s + 4 * scale,
      centerY + (stage.h - centerY - view.y) / view.s - 4 * scale,
    ]
  }

  /** From the edge of the frame to the edge of the picture, on the side of the comment. */
  beyond(right: boolean): number {
    const { stage, view, screen, frame } = this
    if (!this.closes) return (stage.w / view.s - frame.w) / 2
    return right
      ? stage.w / 2 + (stage.w / 2 - view.x) / view.s - screen.x - frame.w
      : screen.x - stage.w / 2 + (stage.w / 2 + view.x) / view.s
  }
}
