/** GIF, MP4 and WebM. The animated frame stays on the output page, like after “Open in Motion” (rules 29 to 32 and 34d). */
import { brand, isOutputPage } from '../shared/brand.ts'
import type { Format, Job } from '../shared/messages.ts'
import { backing } from '../shared/steps.ts'
import { plan, type Plan } from '../shared/timeline.ts'
import type { Comparison } from '../shared/types.ts'
import {
  animationPage,
  celebrate,
  findTwins,
  hideNotice,
  isKnown,
  keptFrom,
  makeAnimation,
  MESSAGE_TIME,
  NO_PAGE,
  offerDuplicate,
  showAnimation,
  withTransitions,
  type Kept,
} from './animation.ts'
import { offstage } from './fonts.ts'
import { chosenFrames } from './frames.ts'
import { filesOf, rememberFile, type Animation } from './memory.ts'
import { buildOutput } from './output.ts'
import { takePictures } from './pictures.ts'
import { fail, FRAME_GONE, notifyMissing, reasonOf, restoreSelection, send, session } from './session.ts'
import type { SourcePair } from './snapshot.ts'
import { exportVideo } from './video.ts'
import { drawFilmWords } from './words.ts'

/** The longest side of a file that the plugin window makes itself, in pixels. */
const LONGEST = { GIF: 800, video: 1920 }

/** The format in a sentence. */
const named = (format: Format) => `${format === 'MP4' ? 'an' : 'a'} ${format}`

/** The export that is busy right now. */
interface Running {
  job: Job
  /** The user asked for a file they already had, from the last window. */
  again: boolean
  note: NotificationHandler
  /** What Figma said when it could not make the file. */
  reason: string
  /** Where the user goes once the file is saved. */
  kept: Kept | null
}

/** Null when nothing is being exported. */
let running: Running | null = null

/** False once Figma has refused to make a file from a page that is not open. */
let worksFromClosedPage = true

/**
 * Makes one file. When this animation was already exported in this format, it makes nothing and takes the user to
 * the animation instead, unless they ask for the file `again` (rule 34d).
 */
export async function exportAs(format: Format, job: Job, again: boolean) {
  const frames = await chosenFrames()
  if (!session.comparison || !frames) {
    send({ type: 'export-failed' })
    return fail(FRAME_GONE)
  }
  hideNotice()
  let page: PageNode
  let recipe: string
  let twins: Animation[]
  try {
    page = (await animationPage()).page
    ;({ recipe, twins } = await findTwins(job, frames, page))
  } catch (e) {
    console.error(e)
    return exportFailed(format, reasonOf(e), again)
  }
  const exported = twins.find((t) => filesOf(t.frame).includes(format))
  const twin = exported ?? twins[0]
  if (exported && !again) return showExported(format, job, keptFrom(exported, page))

  const run: Running = (running = {
    job,
    again,
    note: figma.notify(`Exporting ${format}...`, { timeout: Infinity }),
    reason: '',
    kept: twin ? keptFrom(twin, page) : null,
  })
  const selection = figma.currentPage.selection
  const name = `${frames.after.name.replace(/[^\p{L}\p{N} ._-]/gu, '')} ${brand.outputFrameSuffix}.${format.toLowerCase()}`
  try {
    const cmp = withTransitions(session.comparison, job)
    const film = plan(cmp, job.steps, job.settings)
    if (!run.kept) {
      try {
        run.kept = await makeAnimation(job, frames, page, recipe)
        session.base = { id: run.kept.frame.id, version: run.kept.version }
        notifyMissing(run.kept.missingFonts)
      } catch (e) {
        console.error(e)
        run.reason = reasonOf(e)
      }
    }

    // Figma does not say whether its files keep a transparent background, so the window makes those itself.
    const solid = backing(job.settings.background).a === 1

    /** A short-lived second frame with the same animation. */
    const copyOn = async (home: PageNode) =>
      (await buildOutput(cmp, film, frames, home, job.settings.background)).frame

    const bytes = run.kept && solid ? await exportInFigma(format, run, run.kept, copyOn) : null
    if (bytes) send({ type: 'exported', format, name, bytes })
    else await exportInWindow(format, name, film, cmp, frames)
  } catch (e) {
    console.error(e)
    exportFailed(format, reasonOf(e), again)
  } finally {
    restoreSelection(selection)
  }
}

