/**
 * Creador de sermones, estudios y devocionales "nivel grandes".
 *
 * ARQUITECTURA: los sub-agentes (agents.ts, 0 tokens) anclan la evidencia de
 * los modulos reales en un dosier citado. La IA solo REDACTA encima del
 * dosier (cerebro). Sin IA (o si falla), el composer determinista crea el
 * documento COMPLETO con la misma logica pastoral, sin romper el mensaje,
 * y avisa explicitamente que fue ensamblado localmente.
 */
import type { AssistantContext, AssistantPassage, AssistantResult } from './assistant'
import type { AssistantStepReporter } from './assistant'
import type { MineProgressReporter } from './agents'
import { refLabel, stripTags } from './assistant'
import { api } from './api'
import { apiHook, buildDossier, dossierForPrompt, type Dossier } from './agents'
import { parseReference } from './reference'
import { buildIntent, intentBlock, type IntentProfile } from './intent'
import { patronLineas } from './redLexica'
import { buildSermonDocument, renderSermon } from './sermonEngine'
import type { SearchResult } from '@keryx/core'

export type CreatorKind = 'crearsermon' | 'crearestudio' | 'creardevocional'

export type PersonaId =
  | 'none'
  | 'lewis'
  | 'peterson'
  | 'spurgeon'
  | 'lloydjones'
  | 'edwards'
  | 'calvino'
  | 'lutero'
  | 'tozer'
  | 'keller'
  | 'robinson'
  | 'agustin'
  | 'wesley'

export interface Persona {
  id: PersonaId
  name: string
  style: string
}

/** Los grandes predicadores y escritores teologos de la historia. */
/** Perfil completo de cada orador: biografia breve, modismos, frases tipicas,
 * forma homiletica preferida, como abre, como cierra y lente de aplicacion.
 * Todo determinista (0 tokens): la voz cambia el cuerpo del sermOn. */
interface PersonaProfile {
  bio: string
  idioms: string
  phrases: string[]
  shape: string
  opening: string
  closing: string
  application: string
  directive: string
}

const PERSONA_PROFILE: Record<PersonaId, PersonaProfile> = {
  none: {
    bio: 'Tu propia voz: sin estilo prestado. El esqueleto del sermón es tuyo para llenarlo con tu idioma, tus exemplear y tu iglesia.',
    idioms: 'Los tuyos: no se impone ninguna muletilla ni tono.',
    phrases: [],
    shape: 'Expositiva neutra: texto / significado / aplicación — a tu manera',
    opening: '',
    closing: '',
    application: 'La aplicación la escribes tu: la Guía del Pasaje y el dosier sostiene los datos.',
    directive: ''
  },
  lewis: {
    bio: 'Apologista de Oxford y Cambridge, irlandes; autor de "Mero Cristianismo" y de Narnia. Logica calida, humor seco, fe razonada.',
    idioms: 'Habla del "mero cristianismo", del anhelo (Sehnsucht), de que somos "almas que tienen un cuerpo", y de pensar como cristiano.',
    phrases: ['El cristianismo, si es falso, no importa; si es verdadero, lo es todo.', 'Ten paciencia con los que aun no ven.'],
    shape: 'Apologetica: pregunta honesta / razonamiento / esperanza',
    opening: 'Comencemos por la pregunta que todos evadimos:',
    closing: 'El anhelo que sentimos hoy es la senal de que fuimos hechos para otro mundo.',
    application: 'La aplicacion va por la razon: examina la escusa que te frena y nombrg el anhelo que el evangelio contesta.',
    directive: 'Aplica con razonamiento calido y una analogia cotidiana entre mayusculas entitled por el anhelo con el evangelio.'
  },
  peterson: {
    bio: 'Pastor de Maryland y Montana, tradujo la Biblia al lenguaje llano ("The Message"). Pastor-poeta de la vida comun.',
    idioms: 'La cocina, el trafico y la mesa; "practicar la resurreccion"; desconfia del consumo religioso.',
    phrases: ['La vida con Dios es larga y lenta.', 'Empieza donde estas.'],
    shape: 'Narrativa de la vida ordinaria: relato / cocina-mesa / caminar lento',
    opening: 'Ayer, entre el trafico y la olla de la sopa, el texto me desarmo:',
    closing: 'Ve a la mesa y practica la resurreccion en lo ordinario.',
    application: 'La aplicacion baja al suelo de todos los dias: los platos, la escuela, la sopa de la casa.',
    directive: 'Baja cada punto a la vida ordinaria (cocina, trafico, mesa); frases cortas y sin adorno; discipulado lento.'
  },
  spurgeon: {
    bio: 'El Principe de los Predicadores: Metropolitan Tabernacle de Londres; convertido a los 15, predico a miles desde los 19.',
    idioms: 'El texto como trono, la sangre y la justicia, "Oh alma cansada", el gran pecador y el grande Salvador.',
    phrases: ['Ven tal como eres.', 'El texto predica por si mismo; mi tarea es abrirle la puerta.'],
    shape: 'Centrada en el texto: texto / doctrina / aplicacion / llamado', 
    opening: 'Vengamos al texto mismo, porque el texto va al punto:',
    closing: 'Ven a Cristo como estas; lleva el texto contigo como un tesoro toda la semana.',
    application: 'La aplicacion termina evangelistica: advertencia sobre el pecado y oferta apasionada de gracia.',
    directive: 'Cierra con llamado evangelistico directo: la cruz al centro, advertencia del pecado y oferta apasionada de gracia.'
  },
  lloydjones: {
    bio: 'El "Doctor": medico de Harley Street que dejo la medicina por Westminster Chapel. Docente doctrinal, sin prisa.',
    idioms: 'Diagnostica como medico: "el corazon del problema", "repasemos el argumento", versiculo por versiculo por anos.',
    phrases: ['El problema nunca es el primero que parece.', 'El evangelio no consuela a quien no se dejo diagnosticar.'],
    shape: 'Diagnostico y consuelo: sintomas / diagnostico / gracia',
    opening: 'Pongamos el diagnostico antes del remedio:',
    closing: 'Solo quien vio su miseria reconoce la gracia como gracia.',
    application: 'La aplicacion confronta el corazon con un diagnostico honesto antes de dar la cura.',
    directive: 'Sigue la logica doctrinal punto por punto y confronta el corazon antes del consuelo.'
  },
  edwards: {
    bio: 'Teologo del Gran Despertar en Massachusetts; rector de Princeton. Intensidad serena: majestad y afectos.',
    idioms: 'Los afectos, "el sentido divino", la belleza de la santidad, saborear lo que la mente entiende.',
    phrases: ['No basta conocer: hay que saborear.', 'La majestad de Dios no se explica: se siente.'],
    shape: 'Doctrina / impresion de los afectos / bienaventuranza',
    opening: 'Detengamosnos ante la majestad de lo que el texto declara:',
    closing: 'Que tu alma saboree hoy lo que tu mente entendi.',
    application: 'La aplicacion apunta a los afectos: no solo saber la verdad, sino temblar el alma ante ella.',
    directive: 'Despierta los afectos con la majestad de Dios y confronta la autocomplacencia con intensidad serena.'
  },
  calvino: {
    bio: 'Reformador de Ginebra; la Institucion escrita a los 26; sermones versiculo por versiculo. Sobriedad expositiva.',
    idioms: 'La soberania de Dios, sola escritura, las promesas que no mienten.',
    phrases: ['Dios no miente ni cambia.', 'La Escritura es la regla de toda verdad.'],
    shape: 'Expositiva sobria: verso / doctrina / exhortacion',
    opening: 'El texto dice una sola cosa y la dice clara:',
    closing: 'Sujetate a la promesa: Dios no miente.',
    application: 'La aplicacion reafirma la soberania y la promesa, con exhortacion sobria.',
    directive: 'Cierra reafirmando la soberania y promesa de Dios, con sobriedad expositiva.'
  },
  lutero: {
    bio: 'Monje que desato la Reforma en Wittenberg (1517); traductor de la Biblia al aleman del pueblo.',
    idioms: '"Aqui estoy, no puedo hacer de otra manera"; la ley acusa, el evangelio consuela; humor directo.',
    phrases: ['La ley acusa; el evangelio revive.', 'La Biblia en tu idioma, en tu casa.'],
    shape: 'Ley y evangelio en cada punto',
    opening: 'Escucha primero lo que te acusa, para que sepas lo que te salva:',
    closing: 'Cristo hizo todo por ti: descansa, esta hecho.',
    application: 'La aplicacion distingue ley y evangelio: confronta el pecado y consuela con la gracia, en lenguaje llano.',
    directive: 'Aplica la distincion ley-evangelio en cada punto: confronta con la ley y consuela con el evangelio.'
  },
  tozer: {
    bio: 'Pastor autodidacta de Chicago; autor de "La Busqueda de Dios" y "El conocimiento del Santo". Voz profetica del siglo XX.',
    idioms: 'Persiguiendo a Dios, la santidad personal, la advertencia contra la "iglesia ligera", oraciones largas.',
    phrases: ['Lo que pienses de Dios es lo mas importante de ti.', 'Dios no busca adoradores de alquiler.'],
    shape: 'Reverencia / asombro / rompimiento con lo mundano',
    opening: 'Arrodillemos el corazon antes de abrir la boca:',
    closing: 'Deja lo mundano esta semana y persigue a Dios.',
    application: 'La aplicacion exhorta a la santidad y al rompimiento con lo mundano, elevando la reverencia.',
    directive: 'Exhorta a la santidad personal y al romper con lo mundano; busca reverencia y asombro.'
  },
  keller: {
    bio: 'Fundo Redeemer Presbyterian en Manhattan; apologo de los escepticos urbanos; autor de "La Oracion".',
    idioms: 'Las idolatrias del corazon, "el evangelio re-centra la vida", hablarle a tres oyentes a la vez.',
    phrases: ['Un idolo es algo bueno convertido en absoluto.', 'La religion dice: haz y logra; la gracia dice: esta hecho, vive.'],
    shape: 'Cristocentrica: problema / Cristo en el texto / tres oyentes',
    opening: 'Digamos la verdad: el problema no esta afuera, espera afuera de tu puerta:',
    closing: 'Elige a que le obedece tu vida esta semana.',
    application: 'La aplicacion apunta al esceptico, al religioso y al cansado a la vez, conectando el texto con Cristo.',
    directive: 'Aplica a tres oyentes a la vez (esceptico, religioso, cansado) y conecta el texto con Cristo en cada punto.'
  },
  robinson: {
    bio: 'Padre de la homiletica moderna; presdio Gordon-Conwell y Denver Seminary; padre de la metodologia "big idea".',
    idioms: 'La idea central (big idea); sujeto y complemento que emergen del texto; pasos de respuesta.',
    phrases: ['Predica la idea central, no tres ideas.', 'El texto manda el punto.'],
    shape: 'Idea central: sujeto / complemento / pasos de respuesta',
    opening: 'Antes de opinar, clarifiquemos la idea central que el texto sostiene:',
    closing: 'Decide esta semana que haras con la idea central.',
    application: 'La aplicacion mide respuesta: pasos concretos que obedecen la idea central.',
    directive: 'Cada punto nace del texto con su idea central definida; cierra midiendo la respuesta de la congregacion.'
  },
  agustin: {
    bio: 'Obispo de Hipona (siglos IV-V); de la retorica a la gracia; las Confesiones y La Ciudad de Dios.',
    idioms: 'El corazon inquieto, la confesion, el amor a la Iglesia, la Ciudad de Dios frente a la ciudad del hombre.',
    phrases: ['Nos hiciste para Ti, y el corazon anda inquieto.', 'Ama, y haz lo que quieras.'],
    shape: 'Confesional: inquietud / gracia / descanso',
    opening: 'Empiezo confesando: este texto tambien me precede:',
    closing: 'El corazon inquieto descansa solo en Ti.',
    application: 'La aplicacion va en clave de confesion y amor a la Iglesia; termina en el descanso de Dios.',
    directive: 'Concluye en clave del corazon inquieto: aplica con confession y amor a la Iglesia.'
  },
  wesley: {
    bio: 'Predicador itinerante del avivamiento ingles; a caballo, tres sermones por dia hasta los 80; sociedades metodistas.',
    idioms: '"El mundo es mi parroquia", la santificacion practica, la gracia preveniente.',
    phrases: ['La santidad es alcanzable hoy.', 'Ve y no peques mas.'],
    shape: 'Avivamiento: conviccion / santificacion / caminar en gracia',
    opening: 'El mundo es mi parroquia, y hoy esta parroquia es esta sala:',
    closing: 'La gracia ya te alcanzo: camina en santidad la semana.',
    application: 'La aplicacion llama a la santificacion practica: vida santa alcanzable hoy por la gracia.',
    directive: 'Cierra con enfasis de santificacion: la vida santa es alcanzable hoy con la gracia.'
  }
}

