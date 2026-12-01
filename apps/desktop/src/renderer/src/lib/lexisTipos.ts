/** Token de la ficha interlinear de Lexis (griego o hebreo). */
export interface TokenInterlinear {
  /** Palabra en el texto original (griego/hebreo). */
  original: string
  /** Glosa en español alineada palabra a palabra. */
  gloss: string
  /** Códigos Strong (G2443 / H430). */
  strongs: string[]
  /** Códigos morfológicos crudos (Robinson / e-Sword hebreo). */
  morfologia: string[]
  /** Transliteración (BHS la trae). */
  transliteracion?: string
  /** Referencias BDB/TWOT (solo BHS). */
  refs?: { bdb?: string; twot?: string }
}
