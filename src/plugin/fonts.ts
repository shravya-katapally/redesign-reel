/** The user's fonts: the list for the font picker, and names drawn in their own letters (rules 18a and 18b). */
import { isOutputPage } from '../shared/brand.ts'
import { INK } from '../shared/ink.ts'
import type { Face, Family } from '../shared/messages.ts'

/** Used when the chosen font is missing. Every Figma account has it. */
const FALLBACK: FontName = { family: 'Inter', style: 'Regular' }

/** Handwriting has the same line height in Figma and in the preview. */
export const LINE_HEIGHT: LineHeight = { unit: 'PERCENT', value: Math.round(INK.lineHeight * 100) }

/** Weights from thin to black, written the way byWeight() compares them. */
const WEIGHTS = ['thin', 'extralight', 'light', 'regular', 'medium', 'semibold', 'bold', 'extrabold', 'black']

/** Figma's order for weights: thin to black, each italic after its upright. Other names, such as Condensed, come last. */
export function byWeight(p: string, q: string): number {
  const rank = (style: string) => {
    const name = style.toLowerCase().replace(/ /g, '')
    const i = WEIGHTS.indexOf(name.replace('italic', '') || 'regular')
    return (i < 0 ? WEIGHTS.length : i) * 2 + (name.includes('italic') ? 1 : 0)
  }

  return rank(p) - rank(q) || p.localeCompare(q)
}

/** Every font the user can use in Figma, in alphabetical order. */
export async function listFonts(): Promise<Family[]> {
  const styles = new Map<string, string[]>()
  for (const { fontName } of await figma.listAvailableFontsAsync()) {
    const list = styles.get(fontName.family)
    if (list) list.push(fontName.style)
    else styles.set(fontName.family, [fontName.style])
  }
  return [...styles]
    .map(([name, list]) => ({ name, styles: list.sort(byWeight) }))
    .sort((p, q) => p.name.localeCompare(q.name))
}

/** Loads the chosen font, or Inter when it is not available on this computer. */
export async function loadFont(family: string, style: string, missing: Set<string>): Promise<FontName> {
  for (const font of [
    { family, style },
    { family, style: 'Regular' },
  ]) {
    try {
      await figma.loadFontAsync(font)
      return font
    } catch {
      /* try the next one */
    }
  }
  missing.add(family)
  await figma.loadFontAsync(FALLBACK)
  return FALLBACK
}

/**
 * A page the user is not looking at, or null when there is only one. Figma only draws text that is on a page, so
 * temporary texts go there and are removed right after. The layers panel never shows them.
 */
export async function offstage(): Promise<PageNode | null> {
  const others = figma.root.children.filter((p) => p !== figma.currentPage && !p.isPageDivider)
  const page = others.find(isOutputPage) ?? others[others.length - 1]
  if (!page) return null
  try {
    await page.loadAsync()
  } catch {
    return null
  }
  return page === figma.currentPage ? null : page
}

/** Font names drawn in their own font, like in Figma's font list. Without a page to hide on, the names stay plain. */
export async function drawFontNames(names: string[], stylesOf: (name: string) => string[]): Promise<Face[]> {
  const page = await offstage()
  const faces: Face[] = []
  for (const name of names)
    faces.push({ name, svg: page && (await drawFontName(name, stylesOf(name), page)) })
  return faces
}

/** One name as SVG. Null when the font has no letters or cannot be loaded. */
async function drawFontName(name: string, styles: string[], page: PageNode): Promise<string | null> {
  let text: TextNode | null = null
  try {
    const font = { family: name, style: styles.includes('Regular') ? 'Regular' : (styles[0] ?? 'Regular') }
    await figma.loadFontAsync(font)
    text = figma.createText()
    page.insertChild(0, text)
    // Far away from everything else on that page.
    text.x = text.y = 200000
    text.fontName = font
    text.fontSize = 13
    text.characters = name
    return await text.exportAsync({ format: 'SVG_STRING' })
  } catch {
    return null /* this font has no letters, or could not be loaded */
  } finally {
    text?.remove()
  }
}