;(() => {
  const g = globalThis as unknown as {
    __personaDirective?: (p: unknown) => string
    __personaShape?: (p: unknown) => string
    __personaClosing?: (p: unknown) => string
    __personaLente?: (id: string) => string
  }
  g.__personaDirective = (p: unknown) => personaDirective(p as Persona)
  g.__personaShape = (p: unknown) => PERSONA_PROFILE[(p as Persona).id]?.shape ?? 'expositiva'
  g.__personaClosing = (p: unknown) => PERSONA_PROFILE[(p as Persona).id]?.closing ?? ''
  g.__personaLente = (id: string) => PERSONA_PROFILE[id as PersonaId]?.application ?? ''
})()

/** Patrón Cristo/apostólico del primer tema de la frase que lo tenga. */
function patronesDeTemas(intent: IntentProfile): string[] {
  const temas = intent.temas.length ? intent.temas : intent.tema ? [intent.tema] : []
  for (const tema of temas) {
    const lineas = patronLineas(tema)
    if (lineas.length) return lineas
  }
  return ['(sin patrón citado para este tema)']
}

function personaDirective(persona: Persona): string {
  return PERSONA_PROFILE[persona.id]?.directive ?? ''
}

export const PERSONAS: Persona[] = [
  {
    id: 'none',
    name: 'Ninguno — mi propio estilo',
    style: 'Sin estilo prestado: la voz del sermón es la tuya. El cuerpo anclado se mantiene y tú escribes a tu manera.'
  },
  {
    id: 'lewis',
    name: 'C. S. Lewis',
    style:
      'Apologista e imaginativo: razonamiento calido y racional, analogias cotidianas (estilo "mero cristianismo"), honestidad intelectual, conecta el anhelo profundo con el evangelio.'
  },
  {
    id: 'peterson',
    name: 'Eugene H. Peterson',
    style:
      'Pastor-poeta (voz PRINCIPAL): lenguaje ordinario, concreto y sin adorno; te baja el texto a la cocina, el trafico y la mesa; discipulado lento, oracion y Escritura vividas; huye de la religion de consumo y del ruido; frases cortas, imagenes caseras, honestidad cansada pero esperanzada.'
  },
  {
    id: 'spurgeon',
    name: 'Charles H. Spurgeon',
    style:
      'El principe de los predicadores: evangelistico, texto sobre texto, ilustraciones vividas, franqueza sobre el pecado, centrado en la cruz, llamado apasionado con teologia reformada calida.'
  },
  {
    id: 'lloydjones',
    name: 'D. Martyn Lloyd-Jones',
    style:
      'Expositivo-diagnostico: examina al oyente como medico, doctrina aplicada al corazon, logica progresiva punto por punto, seriedad eterna y consuelo en Cristo.'
  },
  {
    id: 'edwards',
    name: 'Jonathan Edwards',
    style:
      'Teologia del afecto: la verdadera religion reside en los afectos santos del corazon; precision doctrinal, imagenes sublimes de la gloria de Dios, urgencia eterna.'
  },
  {
    id: 'calvino',
    name: 'Juan Calvino',
    style:
      'Reformado claro y sobrio: sola scriptura, exegesis fiel, brevedad, la gloria de Dios como fin del mensaje, consuelo en la providencia.'
  },
  {
    id: 'lutero',
    name: 'Martin Lutero',
    style:
      'Cristocentrico y paradójico: ley que rompe y evangelio que sana, la cruz antes que la gloria, franqueza vigorosa y pastoral.'
  },
  {
    id: 'tozer',
    name: 'A. W. Tozer',
    style:
      'Profetico-devocional: exaltacion de la santidad de Dios, denuncia de la religion superficial, frases afiladas, adoracion como centro.'
  },
  {
    id: 'keller',
    name: 'Timothy Keller',
    style:
      'Apologista urbano: de la gran idea a las idolatrias del corazon, responde objeciones de escepticos, gracia que desarma la religiosidad, aplicacion cultural sofisticada.'
  },
  {
    id: 'robinson',
    name: 'Haddon W. Robinson',
    style:
      'La gran idea: exegesis fiel del texto, un solo concepto central que ordena todo el mensaje, subestructuras claras y aplicacion concreta.'
  },
  {
    id: 'agustin',
    name: 'Agustin de Hipona',
    style:
      'Confesional: el corazon inquieto hasta descansar en Dios, amor como orden del ser, retorica luminosa, honestidad sobre la lucha interior.'
  },
  {
    id: 'wesley',
    name: 'Juan Wesley',
    style:
      'Evangelista metodico: disciplina de santidad, predicacion al aire libre, amor perfecto, claro y directo al oyente comun.'
  }
]

export function getPersona(id: string): Persona {
  const found = PERSONAS.find((p) => p.id === id)
  if (found) return found
  return PERSONAS.find((p) => p.id === 'peterson') ?? PERSONAS[0]
}

/* ------------------------------------------------------------------ prompt */

