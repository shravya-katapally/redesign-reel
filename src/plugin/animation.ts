/** Makes the animated frame, saves its settings in it, and takes the user there. Also “Open in Motion” (rules 34 to 34d). */
import { brand } from '../shared/brand.ts'
import type { Job } from '../shared/messages.ts'
import { fingerprint, marksOf } from '../shared/saved.ts'
import { plan } from '../shared/timeline.ts'
import type { Comparison } from '../shared/types.ts'
import { clearConfetti, popConfetti, sweepConfetti } from './confetti.ts'
import { chosenFrames } from './frames.ts'
import { animationsOn, remember, sameFrames, type Animation } from './memory.ts'
import { buildOutput, outputPage } from './output.ts'
import { fail, FRAME_GONE, notifyMissing, reasonOf, send, session } from './session.ts'
import { snapshot, type SourcePair } from './snapshot.ts'

/** An animated frame on the page: just made, or found because the user made it before. */
export interface Kept {
  frame: FrameNode
  page: PageNode
  version: number
  /** The version it was edited from, when that is on the same page. */
  from?: number
  /** Exactly this animation was there before. */
  same: boolean
  missingFonts: string[]
}

/** Frames made by an export that failed later, which the user has not been taken to yet. */
const unseen = new Set<string>()

/** The user has seen this animation before. */
export const isKnown = (kept: Kept) => kept.same && !unseen.has(kept.frame.id)

/** The comparison with the user's choice of Move or Fade. */
export const withTransitions = (cmp: Comparison, { transitions }: Job): Comparison => ({
  ...cmp,
  changes: cmp.changes.map((c) => ({ ...c, transition: transitions[c.id] ?? c.transition })),
})

/** Everything that decides how the animation looks. Any difference, such as the other order, is a new animation (rule 34b). */
async function recipeOf({ before, after }: SourcePair, { own: _, ...job }: Job) {
  return fingerprint([await snapshot(before), await snapshot(after), job])
}

// The date and time as the user writes them. Only the window knows that, so the plugin asks for it.
let answer: ((when: string) => void) | null = null

/** The window's answer to askTime(). */
export function tellTime(when: string) {
  answer?.(when)
  answer = null
}

/** Asks the window for the date and time. After two seconds without an answer, a plain date is used. */
const askTime = () =>
  new Promise<string>((done) => {
    answer = done
    send({ type: 'clock' })
    setTimeout(() => done(new Date().toISOString().slice(0, 16).replace('T', ' ')), 2000)
  })

/** What an animation is made of, and the ones on the page that are exactly the same. */
export async function findTwins(job: Job, frames: SourcePair, page: PageNode) {
  const recipe = await recipeOf(frames, job)
  return { recipe, twins: animationsOn(page).filter((a) => a.saved.recipe === recipe) }
}

/** An animation that was already on the page. */
export const keptFrom = ({ frame, saved }: Animation, page: PageNode): Kept => ({
  frame,
  page,
  version: saved.version,
  same: true,
  missingFonts: [],
})

/** Makes an animated frame on the page, and saves its settings in it. */
export async function makeAnimation(
  job: Job,
  frames: SourcePair,
  page: PageNode,
  recipe: string,
  onProgress?: (step: number, of: number) => void,
): Promise<Kept> {
  const { before, after } = frames
  const { base } = session
  const cmp = withTransitions(session.comparison!, job)
  const marks = marksOf(cmp)
  const { frame, missingFonts } = await buildOutput(
    cmp,
    plan(cmp, job.steps, job.settings),
    frames,
    page,
    job.settings.background,
    onProgress,
  )
  const made = await askTime()
  // The next free number among all animations of these two frames (rule 34c).
  const family = animationsOn(page).filter((a) => sameFrames(a.saved, before.id, after.id))
  const version = 1 + Math.max(base?.version ?? 0, ...family.map((a) => a.saved.version))
  // The version comes first, because Figma cuts off long names at the end.
  frame.name = `v${version} · ${made} · ${after.name} ${brand.outputFrameSuffix}`
  try {
    remember(frame, {
      v: 1,
      self: frame.id,
      version,
      made,
      recipe,
      marks,
      job,
      before: { id: before.id, name: before.name },
      after: { id: after.id, name: after.name },
    })
  } catch (e) {
    console.error(e)
    figma.notify(
      'The animation is ready, but its settings could not be saved, so it cannot be edited here later.',
      { timeout: 12000 },
    )
  }
  const from = base && page.children.some((n) => n.id === base.id) ? base.version : undefined
  unseen.add(frame.id)
  return { frame, page, version, from, same: false, missingFonts }
}

