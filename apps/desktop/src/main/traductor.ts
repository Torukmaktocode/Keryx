/**
 * Sub-agente de traducci????n en el main process: mantiene vivo un daemon
 * Python (scripts/traductor_daemon.py) con Argos Translate (redes neuronales
 * offline, 0 tokens). Habla JSON-lines por stdin/stdout y expone canales IPC
 * tipados. Los paquetes de idioma se descargan UNA vez a userData; luego
 * todo corre offline en el dispositivo.
 */
import { app } from 'electron'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cp as copiarAsync } from 'node:fs/promises'
import { spawn, type ChildProcess } from 'node:child_process'
import { pythonBin } from './python-bin'
import { instalarPythonPortatil } from './python-instalar'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import { analizarCorpus } from './analizar_lengua'
import { configurarNube, modoNube, traducirNube, traducirNubeLote } from './traductor-cloud'
import {
  IPC,
  glosarioRequestSchema,
  translateBatchSchema,
  translatePairSchema,
  translateRequestSchema,
  versoBatchSchema,
  type EstadoModelosTraductor,
  type TranslateStatusResult
} from '@keryx/core'

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

let child: ChildProcess | null = null
let launching: Promise<void> | null = null
let quitting = false
const pending = new Map<number, Pending>()
let nextId = 1
let buffer = ''
/** true cuando el hijo actual es el binario congelado (para el rescate libc++). */
let motorCongelado = false

export function prepararSalidaTraductor(): void {
  quitting = true
}

function daemonPath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'scripts', 'traductor_daemon.py')
    : join(app.getAppPath(), '..', '..', 'scripts', 'traductor_daemon.py')
}

let congeladoFallido = false

/** true si este instalador trae motor neural (daemon/modelos). El build
 * liviano (Mac siempre; Windows con KERYX_LIVIANO=1) no los empaqueta: la
 * traduccion va por nube siempre, aunque el toggle diga Neural — sin esa
 * guarda el arranque intentaria instalar Python portatil + torch (~2 GB)
 * justo en la maquina debil. La verdad del dato es el disco: se revisa que
 * el script del daemon exista en resources, sin atajos por plataforma. */
export function hayMotorLocal(): boolean {
  if (!app.isPackaged) return true
  if (daemonCongelado()) return true
  return existsSync(join(process.resourcesPath, 'scripts', 'traductor_daemon.py'))
}

function usaNube(): boolean {
  return modoNube() || !hayMotorLocal()
}

/* Idiomas del cat??logo gtx ("M??s idiomas") que ni los mayores ni las lenguas
 * nativas cubren: el daemon local no los trae, as?? que rutean por nube
 * directamente ??? sin lanzar Python ni descargar nada en el primer uso. */
const IDIOMAS_MAYORES = new Set(['es', 'en', 'pt', 'it', 'fr', 'de', 'zh'])
const IDIOMAS_NATIVOS = new Set(['qu', 'gn', 'arn', 'ay', 'bn'])

function esIdiomaGtx(target: string): boolean {
  const t = (target ?? '').toLowerCase()
  return Boolean(t) && t !== 'off' && t !== 'es' && !IDIOMAS_MAYORES.has(t) && !IDIOMAS_NATIVOS.has(t)
}

function usaNubePara(target: string): boolean {
  return usaNube() || esIdiomaGtx(target)
}

/** Binario congelado con PyInstaller (empaquetado en extraResources/daemon):
 * no exige Python en la m??quina del usuario. Null en dev o si el binario
 * ya demostr?? no arrancar (DMG x64 con binario arm64, p. ej.). */
function daemonCongelado(): string | null {
  if (!app.isPackaged || congeladoFallido) return null
  const nombre = process.platform === 'win32' ? 'keryx-daemon.exe' : 'keryx-daemon'
  const ruta = join(process.resourcesPath, 'daemon', 'keryx-daemon', nombre)
  return existsSync(ruta) ? ruta : null
}

function envDaemon(): Record<string, string | undefined> {
  const dir = userDataDir()
  return {
    ...process.env,
    PYTHONUTF8: '1',
    XDG_DATA_HOME: join(dir, 'datos'),
    XDG_CACHE_HOME: join(dir, 'cache'),
    XDG_CONFIG_HOME: join(dir, 'config'),
    ARGOS_PACKAGES_DIR: join(dir, 'datos', 'argos-translate', 'packages'),
    KERYX_DIALECTOS_DIR: join(dir, 'dialectos'),
    KERYX_CORPUS_DIR: dir,
    KERYX_ARGOS_PRELOAD: app.isPackaged
      ? join(process.resourcesPath, 'argos-preload')
      : process.env['KERYX_ARGOS_PRELOAD'] ?? '',
    /* SBD por stanza: jamas el camino de spaCy (su descargador relanza pip
     * con sys.executable y en el binario congelado muere en silencio). */
    ARGOS_CHUNK_TYPE: 'STANZA'
  }
}

function userDataDir(): string {
  return join(app.getPath('userData'), 'traduccion')
}

let instalandoPaquetes = false

/** Garantiza pip en el interprete (el Python portatil puede venir sin el). */
async function asegurarPip(python: string): Promise<void> {
  const tienePip = await new Promise<boolean>((ok) => {
    const p = spawn(python, ['-m', 'pip', '--version'], { windowsHide: true, stdio: 'ignore' })
    p.on('exit', (code) => ok(code === 0))
    p.on('error', () => ok(false))
  })
  if (tienePip) return
  console.log('[traductor] sin pip; instalando con ensurepip...')
  await new Promise<void>((ok) => {
    const p = spawn(python, ['-m', 'ensurepip', '--upgrade'], { windowsHide: true, stdio: 'ignore' })
    p.on('exit', () => ok())
    p.on('error', () => ok())
  })
}

/** pip instalador con escalera: sin flag ???????? --break-system-packages (pip de
 * Homebrew, PEP 668), si "--user" se niega cae a "--break-system-packages"
 * solo. Devuelve true si pip termin???? bien (o ya estaba instalado). */