export const MASTER_PROMPT = [
  'Eres un homiletico y teologo del nivel de los grandes predicadores y escritores de la historia cristiana.',
  'Produce un documento COMPLETO, PROFUNDO y profesional (1600-2800 palabras), listo para predicar, en el idioma del usuario.',
  '',
  'REGLA DE ORO: usa EXCLUSIVAMENTE la evidencia del DOSSIER anclado. Cada afirmacion expositiva debe poder rastrearse a una cita [Modulo · entrada].',
  'No inventes citas biblicas, datos historicos, numeros Strong ni hechos; si algo no consta en el dosier, dilo con honestidad o dejalo como [PUNTO POR COMPLETAR].',
  '',
  'PROFUNDIDAD (obligatoria): desarrolla, no resumas. Cada apartado en 2-3 parrafos de 80-150 palabras. Amplia cada termino, costumbre o doctrina con TODO el material del dosier (mismo tema en otros modulos, horizontes historicos, teologia). Si el dosier trae mas material del que puedes usar en un parrafo, usa mas parrafos, no lo dejes fuera.',
  '',
  'Estructura requerida (encabezados ##):',
  '1. "Texto base y gran idea": cita el pasaje y formula la gran idea en una frase; luego desarrolla por que esa idea es el eje del texto (2-3 parrafos).',
  '2. "Contexto historico y geografico": autor, fecha probable (si consta), destinatarios, geografia real y costumbres del DOSIER; explica como CADA dato cambia el modo de leer el texto.',
  '3. "Palabras originales": terminos Strong transliterados con su rango semantico completo segun las definiciones citadas (no una sola definicion), incluyen usos ejemplares citados del dosier.',
  '4. "Comentario verso a versiculo": divide el pasaje en UNIDADES literarias: sintaxis, flujo argumental y conexiones logicas segun los comentarios anclados; 2-3 parrafos por unidad mayor.',
  '5. "Hermeneutica": genero literario y reglas; puente honesto entre el mundo del texto y hoy.',
  '6. "Horizonte teologico": como el pasaje conecta con las doctrinas y con la historia cristiana que trae el DOSIER (teologia sistematica, historia de la iglesia, Walton-Keener); 2-3 parrafos citados.',
  '7. "Homiletica": Gancho (necesidad humana) -> Gran idea -> varios ejemplos -> Desafio.',
  '8. "Ilustraciones": usa primero las del dosier desarrolladas en 3-5 lineas cada una; al menos dos si constan; suma un caso biblico del dosier si hay.',
  '9. "Aplicacion en la vida": tres esferas concretas y medibles (vida personal, familia, iglesia-mundo) con al menos un paso accionable por esfera.',
  '10. "Oracion final": primera persona plural, citando al menos una referencia del texto.',
  '',
  '- Cita referencias como "Libro Capitulo:Versiculo".',
  '- Densidad: nada de relleno; todo parrafo sostiene la gran idea o abre el texto con la evidencia del dosier.',
  '',
  'TONO: cálido, pastoral y cercano; escribe de tú a tú, con ternura humana y sin frases infladas. En la aplicación y la oración acércate con cuidado a la necesidad que pidió el usuario (ver la conexión con la petición), siempre sin inventar datos.'
].join('\n')

/* ------------------------------------------------- crítico de código (0 tokens) */

export interface CodeCriticism {
  severe: string[]
  minor: string[]
}

/** Verifica el borrador contra el dosier SIN usar IA: Strong inventados,
 *  referencias biblicas sin ancla, huecos marcados y secciones ausentes. */
export function codeCritic(markdown: string, dossier: Dossier): CodeCriticism {
  const anchored = dossierForPrompt(dossier).toUpperCase().replace(/\s+/g, ' ')
  const severe: string[] = []
  const minor: string[] = []

  const strongs = [...markdown.matchAll(/\b[GH]\d{3,5}\b/g)].map((m) => m[0].toUpperCase())
  const inventedStrongs = [...new Set(strongs)].filter(
    (key) => !anchored.includes(key) && key !== 'G0' && key !== 'H0'
  )
  if (inventedStrongs.length) {
    severe.push(`Numeros Strong SIN ancla en el dosier: ${inventedStrongs.join(', ')}`)
  }

  const refs = [...markdown.matchAll(/\b[1-3]?\s?[A-ZÁÉÍÓÚÑÜa-záéíóúñü]{4,}\s+\d{1,3}:\d{1,3}\b/g)]
    .map((m) => m[0].replace(/\s+/g, ' '))
    .map((ref) => (ref.endsWith('.') ? ref.slice(0, -1) : ref))
  const ghostRefs = [...new Set(refs)].filter((ref) => !anchored.includes(ref.toUpperCase()))
  if (ghostRefs.length > 1) {
    severe.push(`Referencias biblicas sin ancla en el dosier: ${ghostRefs.slice(0, 5).join(' · ')}`)
  }

  const slack = (markdown.match(/\[PUNTO POR COMPLETAR\]/g) ?? []).length
  if (slack > 2) minor.push(`${slack} huecos marcados [PUNTO POR COMPLETAR]`)

  const heads = [...markdown.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].toLowerCase())
  for (const need of ['texto base', 'contexto', 'palabras', 'aplicacion']) {
    if (!heads.some((head) => head.includes(need))) minor.push(`Falta la seccion que incluye "${need}".`)
  }

  return { severe, minor }
}

/** Material del dosier que el borrador no aprovecho (guias para la pasada final). */
export function unusedDossierMaterial(markdown: string, dossier: Dossier, limit = 6): string[] {
  const pending: string[] = []
  for (const section of dossier.sections) {
    for (const entry of section.entries) {
      const head = entry.replace(/\s+/g, ' ').slice(0, 40)
      if (head.length < 20) continue
      if (!markdown.replace(/\s+/g, ' ').includes(head)) {
        pending.push(`${section.title}: ${shortEntry(entry, 150)}`)
        if (pending.length >= limit) return pending
      }
    }
  }
  return pending
}

function personaPrompt(persona: Persona): string {  if (persona.id === 'none') {
    return 'ESTILO DEL ORADOR: el propio predicador. Usa tu voz natural y la de tu congregacion; no imites a nadie. El cuerpo del sermon ya esta anclado; solo redacta la voz human en tus propias palabras.'
  }
  return `ESTILO DEL ORADOR: ${persona.name}. ${persona.style}\nEscribe/predica COMO ${persona.name}: su voz, su enfoque y sus prioridades.`
}

const SERMON_ADDENDUM =
  'Tipo: SERMON completo para predicar en voz alta, con tiempo estimado por seccion y CADA punto desarrollado en 2-3 parrafos con sus citas ancladas entretejidas (nada telegrafico).'
const STUDY_ADDENDUM =
  'Tipo: ESTUDIO BIBLICO COMPLETO: Observacion (con el texto anclado y su trama), Interpretacion (por unidades del pasaje, citando los comentarios del DOSIER dentro del desarrollo, no como lista aparte; 2-3 parrafos por unidad), Aplicación (tres esferas con pasos concretos y verificables) y 5 preguntas para profundizar, cada una con su referencia biblica. Cada seccion en parrafos enteros y desarrollados.'
const DEVOTIONAL_ADDENDUM =
  'Tipo: DEVOCIONAL completo y caluroso: Versiculo clave (el anclado, con su referencia), Reflexion de 2-3 parrafos de tu a tu que teje al menos DOS de las citas ancladas y termina en un hoy concreto (que hacer hoy con esto, en casa y trabajo), Oracion en primera persona plural (6-10 lineas) y Frase para llevar del dia (una frase memorable inspirada en el pasaje). Nada de titulares secos ni resumenes de dos lineas.'

function addendum(kind: CreatorKind): string {
  if (kind === 'crearestudio') return STUDY_ADDENDUM
  if (kind === 'creardevocional') return DEVOTIONAL_ADDENDUM
  return SERMON_ADDENDUM
}

const TITLE_FOR: Record<CreatorKind, string> = {
  crearsermon: 'Sermón',
  crearestudio: 'Estudio bíblico',
  creardevocional: 'Devocional'
}

const LOCAL_NOTICE =
  '> ⚠ **Documento ensamblado localmente (sin IA).** El mensaje bíblico está intacto y anclado a tus fuentes; revisa los espacios marcados con [ … ] y personaliza el estilo antes de predicar.'

/* ---------------------------------------------------------------- composer */

function firstSentence(text: string): string {
  const plain = stripTags(text)
  const cut = plain.search(/[.!?](\s|$)/)
  const sentence = cut > 0 ? plain.slice(0, cut + 1) : plain
  return sentence.length > 220 ? `${sentence.slice(0, 218)}…` : sentence
}

function sectionEntries(dossier: Dossier, kind: Dossier['sections'][number]['kind']): string[] {
  return dossier.sections.filter((s) => s.kind === kind).flatMap((s) => s.entries)
}

