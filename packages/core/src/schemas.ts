import { z } from 'zod'

export const moduleCategorySchema = z.enum([
  'Bible',
  'Commentary',
  'Lexicon',
  'Dictionary',
  'GenBook',
  'Devotional',
  'Unknown'
])

export const installModuleSchema = z.object({
  name: z.string().min(1),
  repository: z.string().optional()
})

export const uninstallModuleSchema = z.object({
  name: z.string().min(1)
})

export const chapterRequestSchema = z.object({
  module: z.string().min(1),
  book: z.string().min(1),
  chapter: z.number().int().positive()
})

export const verseRequestSchema = chapterRequestSchema.extend({
  verse: z.number().int().positive()
})

export const searchRequestSchema = z.object({
  query: z.string().min(1),
  scope: z.enum(['all', 'ot', 'nt']).optional(),
  caseSensitive: z.boolean().optional(),
  wholeWord: z.boolean().optional(),
  phrase: z.boolean().optional(),
  modules: z.array(z.string()).optional(),
  limit: z.number().int().positive().optional()
})

export const compareRequestSchema = z.object({
  book: z.string().min(1),
  chapter: z.number().int().positive(),
  modules: z.array(z.string().min(1)).min(1)
})

export const dictLookupSchema = z.object({
  module: z.string().min(1),
  key: z.string().min(1)
})

export const dictEntriesSchema = z.object({
  module: z.string().min(1),
  prefix: z.string().optional()
})

export const strongsSchema = z.object({
  key: z.string().min(1)
})

export const suggestSchema = z.object({
  query: z.string().min(1),
  module: z.string().min(1),
  limit: z.number().int().positive().max(20).optional()
})

export const checkSpellingSchema = z.object({
  module: z.string().min(1),
  words: z.array(z.string().min(1)).min(1).max(400),
  limit: z.number().int().positive().max(6).optional()
})

export const coverageRequestSchema = z.object({
  book: z.string().min(1),
  chapter: z.number().int().positive()
})

export const dictCoverageSchema = z.object({
  term: z.string().min(1)
})

export const coalicionRequestSchema = z.object({
  consulta: z.string().min(1).max(400),
  limite: z.number().int().positive().max(6).optional()
})

export type CoalicionRequest = z.infer<typeof coalicionRequestSchema>

export type CoalicionItem = {
  titulo: string
  autores: string[]
  fecha: string
  temas: string[]
  url: string
  extracto: string
}

export const fullscreenSchema = z.object({
  value: z.boolean().optional()
})

export const zoomSchema = z.object({
  value: z.number().min(0.5).max(3).optional()
})

export const studyPaneKindSchema = z.enum(['bible', 'commentary', 'dictionary', 'book'])

export const studyTemplateSchema = z.enum(['completo', 'lectura', 'libros', 'investigar', 'custom'])

const paneFlags = <T extends z.ZodType>(value: T) =>
  z
    .object({
      bible: value.optional(),
      commentary: value.optional(),
      dictionary: value.optional(),
      book: value.optional()
    })
    .default({})

export const studyLayoutSchema = z.object({
  template: studyTemplateSchema.default('completo'),
  panes: z.array(studyPaneKindSchema).default(['bible', 'commentary', 'dictionary']),
  widths: z.array(z.number()).default([]),
  closed: z.array(studyPaneKindSchema).default([]),
  sync: paneFlags(z.boolean()),
  modules: paneFlags(z.string().min(1))
})

export const documentIdSchema = z.object({
  id: z.string().min(1)
})

export const documentCreateSchema = z.object({
  title: z.string().min(1),
  kind: z.enum(['free', 'sermon', 'study', 'devotional']).default('free'),
  content: z.string().optional()
})

export const documentSaveSchema = z.object({
  id: z.string().min(1),
  content: z.string(),
  title: z.string().optional()
})

export const customTemplateSectionSchema = z.object({
  id: z.string().min(1).max(40),
  heading: z.string().min(1).max(60),
  hint: z.string().max(200).optional()
})

export const customTemplateSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(80),
  kind: z.enum(['free', 'sermon', 'study', 'devotional']).default('free'),
  sections: z.array(customTemplateSectionSchema).max(40).default([])
})

export const templatesSettingsSchema = z
  .object({
    custom: z.array(customTemplateSchema).max(100).default([])
  })
  .default({ custom: [] })