async function pipInstalar(): Promise<boolean> {
  const python = pythonBin()
  if (!python) return false
  await asegurarPip(python)
  /* En Mac, fijar versiones comprobadas: sentencepiece 0.2.0 (wheel
   * macosx_10_9, el 0.2.2+ muere en Big Sur por libc++), torch 2.2.2 y
   * ctranslate2 4.4.0 (wheels macosx_11_0) y numpy 1.26 (el torch de PyPI
   * esta compilado contra NumPy 1.x: con NumPy 2.x el puente muere con
   * "_ARRAY_API not found" y NINGUNA traduccion sale aunque el motor
   * cargue ??? verificado en el Mac Intel Big Sur 11.7 del dia 34). */
  const pins =
    process.platform === 'darwin'
      ? ['sentencepiece==0.2.0', 'torch==2.2.2', 'ctranslate2==4.4.0', 'numpy==1.26.4']
      : []
  const escalera: string[][] = [
    ['-m', 'pip', 'install', '--user', 'argostranslate', ...pins],
    ['-m', 'pip', 'install', '--user', '--break-system-packages', 'argostranslate', ...pins],
    ['-m', 'pip', 'install', '--break-system-packages', 'argostranslate', ...pins]
  ]
  for (const args of escalera) {
    const r = await new Promise<{ code: number; salida: string }>((ok) => {
      const proc = spawn(python, args, { windowsHide: true })
      let salida = ''
      proc.stdout?.on('data', (c: Buffer) => { salida += c.toString() })
      proc.stderr?.on('data', (c: Buffer) => { salida += c.toString() })
      proc.on('exit', (code) => ok({ code: code ?? 1, salida }))
      proc.on('error', () => ok({ code: 127, salida: 'python inaccesible' }))
    })
    if (r.code === 0) return true
    if (r.salida.includes('already satisfied') || r.salida.includes('Requirement already')) {
      return true
    }
    if (!r.salida.includes('externally-managed-environment') && !r.salida.includes('break-system-packages')) return false
  }
  return false
}

/** Instala argostranslate UNA vez (marca en userData). Sin red o sin pip
 * queda en log y se reintenta al proximo arranque ???????? el daemon sigue vivo. */
function prepararPaquetes(): void {
  const dir = userDataDir()
  if (instalandoPaquetes || existsSync(join(dir, '.paquetes-ok'))) return
  instalandoPaquetes = true
  console.log('[traductor] primera instalacion de paquetes pip (una vez, ~1-10 min)...')
  void pipInstalar().then((bien) => {
    instalandoPaquetes = false
    if (bien) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, '.paquetes-ok'), 'ok')
      console.log('[traductor] paquetes instalados; reiniciando daemon con Argos listo')
      child?.kill()
    } else {
      console.log('[traductor] pip no pudo instalar (sin red, CLT de Xcode o pip ausente); se reintentara en el proximo arranque')
    }
  })
}