/** Goes to the page of a finished animation, with its frame selected and in view. */
export async function showAnimation({ frame, page }: Kept) {
  unseen.delete(frame.id)
  await figma.setCurrentPageAsync(page)
  page.selection = [frame]
  figma.viewport.scrollAndZoomIntoView([frame])
}

/** Only decoration: if it fails, the finished animation still counts (rule 34a). */
export function celebrate() {
  try {
    popConfetti()
  } catch (e) {
    console.error(e)
    clearConfetti()
  }
}

/** The page for all animations. Without room for another page, they go next to the user's frames. */
export async function animationPage(): Promise<{ page: PageNode; own: boolean }> {
  const own = await outputPage()
  if (own) sweepConfetti(own)
  return { page: own ?? figma.currentPage, own: !!own }
}

/** Shown when the file has no room for a page of the plugin's own. */
export const NO_PAGE = 'This file cannot take another page, so the animation is next to your frames.'

/** How long messages stay, in milliseconds. The computer's Save window can cover them at first. */
export const MESSAGE_TIME = { saved: 10_000, withButton: 30_000 }

/** The message with “Duplicate Frame”. */
let notice: NotificationHandler | null = null

/** The button works with the chosen frames, so the message goes away before they change. */
export function hideNotice() {
  notice?.cancel()
  notice = null
}

/** `calm` when the user's computer asks for less motion. */
export async function openInMotion(job: Job, calm: boolean) {
  const failed = (message: string, e?: unknown) => {
    send({ type: 'open-failed' })
    fail(message, e)
  }

  const frames = await chosenFrames()
  if (!session.comparison || !frames) return failed(FRAME_GONE)
  if (!('timelines' in frames.before)) return failed('Figma Motion is not available for this file.')
  let same = false
  try {
    const { page, own } = await animationPage()
    const { recipe, twins } = await findTwins(job, frames, page)
    const kept = twins[0]
      ? keptFrom(twins[0], page)
      : await makeAnimation(job, frames, page, recipe, (step, of) => send({ type: 'progress', step, of }))
    same = isKnown(kept)
    await showAnimation(kept)
    if (same) offerDuplicate(job, 'You already made this animation, so it is selected here.')
    else if (!own) figma.notify(NO_PAGE)
    notifyMissing(kept.missingFonts)
    send({ type: 'opened', again: same, version: kept.version, from: kept.from })
  } catch (e) {
    return failed(
      `The animation could not be created. Your frames were not changed. ${reasonOf(e)}`.trim(),
      e,
    )
  }
  if (!calm && !same) celebrate()
}

/** Tells the user that the animation was already there, with a button that makes another frame of it. */
export function offerDuplicate(job: Job, message: string) {
  hideNotice()
  notice = figma.notify(message, {
    timeout: MESSAGE_TIME.withButton,
    button: {
      text: 'Duplicate Frame',
      action: () => {
        void duplicateFrame(job)
      },
    },
  })
}

/** A second frame with the same animation and the next version number. The window stays as it is. */
async function duplicateFrame(job: Job) {
  const frames = await chosenFrames()
  if (!session.comparison || !frames) return fail(FRAME_GONE)
  try {
    const { page } = await animationPage()
    const { recipe } = await findTwins(job, frames, page)
    const kept = await makeAnimation(job, frames, page, recipe)
    await showAnimation(kept)
    figma.notify('The duplicate is ready.')
    notifyMissing(kept.missingFonts)
  } catch (e) {
    fail(`The frame could not be duplicated. ${reasonOf(e)}`.trim(), e)
  }
}
