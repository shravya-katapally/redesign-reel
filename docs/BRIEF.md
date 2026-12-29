# Build brief

## Goal
Two versions of a screen in, one short animated walkthrough out. The user picks two frames, reviews the changes, previews, and gets an editable animation in Figma Motion, a GIF, an MP4 or a WebM. To be published in Figma Community.

## Flow and screens
| Screen | Frames on the Screens page | Rules |
|---|---|---|
| 1. Select Frames | 1a to 1h | 15 to 15e, 17d |
| 2. Changes | 2a to 2d, 2l | 1 to 14, 16, 16a, 17 to 17d |
| Merge changes | 2e, 2f, 2m | 7 to 9, 8a |
| Style Animations and pickers | 2g to 2k, 2o | 18 to 18g |
| 3. Preview | 3a to 3f | 16, 19 to 33 |
| Fullscreen | 2n, 3d | 18h |
| 4. Finish | 4a to 4f | 34 to 36 |
| Change icons | Components page | 37 to 37f |

Every window is 320 px wide (568 px with the side panel) and as tall as its content. Figma draws the window bar. Light and dark both have to match.

## How it works
1. **Read.** `snapshot` copies both frames into plain data.
2. **Compare.** Layers match by name and place. Each layer's total move is split into parts, and every part belongs to one change. So steps can play in any order and still end exactly on After, and a layer that only follows its neighbor is not listed as a change.
3. **Plan.** `plan` makes one timeline of keyframes, camera moves and ink. Preview, Motion and every export use it, so they match.
4. **Build.** `buildOutput` copies Before, detaches instances, turns auto layout off in the copy, then writes keyframes.

## Tested in Figma (December 26, 2026)
- Position, size, opacity, color, path drawing and camera zoom keyframes, written by a script, play correctly in Figma's player.
- Translation keyframes add to the layer's own position. Width and height grow from the top left. Scale grows from the center, with translation applied after it.
- The full checkout example, built by this code, plays all five steps.

## Version 1 limits
- Text that changes wording or font fades from old to new. Letters do not morph.
- Gradients, images, effects and rotation also fade from old to new.
- Two layers with the same name in one group are matched by order.
