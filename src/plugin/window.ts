/** Size and place of the plugin window. */
import { WINDOW } from '../shared/window.ts'

/** Figma's own bar on top of the plugin window. */
export const TITLE_BAR = 40

/** The window is never asked to be shorter than this, however small the canvas is. */
const MIN_HEIGHT = 480

/** The size of the normal window, not of the large one that covers the canvas. */
let size: { w: number; h: number } = { w: WINDOW.width, h: WINDOW.firstHeight }

/** Where the window was on the screen before it filled the canvas. */
let home: Vector | null = null

/** A copy, so nobody can change the real one. */
export const windowSize = () => ({ ...size })

/** The tallest window that fits the canvas, below Figma's own bar on top of the window. */
const tallest = () =>
  Math.max(MIN_HEIGHT, Math.floor(figma.viewport.bounds.height * figma.viewport.zoom) - 60)

/** The side panel opens to the left, so the main part of the window stays where it is. */
export function resizeWindow(w: number, wantedHeight: number) {
  const h = Math.round(Math.min(wantedHeight, tallest()))
  const grown = w - size.w
  figma.ui.resize(w, h)
  size = { w, h }
  if (!grown) return
  try {
    const { canvasSpace } = figma.ui.getPosition()
    figma.ui.reposition(canvasSpace.x - grown / figma.viewport.zoom, canvasSpace.y)
  } catch (e) {
    console.error(e)
  }
}

/** The window fills the canvas (rule 18h). `edge` is the space around it. */
export function fillCanvas(edge = 12) {
  const { bounds, zoom } = figma.viewport
  try {
    home = figma.ui.getPosition().windowSpace
    const width = Math.floor(bounds.width * zoom) - edge * 2
    const height = Math.floor(bounds.height * zoom) - TITLE_BAR - edge * 2
    figma.ui.resize(Math.max(480, width), Math.max(360, height))
    figma.ui.reposition(bounds.x + edge / zoom, bounds.y + edge / zoom)
  } catch (e) {
    console.error(e)
  }
}

/** Back to the size and place it had before. */
export function leaveCanvas() {
  try {
    figma.ui.resize(size.w, size.h)
    if (!home) return
    // The canvas may have moved in the meantime, so go by the place on the screen.
    const { canvasSpace, windowSpace } = figma.ui.getPosition()
    const { zoom } = figma.viewport
    figma.ui.reposition(
      canvasSpace.x + (home.x - windowSpace.x) / zoom,
      canvasSpace.y + (home.y - windowSpace.y) / zoom,
    )
    home = null
  } catch (e) {
    console.error(e)
  }
}
