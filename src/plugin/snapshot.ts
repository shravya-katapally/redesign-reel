/** Reads the user's frames into plain data. Nothing in here ever changes them. */
import type { Art, PaintSnap, RGBA, Snap, TextSnap } from '../shared/types.ts'

export type SourceFrame = FrameNode | ComponentNode | InstanceNode

/** The two chosen frames. */
export interface SourcePair {
  before: SourceFrame
  after: SourceFrame
}

/** Whether something can be chosen as Before or After. */
export const isSource = (n: BaseNode | null | undefined): n is SourceFrame =>
  !!n && ['FRAME', 'COMPONENT', 'INSTANCE'].includes(n.type)

// Figma uses a symbol for “mixed”. These turn any value into text that can be compared.
const str = (v: unknown) => (typeof v === 'symbol' ? 'mixed' : JSON.stringify(v))

/** A simple value as text. */
const val = (v: unknown, f = String(v)) => (typeof v === 'symbol' ? 'mixed' : f)

/** Line height and letter spacing, as Figma shows them: “Auto”, “24” or “120%”. */
function unit(v: LineHeight | LetterSpacing | symbol): string {
  if (typeof v === 'symbol') return 'mixed'
  if (v.unit === 'AUTO') return 'Auto'
  return `${Math.round(v.value * 100) / 100}${v.unit === 'PERCENT' ? '%' : ''}`
}

/** Visible paints only. The key says whether two paints are the same. */
const paintsOf = (list: readonly Paint[] | symbol | undefined): PaintSnap[] => {
  if (!list || typeof list === 'symbol')
    return typeof list === 'symbol' ? [{ type: 'MIXED', color: null, key: 'mixed', crop: '' }] : []
  return list
    .filter((p) => p.visible !== false)
    .map((p) => {
      const o = p.opacity ?? 1
      if (p.type === 'SOLID') {
        const color: RGBA = { r: p.color.r, g: p.color.g, b: p.color.b, a: o }
        return {
          type: p.type,
          color,
          key: `SOLID${[color.r, color.g, color.b, o].map((v) => Math.round(v * 255)).join()}`,
          crop: '',
        }
      }
      if (p.type === 'IMAGE')
        return {
          type: p.type,
          color: null,
          key: `IMAGE${p.imageHash}${o}`,
          crop: str([p.scaleMode, p.imageTransform, p.rotation, p.scalingFactor]),
        }
      return { type: p.type, color: null, key: str(p), crop: '' }
    })
}

/** Everything about a text layer that can change. */
function textOf(n: TextNode): TextSnap {
  const font = n.fontName
  return {
    chars: n.characters,
    family: typeof font === 'symbol' ? 'mixed' : font.family,
    weight: typeof font === 'symbol' ? 'mixed' : font.style,
    size: val(n.fontSize),
    lineHeight: unit(n.lineHeight),
    letterSpacing: unit(n.letterSpacing),
    paragraphSpacing: val(n.paragraphSpacing),
    align: `${n.textAlignHorizontal}/${n.textAlignVertical}`,
    textCase: val(n.textCase),
    decoration: val(n.textDecoration),
    list: str(n.getStyledTextSegments(['listOptions']).map((s) => s.listOptions.type)),
    link: str(n.hyperlink),
    autoW: n.textAutoResize === 'WIDTH_AND_HEIGHT',
    autoH: n.textAutoResize === 'WIDTH_AND_HEIGHT' || n.textAutoResize === 'HEIGHT',
  }
}

