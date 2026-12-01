import type { MouseEvent as ReactMouseEvent } from 'react'

/** Claves Strong (G/H) dentro del HTML de un verso (data-strong="G26"). */
export const extractStrongs = (html: string): string[] => {
  const found = new Set<string>()
  for (const match of html.matchAll(/data-strong="([GH]\d{1,6})"/gi)) found.add(match[1].toUpperCase())
  return [...found]
}

/** Palabra bajo el cursor usando CaretPosition (barra/problemas de seleccion). */
export function wordUnderClick(event: ReactMouseEvent): string {
  const target = event.target as HTMLElement
  if (target.closest('w[data-strong]') || target.closest('.verse-num')) return ''
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  let node: Text | null = null
  let offset = 0
  if (doc.caretRangeFromPoint) {
    const range = doc.caretRangeFromPoint(event.clientX, event.clientY)
    if (range && range.startContainer.nodeType === Node.TEXT_NODE) {
      node = range.startContainer as Text
      offset = range.startOffset
    }
  } else if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(event.clientX, event.clientY)
    if (pos) {
      node = pos.offsetNode as Text
      offset = pos.offset
    }
  }
  if (!node) return ''
  const text = node.textContent ?? ''
  const before = text.slice(0, offset)
  const after = text.slice(offset)
  const head = before.match(/[\p{L}\p{N}'’áéíóúñÁÉÍÓÚÑüÜ-]+$/u)?.[0] ?? ''
  const tail = after.match(/^[\p{L}\p{N}'’áéíóúñÁÉÍÓÚÑüÜ-]+/u)?.[0] ?? ''
  return (head + tail).replace(/^['’\-—]+|['’\-—,.;:!?]+$/g, '')
}

/** Flash sutil sobre el elemento consultado: la palabra/Strong# responde al clic. */
export function pulseEl(el: Element | null | undefined): void {
  if (!el || !(el instanceof HTMLElement)) return
  el.classList.remove('pulse-word')
  void el.offsetWidth
  el.classList.add('pulse-word')
  window.setTimeout(() => el.classList.remove('pulse-word'), 900)
}
