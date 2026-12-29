// Fails when the plugin's name is typed anywhere outside brand/.
import { readdirSync, readFileSync, statSync } from 'node:fs'
const { name, outputPageName } = JSON.parse(readFileSync('brand/brand.json', 'utf8'))
const words = [name, outputPageName].map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase())
const hits = []
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = `${d}/${f}`
    if (statSync(p).isDirectory()) walk(p)
    else
      readFileSync(p, 'utf8')
        .split('\n')
        .forEach(
          (l, i) => words.some((w) => l.toLowerCase().includes(w)) && hits.push(`${p}:${i + 1}  ${l.trim()}`),
        )
  }
}
for (const d of ['src', 'tests', 'scripts']) walk(d)
if (hits.length) {
  console.error(`The name is typed outside brand/:\n${hits.join('\n')}`)
  process.exit(1)
}
console.log('Branding is only in brand/.')