function launchDaemon(): Promise<void> {
  if (child) return Promise.resolve()
  if (launching) return launching
  const congelado = daemonCongelado()
  const python = congelado ? null : pythonBin()
  if (!congelado && !python) {
    // Sin Python real (Mac con stub de Apple): la app se instala uno portatil.
    console.log('[traductor] sin Python real; instalando el portatil de Keryx...')
    return instalarPythonPortatil().then((instalado) => {
      if (!instalado) throw new Error('sin python')
      launching = null
      return launchDaemon()
    })
  }
  if (!congelado && !python) {
    console.log('[traductor] sin daemon congelado ni Python; traduccion desactivada')
    return Promise.reject(new Error('sin python'))
  }
  launching = new Promise<void>((resolve, reject) => {
    try {
      const proc = congelado
        ? spawn(congelado, [], { env: envDaemon(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
        : spawn(python as string, [daemonPath()], { env: envDaemon(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
      motorCongelado = Boolean(congelado)
      child = proc
      buffer = ''
      /* EPIPE: si el hijo muere, escribir su stdin crashea el main con el
       * dialogo "A JavaScript error occurred". El error queda contenido: el
       * pending se rechaza y la escalera de respaldo (nube) toma el turno. */
      proc.stdin?.on('error', () => undefined)
      console.log('[traductor] daemon lanzado:', proc.spawnargs.join(' '))
      if (!congelado) prepararPaquetes()
      proc.stdout?.setEncoding('utf8')
      proc.stdout?.on('data', (chunk: string) => {
        buffer += chunk
        let index = buffer.indexOf('\n')
        while (index >= 0) {
          const line = buffer.slice(0, index).trim()
          buffer = buffer.slice(index + 1)
          if (line) {
            console.log('[traductor] <-', line.slice(0, 200))
            handleLine(line)
          }
          index = buffer.indexOf('\n')
        }
      })
      proc.stderr?.setEncoding('utf8')
      proc.stderr?.on('data', (chunk: string) => {
        // El stderr de Argos (avisos de stanza) no es fatal; se registra en dev.
        console.log('[traductor-daemon] ', chunk.trimEnd().slice(0, 300))
      })
      proc.on('exit', (code) => {
        console.log('[traductor] daemon sali???? con c????digo', code)
        child = null
        launching = null
        for (const [, entry] of pending) {
          clearTimeout(entry.timer)
          entry.reject(new Error('El motor de traducci????n se detuvo'))
        }
        pending.clear()
        /* Watchdog: si el daemon muere en vuelo (OOM, crash de python) la
         * traduccion no queda muerta hasta reiniciar la app ???????? se relanza en
         * 2 s mientras la ventana siga abierta. */
        if (!quitting) {
          setTimeout(() => {
            if (!quitting) void launchDaemon().catch(() => undefined)
          }, 2_000)
        }
      })
      proc.on('error', (error) => {
        console.log('[traductor] error de spawn:', error.message)
        child = null
        launching = null
        if (congelado && !congeladoFallido) {
          /* Binario congelado no arranca (arquitectura equivocada en un DMG
           * x64, p. ej.): se descarta y cae al Python portatil automatico. */
          congeladoFallido = true
          console.log('[traductor] el binario congelado no sirve aqui; probando Python portatil...')
          void instalarPythonPortatil()
            .then(() => launchDaemon())
            .catch(() => undefined)
          resolve()
          return
        }
        reject(error)
      })
      // El daemon arranca en vivo aunque no haya paquetes a????n.
      setTimeout(() => resolve(), 300)
    } catch (error) {
      launching = null
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
  return launching
}

function handleLine(line: string): void {
  let message: { id?: number; ok?: boolean; error?: string; [key: string]: unknown }
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  const id = Number(message.id)
  const entry = pending.get(id)
  if (!entry) return
  clearTimeout(entry.timer)
  pending.delete(id)
  if (message.ok === false) {
    const error = String(message.error ?? '')
    /* Rescate libc++/numpy (Big Sur): el daemon congelado compila sus .so en
     * el CI con Xcode nuevo; en macOS 11 mueren varias capas nativas:
     *  - sentencepiece/ctranslate2: "Symbol not found ... Expected in:
     *    /usr/lib/libc++.1.dylib"
     *  - numpy/torch: "Importing the numpy C-extensions failed" y
     *    "name '_C' is not defined"
     * El binario arranca pero NINGUNA op sirve ??? se descarta el congelado y
     * el watchdog relanza con el Python portatil (sentencepiece fijado 0.2.0). */
    if (
      motorCongelado &&
      !congeladoFallido &&
      /Expected in: \/usr\/lib\/libc\+\+|Symbol not found: __ZTT|name '_C' is not defined|Importing the numpy C-extensions failed|_ARRAY_API not found/.test(error)
    ) {
      console.log('[traductor] binario congelado incompatible con este macOS (libc++/numpy/torch); cayendo a Python portatil...')
      congeladoFallido = true
      child?.kill()
      return
    }
    entry.reject(new Error(String(message.error ?? 'Error de traducci????n')))
    return
  }
  entry.resolve(message)
}

async function request<T>(payload: Record<string, unknown>, timeoutMs = 60_000): Promise<T> {
  await launchDaemon()
  if (!child || !child.stdin?.writable) throw new Error('El motor de traducci????n no est???? disponible')
  const id = nextId++
  console.log(`[traductor] -> ${JSON.stringify(payload).slice(0, 160)}`)
  const message = JSON.stringify({ id, ...payload })
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('Tiempo agotado en la traducci????n'))
    }, timeoutMs)
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer })
    try {
      child?.stdin?.write(`${message}\n`)
    } catch {
      pending.delete(id)
      clearTimeout(timer)
      reject(new Error('El motor de traducción no acepta escritura'))
    }
  })
}

/** true si la cadena nube responde (sondeo gtx barato, cacheado 5 min):
 * evita el falso "Traducción no disponible" cuando el daemon local cae
 * pero la nube funciona. */
let nubeVerificadaHasta = 0
async function nubeAlcanzable(): Promise<boolean> {
  if (Date.now() < nubeVerificadaHasta) return true
  try {
    const r = await fetch(
      'https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=es&tl=en&q=Keryx',
      { signal: AbortSignal.timeout(4_000) }
    )
    if (r.ok) {
      nubeVerificadaHasta = Date.now() + 5 * 60_000
      return true
    }
  } catch {
    // sin red: el estado honesto es no disponible
  }
  return false
}

export async function translateStatus(target?: string): Promise<TranslateStatusResult> {
  if (usaNubePara(target ?? '')) return { available: true, pairs: [] }
  try {
    await launchDaemon()
    if (!child) return { available: (await nubeAlcanzable()) ? true : false, pairs: [] }
    const reply = await request<{ pairs: string[] }>({ op: 'pairs' }, 30_000)
    if (target && target !== 'es' && target !== 'off') void precalentarPar(target)
    return { available: true, pairs: reply.pairs ?? [] }
  } catch (error) {
    console.log(
      '[traductor] status fallo:',
      error instanceof Error ? error.message : String(error)
    )
    if (await nubeAlcanzable()) return { available: true, pairs: [] }
    return { available: false, pairs: [] }
  }
}

/** Precarga en segundo plano: instala el par si falta y mata el arranque en frio. */
export async function precalentarPar(target: string): Promise<void> {
  const fuente = 'es'
  if (!target || fuente === target || target === 'off') return
  if (usaNubePara(target)) {
    /* Precalentado cloud: una sonda m??nima llena la cache; jam??s descarga
     * modelos (la gracia del modo nube es no cargar nada pesado). */
    try {
      await traducirNube(fuente, target, 'Keryx.')
    } catch {
      // sin red o sin cuota: el primer uso real lo reintentar??
    }
    return
  }
  if (ES_DIALECTO.has(target)) {
    // Lenguas nativas: modelos CTranslate2 propios; se descargan una vez.
    try {
      await translateOnce(fuente, target, 'Keryx.')
      return
    } catch {
      const instalado = await instalarDialecto(target)
      if (instalado) {
        try {
          await translateOnce(fuente, target, 'Keryx.')
          return
        } catch {
          // modelo instalado pero fallo de inferencia: degrada al original
        }
      }
      // sin Python o instalador fallido: la descarga del DMG/publica toma el relevo
      void descargarModelosSiFalta().catch(() => undefined)
    }
    return
  }
  try {
    await translateOnce(fuente, target, 'Keryx.')
  } catch {
    try {
      await translateInstall(fuente, target)
      await translateOnce(fuente, target, 'Keryx.')
    } catch {
      // Sin red: la descarga quedara para el primer uso real.
    }
  }
}

const ES_DIALECTO = new Set(['qu', 'gn', 'arn', 'ay', 'bn'])
/* Spec = nombre REAL de carpeta en userData/dialectos: qu/ay/bn/gn comparten
 * el NLLB-600M (nllb-qu) y arn expone el M2M afinado (m2m-es-arn; su inverso
 * m2m-arn-es no cuenta como disponibilidad es->nativo para el estado). */
const DIALECTO_A_SPEC = new Map([
  ['qu', 'nllb-qu'],
  ['ay', 'nllb-qu'],
  ['bn', 'nllb-qu'],
  ['gn', 'nllb-qu'],
  ['arn', 'm2m-es-arn']
])

/* Registro de LENGUAS NATIVAS: motor generico hecho en Keryx. Cada lengua se
 * activa con corpus (texto verificado que trae el misionero, db SQLite) o con
 * motor neural instalado; nada requiere descarga para CREAR una lengua nueva:
 * basta soltar el corpus en userData/corpus/<code>.db. */
export interface LenguaRegistro {
  code: string
  nombre: string
  familia: string
  alfabeto: string
  corpusDb: string | null
}

const REGISTRO_LENGUAS: LenguaRegistro[] = [
  {
    code: 'arn',
    nombre: 'Mapudungun',
    familia: 'lengua aislada (Chile, Argentina)',
    alfabeto: 'a ch d e f g i k l m n ???? ng p r s t tr u w y ???? z',
    corpusDb: 'arn'
  },
  {
    code: 'gn',
    nombre: 'Guaran????',
    familia: 'Tup????-Guaran???? (Paraguay, Bolivia, Argentina)',
    alfabeto: "a ???? e ?????? g g???? i ???? j k l mb n nd ng nt ???? o ???? p r rr s t u ???? y ?????? '",
    corpusDb: 'gn'
  },
  {
    code: 'qu',
    nombre: 'Quechua',
    familia: 'Quechua (Per????, Bolivia, Ecuador)',
    alfabeto: "a ch chh ch' i j k kh k' l ll m n ???? p ph p' q qh q' r s t th t' u w y",
    corpusDb: 'quy'
  },
  {
    code: 'ay',
    nombre: 'Aymara',
    familia: 'Aymara (Bolivia, Per????, Chile)',
    alfabeto: "a ch chh ch' i ij j k kh k' l ll m n ???? p ph p' q qh q' r s t th t' u w x y",
    corpusDb: 'ayr'
  },
  {
    code: 'bn',
    nombre: 'Bengal????',
    familia: 'Indoaria (Bangladesh, India)',
    alfabeto:
      '??????? ??????? ??????? ?????? ??????? ?????? ??????? ?????? ?????? ??????? ??????? ??????? ??????? ??????? ?????? ??????? ?????? ??????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ?????? ??????',
    corpusDb: 'bn'
  }
  /* Nota: N????huatl y Maya yucateco salieron del registro (25 oct 2026, decisi????n
   * del pastor): el NLLB instalado no los cubre (token <unk> verificado) y sin
   * corpus no hay texto para traducir ???????? mejor que verlos grises para siempre.
   * Si una Biblia traducida se suelta como corpus/nah.db o corpus/yua.db,
   * descubrirLenguas() los re-activa solos (c????digo no se toca). */
]

export interface LenguaEstado {
  code: string
  nombre: string
  familia: string
  alfabeto: string
  motor: 'corpus' | 'neural' | 'pendiente'
  versosCorpus: number
  glosario: number
}

export function lenguasEstado(): LenguaEstado[] {
  const base = REGISTRO_LENGUAS.map((lengua) => {
    let motor: LenguaEstado['motor'] = 'pendiente'
    let versosCorpus = 0
    if (lengua.corpusDb) {
      const con = corpusConn(lengua.code)
      if (con) {
        try {
          const fila = con.prepare('SELECT COUNT(*) AS n FROM versos').get() as { n?: number }
          versosCorpus = fila?.n ?? 0
          if (versosCorpus > 0) motor = 'corpus'
        } catch {
          versosCorpus = 0
        }
      }
    }
    if (motor === 'pendiente' && DIALECTO_A_SPEC.has(lengua.code)) {
      const spec = DIALECTO_A_SPEC.get(lengua.code)!
      if (existsSync(join(userDataDir(), 'dialectos', spec, 'model.bin'))) motor = 'neural'
    }
    let glosario = 0
    try {
      const ruta = join(userDataDir(), `glosario_${lengua.corpusDb ?? lengua.code}.json`)
      if (existsSync(ruta)) {
        const data = JSON.parse(readFileSync(ruta, 'utf-8')) as { pares?: unknown[] }
        glosario = data.pares?.length ?? 0
      }
    } catch {
      glosario = 0
    }
    return {
      code: lengua.code,
      nombre: lengua.nombre,
      familia: lengua.familia,
      alfabeto: lengua.alfabeto,
      motor,
      versosCorpus,
      glosario
    }
  })
  return [...base, ...descubrirLenguas()]
}

/* ---- ESTANDAR de adopcion de lengua nueva (0 tokens) ----
 * Un corpus soltado en userData/corpus/<code>.db se detecta al vuelo: el
 * analizador infiere alfabeto y funcionarios por contexto, el nombre/familia
 * vienen de la tabla meta del corpus, el analisis se persiste en
 * lenguas_descubiertas.json y la lengua aparece en la seccion nativa sola. */

interface LenguaDescubierta {
  code: string
  nombre: string
  familia: string
  alfabeto: string
}

const ARCHIVO_DESCUBIERTAS = 'lenguas_descubiertas.json'

function leerDescubiertas(): Record<string, LenguaDescubierta> {
  try {
    const ruta = join(userDataDir(), ARCHIVO_DESCUBIERTAS)
    if (!existsSync(ruta)) return {}
    return JSON.parse(readFileSync(ruta, 'utf-8')) as Record<string, LenguaDescubierta>
  } catch {
    return {}
  }
}

function glosarioPares(db: string): Array<{ es: string; nat: string; peso: number }> {
  try {
    const ruta = join(userDataDir(), `glosario_${db}.json`)
    if (!existsSync(ruta)) return []
    const data = JSON.parse(readFileSync(ruta, 'utf-8')) as {
      pares?: Array<{ es: string; nat: string; peso: number }>
    }
    return data.pares ?? []
  } catch {
    return []
  }
}

export function descubrirLenguas(): LenguaEstado[] {
  const dir = join(userDataDir(), 'corpus')
  if (!existsSync(dir)) return []
  const conocidas = new Set(REGISTRO_LENGUAS.map((l) => l.corpusDb ?? l.code))
  const cache = leerDescubiertas()
  let cambio = false
  const estados: LenguaEstado[] = []
  for (const archivo of readdirSync(dir)) {
    if (!archivo.endsWith('.db')) continue
    const db = archivo.slice(0, -3)
    if (conocidas.has(db)) continue
    try {
      const con = new DatabaseSync(join(dir, archivo), { readOnly: true })
      const fila = con.prepare('SELECT COUNT(*) AS n FROM versos').get() as { n?: number }
      const versos = fila?.n ?? 0
      if (versos <= 0) {
        con.close()
        continue
      }
      const libros = (con.prepare('SELECT COUNT(DISTINCT code) AS n FROM versos').get() as { n?: number })?.n ?? 0
      const meta = corpusMetaDe(con)
      const muestra = con
        .prepare('SELECT text FROM versos LIMIT 3000')
        .all() as Array<{ text: string }>
      con.close()
      const previa = cache[db]
      const analisis = analizarCorpus(db, muestra.map((f) => f.text), meta, {
        versos,
        libros,
        capitulos: 0
      })
      const registro: LenguaDescubierta = {
        code: db,
        nombre: previa?.nombre || meta.nombre || analisis.nombre,
        familia: previa?.familia || meta.fuente || 'lengua ind????gena',
        alfabeto: previa?.alfabeto || analisis.alfabeto
      }
      if (JSON.stringify(previa) !== JSON.stringify(registro)) {
        cache[db] = registro
        cambio = true
      }
      estados.push({
        code: db,
        nombre: registro.nombre,
        familia: registro.familia,
        alfabeto: registro.alfabeto,
        motor: 'corpus',
        versosCorpus: versos,
        glosario: glosarioPares(db).length
      })
    } catch {
      // corpus ilegible: se omite, la biblioteca sigue intacta
    }
  }
  if (cambio) {
    try {
      writeFileSync(
        join(userDataDir(), ARCHIVO_DESCUBIERTAS),
        JSON.stringify(cache, null, 1),
        'utf-8'
      )
    } catch {
      // persistencia del analisis: la proxima corrida lo reintenta
    }
  }
  return estados
}

export function glosarioDe(lang: string): Array<{ es: string; nat: string; peso: number }> {
  const lengua = REGISTRO_LENGUAS.find((l) => l.code === lang)
  const db = lengua?.corpusDb ?? CORPUS_LANG_DB[lang] ?? lang
  return glosarioPares(db)
}

/** Instala el modelo de una lengua nativa (descarga una vez; sub-agente de codigo). */
async function instalarDialecto(target: string): Promise<boolean> {
  const spec = DIALECTO_A_SPEC.get(target)
  if (!spec) return false
  const python = pythonBin()
  if (!python) return false
  const script = app.isPackaged
    ? join(process.resourcesPath, 'scripts', 'instalar_dialectos.py')
    : join(app.getAppPath(), '..', '..', 'scripts', 'instalar_dialectos.py')
  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(python, [script, '--raiz', join(userDataDir(), 'dialectos'), '--dialecto', spec], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      proc.stdout?.on('data', (chunk) => console.log('[dialectos]', chunk.toString().trim().slice(0, 200)))
      proc.stderr?.on('data', (chunk) => console.log('[dialectos] ', chunk.toString().trim().slice(0, 300)))
      const timer = setTimeout(() => reject(new Error('Instalaci????n de dialecto excedi???? 30 min')), 1_800_000)
      proc.on('exit', (code) => {
        clearTimeout(timer)
        if (code === 0) resolve()
        else reject(new Error(`instalar_dialectos sali???? con c????digo ${code}`))
      })
      proc.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
    })
    return true
  } catch (error) {
    console.log('[dialectos] fallo de instalaci????n:', error instanceof Error ? error.message : String(error))
    return false
  }
}

