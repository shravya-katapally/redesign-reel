/** Drag to reorder with live feedback. Esc, or letting go far outside, cancels (rules 2, 3, 22 and 24). */

/** How a list can be sorted. */
interface Options {
  axis: 'x' | 'y'
  /** Drag only from this part of the item. Without it, the whole item can be dragged after a few pixels. */
  handle?: string
  /** Shows a line where the item will land. */
  line?: boolean
  onDrag: (dragging: boolean) => void
  onDrop: (from: number, to: number) => void
}

/** So far outside the list, letting go cancels. */
const OUTSIDE = 48

/** So close to the top or bottom edge, a long list scrolls by itself. */
const SCROLL_ZONE = 20

/** The fastest that it scrolls, in pixels per picture. */
const SCROLL_SPEED = 8

/** Lets the user drag the items in a box, or move them with Alt and the arrow keys. */
export function sortable(box: HTMLElement, items: HTMLElement[], o: Options) {
  const [back, forward] = o.axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
  items.forEach((item, from) => {
    const grip = o.handle ? item.querySelector<HTMLElement>(o.handle)! : item
    grip.addEventListener('pointerdown', (e) => {
      if (!e.button) startDrag(box, items, from, grip, e, o)
    })
    grip.addEventListener('keydown', (e) => {
      if (!e.altKey || (e.key !== back && e.key !== forward)) return
      const to = e.key === back ? from - 1 : from + 1
      if (to < 0 || to >= items.length) return
      e.preventDefault()
      o.onDrop(from, to)
    })
  })
}

/** One drag, from pressing the mouse button to letting it go. */
function startDrag(
  box: HTMLElement,
  items: HTMLElement[],
  from: number,
  grip: HTMLElement,
  down: PointerEvent,
  o: Options,
) {
  const sideways = o.axis === 'x'
  const item = items[from]!
  // Everything is measured once, along the direction of the list.
  const spans = items.map((e) => {
    const r = e.getBoundingClientRect()
    return sideways ? { start: r.left, size: r.width } : { start: r.top, size: r.height }
  })
  const own = spans[from]!
  const first = spans[0]!
  const last = spans[spans.length - 1]!
  const gap = spans.length > 1 ? Math.max(0, spans[1]!.start - first.start - first.size) : 0
  const pointer = (e: PointerEvent) => (sideways ? e.clientX : e.clientY)
  const scrolled = () => (sideways ? box.scrollLeft : box.scrollTop)
  const scrollStart = scrolled()
  const scrollEnd = box.scrollHeight - box.clientHeight

  let to = from
  let dragging = false
  let outside = false
  let latest = down
  let speed = 0
  let request = 0
  let line: HTMLElement | null = null

  /** The pointer moved far enough, so this is a drag and not a click. */
  const begin = () => {
    dragging = true
    o.onDrag(true)
    item.classList.add('lifted')
    box.classList.add('sorting')
    grip.setPointerCapture(down.pointerId)
    if (!o.line) return
    line = document.createElement('i')
    line.className = 'dropline'
    box.append(line)
  }

  /** Follows the pointer, and works out where the item would land. */
  const move = (e: PointerEvent) => {
    latest = e
    // A list that scrolled during the drag has carried its items along.
    const distance = pointer(e) - pointer(down) + scrolled() - scrollStart
    if (!dragging) {
      if (Math.abs(distance) < (o.handle ? 1 : 4)) return
      begin()
    }
    const r = box.getBoundingClientRect()
    if (!sideways) {
      const above = r.top + SCROLL_ZONE - e.clientY
      const below = e.clientY - r.bottom + SCROLL_ZONE
      // The closer to the edge, the faster.
      speed = 0
      if (below > 0) speed = Math.min(SCROLL_SPEED, below / 2.5)
      if (above > 0) speed = -Math.min(SCROLL_SPEED, above / 2.5)
      if (speed && !request) request = requestAnimationFrame(scroll)
    }
    outside =
      e.clientX < r.left - OUTSIDE ||
      e.clientX > r.right + OUTSIDE ||
      e.clientY < r.top - OUTSIDE ||
      e.clientY > r.bottom + OUTSIDE
    const middle = own.start + own.size / 2 + distance
    to = outside ? from : spans.filter((s, i) => i !== from && s.start + s.size / 2 < middle).length

    const shift = (v: number) => (sideways ? `translateX(${v}px)` : `translateY(${v}px)`)
    // The dragged item stays inside its list, and the others make room.
    const place = Math.max(
      first.start - own.start,
      Math.min(last.start + last.size - own.start - own.size, distance),
    )
    const room = own.size + gap
    items.forEach((q, i) => {
      let transform = ''
      if (i === from) transform = shift(place)
      else if (i > from && i <= to) transform = shift(-room)
      else if (i < from && i >= to) transform = shift(room)
      q.style.transform = transform
    })
    if (line) {
      const target = spans[to]!
      const edge = to > from ? target.start + target.size - own.size : target.start
      line.style.left = `${edge - r.left + (sideways ? scrollStart : 0) - gap / 2 - 1}px`
      line.hidden = outside
    }
  }

  /** Keeps a long list moving while the pointer stays near its edge. */
  const scroll = () => {
    request = 0
    const before = box.scrollTop
    // An item pushed past the end must not make the list longer.
    box.scrollTop = Math.max(0, Math.min(scrollEnd, before + (outside ? 0 : speed)))
    if (box.scrollTop === before) return
    move(latest)
    if (speed && !request) request = requestAnimationFrame(scroll)
  }

  /** Puts everything back. `drop` is false when the drag was cancelled. */
  const end = (drop: boolean) => {
    cancelAnimationFrame(request)
    speed = 0
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', onUp)
    removeEventListener('pointercancel', onCancel)
    removeEventListener('keydown', onKey, true)
    if (!dragging) return
    items.forEach((q) => {
      q.style.transform = ''
      q.classList.remove('lifted')
    })
    box.classList.remove('sorting')
    line?.remove()

    // The click that follows a drag must not select the item.
    const swallow = (e: Event) => {
      e.stopPropagation()
      e.preventDefault()
    }

    addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', swallow, true), 0)
    o.onDrag(false)
    if (drop && !outside && to !== from) o.onDrop(from, to)
  }

  const onUp = () => end(true)
  const onCancel = () => end(false)

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      end(false)
    }
  }

  addEventListener('pointermove', move)
  addEventListener('pointerup', onUp)
  addEventListener('pointercancel', onCancel)
  addEventListener('keydown', onKey, true)
}