export const settingsPatchSchema = z.object({
  theme: z.enum(['light', 'dark', 'sepia']).optional(),
  uiLocale: z.string().optional(),
  readingFont: z.string().optional(),
  writingFont: z.string().optional(),
  measure: z.number().int().positive().optional(),
  focusMode: z.enum(['off', 'sentence', 'paragraph']).optional(),
  typewriter: z.boolean().optional(),
  fontSize: z.number().positive().optional(),
  lineHeight: z.number().positive().optional(),
  priorityModules: z.array(z.string()).optional(),
  sidebarHidden: z.boolean().optional(),
  aiEnabled: z.boolean().optional(),
  aiBaseUrl: z.string().optional(),
  aiModel: z.string().optional(),
  aiApiKey: z.string().optional(),
  bibliotecaEnabled: z.boolean().optional(),
  showStrongs: z.boolean().optional(),
  lastRead: z
    .object({ book: z.string().min(1), chapter: z.number().int().positive() })
    .optional(),
  atlas: z
    .object({
      lon: z.number().min(-180).max(180).optional(),
      lat: z.number().min(-85).max(85).optional(),
      zoom: z.number().min(1).max(18).optional(),
      estilo: z.enum(['clasico', 'relieve', 'satelite', 'minimalista']).optional(),
      capas: z.record(z.string(), z.boolean()).optional(),
      panelAbierto: z.boolean().optional(),
      historial: z.array(z.string().max(120)).max(12).optional()
    })
    .optional(),
  deepSermon: z.boolean().optional(),
  translateLocale: z
    .string()
    .max(10)
    .regex(/^(off|[a-z]{2,3}(-[a-z]{2,8})?)$/, 'código de idioma inválido')
    .optional(),
  translateMotor: z.enum(['neural', 'nube']).optional(),
  translateWorkerUrl: z.string().max(300).optional(),
  study: studyLayoutSchema.optional(),
  templates: templatesSettingsSchema.optional()
})

export const presentationSaveSchema = z.object({
  name: z.string().min(1).max(120),
  base64: z.string().min(100)
})

export const translateRequestSchema = z.object({
  source: z.string().min(2).max(8),
  target: z.string().min(2).max(8),
  text: z.string().max(20_000)
})

export const translateBatchSchema = z.object({
  source: z.string().min(2).max(8),
  target: z.string().min(2).max(8),
  items: z.array(z.string().max(20_000)).max(900)
})

export const translatePairSchema = z.object({
  source: z.string().min(2).max(8),
  target: z.string().min(2).max(8)
})

export const versoRefSchema = z.object({
  lang: z.string().min(2).max(8),
  code: z.string().min(3).max(6),
  cap: z.number().int().positive().max(200),
  ver: z.number().int().positive().max(200)
})

export const versoBatchSchema = z.object({
  items: z.array(versoRefSchema).max(900)
})

export const versoResultadoSchema = z.object({
  texto: z.string(),
  nivel: z.enum(['verificado', 'experimental', 'original']),
  fuente: z.string().max(200).optional()
})

export const lenguaEstadoSchema = z.object({
  code: z.string().min(2).max(8),
  nombre: z.string().max(60),
  familia: z.string().max(80),
  alfabeto: z.string().max(400),
  motor: z.enum(['corpus', 'neural', 'pendiente']),
  versosCorpus: z.number().int().nonnegative(),
  glosario: z.number().int().nonnegative()
})

export const glosarioRequestSchema = z.object({
  lang: z.string().min(2).max(8)
})

export const glosarioParSchema = z.object({
  es: z.string().max(60),
  nat: z.string().max(60),
  peso: z.number()
})

export const licenciaLoginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(6).max(200)
})

export const comunidadPublicarSchema = z.object({
  titulo: z.string().min(3).max(120),
  nombre: z.string().min(2).max(80),
  iglesia: z.string().min(2).max(80),
  ciudad: z.string().min(2).max(80),
  pais: z.string().min(2).max(80),
  categoria: z.string().max(40).optional(),
  contexto: z.string().min(3).max(600),
  minutos: z.number().int().min(1).max(300),
  experiencia: z.string().max(600).optional(),
  texto: z.string().min(200).max(60000)
})

export const comunidadObtenerSchema = z.object({
  id: z.string().uuid()
})

export const comunidadLikeSchema = z.object({
  id: z.string().uuid()
})

export const comunidadComentarSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string().min(2).max(80),
  texto: z.string().min(2).max(1000)
})

export const comunidadSeguirSchema = z.object({
  autor: z.string().email().max(200)
})

export const oracionPublicarSchema = z.object({
  nombre: z.string().min(2).max(80),
  pais: z.string().min(2).max(80),
  peticion: z.string().min(10).max(3000),
  categoria: z.string().max(40).optional()
})

export const oracionLlamitaSchema = z.object({
  id: z.string().uuid()
})

export const oracionResponderSchema = z.object({
  id: z.string().uuid(),
  respuesta: z.string().min(10).max(3000)
})

