import { DatabaseSync } from 'node:sqlite'

const MODULOS = [
  'biblioteca/BIBLIAS/Interlineal Griego-Español Nestle-Aland.bbli',
  'biblioteca/BIBLIAS/Interlineal Griego-Español Bizantino.bbli',
  'biblioteca/BIBLIAS/Interlineal Griego-Español Westcott y Hort.bbli',
  'biblioteca/BIBLIAS/Interlineal Griego-Español Tischendorf.bbli'
]
const griegoConAcentos = (t) => /[\u0300-\u036f\u0386-\u03ce\u1f00-\u1fff]/.test(t)

for (const ruta of MODULOS) {
  const db = new DatabaseSync(ruta, { readOnly: true })
  const nombre = ruta.split('/').pop().replace('Interlineal Griego-Español ', '')
  const r = db.prepare('SELECT Scripture FROM Bible WHERE Book=43 AND Chapter=3 AND Verse=16').get()
  const texto = r?.Scripture ?? ''
  const grks = [...texto.matchAll(/<grk>([^<]*)<\/grk>/gi)].map((m) => m[1])
  const conAcentos = grks.filter(griegoConAcentos).length
  console.log(`${nombre}: palabras=${grks.length} conAcentos=${conAcentos}`)
  console.log('  muestra:', JSON.stringify(grks.slice(0, 8).join(' | ').slice(0, 160)))
  db.close()
}
