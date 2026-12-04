/**
 * Construye el modulo SWORD ItaMartini (zText ZIP) desde el Open Data de
 * parolaviva.art: Bibbia Martini (1769-1781), testo di pubblico dominio
 * (dati strutturati CC-BY 4.0, a cura di Giovanni Novelli).
 *
 * Formato replicado del lector de Keryx (packages/sword/src/local/readers.ts):
 *   - ot/nt.bzz : bloques comprimidos con zlib concatenados
 *   - ot/nt.bzs : indice de bloques, 12 bytes (compOffset u32, compSize u32, uncompSize u32)
 *   - ot/nt.bzv : indice de versiculos, 10 bytes (block u32, offset u32, size u16)
 *   - versificacion KJV de 66 libros, misma aritmetica de slots de ordinal.ts
 *
 * Uso: node scripts/build-itamartini.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..')
const SWORD = join(REPO_ROOT, 'sword')
const MOD_DIR = join(SWORD, 'modules', 'texts', 'ztext', 'itamartini')
const BLOQUE_VERSOS = 100
const CONCURRENCIA = 4
const API = 'https://parolaviva.art/api/v1/bibbia'

const SIGLA = {
  gen: 'Gen', es: 'Exod', lv: 'Lev', nm: 'Num', dt: 'Deut', gs: 'Josh',
  gdc: 'Judg', rt: 'Ruth', '1sam': '1Sam', '2sam': '2Sam', '1re': '1Kgs',
  '2re': '2Kgs', '1cr': '1Chr', '2cr': '2Chr', esd: 'Ezra', ne: 'Neh',
  est: 'Esth', gb: 'Job', sal: 'Ps', pr: 'Prov', qo: 'Eccl', ct: 'Song',
  is: 'Isa', ger: 'Jer', lam: 'Lam', ez: 'Ezek', dn: 'Dan', os: 'Hos',
  gl: 'Joel', am: 'Amos', abd: 'Obad', gio: 'Jonah', mi: 'Mic', na: 'Nah',
  ab: 'Hab', sof: 'Zeph', ag: 'Hag', zc: 'Zech', ml: 'Mal', mt: 'Matt',
  mc: 'Mark', lc: 'Luke', gv: 'John', at: 'Acts', rm: 'Rom', '1cor': '1Cor',
  '2cor': '2Cor', gal: 'Gal', ef: 'Eph', fil: 'Phil', col: 'Col',
  '1ts': '1Thess', '2ts': '2Thess', '1tm': '1Tim', '2tm': '2Tim',
  tt: 'Titus', fm: 'Phlm', eb: 'Heb', gac: 'Jas', '1pt': '1Pet',
  '2pt': '2Pet', '1gv': '1John', '2gv': '2John', '3gv': '3John',
  gd: 'Jude', ap: 'Rev', gc: 'Jas'
}

const versification = readFileSync(
  join(REPO_ROOT, 'packages', 'sword', 'src', 'local', 'versification.ts'),
  'utf8'
)
const match = /export const KJV_CHAPTER_VERSES: number\[\]\[\] = (\[\[[\s\S]*?\]\])/.exec(versification)
if (!match) throw new Error('no se encontro KJV_CHAPTER_VERSES')
const KJV = JSON.parse(match[1])

const slotsPorLibro = (bookIndex) => {
  const chapters = KJV[bookIndex]
  let slot = 1 + chapters.length
  for (const count of chapters) slot += count
  return slot
}

const slotDeVerso = (bookIndex, chapter, verse) => {
  const chapters = KJV[bookIndex]
  const testament = bookIndex < 39 ? 1 : 2
  const firstIndex = testament === 1 ? 0 : 39
  let slot = 2
  for (let b = firstIndex; b < bookIndex; b++) {
    slot += slotsPorLibro(b)
  }
  slot += 1
  for (let c = 0; c < chapter - 1; c++) slot += 1 + chapters[c]
  slot += 1
  slot += verse - 1
  return { testament, slot }
}

async function pedir(url, reintentos = 3) {
  for (let intento = 1; intento <= reintentos; intento++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
      if (!r.ok) throw new Error(`http ${r.status}`)
      return await r.json()
    } catch (error) {
      if (intento === reintentos) throw error
      await new Promise((ok) => setTimeout(ok, 800 * intento))
    }
  }
}

async function enParalelo(items, tarea) {
  const salida = new Array(items.length)
  let cursor = 0
  const obreros = Array.from({ length: CONCURRENCIA }, async () => {
    while (cursor < items.length) {
      const i = cursor++
      salida[i] = await tarea(items[i], i).catch((error) => {
        console.error(`fallo ${JSON.stringify(items[i]).slice(0, 80)}: ${error.message}`)
        return null
      })
    }
  })
  await Promise.all(obreros)
  return salida
}

async function main() {
  console.log('indice de libros...')
  const indice = await pedir(`${API}/indice.json`)
  const libros = []
  for (const libro of indice) {
    const code = SIGLA[libro.s]
    if (!code) continue
    const bookIndex = Object.values(SIGLA).indexOf(code)
    if (bookIndex === -1) continue
    libros.push({ sigla: libro.s, code, bookIndex, capMartini: libro.c, capKjv: KJV[bookIndex]?.length ?? 0 })
  }
  console.log(`libros canonigos mapeados: ${libros.length}/66`)

  const trabajos = []
  for (const libro of libros) {
    const caps = Math.min(libro.capMartini, libro.capKjv)
    for (let cap = 1; cap <= caps; cap++) trabajos.push({ libro, cap })
  }
  console.log(`capitulos a descargar: ${trabajos.length}`)

  const capitulos = await enParalelo(trabajos, async ({ libro, cap }, i) => {
    process.stdout.write(`\r${i}/${trabajos.length} ${libro.code} ${cap}    `)
    const datos = await pedir(`${API}/${libro.sigla}/${cap}.json`)
    const maxVerso = KJV[libro.bookIndex][cap - 1]
    return { libro, cap, versos: datos.v.filter((v) => v.n >= 1 && v.n <= maxVerso) }
  })
  console.log()

  for (const testament of [1, 2]) {
    const textos = new Map()
    for (const cap of capitulos) {
      if (!cap || (cap.libro.bookIndex < 39) !== (testament === 1)) continue
      for (const v of cap.versos) {
        const slot = slotDeVerso(cap.libro.bookIndex, cap.cap, v.n)
        if (slot.testament === testament) textos.set(slot.slot, String(v.t ?? '').trim())
      }
    }
    const totalLibros = testament === 1 ? 39 : 27
    const firstIndex = testament === 1 ? 0 : 39
    let ultimoSlot = 2
    for (let b = firstIndex; b < firstIndex + totalLibros; b++) ultimoSlot += slotsPorLibro(b)

    const bloques = []
    const lzIndex = []
    const verseIndex = []
    let actual = []
    let sinComprimir = 0
    let compOffset = 0
    let slotActual = 0
    for (let slot = 0; slot <= ultimoSlot + 1; slot++) {
      if (slotActual > 0 && slotActual % BLOQUE_VERSOS === 0) {
        const plano = Buffer.from(actual.join('\n'), 'utf8')
        const comprimido = zlib.deflateSync(plano)
        bloques.push(comprimido)
        lzIndex.push({ compOffset, compSize: comprimido.length, uncompSize: plano.length })
        compOffset += comprimido.length
        actual = []
        sinComprimir = 0
      }
      const texto = slot === 1 ? 'Bibbia Martini (1769-1781). Pubblico dominio. Dati CC-BY 4.0 parolaviva.art' : textos.get(slot) ?? ''
      const bytes = Buffer.from(texto, 'utf8')
      if (bytes.length > 0xffff) throw new Error(`verso ${slot} demasiado largo (${bytes.length})`)
      verseIndex.push({ block: bloques.length, offset: sinComprimir, size: bytes.length })
      actual.push(texto)
      sinComprimir += bytes.length + 1
      slotActual++
    }
    if (actual.length) {
      const plano = Buffer.from(actual.join('\n'), 'utf8')
      const comprimido = zlib.deflateSync(plano)
      bloques.push(comprimido)
      lzIndex.push({ compOffset, compSize: comprimido.length, uncompSize: plano.length })
    }

    mkdirSync(MOD_DIR, { recursive: true })
    const prefijo = testament === 1 ? 'ot' : 'nt'
    writeFileSync(join(MOD_DIR, `${prefijo}.bzz`), Buffer.concat(bloques))
    const bzs = Buffer.alloc(lzIndex.length * 12)
    lzIndex.forEach((b, i) => {
      bzs.writeUInt32LE(b.compOffset, i * 12)
      bzs.writeUInt32LE(b.compSize, i * 12 + 4)
      bzs.writeUInt32LE(b.uncompSize, i * 12 + 8)
    })
    writeFileSync(join(MOD_DIR, `${prefijo}.bzs`), bzs)
    const bzv = Buffer.alloc(verseIndex.length * 10)
    verseIndex.forEach((v, i) => {
      bzv.writeUInt32LE(v.block, i * 10)
      bzv.writeUInt32LE(v.offset, i * 10 + 4)
      bzv.writeUInt16LE(v.size, i * 10 + 8)
    })
    writeFileSync(join(MOD_DIR, `${prefijo}.bzv`), bzv)
    console.log(`${prefijo}: slots=${verseIndex.length} bloques=${bloques.length}`)
  }

  const conf = [
    '[ItaMartini]',
    'DataPath=./modules/texts/ztext/itamartini/',
    'ModDrv=zText',
    'CompressType=ZIP',
    'Encoding=UTF-8',
    'SourceType=Plain',
    'BlockType=VERSE',
    'Lang=it',
    'Description=Bibbia Martini (1781)',
    'About=La Sacra Bibbia tradotta da Antonio Martini (1769-1781) dalla Vulgata. ' +
      'Testo di pubblico dominio; trascrizione Parola Viva (Giovanni Novelli), dati CC-BY 4.0. ' +
      'I Salmi seguono la numerazione della Vulgata.',
    'DistributionLicense=Public Domain'
  ].join('\r\n')
  writeFileSync(join(SWORD, 'mods.d', 'ItaMartini.conf'), conf + '\r\n')
  console.log('conf listo: sword/mods.d/ItaMartini.conf')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
