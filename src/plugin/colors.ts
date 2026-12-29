/** Color styles and variables of this file, for the color picker (rule 18d). */
import type { LibraryColor } from '../shared/messages.ts'
import type { RGB as Rgb } from '../shared/types.ts'
import { fail, reasonOf, send } from './session.ts'

/** What a variable stands for, also through other variables. */
async function valueOf(v: Variable): Promise<VariableValue | undefined> {
  let value: VariableValue | undefined = Object.values(v.valuesByMode)[0]
  for (let i = 0; i < 8 && value && typeof value === 'object' && 'type' in value; i++) {
    const next: Variable | null = await figma.variables.getVariableByIdAsync((value as VariableAlias).id)
    value = next ? Object.values(next.valuesByMode)[0] : undefined
  }
  return value
}

/** Every style and variable with one plain color, and the color it has right now. */
export async function fileColors(): Promise<LibraryColor[]> {
  const out: LibraryColor[] = []
  for (const style of await figma.getLocalPaintStylesAsync()) {
    const [paint, more] = style.paints
    if (!more && paint?.type === 'SOLID')
      out.push({
        kind: 'style',
        id: style.id,
        name: style.name,
        color: { ...paint.color, a: paint.opacity ?? 1 },
      })
  }
  for (const v of await figma.variables.getLocalVariablesAsync('COLOR')) {
    const value = await valueOf(v)
    if (value && typeof value === 'object' && 'r' in value)
      out.push({ kind: 'variable', id: v.id, name: v.name, color: { a: 1, ...value } })
  }
  return out
}

/** A new color variable, in the first collection of the file or in a new one called Colors. */
export async function createVariable(color: Rgb, wantedName: string) {
  try {
    const collections = await figma.variables.getLocalVariableCollectionsAsync()
    const home =
      collections.find((c) => c.name === 'Colors') ??
      collections[0] ??
      figma.variables.createVariableCollection('Colors')
    const taken = new Set(
      (await figma.variables.getLocalVariablesAsync())
        .filter((v) => v.variableCollectionId === home.id)
        .map((v) => v.name),
    )
    let name = wantedName
    for (let i = 2; taken.has(name); i++) name = `${wantedName} ${i}`
    const variable = figma.variables.createVariable(name, home, 'COLOR')
    for (const mode of home.modes) variable.setValueForMode(mode.modeId, color)
    send({
      type: 'variable-created',
      made: { kind: 'variable', id: variable.id, name, color: { ...color, a: 1 } },
    })
    figma.notify(`Variable ${name} created in ${home.name}. You can rename it in your local variables.`)
  } catch (e) {
    fail(`The variable could not be created. ${reasonOf(e)}`.trim(), e)
  }
}