/** Copies what the comparison needs. Reads only, so the user's frames are never touched. */
export async function snapshot(node: SceneNode, isRoot = true): Promise<Snap> {
  const n = node as unknown as Partial<FrameNode>
  const parent = node.parent as (FrameNode & BaseNode) | null
  const inAuto = !!parent && 'layoutMode' in parent && parent.layoutMode !== 'NONE' && !!parent.layoutMode
  const mode = 'layoutMode' in n && n.layoutMode && n.layoutMode !== 'NONE' ? n.layoutMode : null
  const m = node.relativeTransform
  const effects = ('effects' in n && n.effects ? n.effects : []).filter((e) => e.visible)
  const main = node.type === 'INSTANCE' ? await node.getMainComponentAsync() : null
  const radius = 'cornerRadius' in n ? n.cornerRadius : 0

  /** Fixed, hug or fill. Figma only knows this for auto layout frames and the layers in them. */
  const sizing = (which: 'layoutSizingHorizontal' | 'layoutSizingVertical') =>
    (mode || (!isRoot && inAuto)) && which in n ? (n[which] as Snap['sizingH']) : 'FIXED'

  const leaf = node.type === 'BOOLEAN_OPERATION' || !('children' in node)
  return {
    id: node.id,
    name: node.name,
    type: node.type,
    visible: node.visible,
    x: isRoot ? 0 : node.x,
    y: isRoot ? 0 : node.y,
    w: node.width,
    h: node.height,
    rotation: 'rotation' in n ? (n.rotation as number) : 0,
    flipped: m[0][0] * m[1][1] - m[0][1] * m[1][0] < 0,
    opacity: 'opacity' in n ? (n.opacity as number) : 1,
    blend: 'blendMode' in n ? String(n.blendMode) : 'PASS_THROUGH',
    fills: paintsOf('fills' in n ? (n.fills as readonly Paint[] | symbol) : undefined),
    strokes: paintsOf('strokes' in n ? n.strokes : undefined),
    strokeWeight: 'strokeWeight' in n ? (typeof n.strokeWeight === 'number' ? n.strokeWeight : 'mixed') : 0,
    dash: 'dashPattern' in n ? str(n.dashPattern) : '',
    radius:
      typeof radius === 'number'
        ? String(radius)
        : str([n.topLeftRadius, n.topRightRadius, n.bottomRightRadius, n.bottomLeftRadius]),
    shadow: str(effects.filter((e) => e.type.includes('SHADOW'))),
    blur: str(effects.filter((e) => !e.type.includes('SHADOW'))),
    layout: mode
      ? {
          mode: mode as 'VERTICAL',
          gap: n.primaryAxisAlignItems === 'SPACE_BETWEEN' ? 0 : (n.itemSpacing ?? 0),
          pad: [n.paddingTop ?? 0, n.paddingRight ?? 0, n.paddingBottom ?? 0, n.paddingLeft ?? 0],
          align: `${n.primaryAxisAlignItems}/${n.counterAxisAlignItems}`,
          wrap: String(n.layoutWrap),
        }
      : null,
    sizingH: sizing('layoutSizingHorizontal'),
    sizingV: sizing('layoutSizingVertical'),
    inFlow: inAuto && !('layoutPositioning' in n && n.layoutPositioning === 'ABSOLUTE'),
    constraintH: 'constraints' in n && n.constraints ? n.constraints.horizontal : 'MIN',
    constraintV: 'constraints' in n && n.constraints ? n.constraints.vertical : 'MIN',
    text: node.type === 'TEXT' ? textOf(node) : null,
    component: main?.id ?? null,
    componentSet: main?.parent?.type === 'COMPONENT_SET' ? main.parent.id : null,
    clips: 'clipsContent' in n ? !!n.clipsContent : false,
    art: !leaf || node.type === 'RECTANGLE' ? artOf(n) : null,
    children: leaf ? [] : await kids(node as FrameNode),
  }
}

/** A copy without Figma's getters, so it can be sent to the window. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v))

/** What the preview needs to draw this layer as a box. */
const artOf = (n: Partial<FrameNode>): Art => {
  const seen = (p: readonly Paint[] | symbol | undefined) =>
    Array.isArray(p) ? plain(p.filter((q: Paint) => q.visible !== false)) : []

  const r = typeof n.cornerRadius === 'number' ? n.cornerRadius : 0
  return {
    fills: seen(n.fills),
    strokes: seen(n.strokes),
    weight: typeof n.strokeWeight === 'number' ? n.strokeWeight : 1,
    align: String(n.strokeAlign),
    radii: [n.topLeftRadius ?? r, n.topRightRadius ?? r, n.bottomRightRadius ?? r, n.bottomLeftRadius ?? r],
    shadows: plain(
      (n.effects ?? []).filter((e): e is DropShadowEffect => e.type === 'DROP_SHADOW' && e.visible),
    ),
  }
}

/** The layers inside a layer. */
async function kids(node: FrameNode | GroupNode): Promise<Snap[]> {
  const list: Snap[] = []
  for (const c of node.children) list.push(await snapshot(c, false))
  // Figma gives the position of a group's layers relative to the frame around the group.
  if ((node.type as string) === 'GROUP')
    for (const c of list) {
      c.x -= node.x
      c.y -= node.y
    }
  return list
}