/** Composer determinista: documento COMPLETO desde el dosier (IA off/caida). */
export function composeFromDossier(
  kind: CreatorKind,
  ctx: AssistantContext,
  query: string,
  dossier: Dossier,
  persona: Persona
): string {
  const parsed = parseReference(query)
  const ref = parsed ? refLabel(ctx, parsed.book, parsed.chapter, parsed.verse) : query
  const textLines = sectionEntries(dossier, 'texto')
  const commentLines = sectionEntries(dossier, 'comentario')
  const outlineLines = sectionEntries(dossier, 'bosquejo')
  const strongLines = sectionEntries(dossier, 'strongs')
  const topicLines = sectionEntries(dossier, 'tema')
  const historyLines = sectionEntries(dossier, 'historico')
  const illusLines = sectionEntries(dossier, 'ilustracion')
  const casoLines = sectionEntries(dossier, 'caso')
  const theoLines = sectionEntries(dossier, 'teologico')
  const culturalLines = sectionEntries(dossier, 'cultural')
  const christLines = sectionEntries(dossier, 'cristologico')
  const philoLines = sectionEntries(dossier, 'filosofico')
  const bridgeLines = sectionEntries(dossier, 'aplicacion')
  const critLines = sectionEntries(dossier, 'critico')
  const systLines = sectionEntries(dossier, 'sistematica')
  const histLines = sectionEntries(dossier, 'historia')

  const lines: string[] = [
    `# ${TITLE_FOR[kind]}: ${ref}`,
    '',
    LOCAL_NOTICE,
    '',
    `> Estilo sugerido: voz de **${persona.name}** · Fuentes ancladas: **${dossier.citations.length}** citas de **${new Set(dossier.citations.map((c) => c.module)).size}** módulos · Dosier: ${dossier.chars} caracteres.`,
    ''
  ]

  // 1) Texto base y gran idea
  lines.push('## Texto base y gran idea', '')
  if (textLines.length) {
    const gran = firstSentence(commentLines[0] ?? topicLines[0] ?? '')
    lines.push(`**${dossier.section ?? ref}**`)
    lines.push(...textLines)
    lines.push(
      '',
      `**Gran idea (borrador):** ${gran || '[Completa la gran idea leyendo el pasaje en voz alta.]'}`,
      ''
    )
  } else {
    lines.push(`(sin pasaje biblico anclado para "${query}" — define la referencia)`, '')
  }

  // 2) Contexto historico y geografico
  lines.push('## Contexto historico y geografico', '')
  if (historyLines.length) {
    lines.push(...historyLines.map((entry) => `- ${entry}`), '')
  } else {
    lines.push('[Punto por completar: autor, fecha y destinatarios del pasaje — consulta la Guía del Pasaje.]', '')
  }

  // 2b) Contextos de profundidad (solo secciones con contenido anclado)
  if (theoLines.length) {
    lines.push(
      '## Contexto teologico y sistematico',
      '',
      ...theoLines.map((entry) => `- ${entry}`),
      ''
    )
  }
  if (christLines.length) {
    lines.push('## Contexto cristologico', '', ...christLines.map((entry) => `- ${entry}`), '')
  }
  if (culturalLines.length) {
    lines.push('## Contexto social y cultural', '', ...culturalLines.map((entry) => `- ${entry}`), '')
  }
  if (philoLines.length) {
    lines.push('## Contexto filosofico', '', ...philoLines.map((entry) => `- ${entry}`), '')
  }
  if (critLines.length) {
    lines.push('## Exegesis critica e interlineal', '', ...critLines.map((entry) => `- ${entry}`), '')
  }
  if (systLines.length) {
    lines.push('## Teologia sistematica', '', ...systLines.map((entry) => `- ${entry}`), '')
  }
  if (histLines.length) {
    lines.push('## Historia y contexto cristiano', '', ...histLines.map((entry) => `- ${entry}`), '')
  }

  // 3) Palabras originales
  if (strongLines.length) {
    lines.push('## Palabras originales (Strong)', '', ...strongLines.map((entry) => `- ${entry}`), '')
  } else {
    lines.push(
      '## Palabras originales (Strong)',
      '',
      '[Punto por completar: usa una biblia con Strong# o la Guía Exegética del Estudio.]',
      ''
    )
  }

  // 4) Comentario verso a verso
  lines.push('## Comentario verso a versiculo', '')
  lines.push(...(commentLines.length ? commentLines : ['[Punto por completar: elige un comentario con cobertura en el Estudio.]']), '')

  // 5) Bosquejo anclado (Sermones y Bosquejos / Wiersbe)
  if (outlineLines.length) {
    lines.push('## Bosquejo homiletico anclado', '', ...outlineLines, '')
  }

  // 6) Hermeneutica guiada
  lines.push(
    '## Hermeneutica',
    '',
    '- **Genero literario y reglas:** [marca el genero: relato, ley, profecia, sabiduria, parabola, epistola…] y sus reglas de lectura.',
    '- **Puente al presente:** [donde se repite hoy la situacion del texto.]',
    ''
  )

  // 7) Homiletica: gancho → concepto → ejemplo → desafio
  lines.push('## Homiletica', '')
  lines.push('1. **Gancho (necesidad humana):** [la herida o el hambre real que este texto contesta.]')
  lines.push(`2. **Gran idea (concepto exegético):** ${firstSentence(commentLines[0] ?? topicLines[0] ?? '[sintesis doctrinal del pasaje.]')}`)
  if (illusLines.length) {
    lines.push(`3. **Ejemplo:** ${firstSentence(illusLines[0])}`)
  } else {
    lines.push('3. **Ejemplo:** [caso moderno concreto.]')
  }
  lines.push('4. **Desafio:** [llamado concreto para esta semana.]', '')

  // 8) Temas e ilustraciones ancladas
  if (topicLines.length) {
    lines.push('## Temas (concordancias tematicas)', '', ...topicLines.map((entry) => `- ${entry}`), '')
  }
  if (casoLines.length) {
    lines.push('## Ilustracion biblica (caso real)', '', ...casoLines.map((entry) => `- ${entry}`), '')
  }
  if (illusLines.length) {
    lines.push('## Ilustraciones ancladas', '', ...illusLines.map((entry) => `- ${entry}`), '')
  }

  // 9) Puentes pastorales y aplicacion
  if (bridgeLines.length) {
    lines.push('## Puentes pastorales (fuentes ancladas)', '', ...bridgeLines.map((entry) => `- ${entry}`), '')
  }
  lines.push(
    '## Aplicacion en la vida',
    '',
    '- **En casa:** [concreto con los tuyos.]',
    '- **En el trabajo/estudio:** [concreto con colegas.]',
    '- **En la iglesia:** [concreto con la congregacion.]',
    '',
    '## Oracion final',
    '',
    '[Redacta la oración del mensaje, en una sola voz con la Escritura citada arriba.]'
  )
  return lines.join('\n')
}

/* ---------------------------------------------------------- esqueleto codig */

const SNIPPET_SYSTEM =
  'Eres un redactor homiletico de voz cálida, pastoral y cercana: hablas de tú a tú, con ternura humana. Te daran el ESQUELETO de un sermon ya ' +
  'construido con fuentes biblicas ancladas por codigo (sub-agentes, 0 tokens). Tu trabajo SOLO ' +
  'es de voz humana: (1) gancho inicial de 60-90 palabras que enfrente la necesidad humana del texto con una imagen concreta, reconociendo la emoción real de quien escucha, ' +
  '(2) INTRODUCCION de 5-7 frases que presente el pasaje, su contexto esencial y por que nos toca hoy, con cercanía de tú a tú, ' +
  '(3) puente ligero de 2-3 frases ANTES de cada punto (no repitas contenido, solo transición cálida que prepare el punto y acerque el texto a la petición del usuario), ' +
  '(4) meditacion de 90-140 palabras que abraze la frase para meditar y la vuelva oración del corazón, con ternura, ' +
  '(5) oracion final de 5-8 lineas en primera plural, citando la referencia del texto y el deseo del mensaje. ' +
  'Atiende la CONEXION CON LA PETICION que viene en el mensaje del usuario: cada pieza debe acercarse a lo que pidió. ' +
  'NO agregues datos, NO inventes referencias, NO reescribas puntos ni evidencia. Formato EXACTO de marcadores:\n' +
  '==GANCHO==\n...\n==INTRO==\n...\n==PUENTE 1==\n...\n==PUENTE 2==\n...\n==MEDITACION==\n...\n==ORACION==\n...'

interface VoicePieces {
  hook?: string
  intro?: string
  bridges: string[]
  meditation?: string
  prayer?: string
}

function parseSnippets(text: string): VoicePieces {
  const grab = (marker: string): string => {
    const match = new RegExp(`==\\s*${marker}\\s*==\\n?([\\s\\S]*?)(?=$|==\\s*(?:PUENTE|GANCHO|INTRO|ORACION|MEDITACION))`, 'i').exec(text)
    return (match?.[1] ?? '').trim()
  }
  const bridges: string[] = []
  for (let index = 1; index <= 6; index += 1) {
    const value = grab(`PUENTE ${index}`)
    if (!value) break
    bridges.push(value)
  }
  return {
    hook: grab('GANCHO') || undefined,
    intro: grab('INTRO') || undefined,
    bridges,
    meditation: grab('MEDITACION') || undefined,
    prayer: grab('ORACION') || undefined
  }
}

const FALLBACK_BRIDGES = [
  'Esto también te alcanza a ti, tal como estás hoy. Vamos con el siguiente paso.',
  'Y este dato no queda lejos: toca tu semana de cerca. Sigamos juntos.',
  'Llegamos a lo esencial: cómo vivir esto, con gracia, esta semana.'
]

const FALLBACK_HOOKS = [
  'Hay una frase en la Escritura que toca algo que casi todos callamos, y hoy quiere hablar de eso:',
  'Todos, en algún momento silencioso, sentimos la misma grieta. El texto de hoy la nombra con cuidado:',
  'Comencemos con la Palabra misma; ella no rodea: va al punto, y va a ti.'
]

