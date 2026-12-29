/** Color conversions, without Figma or a browser, so both sides of the plugin can use them. */
import type { RGB, RGBA } from './types.ts'

/** Hue in degrees. Saturation and brightness from 0 to 1. */
export interface HSV {
  h: number
  s: number
  v: number
}

export type ColorFormat = 'Hex' | 'RGB' | 'HSL' | 'HSB'

/** In the order of Figma's own menu. */
export const COLOR_FORMATS: readonly ColorFormat[] = ['Hex', 'RGB', 'HSL', 'HSB']

/** From 0 to 1 becomes 0 to 255. */
const byte = (v: number) => Math.round(v * 255)

/** `E5262B`, without the opacity. */
export const toHex = (c: RGB) =>
  [c.r, c.g, c.b]
    .map((v) => byte(v).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()

/** Reads `#E5262B`, `E5262B` or `E52`. Null for anything else. */
export function fromHex(text: string): RGB | null {
  let hex = text.trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = [...hex].map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
  return { r, g, b }
}

/** A color for CSS and canvas. */
export const css = (c: RGBA, opacity = c.a) => `rgba(${byte(c.r)},${byte(c.g)},${byte(c.b)},${opacity})`

/** The same without opacity. */
export const cssSolid = (c: RGB) => `rgb(${byte(c.r)},${byte(c.g)},${byte(c.b)})`

/** Whether two colors look exactly the same on a screen. */
export const sameColor = (p: RGB, q: RGB) =>
  byte(p.r) === byte(q.r) && byte(p.g) === byte(q.g) && byte(p.b) === byte(q.b)

/** From red, green and blue to hue, saturation and brightness. */
export function toHsv({ r, g, b }: RGB): HSV {
  const v = Math.max(r, g, b)
  const d = v - Math.min(r, g, b)
  const hue = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: hue * 60, s: v ? d / v : 0, v }
}

/** The way back from toHsv(). */
export function fromHsv({ h, s, v }: HSV): RGB {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }

  return { r: channel(5), g: channel(3), b: channel(1) }
}

/** Hue in degrees, saturation and lightness from 0 to 1. */
export function toHsl(c: RGB): [number, number, number] {
  const { h, s, v } = toHsv(c)
  const l = v * (1 - s / 2)
  return [h, l && l < 1 ? (v - l) / Math.min(l, 1 - l) : 0, l]
}

/** The way back from toHsl(). */
export function fromHsl(h: number, s: number, l: number): RGB {
  const v = l + s * Math.min(l, 1 - l)
  return fromHsv({ h, s: v ? 2 * (1 - l / v) : 0, v })
}

/** A color as Figma writes it in each format. */
export function colorText(c: RGB, format: ColorFormat): string {
  const list = (a: number, b: number, d: number) => [a, b, d].map(Math.round).join(', ')
  if (format === 'Hex') return `#${toHex(c)}`
  if (format === 'RGB') return list(c.r * 255, c.g * 255, c.b * 255)
  if (format === 'HSB') {
    const { h, s, v } = toHsv(c)
    return list(h, s * 100, v * 100)
  }
  const [h, s, l] = toHsl(c)
  return list(h, s * 100, l * 100)
}
