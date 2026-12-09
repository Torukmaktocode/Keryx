/**
 * SermonEngine: AST inmutable del sermon (documento completo por codigo).
 * buildSermonDocument es PURO: entrada (dossier + orador) → documento tipado
 * con todos los slots cubiertos (con fallback). La IA solo puede rellenar
 * el texto de un slot; jamas la estructura. renderSermon es el render
 * determinista 1:1. Invariante: el markdown final jamas contiene marcadores.
 */
import { parseReference } from './reference'
import type { Dossier } from './agents'
import type { IntentProfile } from './intent'
import { patronLineas } from './redLexica'

export interface OradorInfo {
  id: string
  name: string
  style: string
}

export interface Slot {
  /** Voz humana/IA (opcional). */
  text?: string
  /** Garantia: si no hay voz, este texto determinista aparece. */
  fallback: string
}

export interface Punto {
  signal: string
  title: string
  evidence: string
  /** Segunda pasada del comentario anclado: profundidad exegǸtica del punto. */
  profundidad: string
  /** Desarrollo del punto en la voz del orador (sin datos nuevos). */
  voz?: Slot
  bridge: Slot
}

export interface CitationLine {
  module: string
  entry: string
  kind: string
}

export interface SermonDocument {
  readonly ref: string
  readonly orador: string
  readonly personaId: string
  readonly voiceHeader: string
  readonly peticion?: IntentProfile
  /** Etiqueta de la primera diapositiva (Sermón/Estudio/Devocional); si falta se deduce de orador. */
  readonly presentacionKicker?: string
  readonly gancho: Slot
  readonly intro: Slot
  readonly texto: string[]
  readonly granIdea: string
  readonly contexto: Array<{ label: string; text: string }>
  readonly palabras: string[]
  readonly forma: string
  readonly puntos: readonly Punto[]
  /** Textos paralelos para leer en voz alta (referencias cruzadas reales). */
  readonly paralelos?: readonly string[]
  /** Notas criticas del texto (Metzger/aparato) como dificultades/aclaraciones. */
  readonly dificultades?: readonly string[]
  readonly citas: string[]
  readonly casoReal: string[]
  readonly ilustracion: string[]
  readonly consenso: string[]
  readonly aplicacion: readonly string[]
  /** Aplicación redactada en la voz del orador (lente propia). */
  readonly aplicacionVoz?: Slot
  readonly meditacion: Slot
  /** Aperturas citadas: cómo lo abrió Jesús y lo hablaron Sus apóstoles (0 tokens). */
  readonly aperturas: readonly string[]
  readonly cierre: { recap: string; llamado: string; bendicion: string }
  readonly oracion: Slot
  readonly fuentes: readonly CitationLine[]
  readonly dossierChars: number
}

const SEÑALES = ['Primeramente…', 'En segundo lugar…', 'Y para concluir…', 'Para el punto 4…', 'Para el punto 5…']

const BENEDICCION =
  'El Señor te bendiga y te guarde; haga resplandecer su rostro sobre ti y se favorable a ti.'

export function slot(fallback: string, text?: string): Slot {
  return { fallback, text: text?.trim() || undefined }
}

function firstSentence(text: string, max = 260): string {
  const plain = text
    .replace(/^\[[^\]\n]+\]\s*/, '')
    .replace(/\[\[?[^\]]+\]\]?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (plain.length <= max) return plain
  const recorte = plain.slice(0, max)
  // primera frase COMPLETA que respete el maximo; nunca a media palabra.
  const frase = recorte.match(/^[\s\S]*?[.!?](?=\s|$)/)
  if (frase && frase[0].length >= max * 0.3) return frase[0].trim()
  const lastSpace = recorte.lastIndexOf(' ')
  return `${recorte.slice(0, lastSpace > max * 0.6 ? lastSpace : max)}…`
}

function shortEntry(text: string, max = 320): string {
  const plain = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (plain.length <= max) return plain
  const cut = plain.slice(0, max)
  const frase = cut.match(/^[\s\S]*[.!?;…»](?=\s|$)/)
  if (frase && frase[0].trim().length >= max * 0.4) return frase[0].trim()
  return `${cut.slice(0, cut.lastIndexOf(' '))}, …`
}

function depthShort(entries: string[], max = 300): string {
  const plain = entries.join(' — ')
  return shortEntry(plain, max)
}

