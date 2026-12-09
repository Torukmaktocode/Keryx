const { existsSync } = require('node:fs')
const { join } = require('node:path')

// Build liviano: la traduccion va por la nube (Google gtx ??? Azure/Worker ???
// MyMemory), asi que el instalador NO lleva daemon Python, binario congelado,
// modelos neuronales ni paquetes Argos. Ahorra ~3+ GB y evita cargar
// torch/ctranslate2 en maquinas modestas. El corpus verificado (Nivel 1) y la
// biblioteca si viajan: pesan poco y no necesitan motor.
// - Mac: siempre liviano (default).
// - Windows/Linux: con KERYX_LIVIANO=1 (script build:win:lite) para pruebas.
const liviano = process.platform === 'darwin' || process.env.KERYX_LIVIANO === '1'

const extraResources = []

// Icono de la ventana (la K de Keryx) tambien empaquetado, para que la barra
// de tareas no muestre el atomo generico de Electron.
if (existsSync(join(__dirname, 'build', 'icon.png'))) {
  extraResources.push({
    from: 'build/icon.png',
    to: 'icon.png'
  })
}

if (!liviano) {
  extraResources.push(
    {
      from: '../../scripts/traductor_daemon.py',
      to: 'scripts/traductor_daemon.py'
    },
    {
      from: '../../scripts/instalar_dialectos.py',
      to: 'scripts/instalar_dialectos.py'
    }
  )
}

// Daemon de traduccion congelado (PyInstaller): traduccion sin Python.
if (!liviano && existsSync(join(__dirname, 'build', 'daemon'))) {
  extraResources.push({
    from: 'build/daemon',
    to: 'daemon'
  })
}

// Corpus verificado + glosarios de lenguas nativas (small, van dentro del DMG).
if (existsSync(join(__dirname, 'corpus'))) {
  extraResources.push({
    from: 'corpus',
    to: 'corpus',
    filter: ['*.db', 'glosario_*.json']
  })
}

// Pack completo: modelos neuronales de lenguas nativas dentro del DMG
// (solo cuando el workflow los restaura antes de compilar; fuera del Mac
// liviano, que traduce por la nube).
if (!liviano && existsSync(join(__dirname, 'dialectos'))) {
  extraResources.push({
    from: 'dialectos',
    to: 'dialectos',
    filter: ['*/model.bin', '*/preprocessor_config.json', '*/tokenizer*', '*/source.spm', '*/target.spm', '*/vocab*', '*/shared_voc*']
  })
}

// La clave de IA NO viaja en los instaladores: la app usa el proxy
// /ai/chat del Worker, que la guarda como secret del servidor.

// La biblioteca puede estar restaurada en apps/desktop (CI Mac) o en la raiz
// del repo (build local Windows Lite). Se empaqueta la que exista.
const bibliotecaFuente = existsSync(join(__dirname, 'biblioteca'))
  ? join(__dirname, 'biblioteca')
  : join(__dirname, '..', '..', 'biblioteca')
if (existsSync(bibliotecaFuente)) {
  extraResources.push({
    from: bibliotecaFuente,
    to: 'biblioteca',
    filter: ['**/*', '!**/*.rar', '!**/desktop.ini']
  })
}

// Textos SWORD (Biblias en chino, ingles, frances, italiano, portugues y demas
// lenguas): se acoplan al instalador para verse sin descargar nada aparte.
// Solo mods.d + modules/texts (~140 MB); comentarios y lexicos de sword/ siguen
// fuera. El origen se prepara curado en apps/desktop/sword: en CI Mac se restaura
// de sword-textos.tar.gz (release datos); en Windows Lite lo arma
// scripts/preparar-sword-lite.mjs antes de compilar.
const swordSrc = join(__dirname, 'sword')
if (liviano && existsSync(join(swordSrc, 'mods.d'))) {
  extraResources.push({
    from: swordSrc,
    to: 'sword',
    filter: ['mods.d/**/*', 'modules/texts/**/*']
  })
}

if (existsSync(join(__dirname, 'coalicion'))) {
  extraResources.push({
    from: 'coalicion',
    to: 'coalicion',
    filter: ['articulos.jsonl']
  })
}

// Devocionales diarios ya traducidos (en/es/pt), empaquetados con la app
// para verse sin conexion y sin motor de traduccion.
if (existsSync(join(__dirname, 'devocionales'))) {
  extraResources.push({
    from: 'devocionales',
    to: 'devocionales',
    filter: ['devocionales.json']
  })
}

// Paquetes Argos de idiomas grandes: precargados offline en la primera
// instalacion (el daemon los instala desde KERYX_ARGOS_PRELOAD); fuera del
// Mac liviano.
if (!liviano && existsSync(join(__dirname, 'argos-preload'))) {
  extraResources.push({
    from: 'argos-preload',
    to: 'argos-preload',
    filter: ['*.argosmodel']
  })
}

// Win Lite: identidad propia para instalar junto a la Keryx completa y
// probar el modo nube en userData separado, sin pisar la instalacion real.
const esWinLite = liviano && process.platform === 'win32'

module.exports = {
  appId: esWinLite ? 'org.keryx.app.lite' : 'org.keryx.app',
  productName: esWinLite ? 'Keryx Lite' : 'Keryx',
  directories: {
    buildResources: 'build'
  },
  files: ['out/**/*', 'package.json'],
  extraResources,
  asar: true,
  compression: 'maximum',
  electronLanguages: ['es', 'en-US', 'pt-BR', 'pt-PT', 'it', 'fr', 'de', 'zh-CN'],
  removePackageScripts: true,
  nsis: {
    differentialPackage: false
  },
  win: {
    target: ['nsis']
  },
  mac: {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    category: 'public.app-category.reference',
    identity: null,
    minimumSystemVersion: '11.0.0'
  },
  linux: {
    target: ['AppImage', 'deb'],
    category: 'Education'
  }
}