function defaultPrayer(ref: string): string {
  return `Dios, gracias porque tu Palabra habló primero a otro mundo y hoy nos habla a nosotros, con la misma autoridad y la misma paciencia. Grábala en nosotros, sostén lo que hoy pesa, y que lo que oyeron de ${ref} se vuelva vida esta semana. Amén.`
}

function pointTitles(outlineLines: string[], commentLines: string[]): string[] {
  const raw = outlineLines
    .join('\n')
    .split('\n')
    .map((line) => line.replace(/^[#*>-\s]+/, '').trim())
    .filter((line) => /^\d+[).]\s+.{8,90}$/.test(line) || /^[IVX]+\.\s+.{8,90}$/i.test(line))
  const titles = raw
    .slice(0, 3)
    .map((line) => line.replace(/^\d+[).\s]+|^[IVX]+\.\s+/i, '').trim())
  if (titles.length >= 2) return titles
  return commentLines
    .slice(0, 3)
    .map((line) => firstSentence(line.replace(/^[^:]{0,36}:/, '')))
    .filter(Boolean)
}

function shortEntry(entry: string, max = 330): string {
  const plain = entry.replace(/\[\[?[^\]]+\]\]?/g, '').trim()
  if (plain.length <= max) return plain
  const cut = plain.slice(0, max)
  const frase = cut.match(/^[\s\S]*[.!?;…»](?=\s|$)/)
  if (frase && frase[0].trim().length >= max * 0.4) return frase[0].trim()
  return `${cut.slice(0, cut.lastIndexOf(' '))}, …`
}

function depthShort(list: string[], max = 280): string {
  const plain = list.join(' — ')
  if (plain.length <= max) return plain
  const cut = plain.slice(0, max)
  const frase = cut.match(/^[\s\S]*[.!?;…»](?=\s|$)/)
  if (frase && frase[0].trim().length >= max * 0.4) return frase[0].trim()
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

/** Esqueleto del sermón 100% código: estructura, puntos, evidencia, citas. Los
 * marcadores de voz ([[GANCHO]] etc.) los llena assembleSermon. */
export function composeSermonSkeleton(kind: CreatorKind, query: string, dossier: Dossier, persona: Persona): string {
  if (kind !== 'crearsermon') return ''
  const parsed = parseReference(query)
  const ref = dossier.section ?? (parsed ? refEntry2(parsed.book, parsed.chapter, parsed.verse) : query)
  const textLines = sectionEntries(dossier, 'texto')
  const commentLines = sectionEntries(dossier, 'comentario')
  const outlineLines = sectionEntries(dossier, 'bosquejo')
  const strongLines = sectionEntries(dossier, 'strongs')
  const topicLines = sectionEntries(dossier, 'tema')
  const historyLines = sectionEntries(dossier, 'historico')
  const culturalLines = sectionEntries(dossier, 'cultural')
  const theoLines = sectionEntries(dossier, 'teologico')
  const christLines = sectionEntries(dossier, 'cristologico')
  const bridgeLines = sectionEntries(dossier, 'aplicacion')
  const illusLines = sectionEntries(dossier, 'ilustracion')
  const casoLines = sectionEntries(dossier, 'caso')

  const gran = firstSentence(commentLines[0] ?? topicLines[0] ?? '')
  const points = pointTitles(outlineLines, commentLines)
  const evidences = commentLines.length ? commentLines : []

  const lines: string[] = [
    `# ${TITLE_FOR.crearsermon}: ${ref}`,
    '',
    `> Voz: **${persona.id === 'none' ? 'tu propio estilo' : persona.name}** — ${personaDirective(persona) || 'sin estilo prestado'} · Ensamblado por sub-agentes de codigo · Fuentes ancladas: **${dossier.citations.length}** citas de **${new Set(dossier.citations.map((c) => c.module)).size}** módulos.`,
    '',
    '## Oración inicial',
    '',
    `> Señor, mientras abrimos tu Palabra en ${ref}, abre también nuestros ojos y nuestro corazón: que tu Espíritu nos muestre lo que dices en este texto, nos lo haga vivo y nos lo haga obediente. Prepara a los que escuchan: quita distracciones, siembra expectativa y dame fidelidad a tu Palabra. En el nombre de Jesús, amén.`,
    '',
    '## Gancho',
    '',
    '[[GANCHO]]',
    '',
    '## Introducción',
    '',
    '[[INTRO]]',
    ''
  ]

  if (persona.id !== 'none') {
    lines.push(
      '## La voz de hoy',
      '',
      `> **${persona.name}** — ${PERSONA_PROFILE[persona.id]?.bio ?? persona.style}`,
      `> *Así habla:* ${PERSONA_PROFILE[persona.id]?.idioms ?? '—'}`,
      `> *Frases suyas:* ${PERSONA_PROFILE[persona.id]?.phrases.join(' · ') ?? '—'}`,
      `> *Forma:* ${PERSONA_PROFILE[persona.id]?.shape ?? '—'}`,
      `> *Regla en esta prédica:* ${personaDirective(persona)}`,
      ''
    )
  } else {
    lines.push('## La voz de hoy', '', '> Tu propia voz: el cuerpo anclado queda intacto; escribe a tu manera.', '')
  }

  lines.push(`## Texto: ${ref}`, '')
  if (textLines.length) lines.push(...textLines.map((entry) => `> ${entry}`), '')

  lines.push('## Gran idea', '', gran || '[Lean el texto en voz alta: se busca la frase que resuma el mensaje de hoy.]', '')
  lines.push('## Contexto', '')
  if (historyLines.length) lines.push(`- **Histórico:** ${depthShort(historyLines)}`)
  if (culturalLines.length) lines.push(`- **Cultural:** ${depthShort(culturalLines)}`)
  if (theoLines.length) lines.push(`- **Teológico:** ${depthShort(theoLines)}`)
  if (christLines.length) lines.push(`- **Christológico:** ${depthShort(christLines)}`)
  if (historyLines.length || culturalLines.length || theoLines.length || christLines.length) lines.push('')
  else lines.push('[Punto por completar: activa más módulos de la Guía del Pasaje para este contexto.]', '')

  if (strongLines.length) {
    lines.push('## Palabras originales', '')
    lines.push(...strongLines.slice(0, 3).map((entry) => `- ${shortEntry(entry, 320)}`), '')
  }

  lines.push('## El mensaje', '')
  if (persona.id !== 'none') {
    lines.push(`> Forma de la voz: ${PERSONA_PROFILE[persona.id]?.shape ?? 'expositiva'}`, '')
  }
  if (!points.length) {
    lines.push('1. **El texto dice:**', `   ${shortEntry(evidences[0] ?? ref)}`, '')
    lines.push('2. **Qué significa:**', `   ${shortEntry(topicLines[0] ?? stepGran(gran))}`, '')
    lines.push('3. **Cómo vivimos hoy:**', '   Conecta la gran idea con casa, trabajo y congregación.', '', '*Puente:* [[PUENTE 1]]', '', '*Puente:* [[PUENTE 3]]', '')
  } else {
    const page = points.length
    const SIGNALS = ['Primeramente…', 'En segundo lugar…', 'Y para concluir…']
    points.forEach((title, index) => {
      const evidence = shortEntry(evidences[index] ?? illusLines[index] ?? '')
      lines.push(`> *Señal para predicar:* «${SIGNALS[index] ?? `Para el punto ${index + 1}, te pido que mires…`}»`, '')
      lines.push(`### ${index + 1}. ${title}`)
      // cuerpo denso: el punto abre con el TEXTO anclado (lectura viva),
      // sigue la EXPLICACION del comentario y cierra con su puente.
      const textoDelPunto = textLines[index] ?? (index === 0 ? textLines[0] : '')
      if (textoDelPunto) lines.push('', `> *Texto:* ${shortEntry(textoDelPunto, 260)}`)
      if (evidence) lines.push('', `${evidence}`)
      const detalle = shortEntry(topicLines[index] ?? theoLines[index] ?? '', 220)
      if (detalle) lines.push('', `*Detalle de fondo:* ${detalle}`)
      lines.push('', `*Puente:* [[PUENTE ${index + 1}]]`, '')
      // ritmo expositivo: pausa guiada entre puntos (estilo lectura viva)
      if (index < points.length - 1) {
        lines.push('> *Pausa. Vuelve al texto y léelo otra vez en voz alta antes de avanzar.*', '')
      }
    })
    void page
  }

  // Textos paralelos para leer en voz alta (Piper los teje en el cuerpo).
  const paralelos = sectionEntries(dossier, 'referencia')
  if (paralelos.length) {
    lines.push('## Textos paralelos', '')
    lines.push(...paralelos.slice(0, 3).map((entry) => `- ${shortEntry(entry, 260)}`), '')
  }

  // Dificultades del texto (critica textual real: Metzger/aparato).
  const criticas = sectionEntries(dossier, 'critico')
  if (criticas.length) {
    lines.push('## Dificultades y aclaraciones del texto', '')
    lines.push(...criticas.slice(0, 2).map((entry) => `- ${shortEntry(entry, 300)}`), '')
  }

  const citaLines = sectionEntries(dossier, 'cita')
  if (citaLines.length) {
    lines.push('## Citas (frases sabias)', '')
    lines.push(...citaLines.slice(0, 2).map((entry) => shortEntry(entry, 320)), '')
  }

  if (illusLines.length || casoLines.length) {
    if (casoLines.length) {
      lines.push('## Ilustración bíblica (caso real)', '')
      lines.push(...casoLines.map((entry) => shortEntry(entry, 420)), '')
      if (illusLines.length) lines.push(`*Contemporary:* ${shortEntry(illusLines[0], 300)}`, '')
    } else {
      lines.push('## Ilustración', '')
      lines.push(shortEntry(illusLines[0], 420), '')
    }
  }

  lines.push('## Aplicación', '')
  if (persona.id !== 'none') {
    lines.push(`> **Lente de la voz (${persona.name}):** ${PERSONA_PROFILE[persona.id]?.application ?? personaDirective(persona)}`, '')
  }
  if (bridgeLines.length) {
    lines.push(...bridgeLines.slice(0, 2).map((entry) => `- ${shortEntry(entry, 260)}`), '')
  } else {
    lines.push('- **En casa:** [concreto con los tuyos.]', '- **En el trabajo:** [concreto con colegas.]', '- **En la iglesia:** [concreto con la congregación.]', '')
  }
  if (persona.id !== 'none') {
    lines.push(
      '## Cierre de la voz',
      '',
      `**${persona.name}:** ${PERSONA_PROFILE[persona.id]?.closing ?? ''}`,
      ''
    )
  }
  lines.push('## Frase para meditar', '', '[[MEDITACION]]', '')
  lines.push('> **Señal para predicar:** «Y para concluir…»', '')

  const recap = points.length
    ? `Recapitulemos lo dicho: ${points.map((p, i) => `${i + 1}) ${p}`).join(' · ')}. Y todo se sostiene sobre el texto: ${ref}.`
    : gran || 'Vuelve al texto central y repítelo a la congregación.'
  if (persona.id !== 'none') {
    lines.push(
      '## Cierre del sermón',
      '',
      `- Recapitulación: ${recap}`,
      `- Llamado de ${persona.name}: ${PERSONA_PROFILE[persona.id]?.closing ?? personaDirective(persona)}`,
      '- **Benedicción:** El Señor te bendiga y te guarde; haga resplandecer su rostro sobre ti y se favorable a ti.',
      ''
    )
  } else {
    lines.push(
      '## Cierre del sermón',
      '',
      `- Recapitulación: ${recap}`,
      '- Tu llamado de cierre: resume el mensaje en una frase y vendita la invitación concreta para esta semana.',
      '- **Benedicción:** El Señor te bendiga y te guarde; haga resplandecer su rostro sobre ti y se favorable a ti.',
      ''
    )
  }
  lines.push(
    '## Oración final',
    '',
    '[[ORACION]]',
    '',
    `> Dosier: ${dossier.chars} caracteres de módulos reales [cita verifiable por apartado].`
  )
  return lines.join('\n')
}

