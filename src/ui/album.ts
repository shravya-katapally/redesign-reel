/** The pictures of one comparison, decoded and ready to draw. */
import type { Picture, Word } from '../shared/messages.ts'

/** Turns the bytes of a picture into something a canvas can draw. */
export const toBitmap = (bytes: Uint8Array) => createImageBitmap(new Blob([bytes as BlobPart]))

/** Keeps the pictures as long as the comparison is open. */
export class Album {
  /** Layers, by key and role. */
  readonly pictures = new Map<string, { image: ImageBitmap; picture: Picture }>()
  /** Image fills, by Figma's hash. */
  readonly images = new Map<string, ImageBitmap>()

  /** Reads all pictures at the same time. */
  static async open(pictures: Picture[], images: Record<string, Uint8Array>): Promise<Album> {
    const album = new Album()
    // A picture that cannot be read is left out, so one bad layer does not stop the preview.
    const read = (bytes: Uint8Array) => toBitmap(bytes).catch(() => null)
    await Promise.all([
      ...pictures.map(async (picture) => {
        const image = await read(picture.png)
        if (image) album.pictures.set(picture.key + picture.role, { image, picture })
      }),
      ...Object.entries(images).map(async ([hash, bytes]) => {
        const image = await read(bytes)
        if (image) album.images.set(hash, image)
      }),
    ])
    return album
  }
}

/** Handwriting as a picture from Figma. */
export interface WordPicture {
  image: ImageBitmap
  word: Word
}

/** The same picture in one color. Uses `pad`, so the result is only good until the next call. */
export function tint(pad: HTMLCanvasElement, image: ImageBitmap, color: string): HTMLCanvasElement {
  pad.width = image.width
  pad.height = image.height
  const g = pad.getContext('2d')!
  g.drawImage(image, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = color
  g.fillRect(0, 0, image.width, image.height)
  return pad
}
