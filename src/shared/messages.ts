/** Everything the plugin (which talks to Figma) and its window (which the user sees) say to each other. */
import type { Rect } from './geometry.ts'
import type { Ask } from './letters.ts'
import type { Doc } from './store.ts'
import type { ColorLink, Comparison, ExportSettings, RGB, RGBA, Step, Transition } from './types.ts'

/** The two fields on the first page. */
export type Slot = 'before' | 'after'

/** A chosen frame, with a small picture of it. */
export interface Picked {
  id: string
  name: string
  thumb: Uint8Array
}

/** A layer as a picture, for the preview. `seen` and `box` are its visible and its own area, relative to its parent. */
export interface Picture {
  key: string
  role: 'before' | 'after'
  png: Uint8Array
  scale: number
  seen: Rect | null
  box: Rect
}

/** A font with its styles, such as Regular and Bold. */
export interface Family {
  name: string
  styles: string[]
}

/** A font's name drawn in the font itself, or null when it has no letters. */
export interface Face {
  name: string
  svg: string | null
}

/** A color style or variable, with the color it has right now. */
export interface LibraryColor extends ColorLink {
  color: RGBA
}

/** A picture of the canvas for the eyedropper. Then where it and the plugin itself lie in the large window, in pixels. */
export interface Scene {
  png: Uint8Array
  back: RGB
}

/** Where the canvas and the plugin itself belong in the large window, in pixels. */
export interface Place {
  canvas: Rect
  app: Rect
}

/** Figma makes all three. The plugin window makes them itself when the background is transparent, or when Figma cannot. */
export type Format = 'GIF' | 'MP4' | 'WebM'

/** One piece of handwriting as a picture, so a recorded video has the real font. */
export interface Word {
  id: string
  png: Uint8Array
  w: number
  h: number
  seen: Rect
}

/** The user's choices, for one animation. */
export interface Job {
  steps: Step[]
  settings: ExportSettings
  transitions: Record<string, Transition>
  /** What each change in a merged step had by itself, for Split. */
  own?: Record<string, Step>
}

/** The selected animation. `missing` has the names of original frames that are not in this file. */
export interface Found {
  version: number
  made: string
  missing: string[]
}

/** From the window to the plugin. */
export type ToPlugin =
  | { type: 'ready' }
  | { type: 'resize'; width: number; height: number }
  /** The window fills the canvas, or goes back to where it was. */
  | { type: 'fullscreen'; on: boolean }
  /** Asks for sharper layer pictures, for a large preview. */
  | { type: 'sharpen'; scale: number }
  | { type: 'pick'; slot: Slot }
  | { type: 'clear'; slot: Slot }
  | { type: 'reverse' }
  | { type: 'compare' }
  /** The checkbox “Edit this animation”. */
  | { type: 'edit'; on: boolean }
  | { type: 'clock'; when: string }
  | { type: 'fonts' }
  | { type: 'colors' }
  | { type: 'faces'; names: string[] }
  | { type: 'letters'; asks: Ask[]; scale: number }
  /** Shows the canvas inside the window while the eyedropper is on. `scale` is the sharpness of the screen. */
  | { type: 'dropper'; on: boolean; scale?: number }
  /** The picture is ready to be shown, so the window can grow. */
  | { type: 'dropper-ready' }
  /** Makes a color variable and uses it. */
  | { type: 'create-variable'; color: RGB; name: string }
  | { type: 'open-in-motion'; job: Job; calm: boolean }
  /** `again` makes a file that was already exported once more, without asking (rule 34d). */
  | { type: 'export'; job: Job; format: Format; again: boolean }
  | { type: 'saved'; format: Format; calm: boolean }
  | { type: 'film-failed'; format: Format; reason: string }
  | { type: 'close' }

/** From the plugin to the window. */
export type ToUi =
  | { type: 'selection'; usable: boolean; found: Found | null }
  | { type: 'frames'; before: Picked | null; after: Picked | null; editing: boolean }
  | { type: 'clock' }
  | {
      type: 'compared'
      cmp: Comparison
      pictures: Picture[]
      images: Record<string, Uint8Array>
      /** The saved settings of an animation that is edited again. */
      again?: Doc & {
        settings: ExportSettings
      }
    }
  | { type: 'compare-failed' }
  | { type: 'sharp'; pictures: Picture[]; images: Record<string, Uint8Array> }
  | { type: 'fonts'; families: Family[] }
  | { type: 'colors'; colors: LibraryColor[] }
  | { type: 'faces'; faces: Face[] }
  | { type: 'letters'; words: Word[]; scale: number }
  | { type: 'progress'; step: number; of: number }
  | ({ type: 'scene' } & Scene)
  | ({ type: 'scene-at' } & Place)
  | { type: 'variable-created'; made: LibraryColor }
  | {
      type: 'opened'
      /** The animation was already there. */
      again: boolean
      version: number
      /** The version it was edited from, when that is on the same page. */
      from?: number
      /** This animation was exported in this format before, so no file was made. */
      file?: Format
    }
  | { type: 'open-failed' }
  | { type: 'exported'; format: Format; name: string; bytes: Uint8Array }
  | {
      type: 'film'
      format: Format
      name: string
      words: Word[]
      scale: number
      pictures: Picture[]
      images: Record<string, Uint8Array>
    }
  | { type: 'export-failed' }
  | { type: 'export-again'; format: Format; again: boolean }
