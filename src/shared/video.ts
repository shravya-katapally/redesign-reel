/** Small helpers for the files the plugin writes itself. No browser and no Figma in here, so they can be tested. */

// Pictures per second, the same whether Figma or the plugin window makes the file (rule 30).
export const GIF_FPS = 15
export const VIDEO_FPS = 30

/** RGBA to YUV 4:2:0 in BT.709, the colors that players expect in an HD video. Both sides must be even. */
export function toYuv(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, out: Uint8Array): void {
  let y = 0
  for (let i = 0; i < w * h * 4; i += 4)
    out[y++] = 16.5 + 0.18259 * rgba[i]! + 0.61423 * rgba[i + 1]! + 0.06201 * rgba[i + 2]!
  let u = w * h
  let v = u + (w * h) / 4
  for (let row = 0; row < h; row += 2)
    for (let col = 0; col < w; col += 2) {
      const a = (row * w + col) * 4
      const b = a + w * 4
      const R = (rgba[a]! + rgba[a + 4]! + rgba[b]! + rgba[b + 4]!) / 4
      const G = (rgba[a + 1]! + rgba[a + 5]! + rgba[b + 1]! + rgba[b + 5]!) / 4
      const B = (rgba[a + 2]! + rgba[a + 6]! + rgba[b + 2]! + rgba[b + 6]!) / 4
      out[u++] = 128.5 - 0.10064 * R - 0.33857 * G + 0.43922 * B
      out[v++] = 128.5 + 0.43922 * R - 0.39894 * G - 0.04027 * B
    }
}

/** Writes into an MP4 that its colors are BT.709. Without it, some players guess and shift the colors. */
export function tagColor(file: Uint8Array): Uint8Array {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const name = (at: number) => String.fromCharCode(file[at + 4]!, file[at + 5]!, file[at + 6]!, file[at + 7]!)
  const parents: number[] = []
  let from = 0
  let end = file.length
  let media = -1
  for (const want of ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1']) {
    let at = from
    while (at + 8 <= end && name(at) !== want) {
      const size = view.getUint32(at)
      if (size < 8) return file
      if (name(at) === 'mdat') media = at
      at += size
    }
    if (at + 8 > end) return file
    parents.push(at)
    end = at + view.getUint32(at)
    from = at + 8 + (want === 'stsd' ? 8 : want === 'avc1' ? 78 : 0)
  }
  // The video data must come first, or its address inside the file would change.
  if (media < 0) return file
  const box = new Uint8Array([
    0, 0, 0, 19, 0x63, 0x6f, 0x6c, 0x72, 0x6e, 0x63, 0x6c, 0x78, 0, 1, 0, 1, 0, 1, 0,
  ])
  const out = new Uint8Array(file.length + box.length)
  out.set(file.subarray(0, end))
  out.set(box, end)
  out.set(file.subarray(end), end + box.length)
  const sizes = new DataView(out.buffer)
  for (const p of parents) sizes.setUint32(p, view.getUint32(p) + box.length)
  return out
}

/** GIF times are whole hundredths of a second. This spreads the rounding, so the length stays right. */
export const gifDelay = (n: number, fps: number): number =>
  (Math.round(((n + 1) * 100) / fps) - Math.round((n * 100) / fps)) * 10

/** Browsers leave the length out of recorded WebM files. Without it, players cannot show a timeline. */
export function withDuration(file: Uint8Array, ms: number): Uint8Array {
  // WebM is a list of elements: an ID, the length of the content, and the content. The film's length belongs in "Info".
  const INFO = [0x15, 0x49, 0xa9, 0x66]
  const DURATION = [0x44, 0x89]

  const find = (id: number[], from = 0) => {
    for (let i = from; i < Math.min(file.length, 4096); i++)
      if (id.every((b, j) => file[i + j] === b)) return i
    return -1
  }

  const info = find(INFO)
  if (info < 0) return file
  // The zeros at the start of the length say how many bytes it has.
  const first = file[info + 4]!
  const bytes = Math.clz32(first) - 23
  if (bytes < 1 || bytes > 8) return file
  let size = first & (0xff >> bytes)
  for (let i = 1; i < bytes; i++) size = size * 256 + file[info + 4 + i]!
  const start = info + 4 + bytes
  const known = find(DURATION, start)
  if (known >= 0 && known < start + size) return file

  const duration = new Uint8Array(11)
  duration.set([...DURATION, 0x88])
  new DataView(duration.buffer).setFloat64(3, ms)
  const total = size + duration.length
  const head = new Uint8Array([
    ...INFO,
    0x10 | (total >>> 24),
    (total >>> 16) & 255,
    (total >>> 8) & 255,
    total & 255,
  ])
  const out = new Uint8Array(info + head.length + total + file.length - start - size)
  let at = 0
  for (const part of [
    file.subarray(0, info),
    head,
    file.subarray(start, start + size),
    duration,
    file.subarray(start + size),
  ]) {
    out.set(part, at)
    at += part.length
  }
  return out
}
