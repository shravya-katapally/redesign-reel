/** The fonts that come with the plugin window. */
const BUNDLED = ['Inter', 'Caveat']

/** Answers that were already found. */
const known = new Map<string, boolean>()

/** Whether this computer has the font, so the window can write with it. */
export function hasFont(name: string): boolean {
  if (BUNDLED.includes(name)) return true
  if (!known.has(name)) {
    const g = document.createElement('canvas').getContext('2d')!

    const width = (font: string) => {
      g.font = `40px ${font}`
      return g.measureText('mmmwWlli0Oag&').width
    }

    const safe = name.replace(/["\\]/g, '')
    // A missing font falls back to the second one, and then the text is just as wide.
    known.set(
      name,
      ['monospace', 'serif', 'sans-serif'].every((f) => width(`"${safe}", ${f}`) !== width(f)),
    )
  }
  return known.get(name)!
}
