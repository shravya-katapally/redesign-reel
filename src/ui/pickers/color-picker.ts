/** Like Figma's own color picker (rule 18d): a square, hue, opacity, four formats, the eyedropper, and the colors of this file. */
import {
  COLOR_FORMATS,
  css,
  fromHex,
  fromHsl,
  fromHsv,
  toHex,
  toHsl,
  toHsv,
  type HSV,
} from '../../shared/color.ts'
import { clamp } from '../../shared/geometry.ts'
import type { RGB, RGBA } from '../../shared/types.ts'
import { h, icon } from '../dom.ts'
import { icons } from '../icons.ts'
import { select } from '../menu.ts'
import { render } from '../render.ts'
import { picker } from '../state.ts'
import { panelHead, swatch, type ChangePaint, type Paint } from './parts.ts'

/** 360 is the same red as 0, so the slider stops just before it. */
const LAST_HUE = 359.9

/** Chips under “On this page”. */
const PAGE_COLORS = 16

/** The whole picker: the tab with the user's own color, or the one with the colors of this file. */
export function colorPicker(
  current: Paint,
  change: ChangePaint,
  close: () => void,
  toggleDropper: () => void,
): HTMLElement {
  const tab = (value: typeof picker.tab, text: string) =>
    h(
      'button',
      {
        class: `tab${picker.tab === value ? ' on' : ''}`,
        'aria-pressed': String(picker.tab === value),
        onclick: () => {
          picker.tab = value
          render()
        },
      },
      text,
    )

  const head = panelHead(
    h('div', { class: 'tabs' }, tab('custom', 'Custom'), tab('libraries', 'Libraries')),
    close,
  )
  return picker.tab === 'libraries'
    ? h('section', { class: 'picker', 'aria-label': 'Color' }, head, libraryColors(current, change))
    : h(
        'section',
        { class: 'picker color', 'aria-label': 'Color' },
        head,
        ...customColor(current, change, toggleDropper),
      )
}

/** Color styles and variables of this file. A picked one stays linked. */
function libraryColors(current: Paint, change: ChangePaint) {
  const rows = (picker.colors ?? []).map(({ kind, id, name, color }) =>
    h(
      'button',
      {
        class: `libcolor${current.link?.id === id ? ' on' : ''}`,
        onclick: () => change({ color, link: { kind, id, name } }),
      },
      swatch(color),
      h('span', { class: 'grow' }, name),
    ),
  )
  const empty = picker.colors ? 'This file has no color styles or variables.' : 'Loading colors...'
  return h(
    'div',
    { class: 'librows', 'data-keep': 'colors', tabindex: '-1' },
    ...(rows.length ? rows : [h('p', { class: 'muted empty' }, empty)]),
  )
}