export async function translateOnce(source: string, target: string, text: string): Promise<string> {
    const enCache = cacheConsegue(source, target, text)
    if (enCache !== undefined) return enCache
    if (usaNubePara(target)) {
      // textos largos (diccionarios/libros) viajan por zonas: una URL de gtx
      // con 20k chars muere en 4xx y degradaria la entrada al original
      const salida =
        text.length > 1_600
          ? (await traducirNubeLote(source, target, [text]))[0] ?? text
          : await traducirNube(source, target, text)
      if (salida !== text) cacheGuarda(source, target, text, salida)
      return salida
    }
  const reply = await request<{ text: string }>({ op: 'translate', source, target, text }, 120_000).catch(
    async (errorDaemon: unknown) => {
      /* Daemon caído o sin paquete: la nube toma el bloque individual para
       * que la traducción siga funcionando (el banner miente si no). */
      const salida = await traducirNube(source, target, text)
      if (salida === text) throw errorDaemon instanceof Error ? errorDaemon : new Error(String(errorDaemon))
      cacheGuarda(source, target, text, salida)
      return { text: salida }
    }
  )
  const salida = reply.text ?? text
  /* Identidad = degradaci??n del motor: jam??s en cache (principio del d??a 25). */
  if (salida !== text) cacheGuarda(source, target, text, salida)
  return salida
}

