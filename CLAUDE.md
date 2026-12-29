# Working on this plugin

A Figma plugin that compares a Before and an After frame and turns the differences into an animated walkthrough, editable in Figma Motion.

Read `README.md` for how the code is built, `docs/BRIEF.md` for the design, `docs/DECISIONS.md` for why things are as they are, and `docs/PROGRESS.md` for what is next.

## Sources of truth, in this order
1. **Build notes** page of the design file: how everything behaves, as numbered rules. Code comments quote the rule numbers.
2. **Screens** page: how every screen looks. Build from these.
3. **Prototype** page: only for feel and timing. It has extra layers that make the clicks work.

The design file is private. Without it, the code comments and `docs/DECISIONS.md` say what the rules mean.

## Rules that must not be broken
- In the code, the name lives only in `brand/`. Never type it anywhere else; `npm run check` fails if you do.
- The user's chosen frames are only read, never changed.
- Colors come from Figma's theme variables. Exceptions: the user's ink color and the dark stage.
- No network. Everything is bundled.
- Ask the designer before changing anything visible that the design file does not show.

## Commands
- `npm install` once, then `npm run check` (types, branding, tests, build) before handing anything over
- `npm run format` tidies the code
- `npm run watch` while working. In Figma desktop: Plugins → Development → Import plugin from manifest → `dist/manifest.json`

## Where things are
See “Structure” in `README.md`. When a rule in the Build notes changes, change the code comment that quotes it too.