function entriesOf(dossier: Dossier, kind: string): string[] {
  return dossier.sections.filter((s) => s.kind === kind).flatMap((s) => s.entries)
}

/** Plegado sin acentos (oracion = oración) para rankear por tema. */
function foldAccents(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Reordena los comentarios por afinidad a TODA la frase del usuario (estable,
 * 0 tokens): temas conexos + palabras plenas. Cambiar una sola palabra de la
 * petición ya reordena la evidencia de los puntos en vez de repetir siempre
 * el primer comentario del pasaje. */
function rankearPorTema(lineas: string[], claves: string[]): string[] {
  const palabras = [
    ...claves.flatMap((clave) => foldAccents(clave).split(/\s+/)),
    ...claves
  ]
    .filter((w) => w.length > 3)
  if (!palabras.length) return lineas
  const score = (line: string): number => {
    const folded = foldAccents(line)
    return palabras.reduce((n, w) => n + (folded.includes(w) ? 1 : 0), 0)
  }
  return lineas
    .map((line, index) => ({ line, index, score: score(line) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.line)
}

/** Título de punto desde un comentario: recorte CORTO (≤90) con borde natural
 *  (frase, coma o dos puntos) para que el punto no sea un párrafo entero. */
function tituloDePunto(line: string): string {
  const plain = line
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(/^[^:\d]{0,36}:(?!\s*\d)/, '')
    .replace(/^\d+\]\s*/, '')
    .replace(/^[—–-]+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const cut = plain.slice(0, 90)
  const borde = cut.match(/^[\s\S]*[.!?;,:»](?=\s|$)/)
  if (borde && borde[0].trim().length >= 20) return borde[0].trim().replace(/[,;:]$/, '')
  const lastSpace = cut.lastIndexOf(' ')
  return `${cut.slice(0, lastSpace > 54 ? lastSpace : 90).trim()}…`
}

function pointTitles(outlineLines: string[], commentLines: string[]): string[] {
  const raw = outlineLines
    .join('\n')
    .split('\n')
    .map((line) => line.replace(/^[#*>-\s]+/, '').trim())
    .filter((line) => /^\d+[).]\s+.{8,90}$/.test(line) || /^[IVX]+\.\s+.{8,90}$/i.test(line))
  const titles = raw
    .slice(0, 5)
    .map((line) => line.replace(/^\d+[).\s]+|^[IVX]+\.\s+/i, '').trim())
  if (titles.length >= 2) return titles
  return commentLines
    .slice(0, 5)
    .map(tituloDePunto)
    .filter(Boolean)
}

/** Construye el documento COMPLETO (todos los slots con fallback). */
export function buildSermonDocument(
  dossier: Dossier,
  persona: OradorInfo,
  query: string,
  peticion?: IntentProfile
): SermonDocument {
  const parsed = parseReference(query)
  const ref = dossier.section ?? (parsed ? `${parsed.book} ${parsed.chapter}${parsed.verse ? `:${parsed.verse}` : ''}` : query)
  const textLines = entriesOf(dossier, 'texto')
  const commentLines = rankearPorTema(
    entriesOf(dossier, 'comentario'),
    [...(peticion?.temas ?? []), ...(peticion?.keywords ?? [])]
  )
  const outlineLines = entriesOf(dossier, 'bosquejo')
  const strongLines = entriesOf(dossier, 'strongs')
  const topicLines = entriesOf(dossier, 'tema')
  const gran = firstSentence(commentLines[0] ?? topicLines[0] ?? '')
  const isNone = persona.id === 'none'

  const introFallback = gran
    ? `Hoy abrimos ${ref}: ${gran} Este texto no vino a decorar la semana: vino a acompañarte en ella.`
    : `Hoy abrimos ${ref}; acércate con calma: esta Palabra también te busca a ti.`

  const textoPlano = textLines[0] ?? ''
  const meditationFallback = textoPlano
    ? `Lleva contigo esta semana: «${shortEntry(textoPlano.replace(/^\s*\d+\s*/, ''), 110)}» — ${ref}`
    : `Lleva contigo esta semana el nucleo de ${ref}.`

  const titulos = pointTitles(outlineLines, commentLines)
  const puntos = titulos.map((title, index) => {
    const line = commentLines[index] ?? ''
    let evidence = shortEntry(line, 1500)
    if (title.length >= 40 && !title.endsWith('…')) {
      const inicio = evidence.indexOf(title)
      if (inicio !== -1) {
        const restante = evidence.slice(inicio + title.length).replace(/^[\s.—–:;,]+/, '')
        if (restante.length > 30) evidence = shortEntry(restante, 900)
        else evidence = ''
      }
    }
    const profundidad = shortEntry(commentLines[titulos.length + index] ?? '', 1100)
    return {
      signal: SEÑALES[index] ?? `Para el punto ${index + 1}…`,
      title,
      evidence,
      profundidad,
      voz: slot('', undefined),
      bridge: slot('', undefined)
    }
  })
  const temasVoz = peticion?.temas.length ? peticion.temas : peticion?.tema ? [peticion.tema] : []
  let aperturas: string[] = []
  for (const tema of temasVoz) {
    aperturas = patronLineas(tema)
    if (aperturas.length) break
  }
  const ecoPeticion = peticion
    ? peticion.frase || `Escuché tu frase tal cual: «${peticion.raw}».`
    : ''
  const ecoCristo = aperturas[0] ? aperturas[0].replace(/^> \*Como lo abrió Jesús:\* /, '').replace(/^> /, '') : ''
  const ganchoFallback = [
    ecoPeticion,
    ecoCristo,
    `Comencemos con la Palabra misma: «${ref}».`,
    gran
  ]
    .filter(Boolean)
    .join(' ')

  return {
    ref,
    orador: isNone ? 'tu propio estilo' : persona.name,
    personaId: persona.id,
    voiceHeader: isNone
      ? 'Tu propia voz: el cuerpo anclado queda intacto; escribe a tu manera.'
      : personaDirectiveOf(persona),
    peticion,
    gancho: slot(ganchoFallback, undefined),
    intro: slot(introFallback, undefined),
    texto: textLines.map((line) => shortEntry(line, 800)),
    granIdea: gran || `Escucha ${ref} con calma: busca la frase que resuma el mensaje y sostiene la semana.`,
    contexto: [
      { label: 'Histórico', text: depthShort(entriesOf(dossier, 'historico'), 1300) },
      { label: 'Cultural', text: depthShort(entriesOf(dossier, 'cultural'), 1300) },
      { label: 'Teológico', text: depthShort(entriesOf(dossier, 'teologico'), 1300) },
      { label: 'Cristológico', text: depthShort(entriesOf(dossier, 'cristologico'), 1300) }
    ].filter((line) => line.text.length > 2),
    palabras: strongLines.slice(0, 4).map((entry) => shortEntry(entry, 340)),
    paralelos: entriesOf(dossier, 'referencia').map((entry) => shortEntry(entry, 240)),
    dificultades: entriesOf(dossier, 'critico').map((entry) => shortEntry(entry, 280)),
    forma: personaShapeOf(persona),
    puntos,
    citas: entriesOf(dossier, 'cita').slice(0, 4).map((entry) => shortEntry(entry, 500)),
    casoReal: entriesOf(dossier, 'caso').map((entry) => shortEntry(entry, 950)),
    ilustracion: entriesOf(dossier, 'ilustracion').slice(0, 3).map((entry) => shortEntry(entry, 750)),
    consenso: entriesOf(dossier, 'consenso').slice(0, 5),
    aplicacion: [...entriesOf(dossier, 'aplicacion').slice(0, 4).map((entry) => shortEntry(entry, 460))],
    aplicacionVoz: slot('', undefined),
    meditacion: slot(meditationFallback, undefined),
    aperturas,
    cierre: {
      recap:
        (titulos.length
          ? `Recapitulemos lo dicho: ${titulos.map((p, i) => `${i + 1}) ${p}`).join(' · ')}. Y todo se sostiene sobre el texto: ${ref}.`
          : gran) || 'Vuelve al texto central y repítelo a la congregación.',
      llamado: isNone
        ? 'Tu llamado de cierre: resume el mensaje en una frase y da la invitación concreta para esta semana.'
        : `Cierra en tu voz de ${persona.name} con un llamado concreto: nombra lo que ${ref} pide y ofrece un paso medible para esta semana.`,
      bendicion: BENEDICCION
    },
    oracion: slot(oracionFallbackOf(ref), undefined),
    fuentes: dossier.citations.map((c) => ({ module: c.module, entry: c.entry, kind: c.kind })),
    dossierChars: dossier.chars
  }
}

export function personaDirectiveOf(persona: OradorInfo): string {
  // import tardio evitable: creator importa sermonEngine, no al reves.
  const mod = (globalThis as unknown as { __personaDirective?: (p: OradorInfo) => string }).__personaDirective
  return mod ? mod(persona) : persona.style
}

function personaShapeOf(persona: OradorInfo): string {
  const mod = (globalThis as unknown as { __personaShape?: (p: OradorInfo) => string }).__personaShape
  return mod ? mod(persona) : 'expositiva'
}

function oracionFallbackOf(ref: string): string {
  return `Dios, gracias porque tu Palabra habló primero a otro mundo y hoy nos habla a nosotros, con la misma autoridad y la misma paciencia. Grábala en nosotros, sostén lo que hoy pesa, y que lo que oyeron de ${ref} se vuelva vida esta semana. Amén.`
}

/** Aplicación sin datos: directivas honestas por código (nunca corchetes-guía). */
function aplicacionFalloffOf(tema: string, ref: string): string[] {
  return tema
    ? [
        `- **En casa:** lleva ${tema} a tu mesa esta semana: comparte con los tuyos lo que ${ref} te dio hoy.`,
        `- **En el trabajo:** deja una frase de ${ref} donde trabajes, y vuelve a ella en la pausa pesada.`,
        `- **En la iglesia:** anima esta semana a un hermano con ${tema}, con palabras suyas del texto.`
      ]
    : [
        `- **En casa:** comparte con los tuyos una frase de ${ref} y oren juntos por ella.`,
        `- **En el trabajo:** deja una frase de ${ref} visible donde trabajes; que te encuentre en la pausa.`,
        `- **En la iglesia:** anima esta semana a un hermano con el pasaje, con sus palabras textuales.`
      ]
}

/** Render Markdown determinista: sin regex, sin marcadores, 1:1 con el AST. */
export function renderSermon(doc: SermonDocument): string {
  const lines: string[] = []
  const push = (...xs: string[]): void => {
    lines.push(...xs)
  }

  push(`# Sermón: ${doc.ref}`, '')

  if (doc.peticion && (doc.peticion.tema || doc.peticion.palabras.length)) {
    push(`> 💬 **Tu petición:** «${doc.peticion.raw}» — la entendí como ${doc.peticion.frase || 'tu frase, tomada tal cual'}.`)
    if (doc.peticion.temas.length > 1) {
      push(`> *Temas conexos:* ${doc.peticion.temas.slice(1, 4).join(' · ')}.`)
    }
    if (doc.peticion.audiencia) {
      push(`> *Audiencia:* ${doc.peticion.audiencia}.`)
    }
    if (doc.peticion.palabras.length) {
      push(
        `> *Conexión por palabra:* ${doc.peticion.palabras
          .slice(0, 6)
          .map((p) => `*${p.word}* → ${p.tema}`)
          .join(' · ')}.`
      )
    }
    push('')
  }

  push(
    '## Oración inicial',
    '',
    `> Señor, mientras abrimos tu Palabra en ${doc.ref}, abre también nuestros ojos y nuestro corazón: muéstrame lo que dices en este texto, hazlo vivo y hazlo obediente. Prepara a los que escuchan: quita distracciones, siembra expectativa y da fidelidad a tu Palabra. En el nombre de Jesús, amén.`,
    ''
  )
  push('## Gancho', '', slotText(doc.gancho), '')
  if (doc.aperturas.length) {
    for (const line of doc.aperturas) push(line)
    push('')
  }
  push('## Introducción', '', slotText(doc.intro), '')

  push('## Texto: ' + doc.ref, '')
  for (const line of doc.texto) push(`> ${line}`)
  push('')

  push('## Gran idea', '', doc.granIdea, '')
  if (doc.contexto.length) {
    push('## Contexto', '')
    for (const line of doc.contexto) push(`- **${line.label}:** ${line.text}`)
    push('')
  }
  if (doc.palabras.length) {
    push('## Palabras originales', '')
    for (const line of doc.palabras) push(`- ${line}`)
    push('')
  }

  push('## El mensaje', '')
  if (doc.forma && doc.orador !== 'tu propio estilo') push(`> Forma de la voz: ${doc.forma}`, '')
  doc.puntos.forEach((punto, index) => {
    push(`> *Señal para predicar:* «${punto.signal}»`, '')
    push(`### ${index + 1}. ${punto.title}`)
    if (punto.evidence) push('', punto.evidence)
    const vozPunto = punto.voz ? slotText(punto.voz) : ''
    if (vozPunto) push('', vozPunto)
    const puente = slotText(punto.bridge)
    if (puente) push('', `*Puente:* → ${puente}`, '')
    else push('')
    // ritmo expositivo: pausa guiada entre puntos (lectura viva del texto)
    if (index < doc.puntos.length - 1) {
      push('> *Pausa. Vuelve al texto y léelo otra vez en voz alta antes de avanzar.*', '')
    }
  })

  if (doc.paralelos?.length) {
    push('## Textos paralelos', '')
    for (const line of doc.paralelos.slice(0, 3)) push(`- ${line}`)
    push('')
  }

  if (doc.dificultades?.length) {
    push('## Dificultades y aclaraciones del texto', '')
    for (const line of doc.dificultades.slice(0, 2)) push(`- ${line}`)
    push('')
  }

  if (doc.citas.length) {
    push('## Citas (frases sabias)', '')
    for (const line of doc.citas) push(line, '')
  }
  if (doc.casoReal.length) {
    push('## Ilustración bíblica (caso real)', '')
    for (const line of doc.casoReal) push(line, '')
  } else if (doc.ilustracion.length) {
    push('## Ilustración', '', doc.ilustracion[0], '')
  }

  if (doc.consenso.length) {
    push('## Consenso doctrinal', '')
    push(
      `> **Planteamiento:** estos ${doc.consenso.length} autores de teología sistemática tratan el mismo tema del texto. Contrasta sus capítulos (citados) y formula en una frase aquello en lo que coinciden antes de predicarlo como consenso.`,
      ''
    )
    for (const line of doc.consenso) push(`- ${line}`)
    push('')
  }

  push('## Aplicación', '')
  if (doc.orador !== 'tu propio estilo') {
    push(`> **Lente de la voz (${doc.orador}):** ${lenteOf(doc)}`, '')
  }
  const vozAplicacion = doc.aplicacionVoz ? slotText(doc.aplicacionVoz) : ''
  if (vozAplicacion) push(vozAplicacion, '')
  if (doc.aplicacion.length) {
    for (const line of doc.aplicacion) push(`- ${line}`)
  } else {
    push(...aplicacionFalloffOf(doc.peticion?.tema ?? '', doc.ref))
  }
  push('')

  push('## Frase para meditar', '', slotText(doc.meditacion), '')
  if (doc.puntos.at(-1)?.signal !== 'Y para concluir…') {
    push('> **Señal para predicar:** «Y para concluir…»', '')
  }
  push('## Cierre del sermón', '')
  push(`- Recapitulación: ${doc.cierre.recap}`)
  if (doc.cierre.llamado) push(`- Llamado: ${doc.cierre.llamado}`)
  push(`- **Benedicción:** ${doc.cierre.bendicion}`, '')
  push('## Oración final', '', slotText(doc.oracion), '')
  push(`> Dosier: ${doc.dossierChars} caracteres de módulos reales.`)
  push('')
  push('## Fuentes ancladas', '')
  const byModule = new Map<string, string[]>()
  for (const f of doc.fuentes) {
    const label = /^[GH]\d{1,5}[A-Z]?$/i.test(f.module) ? 'Léxico Strong' : f.module
    const list = byModule.get(label) ?? []
    if (!list.includes(f.entry)) list.push(f.entry)
    byModule.set(label, list)
  }
  let fuenteIndex = 0
  for (const [module, entries] of byModule) {
    fuenteIndex += 1
    push(
      `${fuenteIndex}. **${module}** — ${entries.slice(0, 8).join(' · ')}${entries.length > 8 ? ' …' : ''}`
    )
  }
  return lines
    .join('\n')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\[([^\]\n]{14,180})\]/g, (match, inner) => (inner.includes('·') ? match : inner))
    .replace(/\n{3,}/g, '\n\n')
}

function slotText(slot: Slot): string {
  return (slot.text?.trim() || slot.fallback).trim()
}

function lenteOf(doc: SermonDocument): string {
  // import tardio igual que personaDirectiveOf
  const mod = (globalThis as unknown as { __personaLente?: (id: string) => string }).__personaLente
  return mod ? mod(doc.personaId) : doc.cierre.llamado
}
