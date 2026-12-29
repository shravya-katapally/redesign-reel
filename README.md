# 🎬 Redesign Reel

A Figma plugin that compares two versions of a screen and turns the differences into a short, animated walkthrough: hand-drawn circles, arrows, notes and measurements, one change after another. The result is a normal frame that stays editable in Figma Motion, or a GIF, MP4 or WebM file.

![A checkout screen with a hand-drawn circle, a note and a measurement](docs/images/window.png)

## What it does

1. **Select Frames.** Choose a Before and an After frame.
2. **Changes.** The plugin lists every difference. Reorder, hide or merge them, and add comments and measurements.
3. **Preview.** Watch the whole film, change any step, and choose speed, size and zoom.
4. **Finish.** Open it in Motion, or export a GIF, MP4 or WebM. Every animation is kept on its own page with its settings, so it can be edited again later.

The chosen frames are only read, never changed. Nothing is uploaded: the plugin has no network access.

## Try it

You need [Node.js](https://nodejs.org) 22 or newer and the Figma desktop app.

```bash
npm install
npm run build
```

Then in Figma: **Plugins → Development → Import plugin from manifest…** and choose `dist/manifest.json`.

| Command | What it does |
|---|---|
| `npm run build` | Makes the plugin in `dist/` |
| `npm run watch` | Builds again after every change |
| `npm test` | Runs the tests. They do not need Figma |
| `npm run check` | Types, branding, tests and build. Run it before every commit |
| `npm run format` | Formats the code with Prettier |
| `node scripts/icons.mjs` | Writes the 52 change icons again, after editing them in that script |

## Reading the code

Every file starts with what it is for, and every function says what it does. A good order to read it in: `src/shared/types.ts` for the words that are used everywhere, then `compare.ts` and `timeline.ts` for the main idea, then `src/plugin/main.ts` and `src/ui/main.ts`, where both halves start.

## How it works

A Figma plugin has two halves that can only send each other messages. The **plugin** half can read and write the file but shows nothing. The **window** half is a small web page that shows everything but cannot touch the file.

```mermaid
flowchart LR
  F[Two frames] -->|snapshot.ts| S[Plain data]
  S -->|compare.ts| C[List of changes]
  C -->|timeline.ts| P[Plan]
  P -->|player.ts| V[Preview]
  P -->|output.ts| M[Frame in Figma Motion]
  M -->|video.ts| X[GIF, MP4, WebM]
  P -->|record.ts| X
```

- **Compare.** Layers are matched by name and place. The way each layer moves is split into parts, and every part belongs to one change. So the steps can play in any order and still end exactly on After.
- **Settle.** Between two steps, no layers may overlap or come apart in a way that neither frame shows. Layers that still wait make room.
- **Plan.** One description of the film: keyframes, camera and ink. The preview, the Motion frame and all files use this same plan, so they always match.
- **Output.** Figma makes the files from the animated frame. The window makes them only when the background is transparent, or when Figma cannot.

Numbers such as “rule 27a” in the comments point to the build notes in the design file, which is not public. The comment itself always says what the rule means.

## Structure

```
brand/              Name, plugin ID and ink color. The only place with the name
docs/               Brief, decisions with their reasons, progress
scripts/            Build, branding check, icons
src/shared/         Used by both halves. Pure, without Figma or a browser, so it can be tested
  types.ts            The words of the whole project: layer, change, step
  messages.ts         Everything the two halves say to each other
  compare.ts          Finds the differences, with the files in compare/:
    match.ts            Which layer in Before is which layer in After
    looks.ts            Colors, borders, effects and text
    causes.ts           Why each layer moved or changed size
    describe.ts         The name and icon of every change
  settle.ts           Keeps the design whole between steps
  steps.ts, store.ts  The list of steps: edit, move, merge, split, reset
  timeline.ts         Makes the plan, with camera.ts, measure.ts and ink-layout.ts
  ink.ts              Shapes of circles, boxes, arrows and measuring lines
  saved.ts            Packs the settings of an animation, and brings them back
src/plugin/         The half that touches the Figma file
  main.ts             Start. Sends every message to the right place
  frames.ts           Choosing frames, comparing, editing an animation again
  snapshot.ts         Reads layers into plain data
  pictures.ts         Pictures of layers, for the previews
  animation.ts        Open in Motion: the frame, its version, its settings
  output.ts           Builds the animated frame, with motion-keys.ts and motion-ink.ts
  export.ts, video.ts Exports
  eyedropper.ts, fonts.ts, words.ts, colors.ts, confetti.ts, window.ts, memory.ts
src/ui/             The window. No framework, just the DOM
  main.ts             Start. Listens to the plugin and the keyboard
  state.ts, render.ts What the window knows, and drawing it
  views/              One file for each screen
  pickers/            Style Animations, font picker, color picker
  player.ts           Plays a plan on a canvas
  record.ts           Makes files in the window
  dropper.ts, fullscreen.ts, sortable.ts, menu.ts
tests/              Tests, with a small stand-in for Figma in fake.ts
```

## Branding

The name and the plugin ID are only in [`brand/`](brand/README.md). Change them there, build again, and update this file. `npm run check` fails when the name is typed anywhere in the code.

## Known limits

- Text with new wording or another font fades from old to new. So do gradients, images, effects and rotation.
- Figma has no way for a plugin to switch to Motion, so the last click is the user's.
- Motion is new in Figma. Its plugin functions may still change.

## Questions and problems

Please open an issue on the [issues page](https://github.com/shravya-katapally/redesign-reel/issues).

## License

[MIT](LICENSE). The tools and fonts inside the plugin have their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Credits

Uses gifenc, h264-mp4-encoder, Inter and Caveat.