/* ?????? Datos incluidos en el instalador (corpus verificado + glosarios) ??????
 * El DMG lleva resources/corpus con *.db y glosario_*.json; el primer
 * arranque los copia a userData si faltan (la carpeta del usuario manda). */

export function prepararDatosLocales(): void {
  const origen = app.isPackaged
    ? join(process.resourcesPath, 'corpus')
    : join(app.getAppPath(), '..', '..', 'corpus-empaquetado')
  if (!existsSync(origen)) return
  const destinoCorpus = join(userDataDir(), 'corpus')
  mkdirSync(destinoCorpus, { recursive: true })
  try {
    for (const archivo of readdirSync(origen)) {
      const destino = archivo.startsWith('glosario_')
        ? join(userDataDir(), archivo)
        : join(destinoCorpus, archivo)
      if (!existsSync(destino)) copyFileSync(join(origen, archivo), destino)
    }
  } catch {
    // copia fallida: el usuario puede instalar corpus a mano
  }
  void prepararModelosLocales().catch(() => undefined)
}

/** Pack completo: modelos neuronales incluidos en Resources/dialectos se
 * copian a userData una vez (el daemon apunta SIEMPRE a userData, y la
 * carpeta del usuario manda sobre la del paquete). */
async function prepararModelosLocales(): Promise<void> {
  const origen = app.isPackaged
    ? join(process.resourcesPath, 'dialectos')
    : join(app.getAppPath(), '..', '..', 'dialectos-empaquetado')
  if (!existsSync(origen)) return
  const raiz = join(userDataDir(), 'dialectos')
  mkdirSync(raiz, { recursive: true })
  for (const spec of readdirSync(origen)) {
    if (!existsSync(join(origen, spec, 'model.bin'))) continue
    const destino = join(raiz, spec)
    if (existsSync(join(destino, 'model.bin'))) continue
    try {
      await copiarAsync(join(origen, spec), destino, { recursive: true })
      console.log('[modelos] pack incluido copiado a userData:', spec)
    } catch (error) {
      console.log(
        '[modelos] copia del pack fallida',
        spec,
        ':',
        error instanceof Error ? error.message : String(error)
      )
    }
  }
}