/** The tab “Custom”. Dragging changes the preview at once, letting go makes the color final. */
function customColor(current: Paint, change: ChangePaint, toggleDropper: () => void): HTMLElement[] {
  let hsv = toHsv(current.color)
  // Grey, black and white have no hue. Keep the last one, so the square does not jump to red.
  if (!hsv.s || !hsv.v) hsv = { ...hsv, h: picker.hue }
  let alpha = current.color.a
  const now = (): RGBA => ({ ...fromHsv(hsv), a: alpha })

  const knobs = [0, 1, 2].map(() => h('i', { class: 'knob ' })) as [HTMLElement, HTMLElement, HTMLElement]

  /** One of the three areas where a color can be dragged. */
  const slider = (cls: string, label: string, knob: HTMLElement, more = {}) =>
    h('div', { class: cls, tabindex: '0', role: 'slider', 'aria-label': label, ...more }, knob)

  const square = slider('sv', 'Saturation and brightness', knobs[0], {
    'aria-valuetext': toHex(current.color),
  })
  const hueBar = slider('hue', 'Hue', knobs[1])
  const alphaBar = slider('alpha', 'Opacity', knobs[2])
  const fields = h('div', { class: 'fields' })

  /** Moves the knobs, and colors the sliders. */
  const show = () => {
    const solid = css(now(), 1)
    const pure = css({ ...fromHsv({ h: hsv.h, s: 1, v: 1 }), a: 1 })
    square.style.backgroundColor = pure
    knobs[0].style.cssText = `left:${hsv.s * 100}%;top:${(1 - hsv.v) * 100}%;background:${solid}`
    knobs[1].style.cssText = `left:${(hsv.h / 360) * 100}%;background:${pure}`
    knobs[2].style.cssText = `left:${alpha * 100}%;background:${solid}`
    alphaBar.style.setProperty('--c', solid)
    if (!fields.contains(document.activeElement)) drawFields()
  }

  /** Shows the new color here and in the preview. */
  const commit = (final = false) => {
    picker.hue = hsv.h
    show()
    change({ color: now(), link: undefined }, final)
  }

  /** From a text field: always final, and the other fields follow. */
  const commitField = () => {
    commit(true)
    drawFields()
  }

  /** Takes over a typed color. Null for text that is not a color, which brings the old one back. */
  const setRgb = (rgb: RGB | null) => {
    if (rgb) {
      const next = toHsv(rgb)
      hsv = next.s && next.v ? next : { ...next, h: hsv.h }
    }
    commitField()
  }

  /** The number fields under the sliders, in the chosen format. */
  function drawFields() {
    const color = now()
    const parts: HTMLElement[] = []
    if (picker.format === 'Hex') {
      const input = h('input', {
        class: 'grow',
        value: toHex(color),
        'aria-label': 'Hex',
        onfocus: () => input.select(),
        onchange: () => setRgb(fromHex(input.value)),
      })
      parts.push(input)
    }
    if (picker.format === 'RGB')
      for (const k of ['r', 'g', 'b'] as const) {
        parts.push(
          numberField(k.toUpperCase(), color[k] * 255, 255, (v) => setRgb({ ...now(), [k]: v / 255 })),
        )
      }
    if (picker.format === 'HSB')
      for (const k of ['h', 's', 'v'] as const) {
        const isHue = k === 'h'

        const set = (v: number) => {
          hsv = { ...hsv, [k]: isHue ? v % 360 : v / 100 }
          commitField()
        }

        parts.push(
          numberField(k === 'v' ? 'B' : k.toUpperCase(), hsv[k] * (isHue ? 1 : 100), isHue ? 360 : 100, set),
        )
      }
    if (picker.format === 'HSL') {
      const hsl = toHsl(color)
      for (const [i, k] of ['H', 'S', 'L'].entries()) {
        parts.push(
          numberField(k, hsl[i]! * (i ? 100 : 1), i ? 100 : 360, (v) => {
            const next: typeof hsl = [...hsl]
            next[i] = i ? v / 100 : v % 360
            setRgb(fromHsl(...next))
          }),
        )
      }
    }
    fields.replaceChildren(
      ...parts,
      numberField(
        'Opacity',
        alpha * 100,
        100,
        (v) => {
          alpha = v / 100
          commitField()
        },
        'pct',
      ),
      h('span', { class: 'muted' }, '%'),
    )
  }

  const set = (patch: Partial<HSV>) => {
    hsv = { ...hsv, ...patch }
  }

  const setAlpha = (v: number) => {
    alpha = v
  }

  onDrag(square, (x, y) => set({ s: x, v: 1 - y }), commit)
  onDrag(hueBar, (x) => set({ h: Math.min(LAST_HUE, x * 360) }), commit)
  onDrag(alphaBar, (x) => setAlpha(Math.round(x * 100) / 100), commit)
  onArrows(
    square,
    (x, y) => set({ s: clamp(hsv.s + x / 100, 0, 1), v: clamp(hsv.v + y / 100, 0, 1) }),
    commit,
  )
  onArrows(hueBar, (x, y) => set({ h: clamp(hsv.h + x + y, 0, LAST_HUE) }), commit)
  onArrows(alphaBar, (x, y) => setAlpha(clamp(alpha + (x + y) / 100, 0, 1)), commit)

  /** One of the small squares under “On this page”. */
  const chip = (c: RGBA) =>
    h('button', {
      class: 'chip',
      title: toHex(c),
      'aria-label': toHex(c),
      style: `background:${css(c)}`,
      onclick: () => change({ color: c, link: undefined }),
    })

  const dropper = h(
    'button',
    {
      class: `iconbtn${picker.dropping ? ' active' : ''}`,
      title: 'Pick a color',
      'aria-label': 'Pick a color',
      'aria-pressed': String(picker.dropping),
      onclick: toggleDropper,
    },
    icon(icons.dropper),
  )
  const parts = [
    square,
    h('div', { class: 'sliders' }, dropper, h('div', { class: 'grow' }, hueBar, alphaBar)),
    h(
      'div',
      { class: 'values' },
      select(
        'Color format',
        COLOR_FORMATS.map((v) => ({ value: v, label: v })),
        picker.format,
        (v) => {
          picker.format = v
          render()
        },
      ),
      fields,
    ),
    h(
      'div',
      { class: 'page' },
      h('span', { class: 'muted' }, 'On this page'),
      h('div', { class: 'chips' }, ...picker.pageColors.slice(0, PAGE_COLORS).map(chip)),
    ),
  ]
  drawFields()
  show()
  return parts
}

/** Enter or leave the field to use the number. Arrow keys change it, with Shift by 10. */
function numberField(label: string, value: number, max: number, set: (v: number) => void, cls = '') {
  const input = h('input', {
    value: String(Math.round(value)),
    'aria-label': label,
    class: cls,
    onfocus: () => input.select(),
  })

  const use = () => {
    const v = parseFloat(input.value)
    if (isFinite(v)) set(clamp(v, 0, max))
  }

  input.addEventListener('change', use)
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    input.value = String(
      clamp((parseFloat(input.value) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1), 0, max),
    )
    use()
  })
  return input
}

/** Pressing or dragging on a slider. `x` and `y` go from 0 to 1. */
function onDrag(e: HTMLElement, set: (x: number, y: number) => void, commit: (final?: boolean) => void) {
  const move = (p: PointerEvent) => {
    const r = e.getBoundingClientRect()
    set(clamp((p.clientX - r.left) / r.width, 0, 1), clamp((p.clientY - r.top) / r.height, 0, 1))
    commit()
  }

  e.addEventListener('pointerdown', (p) => {
    e.setPointerCapture(p.pointerId)
    e.focus()
    move(p)
    e.onpointermove = move
  })
  e.addEventListener('pointerup', () => {
    e.onpointermove = null
    commit(true)
  })
}

/** Which way each arrow key goes. */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
}

/** Arrow keys on a slider, with Shift ten times as far. */
function onArrows(e: HTMLElement, move: (dx: number, dy: number) => void, commit: (final?: boolean) => void) {
  e.addEventListener('keydown', (key) => {
    const way = ARROWS[key.key]
    const far = key.shiftKey ? 10 : 1
    if (!way) return
    key.preventDefault()
    move(way[0] * far, way[1] * far)
    commit(true)
  })
}
