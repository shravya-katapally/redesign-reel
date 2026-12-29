import { build, context } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const watch = process.argv.includes('--watch')
const brand = JSON.parse(readFileSync('brand/brand.json', 'utf8'))
mkdirSync('dist', { recursive: true })

const manifest = {
  name: brand.name,
  ...(/^\d+$/.test(brand.pluginId) ? { id: brand.pluginId } : {}),
  api: '1.0.0',
  main: 'main.js',
  ui: 'ui.html',
  editorType: ['figma'],
  documentAccess: 'dynamic-page',
  networkAccess: { allowedDomains: ['none'] },
}
writeFileSync('dist/manifest.json', JSON.stringify(manifest, null, 2))

const html = {
  name: 'inline-ui',
  setup(b) {
    b.onEnd((r) => {
      if (r.errors.length) return
      const js = r.outputFiles.find((f) => f.path.endsWith('.js')).text.replace(/<\/script/g, '<\\/script')
      const css = r.outputFiles.find((f) => f.path.endsWith('.css')).text
      writeFileSync(
        'dist/ui.html',
        `<!doctype html><meta charset="utf-8"><style>${css}</style><div id="app"></div><script>${js}</script>`,
      )
    })
  },
}
// The browser version of the MP4 encoder only makes a global variable. This turns it into a normal module.
const encoder = {
  name: 'mp4-encoder',
  setup(b) {
    b.onLoad({ filter: /h264-mp4-encoder\.web\.js$/ }, (a) => ({
      contents: `${readFileSync(a.path, 'utf8').replace(/\/\/# sourceMappingURL.*$/m, '')}\nmodule.exports = HME`,
      loader: 'js',
    }))
  },
}
const common = {
  bundle: true,
  target: 'es2017',
  logLevel: 'info',
  treeShaking: true,
  loader: { '.svg': 'text', '.woff2': 'dataurl' },
  minify: !watch,
}
const jobs = [
  { ...common, entryPoints: ['src/plugin/main.ts'], outfile: 'dist/main.js' },
  { ...common, entryPoints: ['src/ui/main.ts'], outdir: 'dist', write: false, plugins: [encoder, html] },
]
for (const j of jobs) watch ? await (await context(j)).watch() : await build(j)