/* ?????? Descarga de modelos neuronales (lenguas nativas) en el 1er arranque ??????
 * ~2,3 GB de CTranslate2 en un servidor publico (HF por defecto, URL
 * sobreescrita con KERYX_MODELOS_URL). Descarga con reanudacion (Range),
 * progreso consultable por IPC y reinicio del daemon al terminar. */

const MODELOS_BASE = (): string =>
  process.env['KERYX_MODELOS_URL'] ??
  'https://huggingface.co/datasets/Torukmaktocode/keryx-traductor/resolve/main/'

const SPECS_MODELOS = ['nllb-qu', 'm2m-es-arn', 'm2m-arn-es']

let estadoModelosActual: EstadoModelosTraductor = {
  estado: 'pendiente',
  archivo: '',
  descargado: 0,
  total: 0
}
let descargaModelosIniciada = false

export function estadoModelos(): EstadoModelosTraductor {
  return estadoModelosActual
}

export async function descargarModelosSiFalta(): Promise<EstadoModelosTraductor> {
  if (descargaModelosIniciada) return estadoModelosActual
  descargaModelosIniciada = true
  const raiz = join(userDataDir(), 'dialectos')
  const faltantes = SPECS_MODELOS.filter(
    (spec) => !existsSync(join(raiz, spec, 'model.bin'))
  )
  if (!faltantes.length) {
    estadoModelosActual = { estado: 'completo', archivo: '', descargado: 1, total: 1 }
    return estadoModelosActual
  }
  mkdirSync(raiz, { recursive: true })
  for (const spec of faltantes) {
    try {
      await descargarModelo(spec, raiz)
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error)
      console.log('[modelos] fallo descargando', spec, ':', mensaje)
      estadoModelosActual = {
        estado: 'error',
        archivo: spec,
        descargado: 0,
        total: 0,
        error: mensaje
      }
      descargaModelosIniciada = false
      return estadoModelosActual
    }
  }
  estadoModelosActual = { estado: 'completo', archivo: '', descargado: 1, total: 1 }
  console.log('[modelos] descarga completa; reiniciando daemon con modelos listos')
  child?.kill()
  return estadoModelosActual
}

async function descargarModelo(spec: string, raiz: string): Promise<void> {
  const destino = join(raiz, `${spec}.tar.gz`)
  const url = `${MODELOS_BASE()}${spec}.tar.gz`
  const yaDescargado = existsSync(destino) ? statSync(destino).size : 0
  const respuesta = await fetch(url, {
    headers: yaDescargado > 0 ? { Range: `bytes=${yaDescargado}-` } : undefined,
    redirect: 'follow'
  })
  if (!respuesta.ok && respuesta.status !== 206) {
    throw new Error(`servidor respondio ${respuesta.status} para ${spec}.tar.gz`)
  }
  const total = Number(respuesta.headers.get('content-length') ?? 0) + (respuesta.status === 206 ? yaDescargado : 0)
  estadoModelosActual = { estado: 'descargando', archivo: spec, descargado: yaDescargado, total }
  const escritura = createWriteStream(destino, { flags: respuesta.status === 206 ? 'a' : 'w' })
  let recibido = yaDescargado
  if (!respuesta.body) throw new Error('servidor sin cuerpo de descarga')
  const cuerpo = Readable.fromWeb(respuesta.body as never)
  cuerpo.on('data', (trozo: Buffer) => {
    recibido += trozo.length
    if (recibido % (8 * 1024 * 1024) < trozo.length) {
      estadoModelosActual = { estado: 'descargando', archivo: spec, descargado: recibido, total }
    }
  })
  await pipeline(cuerpo, escritura)
  estadoModelosActual = { estado: 'descargando', archivo: spec, descargado: recibido, total }
  await new Promise<void>((ok, mal) => {
    const proc = spawn('tar', ['-xzf', destino, '-C', raiz], { windowsHide: true })
    let err = ''
    proc.stderr?.on('data', (c: Buffer) => { err += c.toString() })
    proc.on('exit', (code) => (code === 0 ? ok() : mal(new Error(err || `tar salio con ${code}`))))
    proc.on('error', mal)
  })
  rmSync(destino, { force: true })
  if (!existsSync(join(raiz, spec, 'model.bin'))) {
    throw new Error(`el archivo de ${spec} no contenia model.bin`)
  }
}

export interface VersoRef {
  lang: string
  code: string
  cap: number
  ver: number
}

export interface VersoResultado {
  texto: string
  nivel: 'verificado' | 'experimental' | 'original'
  fuente?: string
}

