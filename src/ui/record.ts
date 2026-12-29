/**
 * Makes GIF, MP4 and WebM files in the plugin window, picture by picture. Figma normally makes them. This is for
 * transparent backgrounds, and for when Figma cannot (rule 29).
 */
import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import { createH264MP4Encoder } from 'h264-mp4-encoder/embuild/dist/h264-mp4-encoder.web.js'
import type { Word } from '../shared/messages.ts'
import { backing } from '../shared/steps.ts'
import type { Plan } from '../shared/timeline.ts'
import type { Background, Comparison } from '../shared/types.ts'
import { GIF_FPS, gifDelay, tagColor, toYuv, VIDEO_FPS, withDuration } from '../shared/video.ts'
import { toBitmap, type Album } from './album.ts'
import { Player } from './player.ts'

/** Everything that is needed to draw one animation at full size. */
export interface Film {
  cmp: Comparison
  plan: Plan
  album: Album | null
  background: Background
  words: Word[]
  scale: number
}

/** Lets the window draw between two pictures. Unlike a timer, it does not slow down when the window is covered. */
const breathe = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      done()
    }
    port2.postMessage(0)
  })

/** A player with the size of the file. */
async function openFilm({ cmp, plan, album, background, words, scale }: Film): Promise<Player> {
  // Video needs even sizes.
  const even = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2)
  const film = new Player(even(plan.stage.w), even(plan.stage.h), 1)
  film.album = album
  film.back = backing(background)
  film.words = new Map(
    await Promise.all(
      words.map(async (word) => [word.id, { word, image: await toBitmap(word.png) }] as const),
    ),
  )
  film.load(cmp, plan)
  return film
}

/** What is on the canvas now, as numbers for red, green, blue and opacity. */
const pixelsOf = ({ canvas }: Player) =>
  canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data

/** How many pictures a film needs. */
const countFrames = (plan: Plan, fps: number) => Math.max(1, Math.round(plan.duration * fps))

/** No picture is ever skipped, however slow the computer is. */
export async function writeMp4(input: Film): Promise<Uint8Array> {
  const film = await openFilm(input)
  const { width, height } = film.canvas
  const encoder = await createH264MP4Encoder()
  try {
    encoder.width = width
    encoder.height = height
    encoder.frameRate = VIDEO_FPS
    // 0 is best and slow, 10 is fast. The parameter goes from 10 (best) to 51.
    encoder.speed = 5
    encoder.quantizationParameter = 20
    encoder.groupOfPictures = VIDEO_FPS * 2
    encoder.initialize()
    const yuv = new Uint8Array((width * height * 3) / 2)
    for (let n = 0, count = countFrames(input.plan, VIDEO_FPS); n < count; n++) {
      film.seek(n / VIDEO_FPS)
      toYuv(pixelsOf(film), width, height, yuv)
      encoder.addFrameYuv(yuv)
      await breathe()
    }
    encoder.finalize()
    const file = tagColor(encoder.FS.readFile(encoder.outputFilename).slice())
    encoder.FS.unlink(encoder.outputFilename)
    return file
  } finally {
    encoder.delete()
  }
}

/** Loops forever. One palette for the whole film, so colors do not flicker. */
export async function writeGif(input: Film): Promise<Uint8Array> {
  const film = await openFilm(input)
  const { width, height } = film.canvas
  const seeThrough = backing(input.background).a < 1
  const count = countFrames(input.plan, GIF_FPS)

  const pixelsAt = (n: number) => {
    film.seek(n / GIF_FPS)
    return pixelsOf(film)
  }

  const colors = await findPalette(pixelsAt, count, width * height)
  // One extra place in the palette, for pixels that are see-through or did not change.
  const empty = colors.length
  const palette = [...colors, [0, 0, 0]]

  const gif = GIFEncoder()
  let last: Uint8Array | null = null
  /** A picture stays here until the next different one, so equal pictures become one long one. */
  let waiting: { index: Uint8Array; delay: number } | null = null

  const write = () => {
    if (waiting)
      gif.writeFrame(waiting.index, width, height, {
        palette,
        delay: waiting.delay,
        transparent: true,
        transparentIndex: empty,
        dispose: seeThrough ? 2 : 1,
        repeat: 0,
      })
  }

  for (let n = 0; n < count; n++) {
    const pixels = pixelsAt(n)
    const index = applyPalette(pixels, colors)
    if (seeThrough) for (let i = 0; i < index.length; i++) if (pixels[i * 4 + 3]! < 128) index[i] = empty
    const picture = seeThrough ? index : index.slice()
    let same = !!last
    if (last)
      for (let i = 0; i < index.length; i++) {
        if (last[i] !== index[i]) same = false
        // Only what changed is written, which makes the file much smaller.
        else if (!seeThrough) picture[i] = empty
      }
    const delay = gifDelay(n, GIF_FPS)
    if (same) waiting!.delay += delay
    else {
      write()
      waiting = { index: picture, delay }
    }
    last = index
    await breathe()
  }
  write()
  gif.finish()
  return gif.bytes()
}

