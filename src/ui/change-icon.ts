/** The icon in front of each change. */
import { changeIcons } from '../icons/changes/index.ts'
import { kindName, type KindId } from '../shared/kinds.ts'
import { icon } from './dom.ts'

/** The icon of the most noticeable part of a change. The tooltip lists every part (rules 37e and 37f). */
export function changeIcon(kind: KindId | 'merged', kinds: KindId[] = []): HTMLElement {
  const e = icon(changeIcons[kind])
  const names =
    kind === 'merged' ? ['Merged'] : [kindName(kind), ...kinds.filter((k) => k !== kind).map(kindName)]
  e.title = names.join(', ')
  e.setAttribute('role', 'img')
  e.setAttribute('aria-label', e.title)
  return e
}
