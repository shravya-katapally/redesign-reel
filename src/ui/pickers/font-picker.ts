/** Like Figma's own font picker (rules 18a to 18c): search, filter, every name in its own letters, and the weights of the font. */
import type { InkStyle } from '../../shared/types.ts'
import { h, icon } from '../dom.ts'
import { hasFont } from '../has-font.ts'
import { icons } from '../icons.ts'
import { select } from '../menu.ts'
import { render } from '../render.ts'
import { picker, send } from '../state.ts'
import { panelHead } from './parts.ts'

type Font = Pick<InkStyle, 'family' | 'fontStyle'>

/** Height of a row, the same as `.fontrow` in the styles. */
const ROW = 28

/** Rows that are drawn at once. The list can have thousands of fonts, so only these are on the page. */
const DRAWN = 26

/** How many of those are above the part that shows, so fast scrolling does not show empty rows. */
const DRAWN_ABOVE = 6

/** The styles of one font, such as Regular and Bold. */
const stylesOf = (family: string) => picker.fonts?.find((f) => f.name === family)?.styles

/** Keeps the weight when the new font has it. */
function closestStyle(family: string, current: string): string {
  const styles = stylesOf(family) ?? []
  if (!styles.length || styles.includes(current)) return current
  return styles.includes('Regular') ? 'Regular' : styles[0]!
}

/** The whole picker, with its search field, filter, list and weights. */
export function fontPicker(current: Font, choose: (f: Font) => void, close: () => void): HTMLElement {
  const search = h('input', {
    class: 'grow',
    placeholder: 'Search fonts',
    value: picker.query,
    'aria-label': 'Search fonts',
    'data-keep': 'font-search',
  })
  const list = fontList(current, choose)
  search.addEventListener('input', () => {
    picker.query = search.value
    list.refill()
  })

  const setFilter = (v: typeof picker.filter) => {
    picker.filter = v
    picker.fontTop = 0
    render()
  }

  const styles = stylesOf(current.family) ?? [current.fontStyle]
  const box = h(
    'section',
    { class: 'picker', 'aria-label': 'Fonts' },
    panelHead('Fonts', close),
    h('label', { class: 'search' }, icon(icons.search), search),
    select<typeof picker.filter>(
      'Filter fonts',
      [
        { value: 'all', label: 'All fonts' },
        { value: 'used', label: 'Used in these frames' },
      ],
      picker.filter,
      setFilter,
    ),
    list.element,
    h(
      'div',
      { class: 'weight' },
      h('span', { class: 'muted' }, 'Weight'),
      select(
        'Font weight',
        styles.map((v) => ({ value: v, label: v })),
        current.fontStyle,
        (fontStyle) => choose({ family: current.family, fontStyle }),
      ),
    ),
  )
  box.addEventListener('keydown', (e) => {
    if (!(e.target as HTMLElement).closest('.select')) list.onKey(e)
  })
  // Runs right after the picker is on the page, because only then the list can scroll.
  queueMicrotask(list.open)
  return box
}

