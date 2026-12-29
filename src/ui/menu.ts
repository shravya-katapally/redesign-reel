/** Dropdown menus in Figma's style: a check on the current item, arrow keys, Enter and Esc. */
import { h, icon } from './dom.ts'
import { icons } from './icons.ts'

/** One line in a menu. */
interface Option<T> {
  value: T
  label: string
  /** Why it cannot be chosen now. */
  off?: string
}

/** Space to the edge of the window, and between the menu and its button. */
const EDGE = 4

/** Closes the open menu. Null when there is none. */
let close: (() => void) | null = null

/** Safe to call when no menu is open. */
export const closeMenu = () => close?.()

/** `current` is null for a list of actions, such as Export. That needs no room for the check. */
export function openMenu<T>(
  anchor: HTMLElement,
  options: Option<T>[],
  current: T | null,
  pick: (value: T) => void,
) {
  closeMenu()
  const isChoice = current !== null
  const items = options.map(({ value, label, off }) => {
    const chosen = value === current
    return h(
      'button',
      {
        class: 'item',
        role: isChoice ? 'menuitemradio' : 'menuitem',
        'aria-checked': isChoice ? String(chosen) : undefined,
        disabled: !!off,
        onclick: () => {
          done()
          pick(value)
        },
      },
      isChoice && (chosen ? icon(icons.check) : h('span', { class: 'icon' })),
      label,
      off && h('span', { class: 'why' }, off),
    )
  })
  const menu = h('div', { class: `menu${isChoice ? '' : ' plain'}`, role: 'menu' }, ...items)
  const backdrop = h('div', { class: 'back', onpointerdown: () => done() })

  const done = () => {
    backdrop.remove()
    menu.remove()
    close = null
    removeEventListener('keydown', onKey, true)
    if (anchor.isConnected) anchor.focus()
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      done()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const usable = items.filter((q) => !q.disabled)
      const at = usable.indexOf(document.activeElement as HTMLButtonElement)
      usable[(at + (e.key === 'ArrowDown' ? 1 : -1) + usable.length) % usable.length]!.focus()
    }
  }

  document.body.append(backdrop, menu)
  place(menu, anchor.getBoundingClientRect())
  addEventListener('keydown', onKey, true)
  close = done
  ;(items[options.findIndex((o) => o.value === current)] ?? items.find((q) => !q.disabled))?.focus()
}

/** Below the button, or above it when there is no room. Right edges aligned, inside the window. */
function place(menu: HTMLElement, anchor: DOMRect) {
  const { width, height } = menu.getBoundingClientRect()
  menu.style.minWidth = `${anchor.width}px`
  menu.style.left = `${Math.max(EDGE, Math.min(anchor.right - Math.max(width, anchor.width), innerWidth - width - EDGE))}px`
  const below = anchor.bottom + EDGE
  const above = anchor.top - EDGE - height
  const bottom = innerHeight - EDGE
  menu.style.top = `${below + height <= bottom ? below : above >= EDGE ? above : Math.max(EDGE, bottom - height)}px`
  menu.style.maxHeight = `${innerHeight - 2 * EDGE}px`
}

/** A field that opens a menu. `shown` replaces the name of the current option. */
export function select<T>(
  label: string,
  options: Option<T>[],
  current: T,
  pick: (value: T) => void,
  shown?: string,
): HTMLElement {
  const field = h(
    'button',
    {
      class: 'select',
      'aria-label': label,
      'aria-haspopup': 'menu',
      onclick: () => openMenu(field, options, current, pick),
    },
    h('span', { class: 'grow' }, shown ?? options.find((o) => o.value === current)?.label ?? ''),
    icon(icons.down),
  )
  return field
}
