/** Handwriting in the user's real font as pictures, for the preview and for files that the plugin window makes. */
import type { Ink } from '../shared/ink.ts'
import type { Ask } from '../shared/letters.ts'
import type { Word } from '../shared/messages.ts'
import type { Plan } from '../shared/timeline.ts'
import type { RGBA } from '../shared/types.ts'
import { LINE_HEIGHT, loadFont } from './fonts.ts'

/** The color of letters that the window colors by itself. */
const BLACK: RGBA = { r: 0, g: 0, b: 0, a: 1 }

/** Writes one text on a layer that exists only for a moment, and returns its picture. */
export async function drawWord(
  ask: Ask,
  { a, ...color }: RGBA,
  page: PageNode,
  scale: number,
  missing: Set<string>,
): Promise<Word | null> {
  const font = await loadFont(ask.family, ask.fontStyle, missing)
  const text = figma.createText()
  try {
    // At the bottom of the layers, in the same instant, so nothing in the panel moves.
    page.insertChild(0, text)
    text.fontName = font
    text.fontSize = ask.size
    text.lineHeight = LINE_HEIGHT
    text.fills = [{ type: 'SOLID', color, opacity: a }]
    if (ask.width) {
      text.resize(Math.max(40, ask.width), 20)
      text.textAutoResize = 'HEIGHT'
      if (ask.right) text.textAlignHorizontal = 'RIGHT'
    }
    text.characters = ask.text
    const box = text.absoluteBoundingBox!
    const seen = text.absoluteRenderBounds
    if (!seen) return null
    return {
      id: ask.id,
      w: text.width,
      h: text.height,
      seen: { x: seen.x - box.x, y: seen.y - box.y, w: seen.width, h: seen.height },
      png: await text.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } }),
    }
  } finally {
    text.remove()
  }
}

/** For the preview. Black, because the window gives them their color, so a new color needs no new pictures. */
export async function drawWords(asks: Ask[], page: PageNode, scale: number): Promise<Word[]> {
  const words: Word[] = []
  for (const ask of asks) {
    try {
      const word = await drawWord(ask, BLACK, page, scale, new Set())
      if (word) words.push(word)
    } catch (e) {
      console.error(e)
    }
  }
  return words
}

/** All words of a film that the plugin window records itself, in their own color. */
export async function drawFilmWords(
  film: Plan,
  page: PageNode,
  scale: number,
): Promise<{ words: Word[]; missingFonts: string[] }> {
  const words = new Map<string, Word>()
  const missing = new Set<string>()

  /** Draws one piece of text, unless it was already drawn. */
  const add = async (id: string, text: string, ink: Ink, width?: number) => {
    if (words.has(id)) return
    const { family, fontStyle, color, side } = ink.setup.style
    const word = await drawWord(
      { id, text, family, fontStyle, size: ink.size, width, right: !!width && side === 'left' },
      color,
      page,
      scale,
      missing,
    )
    if (word) words.set(id, word)
  }

  for (const ink of film.inks) {
    if (ink.comment) await add(`${ink.step}|comment`, ink.comment.text, ink, ink.comment.note.w)
    if (ink.setup.numbers)
      for (const m of ink.measures) for (const v of m.value) await add(`${ink.step}|${v}`, `${v} px`, ink)
  }
  return { words: [...words.values()], missingFonts: [...missing] }
}
