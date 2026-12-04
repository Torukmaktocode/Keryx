import { rtaError, rtaOk, type Env } from './tipos'

const MAX_TEXTO = 20_000
const CODIGO = /^[a-zA-Z-]{2,8}$/

/** POST /trad — traduce vía Azure Translator F0. La clave vive SOLO en el
 * secret del Worker (env.AZURE_KEY, opcional env.AZURE_REGION); la app solo
 * conoce la URL del Worker. Responde el sobre {ok, data|error} de la casa. */
export async function manejarTrad(env: Env, req: Request): Promise<Response> {
  if (!env.AZURE_KEY) return rtaError('traduccion azure no configurada', 'sin_clave', 503)
  const cuerpo = (await req.json().catch(() => null)) as
    | { source?: unknown; target?: unknown; text?: unknown }
    | null
  const source = typeof cuerpo?.source === 'string' ? cuerpo.source : ''
  const target = typeof cuerpo?.target === 'string' ? cuerpo.target : ''
  const text = typeof cuerpo?.text === 'string' ? cuerpo.text : ''
  if (!CODIGO.test(source) || !CODIGO.test(target)) {
    return rtaError('idioma invalido', 'idioma', 400)
  }
  if (!text.trim() || text.length > MAX_TEXTO) {
    return rtaError('texto invalido', 'texto', 400)
  }
  const r = await fetch(
    'https://api.cognitive.microsofttranslator.com/translate?api-version=3.0' +
      `&from=${encodeURIComponent(source)}&to=${encodeURIComponent(target)}`,
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': env.AZURE_KEY,
        ...(env.AZURE_REGION ? { 'Ocp-Apim-Subscription-Region': env.AZURE_REGION } : {}),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify([{ text }])
    }
  )
  if (r.status === 429) return rtaError('cuota azure agotada', 'cuota', 429)
  if (!r.ok) return rtaError('azure rechazo la peticion', 'azure', 502)
  const datos = (await r.json().catch(() => null)) as Array<{ translations?: Array<{ text?: string }> }> | null
  const salida = datos?.[0]?.translations?.[0]?.text
  if (typeof salida !== 'string') return rtaError('azure sin texto', 'azure', 502)
  return rtaOk({ text: salida })
}
