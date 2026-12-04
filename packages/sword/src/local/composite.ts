import type {
  BookInfo,
  LexisCollocationsInput,
  LexisSearchInput,
  LexisSearchResult,
  LexisTokensInput,
  LexisVersoTokens,
  ModuleCoverage,
  Repository,
  SearchOptions,
  SearchResult,
  StrongsEntry,
  SwordModule,
  Verse
} from '@keryx/core'
import type { SwordProvider } from '../provider'

/** Combina varios proveedores (SWORD + e-Sword) en una sola interfaz. */
export class CompositeSwordProvider implements SwordProvider {
  readonly kind = 'local' as const
  readonly available = true

  constructor(private readonly providers: SwordProvider[]) {}

  async repositories(): Promise<Repository[]> {
    const lists = await Promise.all(this.providers.map((p) => p.repositories()))
    return lists.flat()
  }

  async listLocalModules(): Promise<SwordModule[]> {
    const lists = await Promise.all(this.providers.map((p) => p.listLocalModules()))
    return lists.flat().sort((a, b) => a.name.localeCompare(b.name))
  }

  async listRemoteModules(repository?: string): Promise<SwordModule[]> {
    const lists = await Promise.all(this.providers.map((p) => p.listRemoteModules(repository)))
    return lists.flat()
  }

  async installModule(name: string, repository?: string): Promise<void> {
    for (const provider of this.providers) {
      try {
        await provider.installModule(name, repository)
        return
      } catch {
        // prueba el siguiente
      }
    }
    throw new Error(`No se pudo instalar ${name}`)
  }

  async uninstallModule(name: string): Promise<void> {
    for (const provider of this.providers) {
      try {
        await provider.uninstallModule(name)
        return
      } catch {
        // prueba el siguiente
      }
    }
  }

  async getBooks(module?: string): Promise<BookInfo[]> {
    for (const provider of this.providers) {
      const books = await provider.getBooks(module ?? '')
      if (books.length) return books
    }
    return []
  }

  async getChapter(module: string, book: string, chapter: number): Promise<Verse[]> {
    for (const provider of this.providers) {
      const verses = await provider.getChapter(module, book, chapter)
      if (verses.length) return verses
    }
    return []
  }

  async getVerse(
    module: string,
    book: string,
    chapter: number,
    verse: number
  ): Promise<Verse | null> {
    for (const provider of this.providers) {
      const found = await provider.getVerse(module, book, chapter, verse)
      if (found) return found
    }
    return null
  }

  async commentaryVerses(module: string, book: string, chapter: number): Promise<number[]> {
    const lists = await Promise.all(this.providers.map((p) => p.commentaryVerses(module, book, chapter)))
    return [...new Set(lists.flat())].sort((a, b) => a - b)
  }

  async commentaryCoverage(book: string, chapter: number): Promise<ModuleCoverage[]> {
    const lists = await Promise.all(this.providers.map((p) => p.commentaryCoverage(book, chapter)))
    const merged = new Map<string, ModuleCoverage>()
    for (const item of lists.flat()) {
      const prev = merged.get(item.module)
      merged.set(item.module, prev ? { ...item, hits: Math.max(item.hits, prev.hits) } : item)
    }
    return [...merged.values()].sort(
      (a, b) => b.hits - a.hits || a.module.localeCompare(b.module)
    )
  }

  async dictCoverage(term: string): Promise<ModuleCoverage[]> {
    const lists = await Promise.all(this.providers.map((p) => p.dictCoverage(term)))
    const merged = new Map<string, ModuleCoverage>()
    for (const item of lists.flat()) merged.set(item.module, item)
    return [...merged.values()].sort((a, b) => a.module.localeCompare(b.module))
  }

  async lookupLemma(module: string, lemma: string): Promise<{ topic: string; definition: string } | null> {
    for (const provider of this.providers) {
      const result = await provider.lookupLemma(module, lemma)
      if (result) return result
    }
    return null
  }

  async strongsOccurrences(
    code: string,
    limit = 600
  ): Promise<Array<{ book: string; chapter: number; verse: number; word: string; morphology: string }>> {
    const lists = await Promise.all(this.providers.map((p) => p.strongsOccurrences(code, limit)))
    return lists.flat()
  }

  async search(options: SearchOptions): Promise<SearchResult[]> {
    const results: SearchResult[] = []
    for (const provider of this.providers) {
      results.push(...(await provider.search(options)))
    }
    return results.slice(0, options.limit ?? 200)
  }

  async searchCount(options: SearchOptions): Promise<number> {
    let total = 0
    for (const provider of this.providers) {
      try {
        total += await provider.searchCount(options)
      } catch {
        // ignora
      }
    }
    return total
  }

  async suggest(
    query: string,
    module: string,
    limit = 6
  ): Promise<Array<{ word: string; score: number }>> {
    for (const provider of this.providers) {
      try {
        const suggestions = await provider.suggest(query, module, limit)
        if (suggestions.length) return suggestions
      } catch {
        // prueba el siguiente
      }
    }
    return []
  }

  async checkSpelling(
    module: string,
    words: string[],
    limit = 3
  ): Promise<Array<{ word: string; known: boolean; suggestions: string[] }>> {
    for (const provider of this.providers) {
      try {
        const found = await provider.checkSpelling(module, words, limit)
        if (found.length || words.length) return found
      } catch {
        // prueba el siguiente
      }
    }
    return []
  }

  async lookupDict(module: string, key: string): Promise<string | null> {
    for (const provider of this.providers) {
      const entry = await provider.lookupDict(module, key)
      if (entry) return entry
    }
    return null
  }

  async dictEntries(module: string, prefix: string, limit = 400): Promise<Array<{ topic: string }>> {
    for (const provider of this.providers) {
      try {
        const entries = await provider.dictEntries(module, prefix, limit)
        if (entries.length) return entries
      } catch {
        // prueba el siguiente
      }
    }
    return []
  }

  async strongs(key: string): Promise<StrongsEntry | null> {
    for (const provider of this.providers) {
      const entry = await provider.strongs(key)
      if (entry) return entry
    }
    return null
  }

  async lexisSearch(input: LexisSearchInput): Promise<LexisSearchResult> {
    for (const provider of this.providers) {
      if (provider.lexisSearch) return await provider.lexisSearch(input)
    }
    return { total: 0, truncated: false, versos: [], ms: 0 }
  }

  async lexisCollocations(input: LexisCollocationsInput): Promise<Array<{ gloss: string; count: number }>> {
    for (const provider of this.providers) {
      if (provider.lexisCollocations) return await provider.lexisCollocations(input)
    }
    return []
  }

  async lexisTokens(input: LexisTokensInput): Promise<LexisVersoTokens[]> {
    for (const provider of this.providers) {
      if (provider.lexisTokens) return await provider.lexisTokens(input)
    }
    return []
  }
}
