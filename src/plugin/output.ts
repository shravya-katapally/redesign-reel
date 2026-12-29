/** Builds the animated frame: copies of the user's layers, with the keyframes of a plan. */
import { brand, isOutputPage } from '../shared/brand.ts'
import type { Key } from '../shared/keyframes.ts'
import { defaultBackground } from '../shared/steps.ts'
import type { Plan, Track } from '../shared/timeline.ts'
import type { Background, Comparison, Layer, RGBA, Snap } from '../shared/types.ts'
import { drawInk } from './motion-ink.ts'
import { animate, animateColor } from './motion-keys.ts'
import type { SourcePair } from './snapshot.ts'

/** Motion cannot resize these with keyframes, so they are scaled instead. */
const FIXED_SHAPES = ['VECTOR', 'GROUP', 'BOOLEAN_OPERATION', 'LINE', 'POLYGON', 'STAR']

/** The four corners, as Figma names them in keyframes. */
const CORNERS = ['TOP_LEFT', 'TOP_RIGHT', 'BOTTOM_LEFT', 'BOTTOM_RIGHT'] as const

/** The smallest size Figma accepts. */
const TINY = 0.01

/** Space between two animations on the page. */
const PAGE_GAP = 100

/** Copies by the id of the layer they were made from. */
type Copies = Map<string, SceneNode>

/** The finished frame, and the fonts that were replaced because they are missing here. */
interface BuildResult {
  frame: FrameNode
  missingFonts: string[]
}

/** Lets Figma draw between two pieces of work. */
const pause = () => new Promise<void>((done) => setTimeout(done, 0))

/** The page for all animations. Free files cannot always take another page, so this may be null. */
export async function outputPage(): Promise<PageNode | null> {
  const found = figma.root.children.find(isOutputPage)
  if (found) {
    await found.loadAsync()
    return found
  }
  try {
    const page = figma.createPage()
    page.name = brand.outputPageName
    return page
  } catch {
    return null
  }
}

/**
 * Builds the animated frame from a plan. Works on copies: the chosen frames are only read.
 * Copies are taken apart first (instances detached, auto layout off), because Motion cannot animate
 * layers inside an instance and auto layout would fight the keyframes.
 */
export async function buildOutput(
  cmp: Comparison,
  plan: Plan,
  src: SourcePair,
  page: PageNode,
  background: Background = defaultBackground(),
  onProgress: (step: number, of: number) => void = () => {},
): Promise<BuildResult> {
  const total = Math.max(1, plan.tiles.length)
  const stage = figma.createFrame()
  page.appendChild(stage)
  try {
    stage.name = `${src.after.name} ${brand.outputFrameSuffix}`
    stage.resize(plan.stage.w, plan.stage.h)
    await fillStage(stage, background)
    placeBeside(
      stage,
      page.children.filter((n) => n !== stage),
    )

    // The camera is a frame around everything. It zooms and moves, while the stage cuts off what it does not see.
    const camera = figma.createFrame()
    camera.name = 'Camera'
    camera.fills = []
    camera.clipsContent = false
    stage.appendChild(camera)
    camera.resize(plan.stage.w, plan.stage.h)

    const copies: Copies = new Map()
    const screen = flatten(copyOf(src.before), cmp.layers[cmp.root]!.b!, copies) as FrameNode
    camera.appendChild(screen)
    screen.name = 'Screen'
    screen.x = plan.screen.x
    screen.y = plan.screen.y
    screen.clipsContent = true
    onProgress(1, total)
    await pause()

    const afters = await addAfterVersions(cmp, copies)
    for (const [i, track] of plan.tracks.entries()) {
      const node =
        track.role === 'after' ? afters.get(track.layer) : copies.get(cmp.layers[track.layer]!.b?.id ?? '')
      if (node) applyTrack(node, track, cmp)
      if ((i + 1) % 40 === 0) {
        onProgress(Math.min(total, 1 + Math.floor(((i + 1) / plan.tracks.length) * (total - 1))), total)
        await pause()
      }
    }

    const missing = new Set<string>()
    for (const [i, ink] of plan.inks.entries()) {
      onProgress(Math.min(total, i + 1), total)
      await drawInk(camera, ink, i + 1, plan, cmp, missing)
      await pause()
    }
    const { s, x, y } = plan.camera
    if (s.length > 1) animate(camera, 'SCALE_XY', s)
    if (y.length > 1) animate(camera, 'TRANSLATION_Y', y)
    if (x.length > 1) animate(camera, 'TRANSLATION_X', x)

    const timeline = stage.timelines[0]
    if (timeline) stage.setTimelineDuration(timeline.id, plan.duration)
    return { frame: stage, missingFonts: [...missing] }
  } catch (e) {
    stage.remove()
    throw e
  }
}

