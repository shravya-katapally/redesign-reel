/**
 * The Figma side of the eyedropper (rule 18d). Figma does not let plugins use its own tool, so the plugin takes a
 * picture of the canvas, and the window grows over it and shows that picture. See also src/ui/dropper.ts.
 */
import { brand } from '../shared/brand.ts'
import { restoreSelection, send } from './session.ts'
import { fillCanvas, leaveCanvas, TITLE_BAR, windowSize } from './window.ts'

/** The longest side of the picture, in pixels. Figma does not export anything larger. */
const LONGEST = 4096

/** The canvas color of a page without its own background. */
const FIGMA_GREY: RGB = { r: 0.96, g: 0.96, b: 0.96 }

/** Which click on the tool the picture is for. An answer that comes too late is dropped. */
let turn = 0

/** What the user saw when the picture was taken. */
let view: { bounds: Rect; zoom: number } | null = null

/** The window lies over the canvas now. */
let covering = false

/** `sharpness` is the number of screen pixels per pixel. */
export async function startEyedropper(sharpness: number) {
  const mine = ++turn
  const { bounds, zoom } = figma.viewport
  const selection = figma.currentPage.selection
  try {
    // The picture first, so the window never shows an empty canvas.
    const png = await photograph(
      bounds,
      zoom * Math.min(sharpness, LONGEST / (Math.max(bounds.width, bounds.height) * zoom)),
    )
    if (mine !== turn) return
    view = { bounds, zoom }
    const paint = figma.currentPage.backgrounds.find(
      (p): p is SolidPaint => p.type === 'SOLID' && p.visible !== false,
    )
    send({ type: 'scene', png, back: { ...(paint?.color ?? FIGMA_GREY) } })
  } catch (e) {
    console.error(e)
  } finally {
    // The previews in the window can still be picked.
    restoreSelection(selection)
  }
}

/** Puts the window back. Safe to call when the tool is not on. */
export function stopEyedropper() {
  turn++
  view = null
  if (covering) leaveCanvas()
  covering = false
}

/** The window has the picture, so it can grow over the canvas. Then it learns where the canvas and the plugin itself belong. */
export function coverCanvas() {
  if (!view || covering) return
  const { bounds, zoom } = view
  const { w, h } = windowSize()
  try {
    const was = figma.ui.getPosition().windowSpace
    covering = true
    fillCanvas(0)
    const now = figma.ui.getPosition()
    send({
      type: 'scene-at',
      canvas: {
        x: (bounds.x - now.canvasSpace.x) * zoom,
        y: (bounds.y - now.canvasSpace.y) * zoom - TITLE_BAR,
        w: bounds.width * zoom,
        h: bounds.height * zoom,
      },
      app: { x: was.x - now.windowSpace.x, y: was.y - now.windowSpace.y, w, h },
    })
  } catch (e) {
    console.error(e)
    stopEyedropper()
  }
}

/** A picture of everything the user sees on the canvas. The slice exists only for a moment and is always removed. */
async function photograph(area: Rect, scale: number): Promise<Uint8Array> {
  const slice = figma.createSlice()
  try {
    // At the bottom of the layers, so nothing in the panel moves.
    figma.currentPage.insertChild(0, slice)
    slice.name = `${brand.name} eyedropper`
    slice.x = area.x
    slice.y = area.y
    slice.resize(Math.max(1, area.width), Math.max(1, area.height))
    return await slice.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } })
  } finally {
    slice.remove()
  }
}
