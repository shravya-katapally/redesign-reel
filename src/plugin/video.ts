/** Figma's own video export (rules 29 and 30). */
import type { Format } from '../shared/messages.ts'
import { GIF_FPS, VIDEO_FPS } from '../shared/video.ts'

/** Without a limit, an export that never answers would keep the window busy forever. */
const TIME_LIMIT = 120_000

/** Sharp enough for a phone screen on a large display, without files that get too big. */
function scaleFor(format: Format, longest: number): VideoExportScale {
  if (format === 'GIF') return longest > 1400 ? 0.5 : 1
  if (longest > 1900) return 1
  return longest > 1400 ? 1.5 : 2
}

/** `remove` for a temporary frame. A frame that stays gets its size back. */
export async function exportVideo(
  frame: FrameNode,
  format: Format,
  { remove }: { remove: boolean },
): Promise<Uint8Array> {
  const { width, height } = frame
  let timer = 0
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Figma did not answer in time.')),
      TIME_LIMIT,
    ) as unknown as number
  })
  try {
    // Video needs even sizes. The extra pixel only shows the background.
    const w = Math.ceil(width / 2) * 2
    const h = Math.ceil(height / 2) * 2
    frame.resize(w, h)
    const constraint = { type: 'SCALE', value: scaleFor(format, Math.max(w, h)) } as const
    const file =
      format === 'GIF'
        ? frame.exportAsync({ format, fps: GIF_FPS, loopCount: 0, constraint })
        : frame.exportAsync({
            format: format === 'MP4' ? 'MP4' : 'WEBM',
            fps: VIDEO_FPS,
            quality: 'HIGH',
            constraint,
          })
    const bytes = await Promise.race([late, file])
    if (!bytes.length) throw new Error('Figma made an empty file.')
    return bytes
  } finally {
    clearTimeout(timer)
    if (remove && !frame.removed) frame.remove()
    else if (!frame.removed && (frame.width !== width || frame.height !== height)) frame.resize(width, height)
  }
}
