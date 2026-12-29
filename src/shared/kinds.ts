/** What the plugin turns on by itself for a kind of change (rule 16a). */
type Auto = 'comment' | 'measure'

/** The 50 change types, plus Other. Merged is a step, not a change. Order is the icon priority (rule 37f). */
const KINDS = {
  added: ['Layer added', 'comment'],
  removed: ['Layer removed', 'comment'],
  shown: ['Layer shown', 'comment'],
  hidden: ['Layer hidden', 'comment'],
  swapped: ['Component swapped', 'comment'],
  variant: ['Variant changed', 'comment'],
  grouped: ['Grouped or ungrouped', 'comment'],
  image: ['Image replaced', 'comment'],
  textContent: ['Text content', 'comment'],
  fillAdded: ['Fill added', 'comment'],
  fillRemoved: ['Fill removed', 'comment'],
  fillColor: ['Fill color', 'comment'],
  gradient: ['Gradient', 'comment'],
  textColor: ['Text color', 'comment'],
  fontFamily: ['Font family', 'comment'],
  fontWeight: ['Font weight', 'comment'],
  fontSize: ['Font size', 'comment'],
  direction: ['Direction', 'measure'],
  gap: ['Item spacing', 'measure'],
  padding: ['Padding', 'measure'],
  alignment: ['Alignment', 'measure'],
  wrap: ['Wrap', 'measure'],
  grid: ['Grid', 'measure'],
  moved: ['Moved', 'measure'],
  widthHeight: ['Width and height', 'measure'],
  width: ['Width', 'measure'],
  height: ['Height', 'measure'],
  rotated: ['Rotated', 'measure'],
  flipped: ['Flipped', 'comment'],
  order: ['Layer order', 'comment'],
  resizing: ['Resizing', 'measure'],
  borderAdded: ['Border added', 'comment'],
  borderRemoved: ['Border removed', 'comment'],
  borderColor: ['Border color', 'comment'],
  borderWidth: ['Border width', 'comment'],
  borderStyle: ['Border style', 'comment'],
  radius: ['Corner radius', 'comment'],
  shadow: ['Shadow', 'comment'],
  blur: ['Blur', 'comment'],
  opacity: ['Opacity', 'comment'],
  blend: ['Blend mode', 'comment'],
  imageCrop: ['Image crop', 'comment'],
  lineHeight: ['Line height', 'measure'],
  letterSpacing: ['Letter spacing', 'measure'],
  paragraphSpacing: ['Paragraph spacing', 'measure'],
  textAlign: ['Text alignment', 'measure'],
  textCase: ['Text case', 'comment'],
  decoration: ['Underline or strikethrough', 'comment'],
  list: ['List style', 'comment'],
  link: ['Link', 'comment'],
  other: ['Other', 'comment'],
} satisfies Record<string, [string, Auto]>

export type KindId = keyof typeof KINDS

/** The most noticeable kinds first. */
const KIND_ORDER = Object.keys(KINDS) as KindId[]

/** The name of a kind, for tooltips. */
export const kindName = (k: KindId): string => KINDS[k][0]

/** Whether a kind starts with a comment or with a measurement. */
export const kindAuto = (k: KindId): Auto => KINDS[k][1] as Auto

/** The kind whose icon and name stand for the whole change. */
export const mostNoticeable = (ks: KindId[]): KindId => KIND_ORDER.find((k) => ks.includes(k)) ?? 'other'
