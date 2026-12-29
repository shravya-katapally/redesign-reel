import type { Snap, TextSnap, LayoutSnap, PaintSnap } from '../src/shared/types.ts'

let n = 0

export const paint = (hex: string): PaintSnap => {
  const v = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return { type: 'SOLID', color: { r: v[0]!, g: v[1]!, b: v[2]!, a: 1 }, key: 'SOLID' + hex, crop: '' }
}

export const box = (
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
  o: Partial<Snap> = {},
): Snap => ({
  id: `t${n++}`,
  name,
  type: 'FRAME',
  visible: true,
  x,
  y,
  w,
  h,
  rotation: 0,
  flipped: false,
  opacity: 1,
  blend: 'PASS_THROUGH',
  fills: [],
  strokes: [],
  strokeWeight: 1,
  dash: '',
  radius: '0',
  shadow: '',
  blur: '',
  layout: null,
  sizingH: 'FIXED',
  sizingV: 'FIXED',
  inFlow: false,
  constraintH: 'MIN',
  constraintV: 'MIN',
  text: null,
  component: null,
  componentSet: null,
  clips: false,
  art: null,
  children: [],
  ...o,
})

export const text = (
  name: string,
  chars: string,
  x: number,
  y: number,
  w: number,
  h: number,
  t: Partial<TextSnap> = {},
  o: Partial<Snap> = {},
): Snap =>
  box(name, x, y, w, h, {
    type: 'TEXT',
    fills: [paint('1A1A1A')],
    text: {
      chars,
      family: 'Inter',
      weight: 'Regular',
      size: '16',
      lineHeight: 'Auto',
      letterSpacing: '0%',
      paragraphSpacing: '0',
      align: 'LEFT',
      textCase: 'ORIGINAL',
      decoration: 'NONE',
      list: '',
      link: '',
      autoW: true,
      autoH: true,
      ...t,
    },
    ...o,
  })

export const auto = (
  mode: LayoutSnap['mode'],
  gap = 0,
  pad: LayoutSnap['pad'] = [0, 0, 0, 0],
  align = 'MIN/MIN',
): LayoutSnap => ({ mode, gap, pad, align, wrap: 'NO_WRAP' })

const flow = { inFlow: true }

/** The checkout frames from the design file's Test frames page. */
export const checkout = (v: 1 | 2): Snap => {
  const g = v === 1 ? 8 : 16
  const y = v === 1 ? 0 : -68
  const y2 = v === 1 ? 0 : -52

  const row = (name: string, i: number) =>
    box(name, 0, i * (64 + g), 350, 64, {
      ...flow,
      layout: auto('HORIZONTAL', 12, [12, 12, 12, 12]),
      children: [box('Picture', 12, 12, 40, 40, flow)],
    })

  return box(`Checkout v${v}`, 0, 0, 390, v === 1 ? 844 : 780, {
    children: [
      box('Top bar', 0, 0, 390, 56),
      ...(v === 1 ? [box('Promo banner', 20, 72, 350, 52)] : []),
      text('Title', 'Your order', 20, 146 + y, 142, 34),
      box('Items', 20, 200 + y, 350, v === 1 ? 208 : 224, {
        layout: auto('VERTICAL', g),
        sizingV: 'HUG',
        children: ['Notebook', 'Pencil set', 'Eraser'].map(row),
      }),
      box('Total', 20, 432 + y2, 350, 32),
      box('Payment', 20, 488 + y2, 350, 64),
      box('Button', 20, v === 1 ? 760 : 696, 350, 52, {
        layout: auto('HORIZONTAL', 0, [0, 0, 0, 0], 'CENTER/CENTER'),
        children: [
          text(
            'Button text',
            v === 1 ? 'Submit' : 'Place order',
            v === 1 ? 148 : 131,
            17,
            v === 1 ? 55 : 88,
            19,
            {},
            flow,
          ),
        ],
      }),
    ],
  })
}