/** The best 255 colors, from a part of the pixels in pictures spread over the film. */
async function findPalette(
  pixelsAt: (n: number) => Uint8ClampedArray,
  count: number,
  size: number,
): Promise<number[][]> {
  const looks = Math.min(16, count)
  const every = 7
  const some = new Uint8Array(looks * Math.ceil(size / every) * 4)
  let used = 0
  for (let look = 0; look < looks; look++) {
    const pixels = pixelsAt(Math.round((look / Math.max(1, looks - 1)) * (count - 1)))
    for (let i = (look % every) * 4; i < size * 4; i += every * 4) {
      if (pixels[i + 3]! <= 127) continue
      some.set([pixels[i]!, pixels[i + 1]!, pixels[i + 2]!, 255], used)
      used += 4
    }
    await breathe()
  }
  return quantize(some.subarray(0, Math.max(4, used)), 255).map((c) => c.slice(0, 3))
}

/** Browsers can only record WebM with a see-through background in real time. */
export async function recordWebm(input: Film): Promise<Uint8Array> {
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8'].find((t) =>
    MediaRecorder.isTypeSupported(t),
  )
  if (!type) throw new Error('WebM cannot be recorded here')
  const film = await openFilm(input)
  const { duration } = input.plan
  const stream = film.canvas.captureStream(0)
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 })
  const parts: Blob[] = []
  recorder.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data)
  }
  const stopped = new Promise<void>((done, reject) => {
    recorder.onstop = () => done()
    recorder.onerror = () => reject(new Error('The recording stopped'))
  })
  recorder.start()
  const timer = steadyTimer()
  const start = performance.now()
  await new Promise<void>((done) => {
    let frame = 0

    const next = () => {
      const t = (performance.now() - start) / 1000
      film.seek(Math.min(duration, t))
      track.requestFrame()
      if (t >= duration) return done()
      frame = Math.max(frame + 1, Math.ceil(t * VIDEO_FPS))
      timer.after(Math.max(0, (frame / VIDEO_FPS) * 1000 - (performance.now() - start)), next)
    }

    next()
  })
  timer.stop()
  // The last picture needs a moment to reach the file.
  await new Promise((done) => setTimeout(done, 120))
  recorder.stop()
  await stopped
  track.stop()
  return withDuration(new Uint8Array(await new Blob(parts).arrayBuffer()), duration * 1000)
}

/** When the window is covered or hidden, browsers slow its timers down to one per second. Those in a worker keep going. */
function steadyTimer(): { after: (ms: number, run: () => void) => void; stop: () => void } {
  let waiting: { run: () => void; ms: number } | null = null

  const fire = () => {
    const now = waiting
    waiting = null
    now?.run()
  }

  try {
    const code = 'onmessage = (e) => setTimeout(postMessage, e.data, 0)'
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    let worker: Worker | null = new Worker(url)
    worker.onmessage = fire
    // Where workers are not allowed, the normal timer is still fine while the window is visible.
    worker.onerror = (e) => {
      e.preventDefault()
      worker = null
      if (waiting) setTimeout(fire, waiting.ms)
    }
    return {
      after(ms, run) {
        waiting = { run, ms }
        if (worker) worker.postMessage(ms)
        else setTimeout(fire, ms)
      },
      stop() {
        worker?.terminate()
        URL.revokeObjectURL(url)
      },
    }
  } catch {
    return {
      after: (ms, run) => {
        setTimeout(run, ms)
      },
      stop() {},
    }
  }
}