/* Memoria de traduccion Nivel 1 (verificado): verso por referencia canonica,
 * SQLite local instantaneo en el main process (sin depender del daemon
 * neural: los lotes largos nunca bloquean el texto verificado). */

const CORPUS_LANG_DB: Record<string, string> = {
  arn: 'arn',
  gn: 'gn',
  ay: 'ayr',
  ayr: 'ayr',
  bn: 'bn',
  qu: 'quy',
  quy: 'quy'
}

const corpusConns = new Map<string, DatabaseSync>()

function corpusConn(lang: string): DatabaseSync | null {
  /* ESTANDAR de adopcion: db registrada por tabla; cualquier otra lengua se
   * resuelve por su propio nombre ???????? un corpus nuevo en corpus/<code>.db se
   * activa solo, sin tocar codigo. */
  const db = CORPUS_LANG_DB[lang] ?? lang
  if (!db) return null
  let conn = corpusConns.get(db)
  if (!conn) {
    const ruta = join(userDataDir(), 'corpus', `${db}.db`)
    if (!existsSync(ruta)) return null
    try {
      conn = new DatabaseSync(ruta, { readOnly: true })
    } catch {
      return null
    }
    corpusConns.set(db, conn)
  }
  return conn
}

function corpusMetaDe(con: DatabaseSync): Record<string, string> {
  try {
    const filas = con.prepare('SELECT key, value FROM meta').all() as Array<{
      key: string
      value: string
    }>
    return Object.fromEntries(filas.map((f) => [f.key, f.value]))
  } catch {
    return {}
  }
}

export async function versoLote(
  items: VersoRef[]
): Promise<{ versos: Record<string, string | null>; meta: Record<string, Record<string, string>> }> {
  const porLang = new Map<string, VersoRef[]>()
  for (const item of items) {
    const lista = porLang.get(item.lang) ?? []
    lista.push(item)
    porLang.set(item.lang, lista)
  }
  const versos: Record<string, string | null> = {}
  const meta: Record<string, Record<string, string>> = {}
  for (const [lang, lista] of porLang) {
    const con = corpusConn(lang)
    if (!con) continue
    try {
      const metaTabla = corpusMetaDe(con)
      if (Object.keys(metaTabla).length) meta[lang] = metaTabla
      const stmt = con.prepare('SELECT text FROM versos WHERE code=? AND chapter=? AND verse=?')
      for (const { code, cap, ver } of lista) {
        const fila = stmt.get(code, cap, ver) as { text?: string } | undefined
        versos[`${lang}:${code}:${cap}:${ver}`] = fila?.text ?? null
      }
    } catch {
      // corpus ilegible: los versos caen al motor neural
    }
  }
  return { versos, meta }
}

export async function translateLote(source: string, target: string, items: string[]): Promise<string[]> {  const salida: string[] = []
  const pendientes: Array<{ index: number; text: string }> = []
  for (const [index, item] of items.entries()) {
    const enCache = cacheConsegue(source, target, item)
    if (enCache !== undefined) salida[index] = enCache
    else pendientes.push({ index, text: item })
  }
  if (pendientes.length) {
    if (usaNubePara(target)) {
      /* Modo nube: sin daemon. UNA llamada por capítulo (lote con saltos de
       * línea — la cura del 429); identidad degrada SIN cache si falla. */
      const traducciones = await traducirNubeLote(
        source,
        target,
        pendientes.map((p) => p.text)
      )
      for (const [pos, pendiente] of pendientes.entries()) {
        const traducido = traducciones[pos] ?? pendiente.text
        salida[pendiente.index] = traducido
        if (traducido !== pendiente.text) cacheGuarda(source, target, pendiente.text, traducido)
      }
      return salida
    }
    const LOTE = 120
    for (let base = 0; base < pendientes.length; base += LOTE) {
      const chunk = pendientes.slice(base, base + LOTE)
      let textos: string[] = []
      try {
        const reply = await request<{ texts: string[] }>(
          { op: 'translate_batch', source, target, items: chunk.map((p) => p.text) },
          300_000
        )
        textos = reply.texts ?? []
      } catch {
        /* Daemon caído: la nube toma el chunk con lote (1 llamada) para que
         * el capítulo no degrade al original si la nube funciona. */
        textos = await traducirNubeLote(
          source,
          target,
          chunk.map((p) => p.text)
        )
      }
      for (const [pos, pendiente] of chunk.entries()) {
        const traducido = textos[pos] ?? pendiente.text
        salida[pendiente.index] = traducido
        /* Identidad = degradaci????n del motor (respuestas originales): jam????s
         * en cache ???????? si se guardara, el idioma quedar????a "pegado" al original
         * para siempre sin reintentar el motor. */
        if (traducido !== pendiente.text) cacheGuarda(source, target, pendiente.text, traducido)
      }
    }
  }
  return salida
}

/* ???????????????? Cache persistente de traducciones (userData; instantaneo entre sesiones) ???????????????? */

const CACHE_FILE = (): string => join(app.getPath('userData'), 'traduccion', 'cache-traducciones.json')
const CACHE_MAX = 12_000
const FLUSH_CADA = 150
const cacheMemoria = new Map<string, string>()
let cacheSucia = false
let sinDescargar = 0

function cacheClave(source: string, target: string, text: string): string {
  return `${source}>${target}:${text}`
}

function cacheConsegue(source: string, target: string, text: string): string | undefined {
  if (!cacheMemoria.size) cacheCarga()
  const key = cacheClave(source, target, text)
  const value = cacheMemoria.get(key)
  if (value === undefined) return undefined
  cacheMemoria.delete(key)
  cacheMemoria.set(key, value)
  return value
}

function cacheGuarda(source: string, target: string, text: string, traduccion: string): void {
  if (!cacheMemoria.size) cacheCarga()
  const key = cacheClave(source, target, text)
  cacheMemoria.delete(key)
  cacheMemoria.set(key, traduccion)
  if (cacheMemoria.size > CACHE_MAX) {
    const masVieja = cacheMemoria.keys().next().value
    if (masVieja !== undefined) cacheMemoria.delete(masVieja)
  }
  cacheSucia = true
  sinDescargar += 1
  if (sinDescargar >= FLUSH_CADA) {
    sinDescargar = 0
    cacheDescarga()
  }
}

