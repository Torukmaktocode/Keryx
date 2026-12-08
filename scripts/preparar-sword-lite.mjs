import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const swordRoot = join(root, 'sword')
const dest = join(root, 'apps', 'desktop', 'sword')

if (!existsSync(join(swordRoot, 'mods.d'))) {
  console.log('[sword-lite] sin sword/ en la raiz; nada que preparar')
  process.exit(0)
}

rmSync(dest, { recursive: true, force: true })
mkdirSync(join(dest, 'mods.d'), { recursive: true })

const textsSrc = join(swordRoot, 'modules', 'texts')
if (existsSync(textsSrc)) {
  cpSync(textsSrc, join(dest, 'modules', 'texts'), { recursive: true })
}

let incluidos = 0
for (const archivo of readdirSync(join(swordRoot, 'mods.d'))) {
  if (!archivo.toLowerCase().endsWith('.conf')) continue
  const texto = readFileSync(join(swordRoot, 'mods.d', archivo), 'utf8')
  const m = texto.match(/^DataPath=(.+)$/m)
  if (!m) continue
  const ruta = m[1].trim().replace(/^\.\//, '').replace(/[\\/]+$/, '')
  if (!ruta.toLowerCase().includes('/texts/')) continue
  if (!existsSync(join(swordRoot, ruta))) continue
  cpSync(join(swordRoot, 'mods.d', archivo), join(dest, 'mods.d', archivo))
  incluidos += 1
}

console.log(`[sword-lite] ${incluidos} confs de Biblia + textos en apps/desktop/sword`)
