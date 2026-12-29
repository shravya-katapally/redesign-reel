/** Small helpers for rectangles, shared by the planning engine, the preview and the Motion output. */

export interface Point {
  x: number
  y: number
}

/** A width and a height. */
export interface Size {
  w: number
  h: number
}

/** A place and a size, measured from the top left corner. */
export interface Rect extends Point, Size {}

/** The middle of a rectangle, sideways. */
export const middleX = (r: Rect) => r.x + r.w / 2

/** The middle of a rectangle, from top to bottom. */
export const middleY = (r: Rect) => r.y + r.h / 2

/** The smallest rectangle around all others. */
export function union(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  }
}

/** Keeps a value between two limits. When the limits cross, it takes the middle of them. */
export const clamp = (value: number, low: number, high: number) =>
  high < low ? (low + high) / 2 : Math.min(high, Math.max(low, value))
