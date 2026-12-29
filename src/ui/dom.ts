/** Builds the window without a framework. */
type Child = Node | string | null | false | undefined
type Props = { [k: string]: unknown }

/** A tiny element builder. Text is always set as text, so layer names can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener)
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  e.append(...children.filter((c): c is Node | string => !!c))
  return e
}

/** Puts one of the plugin's own drawings on the page. */
export const icon = (svg: string, cls = ''): HTMLElement => {
  const s = h('span', { class: `icon ${cls}`.trim() })
  s.innerHTML = svg
  return s
}