function stepGran(gran: string): string {
  return gran ? `La frase exegética: ${gran}` : 'Sintetiza el versiculo en una sola oración exegética.'
}

function refEntry2(book: string, chapter: number, verse?: number): string {
  return `${book} ${chapter}${verse ? `:${verse}` : ''}`
}

/** ensambla sermon: código base + voz (IA o fallback determinista). Nunca deja marcadores. */
export function assembleSermon(
  skeleton: string,
  pieces: VoicePieces,
  ref: string,
  bridgeLines: string[] = [],
  introFallback = '',
  meditationFallback = ''
): string {
  const bridgeDefault = (index: number): string =>
    (bridgeLines[index % Math.max(1, bridgeLines.length)] ? shortEntry(bridgeLines[index % Math.max(1, bridgeLines.length)], 160) : '') ||
    FALLBACK_BRIDGES[index % FALLBACK_BRIDGES.length]
  let out = skeleton
  out = out.replace('[[GANCHO]]', (pieces.hook ?? '').trim() || `${FALLBACK_HOOKS[0]} «${ref}».`)
  out = out.replace('[[INTRO]]', (pieces.intro ?? '').trim() || introFallback)
  for (let index = 1; index <= 6; index += 1) {
    out = out.replaceAll(`[[PUENTE ${index}]]`, '⇒ ' + ((pieces.bridges[index - 1] ?? '').trim() || bridgeDefault(index - 1)))
  }
  out = out.replace('[[MEDITACION]]', (pieces.meditation ?? '').trim() || meditationFallback || `Lleva contigo esta semana el núcleo de ${ref}.`)
  out = out.replace('[[ORACION]]', (pieces.prayer ?? '').trim() || defaultPrayer(ref))
  return out
    .replace(/\[\[[A-ZÑ ]+\d*\]\]/g, '')
    .replace(/\[([^\]\n]{14,180})\]/g, (match, inner) => (inner.includes('·') ? match : inner))
}

/** Citas ancladas por código al final del documento (nunca dependen de la IA). */
function withAnchoredSources(markdown: string, dossier: Dossier): string {
  const byModule = new Map<string, string[]>()
  for (const citation of dossier.citations) {
    const list = byModule.get(citation.module) ?? []
    if (!list.includes(citation.entry)) list.push(citation.entry)
    byModule.set(citation.module, list)
  }
  if (!byModule.size || markdown.includes('## Fuentes ancladas')) return markdown
  const sources = ['', '## Fuentes ancladas', '']
  for (const [module, entries] of byModule) {
    sources.push(`- [${module} · ${entries.slice(0, 4).join(' · ')}${entries.length > 4 ? ' …' : ''}]`)
  }
  return `${markdown.trimEnd()}\n${sources.join('\n')}`
}

/* ----------------------------------------------------------------- entrada */

const QUERY_STOP = new Set([
  'sobre', 'hablar', 'dijo', 'quiere', 'hacer', 'predicar', 'sermon', 'estudio',
  'pasaje', 'texto', 'detalle', 'mensaje', 'sense'
])

export interface PassageHint {
  book: string
  chapter: number
  verse?: number
}

export function queryTokensOf(query: string): string[] {
  return [...new Set(
    query
      .toLowerCase()
      .split(/[^\p{L}]+/u)
      .filter((word) => word.length >= 4 && !QUERY_STOP.has(word))
  )].sort((a, b) => b.length - a.length)
}