/** The list itself is never built again while it scrolls. Only rows at its edges come and go, so it keeps its place. */
function fontList(current: Font, choose: (f: Font) => void) {
  /** The fonts that fit the filter and the words in the search field. */
  const matching = () => {
    const words = picker.query.trim().toLowerCase().split(/\s+/)
    return (picker.fonts ?? []).filter(
      (f) =>
        (picker.filter === 'all' || picker.usedFonts.includes(f.name)) &&
        words.every((w) => f.name.toLowerCase().includes(w)),
    )
  }

  const pickFont = (family: string) => choose({ family, fontStyle: closestStyle(family, current.fontStyle) })
  let fonts = matching()
  /** The row chosen with the arrow keys. */
  let at = -1
  let timer = 0
  const inner = h('div', { class: 'tall' })
  const empty = h('p', { class: 'muted empty' })
  const element = h(
    'div',
    { class: 'fontrows', role: 'listbox', tabindex: '0', 'aria-label': 'Fonts' },
    inner,
    empty,
  )
  const drawn = new Map<number, HTMLElement>()

  const row = (n: number) => {
    const { name } = fonts[n]!
    const chosen = name === current.family
    const e = h(
      'div',
      {
        class: `fontrow${n === at ? ' at' : ''}`,
        role: 'option',
        'aria-selected': String(chosen),
        title: name,
        onclick: () => pickFont(name),
      },
      chosen ? icon(icons.check) : h('span', { class: 'icon' }),
      fontSample(name),
    )
    e.style.top = `${n * ROW}px`
    return e
  }

  /** Adds the rows that came into view, and removes the ones that left it. */
  const draw = () => {
    const first = Math.max(0, Math.floor(element.scrollTop / ROW) - DRAWN_ABOVE)
    const end = Math.min(fonts.length, first + DRAWN)
    for (const [n, e] of drawn)
      if (n < first || n >= end) {
        e.remove()
        drawn.delete(n)
      }
    for (let n = first; n < end; n++)
      if (!drawn.has(n)) {
        const e = row(n)
        drawn.set(n, e)
        inner.append(e)
      }
    // Figma draws the names that this computer cannot, once the list stands still.
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      if (!element.isConnected) return
      askFaces(
        [...drawn.keys()]
          .sort((p, q) => p - q)
          .map((n) => fonts[n]!.name)
          .filter((name) => !picker.faces.has(name) && !hasFont(name)),
      )
    }, 120)
  }

  /** Starts the list again after a search or with new fonts. */
  const fill = () => {
    fonts = matching()
    inner.style.height = `${fonts.length * ROW}px`
    empty.textContent = fonts.length ? '' : picker.fonts ? 'No fonts found' : 'Loading fonts...'
    empty.hidden = fonts.length > 0
    for (const e of drawn.values()) e.remove()
    drawn.clear()
  }

  // New pictures of names only change their own rows.
  picker.onFaces = (names) => {
    for (const [n, old] of drawn)
      if (names.includes(fonts[n]!.name)) {
        const e = row(n)
        old.replaceWith(e)
        drawn.set(n, e)
      }
  }
  element.addEventListener('scroll', () => {
    picker.fontTop = element.scrollTop
    draw()
  })

  const indexOfCurrent = () => fonts.findIndex((f) => f.name === current.family)
  return {
    element,
    /** Starts at the same place as before, or at the current font when the picker has just opened. */
    open() {
      fill()
      draw()
      if (picker.fontTop === null && picker.fonts) picker.fontTop = Math.max(0, (indexOfCurrent() - 2) * ROW)
      element.scrollTop = picker.fontTop ?? 0
      draw()
    },
    /** Shows the results of a new search from the top. */
    refill() {
      at = -1
      fill()
      element.scrollTop = 0
      draw()
    },
    /** The arrow keys go through the list, Enter picks. */
    onKey(e: KeyboardEvent) {
      if (e.key === 'Enter' && fonts[at]) {
        e.preventDefault()
        pickFont(fonts[at]!.name)
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const old = at
      at = Math.max(
        0,
        Math.min(fonts.length - 1, (at < 0 ? indexOfCurrent() : at) + (e.key === 'ArrowDown' ? 1 : -1)),
      )
      element.scrollTop = Math.max(
        (at + 1) * ROW - element.clientHeight,
        Math.min(element.scrollTop, at * ROW),
      )
      draw()
      for (const n of [old, at]) drawn.get(n)?.classList.toggle('at', n === at)
    },
  }
}

/** A font's name in its own letters. Figma draws those that this window does not have. */
function fontSample(name: string): HTMLElement {
  const box = h('span', { class: 'grow cut' })
  const svg = picker.faces.get(name)
  if (!svg) {
    box.textContent = name
    box.style.fontFamily = `"${name.replace(/"/g, '')}", Inter, sans-serif`
    return box
  }
  const [width, height] = ['width', 'height'].map(
    (k) => svg.match(new RegExp(` ${k}="([\\d.]+)"`))?.[1] ?? '0',
  )
  // Used as a mask, so the name takes the text color of the theme.
  const face = h('i', { class: 'face', role: 'img', 'aria-label': name })
  face.style.cssText = `width:${width}px;height:${height}px`
  face.style.setProperty('--face', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`)
  box.append(face)
  return box
}

/** Names that Figma was already asked to draw. */
const asked = new Set<string>()

/** Asks Figma to draw names, each only once. */
function askFaces(names: string[]) {
  const fresh = names.filter((n) => !asked.has(n))
  fresh.forEach((n) => asked.add(n))
  // A few at a time, so the first ones show quickly.
  for (let i = 0; i < fresh.length; i += 6) send({ type: 'faces', names: fresh.slice(i, i + 6) })
}