/** To the right of everything else on the page. */
function placeBeside(stage: FrameNode, others: SceneNode[]) {
  stage.x = others.length ? Math.max(...others.map((n) => n.x + n.width)) + PAGE_GAP : 0
  stage.y = others.length ? Math.min(...others.map((n) => n.y)) : 0
}

/** The color behind the frame. A picked style or variable stays linked (rule 18d). */
async function fillStage(stage: FrameNode, { color: { a, ...color }, link, transparent }: Background) {
  if (transparent) {
    stage.fills = []
    return
  }
  let paint: SolidPaint = { type: 'SOLID', color, opacity: a }
  if (link?.kind === 'variable') {
    const variable = await figma.variables.getVariableByIdAsync(link.id).catch(() => null)
    if (variable) paint = figma.variables.setBoundVariableForPaint(paint, 'color', variable)
  }
  stage.fills = [paint]
  if (link?.kind === 'style')
    try {
      await stage.setFillStyleIdAsync(link.id)
    } catch {
      /* the style was deleted: keep the plain color */
    }
}

// --- Copies ------------------------------------------------------------------------------------------

const copyOf = (n: SceneNode): SceneNode =>
  n.type === 'COMPONENT' ? n.createInstance().detachInstance() : n.clone()

/** Turns a copy into plain, freely placed layers and records which copy belongs to which original. */
function flatten(node: SceneNode, snap: Snap, copies: Copies): SceneNode {
  const n = node.type === 'INSTANCE' ? node.detachInstance() : node
  copies.set(snap.id, n)
  if (!('children' in n) || n.type === 'BOOLEAN_OPERATION') return n
  ;[...n.children].forEach((child, i) => {
    if (snap.children[i]) flatten(child, snap.children[i]!, copies)
  })
  const parts = snap.children
    .map((s) => ({ s, copy: copies.get(s.id) }))
    .filter((q): q is { s: Snap; copy: SceneNode } => !!q.copy && !q.copy.removed)

  if ('layoutMode' in n && n.layoutMode !== 'NONE') {
    const { width, height } = n
    n.layoutMode = 'NONE'
    if (n.width !== width || n.height !== height) n.resize(width, height)
    // Without auto layout, layers can shift. Put them back where they were.
    for (const { s, copy } of parts) {
      if (Math.abs(copy.x - s.x) > TINY || Math.abs(copy.y - s.y) > TINY) {
        copy.x = s.x
        copy.y = s.y
      }
    }
  }
  for (const { copy } of parts) pin(copy)
  for (const { s, copy } of parts) if (!s.visible) copy.remove()
  return n
}

/** Stops a layer from following the size of its parent by itself. The keyframes already do that. */
function pin(n: SceneNode) {
  if ('constraints' in n) n.constraints = { horizontal: 'MIN', vertical: 'MIN' }
}

/** Added layers, and new versions of layers that are drawn again. They start invisible. */
async function addAfterVersions(cmp: Comparison, copies: Copies): Promise<Map<string, SceneNode>> {
  const afters = new Map<string, SceneNode>()

  const visit = async (key: string) => {
    const l = cmp.layers[key]!
    if (l.status === 'added' || (l.status === 'both' && l.swap !== 'none')) {
      const source = (await figma.getNodeByIdAsync(l.a!.id)) as SceneNode | null
      if (source) {
        const n =
          l.swap === 'background'
            ? newBackground(l, source, copies)
            : newVersion(cmp, l, source, copies, afters)
        pin(n)
        if ('opacity' in n) n.opacity = 0
        afters.set(key, n)
      }
    }
    for (const child of l.children) await visit(child)
  }

  await visit(cmp.root)
  return afters
}

/** Only the new background. The layers inside keep moving in the copy of Before. */
function newBackground(l: Layer, source: SceneNode, copies: Copies): SceneNode {
  let n = copyOf(source)
  if (n.type === 'INSTANCE') n = n.detachInstance()
  if ('children' in n) for (const child of [...n.children]) if (!child.removed) child.remove()
  if ('layoutMode' in n && n.layoutMode !== 'NONE') n.layoutMode = 'NONE'
  ;(copies.get(l.b!.id) as FrameNode).insertChild(0, n)
  n.x = 0
  n.y = 0
  if ('resize' in n) n.resize(l.b!.w, l.b!.h)
  n.name = `${l.a!.name}, new look`
  return n
}

