/**
 * Start of the plugin. This side can read and write the Figma file, but shows nothing itself. The window
 * (src/ui/main.ts) shows everything, and asks for what it needs with messages (src/shared/messages.ts).
 */
import { brand } from '../shared/brand.ts'
import type { Family, ToPlugin } from '../shared/messages.ts'
import { WINDOW } from '../shared/window.ts'
import { hideNotice, openInMotion, tellTime } from './animation.ts'
import { createVariable, fileColors } from './colors.ts'
import { clearConfetti, confettiPageChanged } from './confetti.ts'
import { exportAs, exportSaved, windowFailed } from './export.ts'
import { coverCanvas, startEyedropper, stopEyedropper } from './eyedropper.ts'
import { drawFontNames, listFonts, offstage } from './fonts.ts'
import { chosenFrames, clear, edit, pick, reverse, runCompare, sendFrames, sendSelection } from './frames.ts'
import { takePictures } from './pictures.ts'
import { send, session } from './session.ts'
import { fillCanvas, leaveCanvas, resizeWindow } from './window.ts'
import { drawWords } from './words.ts'

figma.showUI(__html__, {
  width: WINDOW.width,
  height: WINDOW.firstHeight,
  title: brand.windowTitle,
  themeColors: true,
})

figma.on('selectionchange', () => {
  void sendSelection()
})
figma.on('currentpagechange', () => {
  confettiPageChanged()
  void sendSelection()
})
figma.on('close', () => {
  // Its button would do nothing without the plugin.
  hideNotice()
  clearConfetti()
})

/** The font list that was last sent, to look up the styles of a font. */
let families: Family[] = []

/** The styles of one font, such as Regular and Bold. */
const stylesOf = (name: string) => families.find((f) => f.name === name)?.styles ?? []

/** Sharper pictures for a large preview. Without them, it keeps the ones it has. */
async function sharpen(scale: number) {
  const frames = await chosenFrames()
  if (!session.comparison || !frames) return
  try {
    send({ type: 'sharp', ...(await takePictures(session.comparison, frames, scale)) })
  } catch (e) {
    console.error(e)
  }
}

figma.ui.onmessage = async (m: ToPlugin) => {
  switch (m.type) {
    // The window
    case 'ready':
      await sendSelection()
      sendFrames()
      break
    case 'resize':
      resizeWindow(m.width, m.height)
      break
    case 'fullscreen':
      if (m.on) fillCanvas()
      else leaveCanvas()
      break
    case 'close':
      figma.closePlugin()
      break
    // 1. Select Frames
    case 'pick':
      await pick(m.slot)
      break
    case 'clear':
      hideNotice()
      clear(m.slot)
      break
    case 'reverse':
      hideNotice()
      reverse()
      break
    case 'edit':
      hideNotice()
      await edit(m.on)
      break
    case 'compare':
      hideNotice()
      await runCompare()
      break
    // Previews
    case 'sharpen':
      await sharpen(m.scale)
      break
    case 'letters':
      send({
        type: 'letters',
        scale: m.scale,
        words: await drawWords(m.asks, (await offstage()) ?? figma.currentPage, m.scale),
      })
      break
    // Fonts and colors
    case 'fonts':
      families = await listFonts()
      send({ type: 'fonts', families })
      break
    case 'faces':
      send({ type: 'faces', faces: await drawFontNames(m.names, stylesOf) })
      break
    case 'colors':
      send({ type: 'colors', colors: await fileColors() })
      break
    case 'create-variable':
      await createVariable(m.color, m.name)
      break
    case 'dropper':
      if (m.on) await startEyedropper(m.scale ?? 2)
      else stopEyedropper()
      break
    case 'dropper-ready':
      coverCanvas()
      break
    // The finished animation
    case 'open-in-motion':
      await openInMotion(m.job, m.calm)
      break
    case 'export':
      await exportAs(m.format, m.job, m.again)
      break
    case 'saved':
      await exportSaved(m.format, m.calm)
      break
    case 'film-failed':
      windowFailed(m.format, m.reason)
      break
    case 'clock':
      tellTime(m.when)
      break
  }
}
