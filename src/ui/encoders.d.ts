declare module 'gifenc' {
  type Color = number[]
  export function GIFEncoder(): {
    writeFrame(
      index: Uint8Array,
      w: number,
      h: number,
      o: {
        palette?: Color[]
        delay?: number
        transparent?: boolean
        transparentIndex?: number
        dispose?: number
        repeat?: number
      },
    ): void
    finish(): void
    bytes(): Uint8Array
  }
  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    max: number,
    o?: { format?: 'rgb565' | 'rgb444' },
  ): Color[]
  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: Color[],
    format?: 'rgb565' | 'rgb444',
  ): Uint8Array
}
declare module 'h264-mp4-encoder/embuild/dist/h264-mp4-encoder.web.js' {
  export function createH264MP4Encoder(): Promise<{
    width: number
    height: number
    frameRate: number
    speed: number
    quantizationParameter: number
    groupOfPictures: number
    outputFilename: string
    initialize(): void
    addFrameYuv(b: Uint8Array): void
    finalize(): void
    delete(): void
    FS: { readFile(name: string): Uint8Array; unlink(name: string): void }
  }>
}