/** Plegado sin acentos para el mapa tematico (amor=amor). */
function foldAccents(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/** Mapa tematico canonico (codigo, 0 tokens): la peticion por TEMA no se
 * resuelve buscando la palabra suelta en la Biblia — "el amor de jesus"
 * encontraba Genesis 18:24 (por la palabra "amor") y el sermon hablaba
 * de Sodoma para siempre. Aqui cada tema apunta a su pasaje canónico. */
const TEMA_PASAJES: Array<{ clave: RegExp; ref: string }> = [
  { clave: /\bamor\b/, ref: 'Juan 15:12' },
  { clave: /\boracion\b|\borar\b/, ref: 'Mateo 6:9' },
  { clave: /\bfe\b|\bcreer\b/, ref: 'Hebreos 11:1' },
  { clave: /\bgracia\b/, ref: 'Efesios 2:8' },
  { clave: /\besperanza\b/, ref: 'Romanos 15:13' },
  { clave: /\bperdon\b|\bperdonar\b/, ref: 'Mateo 6:14' },
  { clave: /\bpaz\b/, ref: 'Juan 14:27' },
  { clave: /\bansiedad\b|\bafan\b|\binquietud\b|\bestres\b/, ref: 'Filipenses 4:6' },
  { clave: /\btemor\b|\bmiedo\b|\bangustia\b/, ref: 'Isaias 41:10' },
  { clave: /\bcruz\b|\bcrucificado\b/, ref: '1 Corintios 1:18' },
  { clave: /\bredencion\b|\brescatado\b/, ref: 'Efesios 1:7' },
  { clave: /\bespiritu santo\b|\bel espiritu\b/, ref: 'Gálatas 5:22' },
  { clave: /\bsantidad\b|\bsanto\b|\bsagrado\b/, ref: '1 Pedro 1:15' },
  { clave: /\bservicio\b|\bservir\b|\bministro\b/, ref: 'Marcos 10:45' },
  { clave: /\bgenerosidad\b|\blimosna\b|\bdar\b|\bdiezmo\b|\bofrenda\b/, ref: '2 Corintios 9:7' },
  { clave: /\bevangelio\b|\bmision\b|\bmisionero\b/, ref: 'Romanos 1:16' },
  { clave: /\bmatrimonio\b|\bmarido\b|\bmatrimonio\b|\besposa\b/, ref: 'Efesios 5:25' },
  { clave: /\bfamilia\b|\bhijos\b|\bpadres\b|\bhogar\b/, ref: 'Proverbios 22:6' },
  { clave: /\btrabajo\b|\btrabajar\b|\bempleo\b/, ref: 'Colosenses 3:23' },
  { clave: /\bduelo\b|\bmuerte\b|\bmuerto\b|\bluto\b|\bfallecido\b/, ref: '1 Tesalonicenses 4:13' },
  { clave: /\benfermedad\b|\benfermo\b|\bsanidad\b|\bsanar\b|\bcuracion\b/, ref: 'Santiago 5:14' },
  { clave: /\btentacion\b|\bprobar\b|\bcaida\b/, ref: '1 Corintios 10:13' },
  { clave: /\barrepentimiento\b|\barrepentirse\b/, ref: 'Hechos 3:19' },
  { clave: /\bpecado\b|\bpecador\b/, ref: 'Romanos 3:23' },
  { clave: /\bconsolacion\b|\baliento\b|\banimar\b|\bdebilidad\b|\bdescanso\b/, ref: 'Isaias 40:31' },
  { clave: /\bsabiduria\b/, ref: 'Santiago 1:5' },
  { clave: /\balegria\b|\bgozo\b|\bregocijo\b/, ref: 'Filipenses 4:4' },
  { clave: /\biglesia\b|\bcuerpo\b|\bcomunidad\b/, ref: '1 Corintios 12:12' },
  { clave: /\bbautismo\b|\bbautizar\b/, ref: 'Romanos 6:3' },
  { clave: /\bcomunion\b|\bhermanos\b|\bfraternidad\b/, ref: 'Hechos 2:42' },
  { clave: /\bidolatria\b|\bidolo\b|\bdinero\b|\briqueza\b|\bcodicia\b/, ref: 'Mateo 6:24' },
  { clave: /\bprosperidad\b|\bfuturo\b|\bproposito\b/, ref: 'Jeremias 29:11' },
  { clave: /\bnacimiento\b|\bnacer de nuevo\b|\bregeneracion\b/, ref: 'Juan 3:3' },
  { clave: /\bsegunda venida\b|\bregreso\b|\bvuelo\b|\bescatologia\b/, ref: '1 Tesalonicenses 4:16' },
  { clave: /\bjusticia\b|\bvenganza\b|\bfavoritismo\b/, ref: 'Romanos 12:19' },
  { clave: /\bhumildad\b|\bhumilde\b|\borgullo\b/, ref: 'Santiago 4:6' },
  { clave: /\bgratitud\b|\bgracias\b|\baccion de gracias\b/, ref: '1 Tesalonicenses 5:18' },
  { clave: /\bfidelidad\b|\bfiel\b|\bconstancia\b/, ref: 'Lamentaciones 3:22' },
  { clave: /\bliderazgo\b|\blider\b|\bapacentar\b/, ref: '1 Pedro 5:2' },
  { clave: /\bfruto\b/, ref: 'Juan 15:5' },
  { clave: /\bluz\b|\btestigo\b|\btestimonio\b/, ref: 'Mateo 5:14' }
]

/** Devuelve el pasaje canonico del tema si la peticion es tematica (sin
 * referencia explicita); undefined si no hay tema reconocido. */
export function pasajeDeTema(query: string): PassageHint | undefined {
  const folded = foldAccents(query)
  const hit = TEMA_PASAJES.find((entry) => entry.clave.test(folded))
  if (!hit) return undefined
  return parseReference(hit.ref) ?? undefined
}

/** Puntaje multi-palabra: gana el versiculo que cumple MAS palabras de la
 * consulta. Ej: "talita cumi niña mano" puntua Marcos 5:41 (4) sobre un
 * verso cualquiera con "hablar" (1). Empate: la palabra mas rara primero.
 * Con varias palabras se exige cumplir al menos DOS: una sola palabra comun
 * ("amor") no basta para anclar un pasaje ajeno al tema. */
export async function locatePassageByTokens(
  tokens: string[],
  _module: string,
  search: (query: string) => Promise<Array<SearchResult>>
): Promise<PassageHint | undefined> {
  if (!tokens.length) return undefined
  const perToken = new Map<string, Array<SearchResult>>()
  for (const word of tokens.slice(0, 8)) {
    let hits: Array<SearchResult> = []
    try {
      hits = (await search(word)) ?? []
    } catch {
      hits = []
    }
    if (hits.length) perToken.set(word, hits)
  }
  if (!perToken.size) return undefined
  const minScore = perToken.size > 1 ? 2 : 1
  let best: { hit: SearchResult; score: number } | null = null
  for (const [, hits] of perToken) {
    for (const hit of hits) {
      const text = (hit.text ?? '').toLowerCase()
      let score = 0
      for (const word of perToken.keys()) {
        if (text.includes(word)) score += 1
      }
      if (score < minScore) continue
      if (!best || score > best.score) best = { hit, score }
    }
  }
  if (!best) return undefined
  return {
    book: best.hit.book,
    chapter: best.hit.chapter,
    verse: best.hit.verse || undefined
  }
}



export async function runCreator(
  ctx: AssistantContext,
  kind: CreatorKind,
  query: string,
  personaId: string,
  onStep?: AssistantStepReporter,
  onProgress?: MineProgressReporter
): Promise<AssistantResult> {
  const trimmed = query.trim()
  if (!trimmed) return { markdown: '', passages: [], aiUsed: false, aiMs: 0 }

  let aiMs = 0

  /** Sub-agente de intención (0 tokens): interpreta la frase palabra por
   * palabra y la convierte en "conexión con la petición" para toda la voz. */
  onStep?.('intent')
  const intent: IntentProfile = buildIntent(trimmed, kind)

  /** Localizador por texto: los resultados se PUNTUAN por cuantas palabras de
   * la consulta cumple cada versiculo (la frase real gana sobre palabras
   * comunes sueltas). Devuelve la ubicacion con mejor puntaje. */
  const locatePassage = async (): Promise<PassageHint | undefined> => {
    const direct = parseReference(trimmed)
    if (direct) return direct
    // Tema reconocido => pasaje canonico del mapa (jamás la palabra suelta
    // que topa con el primer verso que la contiene).
    const porTema = pasajeDeTema(trimmed)
    if (porTema) return porTema
    const terms = intent.searchTerms.length ? intent.searchTerms : queryTokensOf(trimmed)
    const bibles = [
      ...(ctx.settings.priorityModules ?? []).filter((name) =>
        ctx.modules.some((m) => m.name === name && m.category === 'Bible')
      ),
      ...ctx.modules.filter((m) => m.category === 'Bible').map((m) => m.name)
    ].slice(0, 2)
    for (const bibleName of bibles) {
      const found = await locatePassageByTokens(terms, bibleName, async (query) =>
        api.bible.search({ query, modules: [bibleName], limit: 60 })
      )
      if (found) return found
    }
    return undefined
  }

  onStep?.('locate')
  const located = await locatePassage()
  const directRef = parseReference(trimmed)
  onStep?.('dossier')
  const dossier = await buildDossier(
    apiHook({
      modules: ctx.modules,
      locale: ctx.locale,
      priorityModules: ctx.settings.priorityModules ?? [],
      selectedModule: ''
    }),
    kind,
    intent.searchTerms.length && !directRef ? intent.searchTerms.slice(0, 4).join(' ') : trimmed,
    located && !directRef ? located : undefined,
    onProgress
  )

  const passages: AssistantPassage[] = dossier.citations
    .filter((citation) => citation.kind === 'texto')
    .map((citation) => ({ ref: citation.entry, module: citation.module, text: '' }))

  const persona = getPersona(personaId)
  onStep?.('compose')
  const local = composeFromDossier(kind, ctx, trimmed, dossier, persona)

  const language = ctx.locale === 'en' ? 'English' : ctx.locale === 'pt' ? 'Portuguese' : 'Spanish'
  const citationsData = { citations: dossier.citations, dossierChars: dossier.chars }

  // Modo economia (default): AST del sermón construido por codigo
  // (buildSermonDocument) y la IA solo llena los slots de voz.
  if (kind === 'crearsermon' && !ctx.settings.deepSermon) {
    const doc = buildSermonDocument(dossier, persona as unknown as { id: string; name: string; style: string }, trimmed, intent)
    if (!ctx.settings.aiEnabled) {
      return {
        markdown: renderSermon(doc),
        passages,
        aiUsed: false,
        aiMs,
        sermonDoc: doc,
        notice: 'Sermón ensamblado con tus módulos, listo para predicar (sin redacción del modelo).',
        ...citationsData
      }
    }
    try {
      const datosBrief = [...dossier.sections
        .filter((x) => ['geografia', 'caso', 'historico'].includes(x.kind))
        .flatMap((x) => x.entries)].slice(0, 6).map((entry) => shortEntry(entry, 170))
      const skeletonForAi = renderSermon(doc)
      const ask = [
        personaPrompt(persona),
        `Regla de voz obligatoria: ${personaDirective(persona)}`,
        `Forma: ${PERSONA_PROFILE[persona.id]?.shape ?? 'expositiva'}. Frases típicas del orador (tono, no copiar literal): ${PERSONA_PROFILE[persona.id]?.phrases.join(' | ') ?? ''}`,
        '',
        'CONEXIÓN CON LA PETICIÓN (atendida de verdad: es lo que pidió el usuario):',
        ...intentBlock(intent),
        '',
        'LECTURA DE LA FRASE COMPLETA: tu frase no es solo una palabra o un versículo: cada tema conexo, la audiencia declarada y cada palabra plena de la petición deben notarse en el sermón. Atiende TODOS los temas listados (el primero manda, los conexos se tejen en puentes e ilustraciones); si hay audiencia, háblale a ella de tú a tú.',
        '',
        'TONO OBLIGATORIO: cálido, pastoral y cercano, de tú a tú. En el gancho e intro reconoce la emoción o la necesidad de quien escucha; en cada puente acércalo a su semana real; meditación y oración con ternura. Cercanía concreta, sin frases infladas.',
        '',
        'PATRONES CITADOS (cómo lo abrió Jesús y lo hablaron Sus apóstoles; citas textuales verificadas — úsalas tal cual, con su referencia, si sirven a la voz):',
        ...(doc.aperturas.length ? doc.aperturas.map((line) => line.replace(/^> /, '')) : ['(sin patrón citado para este tema)']),
        '',
        'DATOS REALES ANCLADOS (úsalos tal cual en la intro o en un puente; son verificados, no inventes otros):',
        ...(datosBrief.length ? datosBrief : ['(sin datos disponibles para este pasaje)']),
        '',
        'REFERENCIA:',
        doc.ref,
        '',
        'ESQUELETO (estructura y evidencia ya garantizadas; no las reescribas):',
        skeletonForAi.length > 22000 ? `${skeletonForAi.slice(0, 22000)}…[truncado]` : skeletonForAi,
        '',
        'EXTENSION Y PROFUNDIDAD OBLIGATORIAS: desarrolla cada pieza hasta su tamano indicado (gancho 90-120 palabras; introduccion 8-12 frases; en CADA punto respira la evidencia anclada: de donde sale, que dice el texto, por que importa hoy; CADA puente 4-6 frases entrelazando la evidencia del punto, los temas conexos y la vida real de la audiencia; meditacion 150-220 palabras; oracion 8-12 lineas). Nunca resumas una seccion del esqueleto: si trae contexto, palabras originales, consenso o ilustraciones, NO LAS QUITES; tu voz se suma, no reemplaza. Responde completo; si te acercas al limite, redacta denso y sin adornos, no acortes secciones.',
        '',
        'Devuelve EXACTAMENTE el formato de marcadores del sistema.'
      ].join('\n')
      onStep?.('voice')
      const t0 = performance.now()
      const result = await api.ai.chat({
        messages: [
          { role: 'system', content: `${SNIPPET_SYSTEM}\n\nResponde en ${language}.` },
          { role: 'user', content: ask }
        ],
        temperature: 0.6,
        maxTokens: 8000
      })
      aiMs += performance.now() - t0
      const pieces = parseSnippets(result.text)
      // Piso de profundidad: una pieza de voz DEBIL no degrada el documento —
      // si el IA devuelve poco, se conserva el cuerpo determinista anclado.
      const masDenso = (ia: string | undefined, base: string | undefined, min: number): string => {
        const candidata = (ia ?? '').trim()
        if (candidata.length >= min) return candidata
        const caida = (base ?? '').trim()
        return caida.length >= min ? caida : candidata || caida
      }
      const voiced = {
        ...doc,
        gancho: { ...doc.gancho, text: masDenso(pieces.hook, doc.gancho.text, 260) },
        intro: { ...doc.intro, text: masDenso(pieces.intro, doc.intro.text, 420) },
        meditacion: { ...doc.meditacion, text: masDenso(pieces.meditation, doc.meditacion.text, 340) },
        oracion: { ...doc.oracion, text: masDenso(pieces.prayer, doc.oracion.text, 300) },
        puntos: doc.puntos.map((punto, index) => ({
          ...punto,
          bridge: { ...punto.bridge, text: masDenso(pieces.bridges[index], punto.bridge.text, 160) }
        }))
      }
      return {
        markdown: renderSermon(voiced),
        passages,
        aiUsed: true,
        aiMs,
        sermonDoc: voiced,
        notice: 'Estructura y fuentes garantizadas por código; se redactó la voz (gancho, intro, puentes, meditación y oración) en modo cercano (1 pasada corta).',
        ...citationsData
      }
    } catch (error) {
      return {
        markdown: renderSermon(doc),
        passages,
        aiUsed: false,
        aiMs,
        sermonDoc: doc,
        notice: `No te preocupes: te dejamos el sermón completo con texto guía. (Detalle: ${error instanceof Error ? error.message : String(error)})`,
        ...citationsData
      }
    }
  }

  if (!ctx.settings.aiEnabled) {
    return {
      markdown: [intentBlock(intent).join('\n'), '', local].join('\n'),
      passages,
      aiUsed: false,
      aiMs,
      ...citationsData
    }
  }

  try {
    const user = [
      personaPrompt(persona),
      addendum(kind),
      '',
      `Tema o pasaje solicitado: ${trimmed}`,
      'CONEXIÓN CON LA PETICIÓN (atendida de verdad: es lo que pidió el usuario):',
      ...intentBlock(intent),
      'TONO: cálido, pastoral y cercano; acércate con ternura a la necesidad detectada, sin inventar datos.',
      'PATRONES CITADOS (cómo lo abrió Jesús y lo hablaron Sus apóstoles; citas textuales verificadas — úsalas tal cual, con su referencia, si sirven a la voz):',
      ...patronesDeTemas(intent).map((line) => line.replace(/^> /, '')),
      '',
      'AUTOCHQUE antes de responder: cada numero Strong citado debe figurar en el DOSIER y cada cita biblica Libro C:V debe estar en el DOSIER o en el texto anclado; corrige o elimina lo que no conste.',
      '',
      'DOSSIER ANCLADO (recogido por sub-agentes de codigo; usalo como unica fuente):',
      dossierForPrompt(dossier)
    ]
      .filter(Boolean)
      .join('\n\n')

    onStep?.('voice')
    const t0 = performance.now()
    const result = await api.ai.chat({
      messages: [
        { role: 'system', content: `${MASTER_PROMPT}\n\nResponde en ${language}.` },
        { role: 'user', content: user }
      ],
      temperature: 0.55,
      maxTokens: 8000
    })
    aiMs += performance.now() - t0

    let markdown = result.text

    // Crítico de CÓDIGO (0 tokens): si la IA invento Strong o referencias sin ancla,
    // una unica pasada de reparacion dirigida (solo cuando hace falta).
    onStep?.('critic')
    const criticism = codeCritic(markdown, dossier)
    if (criticism.severe.length) {
      onStep?.('repair')
      try {
        const t1 = performance.now()
        const repair = await api.ai.chat({
          messages: [
            {
              role: 'system',
              content:
                'Repara SOLO los hallazgos listados, usando el dosier anclado como unica fuente: ' +
                'sustituye o elimina cada numero Strong y cada referencia biblica que no este anclada. ' +
                'No cambies nada mas del documento. Devuelve el documento completo corregido.'
            },
            {
              role: 'user',
              content: `HALLAZGOS:\n${criticism.severe
                .map((issue, index) => `${index + 1}) ${issue}`)
                .join('\n')}\n\nBORRADOR:\n\n${markdown}\n\nDOSSIER ANCLADO:\n\n${dossierForPrompt(dossier)}`
            }
          ],
          temperature: 0.4,
          maxTokens: 5000
        })
        aiMs += performance.now() - t1
        if (repair.text && repair.text.length > 200) markdown = repair.text
      } catch {
        // la reparacion es optativa: el borrador anclado sigue siendo utilizable
      }
    }

    if (ctx.settings.deepSermon) {
      // Pasada final (calidad): desarrolla el material del dosier que el borrador no uso.
      onStep?.('final')
      const pending = unusedDossierMaterial(markdown, dossier)
      const finalParts = [
        'BORRADOR:',
        markdown,
        '',
        pending.length
          ? `MATERIAL DEL DOSIER AUN NO USADO (desarrollalo en la seccion que corresponda):\n${pending
              .map((item, index) => `${index + 1}) ${item}`)
              .join('\n')}`
          : '',
        criticism.minor.length
          ? `POLISH:\n${criticism.minor.map((issue, index) => `${index + 1}) ${issue}`).join('\n')}`
          : ''
      ].filter(Boolean)
      const t2 = performance.now()
      const final = await api.ai.chat({
        messages: [
          {
            role: 'system',
            content: `${MASTER_PROMPT}\n\nResponde en ${language}. Tu trabajo es reescribir el borrador desarrollando profundamente el material sin usar y aplicando el pulido; secciones completas, nunca una frase suelta. No quites secciones ni reduzcas las citas ancladas. Atiende la frase completa del usuario: todos sus temas, su audiencia y sus palabras plenas se notan en el resultado. El resultado debe superar al borrador en profundidad y extension.`
          },
          { role: 'user', content: finalParts.join('\n\n') }
        ],
        temperature: 0.5,
        maxTokens: 12000
      })
      aiMs += performance.now() - t2
      markdown = final.text
    }

    // Citas ancladas SIEMPRE al final (por código, nunca depende de la IA).
    onStep?.('sources')
    markdown = withAnchoredSources(markdown, dossier)

    return {
      markdown: [intentBlock(intent).join('\n'), '', markdown].join('\n'),
      passages,
      aiUsed: true,
      aiMs,
      ...citationsData
    }
  } catch (error) {
    return {
      markdown: [intentBlock(intent).join('\n'), '', local].join('\n'),
      passages,
      aiUsed: false,
      aiMs,
      notice: `La IA no respondió; te dejamos el documento completo ensamblado con tus módulos. (Detalle: ${error instanceof Error ? error.message : String(error)})`,
      ...citationsData
    }
  }
}