function cacheCarga(): void {
  try {
    if (!existsSync(CACHE_FILE())) return
    const datos = JSON.parse(readFileSync(CACHE_FILE(), 'utf8')) as Record<string, string>
    let podadas = 0
    for (const [key, value] of Object.entries(datos)) {
      /* Entradas identidad envenenadas (el viejo translateOnce guardaba lo que
       * sea): si el valor es igual al texto de la clave, el idioma quedaría
       * "pegado" al original para siempre. Se podan al cargar. */
      const dosPuntos = key.indexOf(':', key.indexOf('>') + 1)
      if (dosPuntos >= 0 && value === key.slice(dosPuntos + 1)) {
        podadas += 1
        continue
      }
      cacheMemoria.set(key, value)
    }
    if (podadas > 0) {
      cacheSucia = true
      cacheDescarga()
      console.log('[traductor] cache: podadas', podadas, 'entradas identidad envenenadas')
    }
  } catch {
    // cache corrupta o inexistente: arranca vacia
  }
}

export function cacheDescarga(): void {
  if (!cacheSucia) return
  cacheSucia = false
  try {
    const datos: Record<string, string> = {}
    for (const [key, value] of cacheMemoria.entries()) datos[key] = value
    writeFileSync(CACHE_FILE(), JSON.stringify(datos), 'utf8')
  } catch {
    // sin escritura disponible: se pierde solo el cache
  }
}

export async function translateInstall(source: string, target: string): Promise<string[]> {
  const reply = await request<{ pairs: string[] }>(
    { op: 'install', source, target },
    900_000
  )
  return reply.pairs ?? []
}

/** Vuelca el ajuste translateMotor/translateWorkerUrl a la cadena cloud:
 * el cambio del toggle en el Sidebar rige desde la siguiente llamada IPC. */
export function sincronizarDesde(ajustes?: { translateMotor?: string; translateWorkerUrl?: string }): void {
  configurarNube({
    motor: ajustes?.translateMotor === 'nube' ? 'nube' : 'neural',
    workerUrl: typeof ajustes?.translateWorkerUrl === 'string' ? ajustes.translateWorkerUrl : ''
  })
}

/* ?????? Cat??logo completo de idiomas de Google Translate (bot??n "M??s idiomas") ??????
 * translate_a/l entrega los ~249 c??digos con nombre en espa??ol; se cachea en
 * userData 30 d??as. Sin red: cache en disco; sin cache: lista vac??a (los chips
 * principales y nativas siguen disponibles igual). */

const IDIOMAS_GTX_FILE = (): string => join(app.getPath('userData'), 'traduccion', 'idiomas-gtx.json')
const IDIOMAS_GTX_DIAS = 30
let idiomasGtxMemoria: Array<{ code: string; nombre: string }> | null = null

export async function idiomasGtx(): Promise<Array<{ code: string; nombre: string }>> {
  if (idiomasGtxMemoria) return idiomasGtxMemoria
  const archivo = IDIOMAS_GTX_FILE()
  try {
    if (existsSync(archivo)) {
      const datos = JSON.parse(readFileSync(archivo, 'utf8')) as {
        tomado: number
        idiomas: Array<{ code: string; nombre: string }>
      }
      if (Date.now() - datos.tomado < IDIOMAS_GTX_DIAS * 86_400_000) {
        idiomasGtxMemoria = datos.idiomas
        return idiomasGtxMemoria
      }
    }
  } catch {
    // cache corrupta: se vuelve a descargar
  }
  try {
    const r = await fetch('https://translate.googleapis.com/translate_a/l?client=gtx&alpha=true&hl=es', {
      signal: AbortSignal.timeout(15_000)
    })
    if (!r.ok) throw new Error(`gtx languages ${r.status}`)
    const datos = (await r.json()) as { tl?: Record<string, string> }
    if (!datos.tl) throw new Error('gtx languages sin lista')
    idiomasGtxMemoria = Object.entries(datos.tl)
      .map(([code, nombre]) => ({ code: code.toLowerCase(), nombre: String(nombre) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    try {
      writeFileSync(
        archivo,
        JSON.stringify({ tomado: Date.now(), idiomas: idiomasGtxMemoria }),
        'utf8'
      )
    } catch {
      // sin escritura: solo queda en memoria
    }
    return idiomasGtxMemoria
  } catch {
    return []
  }
}

export function registerTraductorIpc(
  register: (channel: string, handler: (args: unknown[]) => Promise<unknown> | unknown) => void,
  idiomaTraduccion?: () => string,
  ajustes?: () => { translateMotor?: string; translateWorkerUrl?: string }
): void {
  register(IPC.translateStatus, () => {
    sincronizarDesde(ajustes?.())
    return translateStatus(idiomaTraduccion?.())
  })
  register(IPC.translateRequest, (args) => {
    sincronizarDesde(ajustes?.())
    const req = translateRequestSchema.parse(args[0])
    return translateOnce(req.source, req.target, req.text)
  })
  register(IPC.translateBatch, (args) => {
    sincronizarDesde(ajustes?.())
    const req = translateBatchSchema.parse(args[0])
    return translateLote(req.source, req.target, req.items)
  })
  register(IPC.versoBatch, (args) => {
    const req = versoBatchSchema.parse(args[0])
    return versoLote(req.items)
  })
  register(IPC.translateInstall, (args) => {
    const req = translatePairSchema.parse(args[0])
    return translateInstall(req.source, req.target)
  })
  register(IPC.translateLenguas, () => lenguasEstado())
  register(IPC.modelosEstado, () => estadoModelos())
  register(IPC.idiomasGtx, () => idiomasGtx())
  register(IPC.translateGlosario, (args) => {
    const req = glosarioRequestSchema.parse(args[0])
    return { lang: req.lang, pares: glosarioDe(req.lang) }
  })
}

