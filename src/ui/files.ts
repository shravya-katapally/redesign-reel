/** Saves finished files, and makes them here when Figma cannot (rule 29). */
import type { Format, ToUi } from '../shared/messages.ts'
import { Album } from './album.ts'
import { h } from './dom.ts'
import { recordWebm, writeGif, writeMp4 } from './record.ts'
import { lessMotion, send, state } from './state.ts'
import { exported } from './views/preview.ts'

/** What kind of file it is, in the words of a browser. */
const MIME: Record<Format, string> = { GIF: 'image/gif', MP4: 'video/mp4', WebM: 'video/webm' }

/** The function that makes each kind of file. */
const WRITERS = { GIF: writeGif, MP4: writeMp4, WebM: recordWebm }

/** Puts a finished file in the user's downloads. */
export function saveFile(bytes: Uint8Array, name: string, format: Format) {
  const link = h('a', {
    href: URL.createObjectURL(new Blob([bytes as BlobPart], { type: MIME[format] })),
    download: name,
  })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  state.exporting = null
  send({ type: 'saved', format, calm: lessMotion.matches })
}

/** False when it did not work. Then the plugin tells the user why. */
export async function makeFile({
  format,
  name,
  words,
  scale,
  pictures,
  images,
}: Extract<ToUi, { type: 'film' }>): Promise<boolean> {
  try {
    const film = { ...exported!, words, scale, album: await Album.open(pictures, images) }
    saveFile(await WRITERS[format](film), name, format)
    return true
  } catch (e) {
    console.warn(e)
    send({ type: 'film-failed', format, reason: e instanceof Error ? e.message : String(e) })
    return false
  }
}
