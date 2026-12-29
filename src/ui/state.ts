/** Everything the window knows. Change it, then call `render()`. */
import type { ColorFormat } from '../shared/color.ts'
import type { Family, Format, Found, Job, LibraryColor, Picked, ToPlugin } from '../shared/messages.ts'
import { defaultBackground, isMerged } from '../shared/steps.ts'
import type { Doc } from '../shared/store.ts'
import type { ExportSettings, RGBA, Step } from '../shared/types.ts'

export type Screen = 'select' | 'comparing' | 'changes' | 'merge' | 'preview' | 'creating' | 'ready'

/** What the screens show. */
export const state = {
  screen: 'select' as Screen,

  // 1. Select Frames
  before: null as Picked | null,
  after: null as Picked | null,
  /** One frame is selected on the canvas, so “Use Selected Frame” works. */
  usable: false,
  /** The selected animation, when it was made with this plugin (rule 15b). */
  found: null as Found | null,
  /** “Edit this animation” is ticked. */
  editing: false,
  /** The note “Before you edit” is open. */
  about: false,

  // 2. Changes and 3. Preview
  doc: null as Doc | null,
  /** The selected step. */
  selected: '',
  /** Ticked rows on “Merge changes”. */
  ticked: [] as string[],
  settings: { background: defaultBackground(), speed: 1, size: 'auto', zoom: true } as ExportSettings,
  /** The side panel, or the picker that is open in it. */
  style: null as null | 'panel' | 'font' | 'color' | 'back',
  exporting: null as null | Format,

  // 4. Finish
  progress: { step: 1, of: 1 },
  version: 1,
  /** The version it was edited from. */
  from: undefined as number | undefined,
  /** The file that was already there, which can be exported again (rule 34d). */
  file: null as null | Format,
}

/** What the font and color pickers remember while they are closed. */
export const picker = {
  fonts: null as Family[] | null,
  /** Fonts in the chosen frames, for the filter. */
  usedFonts: [] as string[],
  /** Drawn font names. Null when a font has no letters. */
  faces: new Map<string, string | null>(),
  onFaces: null as ((names: string[]) => void) | null,
  /** Where the font list is scrolled to. Null right after opening. */
  fontTop: null as number | null,
  query: '',
  filter: 'all' as 'all' | 'used',

  colors: null as LibraryColor[] | null,
  /** Colors in the chosen frames. */
  pageColors: [] as RGBA[],
  tab: 'custom' as 'custom' | 'libraries',
  format: 'Hex' as ColorFormat,
  /** Kept for grey, which has no hue of its own. */
  hue: 0,
  /** The eyedropper is waiting for a click. */
  dropping: false,
}

/** Sends a message to the plugin. */
export const send = (message: ToPlugin) => parent.postMessage({ pluginMessage: message }, '*')

/** The selected step, or the first one. */
export const currentStep = (): Step | null =>
  state.doc?.steps.find((s) => s.id === state.selected) ?? state.doc?.steps[0] ?? null

/** Everything the plugin needs to build this animation. */
export function currentJob(): Job {
  const { steps, own, cmp } = state.doc!
  return {
    steps,
    own: Object.fromEntries(steps.filter(isMerged).flatMap((s) => s.changes.map((id) => [id, own[id]!]))),
    settings: state.settings,
    transitions: Object.fromEntries(cmp.changes.map((c) => [c.id, c.transition])),
  }
}

/** The user's computer asks for less motion. */
export const lessMotion = matchMedia('(prefers-reduced-motion: reduce)')
