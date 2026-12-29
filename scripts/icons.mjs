// Source of the change icons. Writes one SVG per change into src/icons/changes, and icons.json for Figma.
import { mkdirSync, writeFileSync } from 'node:fs'
const box = 'M7.5 7.5H16.5V16.5H7.5V7.5Z'
const corner = 'M12 16.5H7.5V7.5H16.5V12'
const dot = (x, y, r = 0.75) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`
const fill = (d) => `<path d="${d}" fill="currentColor" stroke="none" fill-rule="evenodd"/>`
const p = (d, a = '') => `<path d="${d}"${a}/>`
/** id: [number in the build notes, name, drawing, already in the design] */
const I = {
  added: [1, 'Layer added', p(box + 'M12 10V14M10 12H14')],
  removed: [2, 'Layer removed', p('M10 12H14' + box), true],
  shown: [
    3,
    'Layer shown',
    p(
      'M5.5 12C7.5 8.8 9.6 7.5 12 7.5C14.4 7.5 16.5 8.8 18.5 12C16.5 15.2 14.4 16.5 12 16.5C9.6 16.5 7.5 15.2 5.5 12ZM12 14A2 2 0 1 0 12 10A2 2 0 1 0 12 14Z',
    ),
  ],
  hidden: [
    4,
    'Layer hidden',
    p(
      'M5.5 10.5C7.2 13 9.4 14 12 14M12 14C14.6 14 16.8 13 18.5 10.5M12 14V16.5M8 13.2L7 15.3M16 13.2L17 15.3',
    ),
  ],
  order: [
    5,
    'Layer order',
    p('M6 10.5L10 8.5L14 10.5L10 12.5L6 10.5ZM6 13.5L10 15.5L14 13.5M17 15.5V8.5M15.5 10L17 8.5L18.5 10'),
  ],
  grouped: [
    6,
    'Grouped or ungrouped',
    p(
      'M6.5 8.5V6.5H8.5M11 6.5H13M15.5 6.5H17.5V8.5M17.5 11V13M17.5 15.5V17.5H15.5M13 17.5H11M8.5 17.5H6.5V15.5M6.5 13V11',
    ) +
      p('M9 9H11.5V11.5H9V9Z') +
      '<circle cx="13.9" cy="13.9" r="1.4"/>',
  ],
  swapped: [
    7,
    'Component swapped',
    p(
      'M12 9.25L14.75 12L12 14.75L9.25 12L12 9.25ZM8 6.5H16.5M15 5L16.5 6.5L15 8M16 17.5H7.5M9 16L7.5 17.5L9 19',
    ),
  ],
  variant: [8, 'Variant changed', p('M12 6.5L17.5 12L12 17.5L6.5 12L12 6.5Z')],
  moved: [
    9,
    'Moved',
    p(
      'M12 6.5V12M13.5 8L12 6.5L10.5 8M12 12V17.5M12 12H6.5M12 12H17.5M13.5 16L12 17.5L10.5 16M8 13.5L6.5 12L8 10.5M16 13.5L17.5 12L16 10.5',
    ),
    true,
  ],
  rotated: [
    10,
    'Rotated',
    p('M7.5 7V16.5H17M10.5 8.5C13 9 14.8 10.9 15.2 13.3M13.4 12.2L15.2 13.4L16.5 11.6'),
  ],
  flipped: [
    11,
    'Flipped',
    p('M10 7.5V16.5H6L10 7.5ZM14 7.5V16.5H18L14 7.5Z') + p('M12 6V7.5M12 9.5V11M12 13V14.5M12 16.5V18'),
  ],
  width: [12, 'Width', p('M6.5 12H17.5M8.5 10L6.5 12L8.5 14M15.5 10L17.5 12L15.5 14')],
  height: [13, 'Height', p('M12 6.5V17.5M10 8.5L12 6.5L14 8.5M10 15.5L12 17.5L14 15.5')],
  widthHeight: [14, 'Width and height', p('M11 7.5H7.5V11M7.5 7.5L16.5 16.5M13 16.5H16.5V13'), true],
  direction: [
    15,
    'Direction',
    p('M10.5 7.5H17.5M15.5 5.5L17.5 7.5L15.5 9.5M7.5 10.5V17.5M5.5 15.5L7.5 17.5L9.5 15.5'),
  ],
  alignment: [16, 'Alignment', p('M7 6.5V17.5M9.5 8.5H17V11H9.5V8.5ZM9.5 13H14V15.5H9.5V13Z')],
  gap: [17, 'Item spacing', p('M7 7.5H17M7 16.5H17M12 10V14'), true],
  padding: [18, 'Padding', p('M6.5 6.5H17.5V17.5H6.5V6.5ZM9.75 9.75H14.25V14.25H9.75V9.75Z')],
  wrap: [19, 'Wrap', p('M6.5 8.5H14.75A2.75 2.75 0 0 1 14.75 14H9.5M11.5 12L9.5 14L11.5 16')],
  resizing: [
    20,
    'Resizing',
    p(
      'M6.5 7.5V16.5M17.5 7.5V16.5M8.75 12H15.25M10.25 10.5L8.75 12L10.25 13.5M13.75 10.5L15.25 12L13.75 13.5',
    ),
  ],
  grid: [
    21,
    'Grid',
    p('M7 7H10.5V10.5H7V7ZM13.5 7H17V10.5H13.5V7ZM7 13.5H10.5V17H7V13.5ZM13.5 13.5H17V17H13.5V13.5Z'),
  ],
  textContent: [22, 'Text content', p('M8 9V7.5H16V9M12 7.5V16.5M10.5 16.5H13.5'), true],
  fontFamily: [
    23,
    'Font family',
    p('M5.5 16.5L8.5 8L11.5 16.5M6.5 13.7H10.5M18 11.5V16.5') + '<circle cx="15.75" cy="14.25" r="2.25"/>',
  ],
  fontWeight: [
    24,
    'Font weight',
    p(
      'M9 7.5H12.4A2.2 2.2 0 0 1 12.4 11.9H9V7.5ZM9 11.9H13A2.3 2.3 0 0 1 13 16.5H9V11.9Z',
      ' stroke-width="1.8"',
    ),
  ],
  fontSize: [25, 'Font size', p('M6 12.75V11.5H10V12.75M8 11.5V16.5M11 9V7.5H18V9M14.5 7.5V16.5')],
  textColor: [
    26,
    'Text color',
    p('M8.75 13.5L12 6L15.25 13.5M9.9 11H14.1') +
      p('M7.5 17H16.5', ' stroke-width="2.2" stroke-linecap="butt"'),
  ],
  lineHeight: [
    27,
    'Line height',
    p('M7.5 7V17M6 8.5L7.5 7L9 8.5M6 15.5L7.5 17L9 15.5M11.5 8.5H18M11.5 12H18M11.5 15.5H18'),
  ],
  letterSpacing: [
    28,
    'Letter spacing',
    p('M6.5 7V17M17.5 7V17M9.25 15.25L12 8.5L14.75 15.25M10.15 13H13.85'),
  ],
  paragraphSpacing: [29, 'Paragraph spacing', p('M7 6.5H17M7 9H17M7 15H17M7 17.5H17') + p('M12 11V13')],
  textAlign: [30, 'Text alignment', p('M7 7.5H17M7 10.5H13M7 13.5H17M7 16.5H13')],
  textCase: [
    31,
    'Text case',
    p(
      'M5.5 15.5L8.25 8.5L11 15.5M6.4 13.3H10.1M18 10.2C17.5 9.1 16.7 8.5 15.6 8.5C13.8 8.5 12.7 9.9 12.7 12C12.7 14.1 13.8 15.5 15.6 15.5C17.3 15.5 18.2 14.4 18.2 12.4H15.9',
    ),
  ],
  decoration: [32, 'Underline or strikethrough', p('M8.5 6.5V11A3.5 3.5 0 0 0 15.5 11V6.5M7.5 17.5H16.5')],
  list: [
    33,
    'List style',
    p('M10.5 8H17.5M10.5 12H17.5M10.5 16H17.5') + dot(7.25, 8) + dot(7.25, 12) + dot(7.25, 16),
  ],
  link: [
    34,
    'Link',
    p(
      'M10.7 13.3A2.7 2.7 0 0 0 14.5 13.3L16.7 11.1A2.7 2.7 0 0 0 12.9 7.3L12 8.2M13.3 10.7A2.7 2.7 0 0 0 9.5 10.7L7.3 12.9A2.7 2.7 0 0 0 11.1 16.7L12 15.8',
    ),
  ],
  fillAdded: [
    35,
    'Fill added',
    fill('M7 7H17V17H7V7ZM11.5 9.5V11.5H9.5V12.5H11.5V14.5H12.5V12.5H14.5V11.5H12.5V9.5H11.5Z'),
  ],
  fillRemoved: [36, 'Fill removed', fill('M7 7H17V17H7V7ZM9.5 11.5V12.5H14.5V11.5H9.5Z')],
  fillColor: [
    37,
    'Fill color',
    p('M12 6.5C14.2 9 15.75 11 15.75 13.4A3.75 3.75 0 0 1 8.25 13.4C8.25 11 9.8 9 12 6.5Z'),
  ],
  gradient: [
    38,
    'Gradient',
    '<defs><linearGradient id="change-gradient" x1="7.5" y1="0" x2="16.5" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>' +
      `<path d="${box}" fill="url(#change-gradient)"/>`,
  ],
  image: [
    39,
    'Image replaced',
    p(
      'M12 16.5H6.5V6.5H16.5V11.5M6.5 13.5L9.5 10.5L12 13M14 14H18.5M17.2 12.7L18.5 14L17.2 15.3M18.5 17H14M15.3 15.7L14 17L15.3 18.3',
    ) + dot(13.4, 9.4, 0.8),
  ],
  imageCrop: [40, 'Image crop', p('M9 6V15H18M6 9H15V18')],
  borderAdded: [41, 'Border added', p(corner + 'M16 14V18M14 16H18')],
  borderRemoved: [42, 'Border removed', p(corner + 'M14 16H18')],
  borderColor: [
    43,
    'Border color',
    p(corner + 'M16 13.25C17.2 14.65 18 15.6 18 16.65A2 2 0 0 1 14 16.65C14 15.6 14.8 14.65 16 13.25Z'),
  ],
  borderWidth: [
    44,
    'Border width',
    p('M7 8H17') + p('M7 14.5H17', ' stroke-width="3" stroke-linecap="butt"'),
  ],
  borderStyle: [45, 'Border style', p('M6.5 9.5H8.5M11 9.5H13M15.5 9.5H17.5M6.5 14.5H17.5')],
  radius: [46, 'Corner radius', p('M7.5 16.5V13A5.5 5.5 0 0 1 13 7.5H16.5')],
  shadow: [
    47,
    'Shadow',
    p('M6.5 6.5H14.5V14.5H6.5V6.5Z') +
      p('M9 16.6H16.6V9', ' stroke-width="1.8" stroke-linecap="butt" stroke-linejoin="miter"'),
  ],
  blur: [
    48,
    'Blur',
    p('M12 7A5 5 0 0 0 12 17') +
      dot(12, 9.7, 0.7) +
      dot(12, 12, 0.7) +
      dot(12, 14.3, 0.7) +
      dot(14.4, 8.3, 0.6) +
      dot(14.4, 10.8, 0.6) +
      dot(14.4, 13.2, 0.6) +
      dot(14.4, 15.7, 0.6) +
      dot(16.7, 9.8, 0.5) +
      dot(16.7, 12, 0.5) +
      dot(16.7, 14.2, 0.5),
  ],
  opacity: [
    49,
    'Opacity',
    p(box) +
      fill(
        'M7.5 7.5H12V16.5H7.5V7.5ZM12 7.5H14.25V9.75H12V7.5ZM14.25 9.75H16.5V12H14.25V9.75ZM12 12H14.25V14.25H12V12ZM14.25 14.25H16.5V16.5H14.25V14.25Z',
      ),
  ],
  blend: [50, 'Blend mode', '<circle cx="10" cy="12" r="3.75"/><circle cx="14" cy="12" r="3.75"/>'],
  merged: [
    51,
    'Merged',
    p(
      'M7 7V9.5C7 9.8283 7.06466 10.1534 7.1903 10.4567C7.31594 10.76 7.50009 11.0356 7.73223 11.2678C8.20107 11.7366 8.83696 12 9.5 12M9.5 12H17M9.5 12C8.83696 12 8.20107 12.2634 7.73223 12.7322C7.26339 13.2011 7 13.837 7 14.5V17M14.5 14.5L17 12L14.5 9.5',
    ),
    true,
  ],
  other: [
    52,
    'Other',
    '<circle cx="12" cy="12" r="5.5"/>' + dot(9.5, 12, 0.7) + dot(12, 12, 0.7) + dot(14.5, 12, 0.7),
  ],
}
mkdirSync('src/icons/changes', { recursive: true })
const wrap = (b) =>
  `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${b}</svg>`
for (const [id, [, , body]] of Object.entries(I))
  writeFileSync(`src/icons/changes/${id}.svg`, wrap(body) + '\n')
const ids = Object.keys(I)
writeFileSync(
  'src/icons/changes/index.ts',
  `/** All change icons. Written by scripts/icons.mjs, so do not edit this file. */\n${ids.map((i) => `import ${i} from './${i}.svg'`).join('\n')}\nexport const changeIcons = { ${ids.join(', ')} }\n`,
)
writeFileSync(
  'src/icons/icons.json',
  JSON.stringify(
    Object.entries(I).map(([id, [n, name, , old]]) => ({ id, n, name, old: !!old })),
    null,
    1,
  ),
)
console.log(`${ids.length} icons`)