/** The whole layer from After, right above the one it replaces or above its neighbor. */
function newVersion(
  cmp: Comparison,
  l: Layer,
  source: SceneNode,
  copies: Copies,
  afters: Map<string, SceneNode>,
): SceneNode {
  const n = copyOf(source)
  const parent = cmp.layers[l.parent!]!
  const host = copies.get(parent.b!.id) as FrameNode
  const old = l.b ? copies.get(l.b.id) : null
  let index = old ? host.children.indexOf(old) + 1 : 0
  if (!old)
    for (const key of parent.children) {
      if (key === l.key) break
      const before = cmp.layers[key]!
      const node = afters.get(key) ?? (before.b ? copies.get(before.b.id) : null)
      if (node && !node.removed && node.parent === host) index = host.children.indexOf(node) + 1
    }
  host.insertChild(index, n)
  // Figma gives the position of a group's layers relative to the frame around the group.
  const origin = (host.type as string) === 'GROUP' ? host : { x: 0, y: 0 }
  n.x = origin.x + l.a!.x
  n.y = origin.y + l.a!.y
  n.name = l.b ? `${l.a!.name}, after` : l.a!.name
  return n
}

// --- Keyframes ------------------------------------------------------------------------------------------

function applyTrack(n: SceneNode, track: Track, cmp: Comparison) {
  const l = cmp.layers[track.layer]!
  // Motion adds movement to the layer's own place, so everything is written relative to that.
  const rest =
    track.role === 'before'
      ? l.b!
      : l.swap === 'background'
        ? { ...l.a!, x: 0, y: 0, w: l.b!.w, h: l.b!.h }
        : l.a!
  let { x, y } = track
  if (track.layer !== cmp.root && FIXED_SHAPES.includes(n.type)) {
    x = scaleInstead(n, 'SCALE_X', track.w, rest.w, x, rest.x)
    y = scaleInstead(n, 'SCALE_Y', track.h, rest.h, y, rest.y)
  } else {
    animate(
      n,
      'WIDTH',
      mapKeys(track.w, (v) => Math.max(TINY, v)),
    )
    animate(
      n,
      'HEIGHT',
      mapKeys(track.h, (v) => Math.max(TINY, v)),
    )
  }
  animate(
    n,
    'TRANSLATION_X',
    mapKeys(x, (v) => v - rest.x),
  )
  animate(
    n,
    'TRANSLATION_Y',
    mapKeys(y, (v) => v - rest.y),
  )
  if (track.opacity.length > 1) animate(n, 'OPACITY', track.opacity)
  for (const { field, keys } of track.looks) {
    if (field === 'fill' || field === 'stroke') {
      const collection = field === 'fill' ? 'fills' : 'strokes'
      const paints = (n as GeometryMixin)[collection]
      const index = Array.isArray(paints) ? paints.findIndex((p: Paint) => p.visible !== false) : -1
      if (index >= 0) animateColor(n, collection, index, keys as Key<RGBA>[])
    } else if (field === 'strokeWeight') animate(n, 'STROKE_WEIGHT', keys as Key[])
    else if (field === 'radius') {
      // Frames only take a radius per corner.
      try {
        animate(n, 'CORNER_RADIUS', keys as Key[])
      } catch {
        for (const corner of CORNERS) animate(n, `RECTANGLE_${corner}_CORNER_RADIUS`, keys as Key[])
      }
    }
  }
}

/** The same keyframes with other values. */
const mapKeys = (keys: Key[], f: (v: number) => number): Key[] => keys.map((k) => ({ ...k, v: f(k.v) }))

/** Scales a shape around its center, and returns the movement that keeps its edge in place. */
function scaleInstead(
  n: SceneNode,
  name: 'SCALE_X' | 'SCALE_Y',
  sizes: Key[],
  size: number,
  places: Key[],
  place: number,
): Key[] {
  if (!sizes.length || !size) return places
  animate(
    n,
    name,
    mapKeys(sizes, (v) => v / size),
  )
  const times = [...new Set([...places, ...sizes].map((k) => k.t))].sort((a, b) => a - b)
  return times.map((t) => ({
    t,
    ease: 'move',
    v: straight(places, t, place) + (straight(sizes, t, size) - size) / 2,
  }))
}

/** The value between two keys, on a straight line. */
function straight(keys: Key[], t: number, rest: number): number {
  if (!keys.length) return rest
  if (t <= keys[0]!.t) return keys[0]!.v
  const next = keys.findIndex((k) => t <= k.t)
  if (next < 0) return keys[keys.length - 1]!.v
  const p = keys[next - 1]!
  const q = keys[next]!
  return q.t === p.t ? q.v : p.v + ((q.v - p.v) * (t - p.t)) / (q.t - p.t)
}
