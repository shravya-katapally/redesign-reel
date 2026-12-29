/** The plain data that both sides of the plugin share. No Figma objects, so everything can be tested without Figma. */
import type { KindId } from './kinds.ts'

/** Every channel goes from 0 to 1, like in Figma. */
export interface RGB {
  r: number
  g: number
  b: number
}

/** A color with its opacity in `a`. */
export interface RGBA extends RGB {
  a: number
}

/** A plain copy of a Figma layer. Positions are relative to the parent. */
export interface Snap {
  id: string
  name: string
  type: string
  visible: boolean
  x: number
  y: number
  w: number
  h: number
  rotation: number
  flipped: boolean
  opacity: number
  blend: string
  /** JSON strings are used for anything that is only compared, never tweened. */
  fills: PaintSnap[]
  strokes: PaintSnap[]
  strokeWeight: number | string
  dash: string
  radius: string
  shadow: string
  blur: string
  layout: LayoutSnap | null
  sizingH: 'FIXED' | 'HUG' | 'FILL'
  sizingV: 'FIXED' | 'HUG' | 'FILL'
  /** False for layers placed freely inside an auto layout frame. */
  inFlow: boolean
  constraintH: string
  constraintV: string
  text: TextSnap | null
  component: string | null
  componentSet: string | null
  clips: boolean
  /** Raw paints, only for drawing boxes in the preview. Never compared. */
  art: Art | null
  children: Snap[]
}

/** What the preview needs to draw a layer as a box. */
export interface Art {
  fills: Paint[]
  strokes: Paint[]
  weight: number
  align: string
  radii: [number, number, number, number]
  shadows: DropShadowEffect[]
}

/**
 * One fill or border. Only a plain color has a `color`. The `key` is the same for paints that look the
 * same.
 */
export interface PaintSnap {
  type: string
  color: RGBA | null
  key: string
  crop: string
}

/** Auto layout. `pad` is top, right, bottom, left. */
export interface LayoutSnap {
  mode: 'HORIZONTAL' | 'VERTICAL' | 'GRID'
  gap: number
  pad: [number, number, number, number]
  align: string
  wrap: string
}

/** Everything about a text that can change, as Figma shows it. */
export interface TextSnap {
  chars: string
  family: string
  weight: string
  size: string
  lineHeight: string
  letterSpacing: string
  paragraphSpacing: string
  align: string
  textCase: string
  decoration: string
  list: string
  link: string
  autoW: boolean
  autoH: boolean
}

export type Axis = 'x' | 'y'
export type Prop = 'x' | 'y' | 'w' | 'h'

/** Part of a layer's move or resize, and the change that causes it. */
export interface Contribution {
  prop: Prop
  change: string
  d: number
}

/** A look that changes smoothly, such as a color. */
export interface Tween {
  field: 'opacity' | 'radius' | 'strokeWeight' | 'fill' | 'stroke'
  change: string
  from: number | RGBA
  to: number | RGBA
}

/** One layer matched across Before and After, or found in only one of them. */
export interface Layer {
  key: string
  parent: string | null
  status: 'both' | 'added' | 'removed'
  b: Snap | null
  a: Snap | null
  contrib: Contribution[]
  tweens: Tween[]
  /** The After version fades in on top: the whole layer, or only its background. */
  swap: 'none' | 'whole' | 'background'
  children: string[]
}

export type Transition = 'move' | 'fade'

/** One row in the list on “2. Changes”. */
export interface Change {
  id: string
  layer: string
  kind: KindId
  kinds: KindId[]
  label: string
  layerName: string
  transition: Transition
  /** Set when a renamed or unmatched layer forced Fade (rule 17d). */
  fadeReason?: 'renamed'
  comments: boolean
  measurements: boolean
}

/** Everything the comparison found. Layers and changes point to each other by key. */
export interface Comparison {
  root: string
  layers: Record<string, Layer>
  changes: Change[]
}

export type MarkShape = 'circle' | 'box' | 'arrow' | 'none'

/** How the comment and the measurement of a step look. */
export interface InkStyle {
  side: 'left' | 'right'
  textSize: number
  family: string
  fontStyle: string
  color: RGBA
  link?: ColorLink
}

/** A color style or variable the user picked, so later changes to it carry over (rule 18d). */
export interface ColorLink {
  kind: 'style' | 'variable'
  id: string
  name: string
}

/** Which parts of a measurement are shown. */
export interface MeasureTypes {
  distance: boolean
  outline: boolean
  area: boolean
  guide: boolean
}

/** One tile on the timeline: a single change or a merged step. */
export interface Step {
  id: string
  changes: string[]
  hidden: boolean
  comments: boolean
  comment: string
  mark: MarkShape
  measurements: boolean
  measure: MeasureTypes
  /** Writes the px value next to the measurement (rule 16b). */
  numbers: boolean
  style: InkStyle
}

/** Behind the frame, the same for the whole video. White in light and dark mode. */
export interface Background {
  color: RGBA
  link?: ColorLink
  transparent: boolean
}

/** The choices for the whole video. */
export interface ExportSettings {
  background: Background
  speed: 0.5 | 1 | 1.5 | 2
  size: 'auto' | '16:9' | '1:1' | '9:16'
  /** Zoom to changes. */
  zoom: boolean
  /** Only for the small preview: its own shape and width. */
  view?: { w: number; h: number }
}