/** The file was made before. Shows its animation, and the window offers to make the file once more. */
async function showExported(format: Format, job: Job, kept: Kept) {
  try {
    await showAnimation(kept)
  } catch (e) {
    send({ type: 'export-failed' })
    return fail(`The animation could not be shown. ${reasonOf(e)}`.trim(), e)
  }
  offerDuplicate(job, `You already exported this animation as ${named(format)}, so it is selected here.`)
  send({ type: 'opened', again: true, version: kept.version, file: format })
}

/** Tries the kept frame first, and then a short-lived copy on the open page. Null when Figma cannot make the file. */
async function exportInFigma(
  format: Format,
  run: Running,
  kept: Kept,
  copyOn: (page: PageNode) => Promise<FrameNode>,
): Promise<Uint8Array | null> {
  const { page, frame, same } = kept
  const isOpen = page === figma.currentPage
  if (worksFromClosedPage || isOpen) {
    try {
      // An older frame may have been edited by hand in Motion. The file must match the preview, so it comes from a fresh copy.
      return same
        ? await exportVideo(await copyOn(page), format, { remove: true })
        : await exportVideo(frame, format, { remove: false })
    } catch (e) {
      console.error(e)
      run.reason = reasonOf(e)
      if (!isOpen) worksFromClosedPage = false
    }
  }
  if (isOpen) return null
  try {
    return await exportVideo(await copyOn(figma.currentPage), format, { remove: true })
  } catch (e) {
    console.error(e)
    run.reason = reasonOf(e)
    return null
  }
}

/** The plugin window makes the file from the same plan as the preview. This sends what it needs from Figma. */
async function exportInWindow(format: Format, name: string, film: Plan, cmp: Comparison, frames: SourcePair) {
  const longest = Math.max(film.stage.w, film.stage.h)
  let scale = (format === 'GIF' ? LONGEST.GIF : LONGEST.video) / longest
  // WebM is recorded while it plays, so its pictures must not take too long to draw.
  if (format === 'WebM') scale = Math.min(2, scale)
  const zoom = Math.max(1, ...film.camera.s.map((k) => k.v))
  const { words, missingFonts } = await drawFilmWords(
    film,
    (await offstage()) ?? figma.currentPage,
    scale * zoom,
  )
  const shots = await takePictures(cmp, frames, scale * zoom)
  send({ type: 'film', format, name, words, scale, ...shots })
  notifyMissing(missingFonts)
}

/** The file is in the downloads. Now the same ending as “Open in Motion”: the page, the frame, the last window and confetti. */
export async function exportSaved(format: Format, calm: boolean) {
  const run = running
  const kept = run?.kept
  const message = `${format} saved to your downloads`
  stopRunning()
  const here = !!kept && !kept.frame.removed
  if (here) rememberFile(kept.frame, format)
  // Without a frame there is nothing to show. After “again”, the last window is already open.
  if (!here || run!.again) {
    figma.notify(message, { timeout: MESSAGE_TIME.saved })
    return
  }
  const known = isKnown(kept)
  if (known) offerDuplicate(run!.job, `${message}. The animation was already here, so it is selected.`)
  else figma.notify(message, { timeout: MESSAGE_TIME.saved })
  try {
    if (!isOutputPage(kept.page)) figma.notify(NO_PAGE)
    await showAnimation(kept)
    send({ type: 'opened', again: false, version: kept.version, from: kept.from })
  } catch (e) {
    // The file is saved, so the window just stays where it is.
    console.error(e)
    return
  }
  if (!calm) celebrate()
}

/** The window could not make the file either. */
export const windowFailed = (format: Format, reason: string) =>
  exportFailed(format, `${running?.reason ?? ''} ${reason}`.trim(), !!running?.again)

/** Tells the user what went wrong, with a button to try again. */
function exportFailed(format: Format, reason: string, again: boolean) {
  stopRunning()
  send({ type: 'export-failed' })
  figma.notify(`The ${format} could not be exported.${reason ? ` ${reason}` : ''}`, {
    error: true,
    timeout: 15000,
    button: {
      text: 'Try again',
      action: () => {
        send({ type: 'export-again', format, again })
      },
    },
  })
}

/** Ends the export, and takes away its message. */
function stopRunning() {
  running?.note.cancel()
  running = null
}