export const oracionComentarSchema = z.object({
  id: z.string().uuid(),
  nombre: z.string().max(80).optional(),
  texto: z.string().min(2).max(1000)
})

export const oracionComentariosSchema = z.object({
  id: z.string().uuid()
})

export const aiChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string()
      })
    )
    .min(1),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional()
})

export type InstallModuleInput = z.infer<typeof installModuleSchema>
export type ChapterRequest = z.infer<typeof chapterRequestSchema>
export type VerseRequest = z.infer<typeof verseRequestSchema>
export type SearchRequest = z.infer<typeof searchRequestSchema>
export type CompareRequest = z.infer<typeof compareRequestSchema>
export const dictLemmaSchema = z.object({
  module: z.string(),
  lemma: z.string().min(1)
})
export const strongsOccurrencesSchema = z.object({
  code: z.string().min(2).max(8),
  limit: z.number().int().positive().max(2000).optional()
})

export const lexisTermSchema = z.object({
  strong: z.string().regex(/^[GH]\d{1,5}$/).optional(),
  texto: z.string().min(1).max(40).optional(),
  rasgos: z.array(z.string().min(1).max(24)).max(8).optional(),
  invertir: z.boolean().optional()
})

export const lexisSearchSchema = z.object({
  terminos: z.array(lexisTermSchema).min(1).max(4),
  alcance: z.enum(['todo', 'AT', 'NT']).default('todo'),
  libro: z.string().min(1).max(8).optional(),
  limite: z.number().int().positive().max(1000).optional()
})

export const lexisCollocationsSchema = z.object({
  strong: z.string().regex(/^[GH]\d{1,5}$/),
  limite: z.number().int().positive().max(60).optional()
})

export const lexisTokensSchema = z.object({
  book: z.string().min(1).max(8),
  chapter: z.number().int().positive()
})

export const atlasTodoSchema = z.object({
  testamento: z.enum(['all', 'ot', 'nt']).optional(),
  soloConfirmados: z.boolean().optional()
})

export const atlasSearchSchema = z.object({
  q: z.string().min(1).max(80),
  testamento: z.enum(['all', 'ot', 'nt']).optional(),
  limite: z.number().int().positive().max(24).optional()
})

export const atlasPlaceSchema = z.object({
  id: z.string().min(1).max(80)
})

export const atlasPasajeSchema = z.object({
  libro: z.string().min(1).max(8),
  capitulo: z.number().int().positive().max(150).optional()
})

export const atlasCercanosSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  lon: z.number().min(-180).max(180).optional(),
  lat: z.number().min(-85).max(85).optional(),
  km: z.number().positive().max(1500).optional(),
  limite: z.number().int().positive().max(24).optional()
})

export const atlasRegionSchema = z.object({
  region: z.string().min(1).max(80)
})

export type AtlasTodoInput = z.infer<typeof atlasTodoSchema>
export type AtlasSearchInput = z.infer<typeof atlasSearchSchema>
export type AtlasPlaceInput = z.infer<typeof atlasPlaceSchema>
export type AtlasPasajeInput = z.infer<typeof atlasPasajeSchema>
export type AtlasCercanosInput = z.infer<typeof atlasCercanosSchema>
export type AtlasRegionInput = z.infer<typeof atlasRegionSchema>

export type DictLookupInput = z.infer<typeof dictLookupSchema>
export type LexisSearchInput = z.infer<typeof lexisSearchSchema>
export type LexisCollocationsInput = z.infer<typeof lexisCollocationsSchema>
export type LexisTokensInput = z.infer<typeof lexisTokensSchema>
export type SettingsPatch = z.infer<typeof settingsPatchSchema>
export type AiChatInput = z.infer<typeof aiChatSchema>
export type FullscreenInput = z.infer<typeof fullscreenSchema>
export type ZoomInput = z.infer<typeof zoomSchema>
export type PresentationSaveInput = z.infer<typeof presentationSaveSchema>
export type TranslateRequestInput = z.infer<typeof translateRequestSchema>
export type TranslateBatchInput = z.infer<typeof translateBatchSchema>
export type TranslatePairInput = z.infer<typeof translatePairSchema>
export type VersoRef = z.infer<typeof versoRefSchema>
export type VersoBatchInput = z.infer<typeof versoBatchSchema>
export type VersoResultado = z.infer<typeof versoResultadoSchema>
export type LenguaEstado = z.infer<typeof lenguaEstadoSchema>
export type GlosarioRequest = z.infer<typeof glosarioRequestSchema>
export type GlosarioPar = z.infer<typeof glosarioParSchema>
