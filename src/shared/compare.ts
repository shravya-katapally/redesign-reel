/** Finds every difference between two frames. The steps are in the folder next to this file. */
import { explainMoves } from './compare/causes.ts'
import { describeChanges } from './compare/describe.ts'
import { Draft } from './compare/draft.ts'
import { compareLooks } from './compare/looks.ts'
import { addLayer } from './compare/match.ts'
import { calmOrder } from './settle.ts'
import type { Comparison, Snap } from './types.ts'

/** Works on plain copies of the layers, so it can be tested without Figma. */
export function compare(before: Snap, after: Snap): Comparison {
  const draft = new Draft()
  // 1. Which layer in Before is which layer in After.
  const root = addLayer(draft, before, after)
  // 2. Colors, borders, effects and text.
  for (const layer of Object.values(draft.layers)) if (layer.status === 'both') compareLooks(draft, layer)
  // 3. Place and size, and which change causes each movement.
  explainMoves(draft)
  // 4. A list with names, in an order that keeps the design whole.
  return calmOrder({ root, layers: draft.layers, changes: describeChanges(draft, root) })
}
