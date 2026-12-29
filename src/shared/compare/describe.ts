/** Gives every change its name, icon and first settings. */
import { toHex } from '../color.ts'
import { kindAuto, kindName, mostNoticeable, type KindId } from '../kinds.ts'
import type { Axis, Change, Layer } from '../types.ts'
import { near, type Draft } from './draft.ts'

/** A number as people write it, with one decimal at most. */
const tidy = (v: number) => String(Math.round(v * 10) / 10)

/** All changes in reading order. The size of the frame itself comes last. */
export function describeChanges(draft: Draft, root: string): Change[] {
  const changes: Change[] = []

  const visit = (key: string) => {
    if (key !== root && draft.kinds.has(key)) changes.push(describe(draft, key, false))
    draft.layer(key).children.forEach(visit)
  }

  visit(root)
  if (draft.kinds.has(root)) changes.push(describe(draft, root, true))
  return withDifferentNames(changes)
}

/** Everything the list needs to know about one change. */
function describe(draft: Draft, key: string, isRoot: boolean): Change {
  const layer = draft.layer(key)
  const kinds = joinSizes([...draft.kinds.get(key)!])
  const kind = mostNoticeable(kinds)
  const renamed = !isRoot && draft.renamed.has(key)
  return {
    id: key,
    layer: key,
    kind,
    kinds,
    label: nameOf(layer, kind, isRoot),
    layerName: isRoot ? 'Frame' : (layer.b ?? layer.a)!.name,
    transition: renamed ? 'fade' : 'move',
    ...(renamed && { fadeReason: 'renamed' as const }),
    comments: kinds.some((k) => kindAuto(k) === 'comment'),
    measurements: kinds.some((k) => kindAuto(k) === 'measure'),
  }
}

/** A new width and a new height are one kind of change together. */
function joinSizes(kinds: KindId[]): KindId[] {
  if (!kinds.includes('width') || !kinds.includes('height')) return kinds
  return [...kinds.filter((k) => k !== 'width' && k !== 'height'), 'widthHeight']
}

/** Names a change after its most noticeable part, with values when there are any (rule 37e). */
function nameOf(layer: Layer, kind: KindId, isRoot: boolean): string {
  const name = (layer.b ?? layer.a)!.name
  const plainName = `${name}: ${kindName(kind).toLowerCase()} changed`
  switch (kind) {
    case 'added':
    case 'removed':
    case 'shown':
    case 'hidden':
    case 'swapped':
      return `${name} ${kind}`
  }

  // Everything below changed from one value to another, so the layer is in both frames.
  const b = layer.b!
  const a = layer.a!

  /** Such as “Item spacing 8 to 16”. For the frame itself, “Frame height 844 to 780”. */
  const fromTo = (what: string, from: string | number, to: string | number) =>
    `${isRoot ? `Frame ${what.toLowerCase()}` : what} ${from} to ${to}`

  const numbers = (what: string, from: number, to: number) => fromTo(what, tidy(from), tidy(to))
  switch (kind) {
    case 'moved':
      return `${name} moved${directionOf(layer)}`
    case 'textContent':
      return `${name} changed`
    case 'gap':
      return numbers('Item spacing', b.layout!.gap, a.layout!.gap)
    case 'padding': {
      const side = b.layout!.pad.findIndex((v, i) => !near(v, a.layout!.pad[i]!))
      return numbers('Padding', b.layout!.pad[side]!, a.layout!.pad[side]!)
    }
    case 'width':
      return numbers('Width', b.w, a.w)
    case 'height':
      return numbers('Height', b.h, a.h)
    case 'widthHeight':
      return fromTo('Size', `${tidy(b.w)}×${tidy(b.h)}`, `${tidy(a.w)}×${tidy(a.h)}`)
    case 'fontFamily':
      return fromTo('Font', b.text!.family, a.text!.family)
    case 'fontWeight':
      return fromTo('Font weight', b.text!.weight, a.text!.weight)
    case 'fontSize':
      return fromTo('Font size', b.text!.size, a.text!.size)
    case 'lineHeight':
      return fromTo('Line height', b.text!.lineHeight, a.text!.lineHeight)
    case 'letterSpacing':
      return fromTo('Letter spacing', b.text!.letterSpacing, a.text!.letterSpacing)
    case 'borderWidth':
      return fromTo('Border width', b.strokeWeight, a.strokeWeight)
    case 'opacity':
      return fromTo('Opacity', `${Math.round(b.opacity * 100)}%`, `${Math.round(a.opacity * 100)}%`)
    case 'radius': {
      const from = Number(b.radius)
      const to = Number(a.radius)
      // Four different corners are not one number.
      return isNaN(from) || isNaN(to) ? 'Corner radius changed' : numbers('Corner radius', from, to)
    }
    case 'fillColor':
    case 'textColor':
    case 'borderColor': {
      const list = kind === 'borderColor' ? 'strokes' : 'fills'
      const from = b[list][0]?.color
      const to = a[list][0]?.color
      // The same code with another opacity would read like nothing changed.
      if (!from || !to || toHex(from) === toHex(to)) return plainName
      return fromTo(kindName(kind), toHex(from), toHex(to))
    }
    default:
      return plainName
  }
}

/** Where a layer moved by itself. Nothing for a slanted move. */
function directionOf(layer: Layer): string {
  const distance = (axis: Axis) =>
    layer.contrib
      .filter((c) => c.prop === axis && c.change === layer.key)
      .reduce((total, c) => total + c.d, 0)

  const dx = distance('x')
  const dy = distance('y')
  if (Math.abs(dy) >= Math.abs(dx) * 3) return dy < 0 ? ' up' : ' down'
  if (Math.abs(dx) >= Math.abs(dy) * 3) return dx < 0 ? ' left' : ' right'
  return ''
}

/** Two changes with the same words get their layer's name, so they can be told apart. */
function withDifferentNames(changes: Change[]): Change[] {
  const count = new Map<string, number>()
  for (const { label } of changes) count.set(label, (count.get(label) ?? 0) + 1)
  return changes.map((change) => {
    const { label, layerName } = change
    if (count.get(label) === 1 || label.startsWith(layerName)) return change
    return { ...change, label: `${layerName}: ${label.charAt(0).toLowerCase()}${label.slice(1)}` }
  })
}
