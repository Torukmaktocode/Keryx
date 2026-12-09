import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import logo from '../assets/logo-keryx.png'

/**
 * Splash de arranque: muestra el logotipo con una entrada suave y un brillo
 * metálico, mientras suena la música de inicio. Tras ~2.4 s (o al hacer clic/
 * tecla) se desvanece y deja ver la app (Home).
 */
export function Intro({ onDone }: { onDone: () => void }): JSX.Element {
  const [saliendo, setSaliendo] = useState(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const puedeSaltar = useRef(false)

  useEffect(() => {
    let terminado = false
    let fade: number | undefined
    const finalizar = (): void => {
      if (terminado) return
      terminado = true
      setSaliendo(true)
      fade = window.setTimeout(() => onDoneRef.current(), 900)
    }
    const intentar = (): void => {
      if (puedeSaltar.current) finalizar()
    }
    const mostrar = window.setTimeout(() => {
      puedeSaltar.current = true
    }, 2000)
    const espera = window.setTimeout(finalizar, 9000)
    window.addEventListener('keydown', intentar)
    window.addEventListener('pointerdown', intentar)
    return () => {
      window.clearTimeout(mostrar)
      window.clearTimeout(espera)
      if (fade) window.clearTimeout(fade)
      window.removeEventListener('keydown', intentar)
      window.removeEventListener('pointerdown', intentar)
    }
  }, [])

  return (
    <div className={`intro-overlay${saliendo ? ' saliendo' : ''}`} aria-label="Keryx">
      <div className="intro-logo-wrap">
        <img className="intro-logo" src={logo} alt="Keryx — The Word. Everywhere." draggable={false} />
      </div>
    </div>
  )
}
