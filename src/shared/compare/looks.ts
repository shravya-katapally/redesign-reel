/** Compares how a layer looks: colors, borders, effects and text. */
import type { KindId } from '../kinds.ts'
import type { Layer, PaintSnap, Snap, TextSnap } from '../types.ts'
import { near, type Draft } from './draft.ts'

/** Another component, so the whole layer is replaced. */
export const isWholeSwap = (b: Snap, a: Snap) => b.component !== a.component && !!b.component && !!a.component

/** The only paint, when it is a plain color. Only those can change smoothly. */
const onlyColor = (paints: PaintSnap[]) =>
  paints.length === 1 && paints[0]!.type === 'SOLID' ? paints[0]!.color : null

/** Whether two fills or borders are the same, including how an image is cropped. */
const samePaint = (p: PaintSnap, q: PaintSnap) => p.key === q.key && p.crop === q.crop

/** Which kind of change each text setting stands for. */
const TEXT_KINDS: [keyof TextSnap, KindId][] = [
  ['chars', 'textContent'],
  ['family', 'fontFamily'],
  ['weight', 'fontWeight'],
  ['size', 'fontSize'],
  ['lineHeight', 'lineHeight'],
  ['letterSpacing', 'letterSpacing'],
  ['paragraphSpacing', 'paragraphSpacing'],
  ['align', 'textAlign'],
  ['textCase', 'textCase'],
  ['decoration', 'decoration'],
  ['list', 'list'],
  ['link', 'link'],
]

/**
 * Notes every difference in one layer. Plain colors, opacity, one border width and one corner radius change
 * smoothly. Motion cannot animate the rest, so the new version is drawn on top and fades in.
 */
export function compareLooks(draft: Draft, layer: Layer) {
  const b = layer.b!
  const a = layer.a!
  if (isWholeSwap(b, a)) {
    draft.note(layer.key, b.componentSet && b.componentSet === a.componentSet ? 'variant' : 'swapped')
    layer.swap = 'whole'
    return
  }

  /** The new version has to be drawn on top. */
  let redraw = false
  const note = (kind: KindId) => draft.note(layer.key, kind)

  const noteAndRedraw = (kind: KindId) => {
    note(kind)
    redraw = true
  }

  if ((b.type === 'GROUP') !== (a.type === 'GROUP')) note('grouped')

  // Fills and borders
  if (comparePaints(layer, 'fills', note)) redraw = true
  if (comparePaints(layer, 'strokes', note)) redraw = true
  if (b.strokes.length && a.strokes.length) {
    const from = b.strokeWeight
    const to = a.strokeWeight
    if (from !== to) {
      note('borderWidth')
      if (typeof from === 'number' && typeof to === 'number')
        layer.tweens.push({ field: 'strokeWeight', change: layer.key, from, to })
      else redraw = true
    }
    if (b.dash !== a.dash) noteAndRedraw('borderStyle')
  }

  // Shape and effects
  if (b.radius !== a.radius) {
    note('radius')
    const from = Number(b.radius)
    const to = Number(a.radius)
    // Four different corners are not one number.
    if (isNaN(from) || isNaN(to)) redraw = true
    else layer.tweens.push({ field: 'radius', change: layer.key, from, to })
  }
  if (b.shadow !== a.shadow) noteAndRedraw('shadow')
  if (b.blur !== a.blur) noteAndRedraw('blur')
  if (b.blend !== a.blend) noteAndRedraw('blend')
  if (Math.abs(b.opacity - a.opacity) > 0.004) {
    note('opacity')
    layer.tweens.push({ field: 'opacity', change: layer.key, from: b.opacity, to: a.opacity })
  }
  if (b.flipped !== a.flipped) noteAndRedraw('flipped')
  else if (!near(b.rotation, a.rotation)) noteAndRedraw('rotated')

  // Text
  if (b.text && a.text)
    for (const [field, kind] of TEXT_KINDS) {
      if (b.text[field] === a.text[field]) continue
      // A link looks the same, so nothing has to be drawn again.
      if (kind === 'link') note(kind)
      else noteAndRedraw(kind)
    }

  if (!redraw) return
  layer.swap = b.children.length || a.children.length ? 'background' : 'whole'
  if (layer.swap === 'whole') layer.tweens = []
}

/** Compares the fills or the borders. True when the new ones have to be drawn again. */
function comparePaints(layer: Layer, which: 'fills' | 'strokes', note: (kind: KindId) => void): boolean {
  const before = layer.b![which]
  const after = layer.a![which]
  const isFill = which === 'fills'
  if (before.length === after.length && before.every((p, i) => samePaint(p, after[i]!))) return false
  if (before.length < after.length) {
    note(isFill ? 'fillAdded' : 'borderAdded')
    return true
  }
  if (before.length > after.length) {
    note(isFill ? 'fillRemoved' : 'borderRemoved')
    return true
  }

  const colorKind = !isFill ? 'borderColor' : layer.b!.text ? 'textColor' : 'fillColor'
  const from = onlyColor(before)
  const to = onlyColor(after)
  if (from && to) {
    note(colorKind)
    layer.tweens.push({ field: isFill ? 'fill' : 'stroke', change: layer.key, from, to })
    return false
  }
  before.forEach((p, i) => {
    const q = after[i]!
    if (samePaint(p, q)) return
    const types = [p.type, q.type]
    if (!isFill) note(colorKind)
    else if (types.every((t) => t === 'IMAGE')) note(p.key === q.key ? 'imageCrop' : 'image')
    else if (types.some((t) => t.startsWith('GRADIENT'))) note('gradient')
    else if (types.includes('IMAGE')) note('image')
    else note(colorKind)
  })
  return true
}
