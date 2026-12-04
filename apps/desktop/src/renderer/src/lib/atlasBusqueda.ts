/** Normaliza para buscar en el Atlas: mayusculas y sin acentos. */
export function normaliza(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
}
