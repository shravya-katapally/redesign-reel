import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { gifDelay, tagColor, toYuv, withDuration } from '../src/shared/video.ts'

test('colors survive the trip to BT.709 and back', () => {
  for (const [r, g, b] of [
    [255, 255, 255],
    [0, 0, 0],
    [229, 38, 43],
    [13, 153, 255],
    [240, 236, 228],
  ] as const) {
    const out = new Uint8Array(6)
    toYuv(new Uint8Array(Array(4).fill([r, g, b, 255]).flat()), 2, 2, out)
    const y = 1.16438 * (out[0]! - 16)
    const u = out[4]! - 128
    const v = out[5]! - 128
    for (const [got, want] of [
      [y + 1.79274 * v, r],
      [y - 0.21325 * u - 0.53291 * v, g],
      [y + 2.1124 * u, b],
    ] as const)
      assert.ok(Math.abs(got - want) < 3, `${got} should be ${want}`)
  }
})
test('GIF pictures add up to the length of the film', () => {
  let ms = 0
  for (let n = 0; n < 180; n++) ms += gifDelay(n, 15)
  assert.equal(ms, 12000)
})
test('the color tag goes into a real MP4 without moving its video data', async () => {
  const { createH264MP4Encoder } = createRequire(import.meta.url)('h264-mp4-encoder')
  const e = await createH264MP4Encoder()
  e.width = 32
  e.height = 32
  e.initialize()
  e.addFrameYuv(new Uint8Array(1536).fill(128))
  e.finalize()
  const file: Uint8Array = e.FS.readFile(e.outputFilename).slice()
  const out = tagColor(file)
  assert.equal(out.length, file.length + 19)
  const text = Buffer.from(out).toString('latin1')
  assert.ok(text.includes('colrnclx'))
  assert.equal(text.indexOf('mdat'), Buffer.from(file).toString('latin1').indexOf('mdat'))
  assert.equal(tagColor(new Uint8Array(40)).length, 40)
})

test('recorded WebM files get their length, once', () => {
  const info = [0x15, 0x49, 0xa9, 0x66]
  const content = [0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]
  const file = new Uint8Array([
    0x1a,
    0x45,
    0xdf,
    0xa3,
    0x80,
    ...info,
    0x80 | content.length,
    ...content,
    1,
    2,
    3,
  ])
  const out = withDuration(file, 2500)
  // The new size, the old content, the length, and the rest of the file.
  assert.deepEqual([...out.slice(5, 13)], [...info, 0x10, 0, 0, content.length + 11])
  assert.deepEqual([...out.slice(13, 20)], content)
  assert.equal(new DataView(out.buffer).getFloat64(23), 2500)
  assert.deepEqual([...out.slice(-3)], [1, 2, 3])
  assert.equal(withDuration(out, 9), out)
})
