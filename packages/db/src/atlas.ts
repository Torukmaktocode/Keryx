/* AtlasStore: base de datos del Atlas Bíblico en SQLite (node:sqlite).
 * Se reconstruye cuando cambia la versión de los datos; en memoria guarda
 * la lista completa para búsqueda instantánea (576+ filas, trivial). */
import { DatabaseSync } from 'node:sqlite'
import {
  construyeLugares,
  distanciaKm,
  normaliza,
  aResultado,
  type AtlasResultado,
  type LugarDetalle,
  type TestamentoAtlas
} from '@keryx/core'

const VERSION_DATOS = 1

export type TestamentoFiltro = 'all' | 'ot' | 'nt'

interface BusquedaOpts {
  testamento?: TestamentoFiltro
  limite?: number
}

const pasaTestamento = (l: LugarDetalle, filtro?: TestamentoFiltro): boolean => {
  if (!filtro || filtro === 'all') return true
  return l.testamento === 'ambos' || l.testamento === filtro
}

export class AtlasStore {
  private db: DatabaseSync
  private lugares: LugarDetalle[]
  private porId: Map<string, LugarDetalle>

  constructor(rutaDb: string) {
    this.db = new DatabaseSync(rutaDb)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS atlas_meta (
        clave TEXT PRIMARY KEY,
        valor TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS atlas_lugares (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL,
        nombre_es TEXT NOT NULL,
        tipo TEXT NOT NULL,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        testamento TEXT NOT NULL,
        refs TEXT NOT NULL,
        refs_parsed TEXT NOT NULL,
        probable INTEGER NOT NULL,
        certeza TEXT NOT NULL,
        region TEXT NOT NULL,
        periodo TEXT NOT NULL,
        desc TEXT NOT NULL,
        fuente TEXT NOT NULL,
        alias TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_atlas_tipo ON atlas_lugares (tipo);
      CREATE INDEX IF NOT EXISTS idx_atlas_region ON atlas_lugares (region);
      CREATE INDEX IF NOT EXISTS idx_atlas_testamento ON atlas_lugares (testamento);
    `)
    const fila = this.db.prepare(`SELECT valor FROM atlas_meta WHERE clave = 'version'`).get() as
      | { valor: string }
      | undefined
    const versionActual = Number(fila?.valor ?? 0)
    if (versionActual !== VERSION_DATOS) {
      this.db.exec('DELETE FROM atlas_lugares')
      const inserta = this.db.prepare(`
        INSERT INTO atlas_lugares (
          id, nombre, nombre_es, tipo, lat, lon, testamento, refs, refs_parsed,
          probable, certeza, region, periodo, desc, fuente, alias
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      this.lugares = construyeLugares()
      this.db.exec('BEGIN')
      try {
        for (const l of this.lugares) {
          inserta.run(
            l.id, l.nombre, l.nombreEs, l.tipo, l.lat, l.lon, l.testamento,
            JSON.stringify(l.refs), JSON.stringify(l.refsParsed),
            l.probable ? 1 : 0, l.certeza, l.region, l.periodo, l.desc,
            l.fuente, JSON.stringify(l.alias)
          )
        }
        this.db.exec('COMMIT')
      } catch (e) {
        this.db.exec('ROLLBACK')
        throw e
      }
      this.db
        .prepare(`INSERT OR REPLACE INTO atlas_meta (clave, valor) VALUES ('version', ?)`)
        .run(String(VERSION_DATOS))
    } else {
      this.lugares = this.cargaDesdeDb()
    }
    this.porId = new Map(this.lugares.map((l) => [l.id, l]))
  }

  private cargaDesdeDb(): LugarDetalle[] {
    const filas = this.db
      .prepare(`SELECT * FROM atlas_lugares`)
      .all() as Array<Record<string, unknown>>
    return filas.map((f) => ({
      id: String(f.id),
      nombre: String(f.nombre),
      nombreEs: String(f.nombre_es),
      alias: JSON.parse(String(f.alias)) as string[],
      tipo: String(f.tipo) as LugarDetalle['tipo'],
      lat: Number(f.lat),
      lon: Number(f.lon),
      testamento: String(f.testamento) as TestamentoAtlas,
      refs: JSON.parse(String(f.refs)) as string[],
      refsParsed: JSON.parse(String(f.refs_parsed)) as LugarDetalle['refsParsed'],
      probable: Number(f.probable) === 1,
      certeza: String(f.certeza) as LugarDetalle['certeza'],
      region: String(f.region),
      periodo: String(f.periodo) as LugarDetalle['periodo'],
      desc: String(f.desc),
      fuente: String(f.fuente)
    }))
  }

  todo(opts: { testamento?: TestamentoFiltro; soloConfirmados?: boolean } = {}): LugarDetalle[] {
    return this.lugares.filter(
      (l) => pasaTestamento(l, opts.testamento) && (!opts.soloConfirmados || l.certeza === 'aceptada')
    )
  }

  lugar(id: string): LugarDetalle | null {
    return this.porId.get(id) ?? null
  }

  buscar(req: BusquedaOpts & { q: string }): AtlasResultado[] {
    const q = normaliza(req.q)
    if (!q) return []
    const puntua = (l: LugarDetalle): number => {
      const nombre = normaliza(l.nombreEs)
      const original = normaliza(l.nombre)
      if (nombre === q || original === q) return 100
      let mejor = 0
      for (const alias of l.alias) {
        const a = normaliza(alias)
        if (a === q) return 95
        if (a.startsWith(q)) mejor = Math.max(mejor, 85)
        else if (a.includes(q)) mejor = Math.max(mejor, 70)
      }
      if (nombre.startsWith(q) || original.startsWith(q)) mejor = Math.max(mejor, 90)
      else if (nombre.includes(q) || original.includes(q)) mejor = Math.max(mejor, 60)
      return mejor
    }
    const limite = req.limite ?? 12
    const filas: Array<{ l: LugarDetalle; s: number }> = []
    for (const l of this.lugares) {
      if (!pasaTestamento(l, req.testamento)) continue
      const s = puntua(l)
      if (s >= 60) filas.push({ l, s })
    }
    filas.sort((a, b) => b.s - a.s || b.l.refs.length - a.l.refs.length)
    return filas.slice(0, limite).map(({ l }) => aResultado(l))
  }

  /** Lugares mencionados en un libro (y capítulo opcional). */
  pasaje(libro: string, capitulo?: number): LugarDetalle[] {
    const salida: LugarDetalle[] = []
    for (const l of this.lugares) {
      const ok = l.refsParsed.some(
        (r) => r.libro === libro && (capitulo === undefined || r.capitulo === capitulo)
      )
      if (ok) salida.push(l)
    }
    return salida.sort((a, b) => b.refs.length - a.refs.length)
  }

  cercanos(
    lon: number,
    lat: number,
    opts: { km?: number; limite?: number } = {}
  ): AtlasResultado[] {
    const km = opts.km ?? 40
    const limite = opts.limite ?? 12
    return this.lugares
      .map((l) => ({ l, d: distanciaKm(lon, lat, l.lon, l.lat) }))
      .filter(({ d }) => d > 0.01 && d <= km)
      .sort((a, b) => a.d - b.d)
      .slice(0, limite)
      .map(({ l }) => aResultado(l))
  }

  /** Todos los lugares documentados de una región (para «Explorar región»). */
  porRegion(region: string): AtlasResultado[] {
    const r = normaliza(region)
    return this.lugares
      .filter((l) => normaliza(l.region) === r)
      .sort((a, b) => b.refs.length - a.refs.length)
      .map(aResultado)
  }

  /** ¿El pasaje libro:capítulo menciona lugares? (para búsqueda universal). */
  pasajeTieneLugares(libro: string, capitulo?: number): boolean {
    return this.lugares.some(
      (l) =>
        l.refsParsed.length > 0 &&
        l.refsParsed.some(
          (r) => r.libro === libro && (capitulo === undefined || r.capitulo === capitulo)
        )
    )
  }

  cerrar(): void {
    this.db.close()
  }
}

  /** Utilidad compartida: intenta leer una referencia del texto de consulta. */

