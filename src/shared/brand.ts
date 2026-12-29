/** The only door to the brand. The name itself is in brand/brand.json, and must never be typed in code. */
import { name, windowTitle, outputPageName, outputFrameSuffix, defaultInk } from '../../brand/brand.json'

export const brand = { name, windowTitle, outputPageName, outputFrameSuffix, defaultInk }

/** A name without its emoji. */
const plain = (text: string) => text.replace(/^[^\p{L}\p{N}]+/u, '')

/** The page for all animations. Its emoji does not matter, because older pages do not have one. */
export const isOutputPage = (page: { name: string }) => plain(page.name) === plain(outputPageName)
