# Branding

Everything the user sees about the brand comes from this folder. Nothing else in the code contains the name.

| File | Used for |
|---|---|
| `brand.json` → `name` | Plugin name in Figma's menu |
| `brand.json` → `windowTitle` | Title of the window. Without the emoji, because Figma already shows the icon in front of it |
| `brand.json` → `outputPageName` | The page that Open in Motion creates |
| `brand.json` → `outputFrameSuffix` | Names of animated frames, such as "Checkout v2 animation" |
| `brand.json` → `pluginId` | The ID Figma gives you when you publish |
| `brand.json` → `packageName` | The code project's own name |
| `brand.json` → `defaultInk` | Starting color of comments and measurements |

The icon is not in this folder. It is on the Listing assets page of the design file, and is uploaded in Figma's publish window.

To rebrand: edit these files, then run `npm run build`. `npm run check` fails if the name is typed anywhere outside this folder.
Outside the code, also change `README.md`, `package.json`, the Figma design file (Screens, Prototype, Components, Start here, Cover, Listing assets) and the Community listing.
