/** The button in the corner of every preview, and what it shows in fullscreen (rule 18h). */
import { backing } from '../../shared/steps.ts'
import { label } from '../../shared/store.ts'
import { plan } from '../../shared/timeline.ts'
import { h, icon } from '../dom.ts'
import { stopDropper } from '../dropper.ts'
import { isFull, openFull, sharpenFull } from '../fullscreen.ts'
import { icons } from '../icons.ts'
import { closeMenu } from '../menu.ts'
import { big, film, letters, loadSmall, previewed, small } from '../playback.ts'
import type { Album } from '../album.ts'
import { forgetSize, render } from '../render.ts'
import { lessMotion, send, state } from '../state.ts'
import { refreshPlayButton } from './preview.ts'

/** The most pixels per frame pixel that layers are drawn with. */
const SHARPEST = 4

/** Sharper pictures for the large preview. They belong to one comparison, so they are only made once. */
let sharp: { of: object; scale: number; album: Album | null } | null = null

/** Sharper pictures have arrived. They are dropped when the user has compared other frames since. */
export function useSharpAlbum(album: Album) {
  if (!sharp || sharp.of !== state.doc?.cmp.layers) return
  sharp.album = album
  sharpenFull(album)
}

/** `whole` for the film, otherwise what the small preview shows: one change, or the ticked ones on “Merge changes”. */
export const fullscreenButton = (whole: boolean) =>
  h(
    'button',
    {
      class: 'iconbtn expand',
      title: 'View in fullscreen',
      'aria-label': 'View in fullscreen',
      onclick: () => showFull(whole),
    },
    icon(icons.expand),
  )

/** As large as possible. Nothing in the window itself changes. */
function showFull(whole: boolean) {
  if (isFull()) return
  const now = whole ? { doc: state.doc!, step: null } : previewed()
  if (!now) return
  closeMenu()
  stopDropper()
  const { doc, step } = now
  const { cmp, steps } = doc
  const { layers } = cmp
  const player = whole ? big : small
  const playing = (whole && big.playing) || !lessMotion.matches
  player.pause()
  const p = whole ? film! : plan(cmp, steps, state.settings)
  const names = new Map(steps.map((s) => [s.id, label(doc, s)]))
  const sharpAlbum = sharp?.of === layers ? sharp.album : null

  send({ type: 'fullscreen', on: true })
  openFull({
    cmp,
    plan: p,
    letters,
    playing,
    back: backing(state.settings.background),
    album: sharpAlbum ?? big.album,
    range: step ? p.tiles.find((t) => t.step === step.id) : undefined,
    time: whole ? big.time : 0,
    nameAt: (t) => {
      if (step) return names.get(step.id)!
      const { tiles } = p
      const i = tiles.findIndex((q) => t < q.end)
      const at = i < 0 ? tiles.length - 1 : i
      return `Step ${at + 1} of ${tiles.length} · ${names.get(tiles[at]!.step)}`
    },
    onSize: (need) => {
      const scale = Math.min(SHARPEST, need)
      const have =
        sharp?.of === layers
          ? sharp.scale
          : ([...(big.album?.pictures.values() ?? [])][0]?.picture.scale ?? SHARPEST)
      if (scale <= have * 1.15) return
      sharp = { of: layers, scale, album: sharpAlbum }
      send({ type: 'sharpen', scale })
    },
    onClose: (t) => {
      send({ type: 'fullscreen', on: false })
      if (whole) {
        big.seek(t)
        refreshPlayButton()
      } else loadSmall()
      forgetSize()
      render()
    },
  })
}
