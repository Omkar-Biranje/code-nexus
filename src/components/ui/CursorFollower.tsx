import { useEffect, useRef } from 'react'

function CursorFollower() {
  const dotRef = useRef<HTMLSpanElement>(null)
  const ringRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const pointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!pointerQuery.matches || reducedMotionQuery.matches) return

    const dot = dotRef.current
    const ring = ringRef.current
    if (!dot || !ring) return

    let frame: number | null = null
    let pointerX = 0
    let pointerY = 0
    document.documentElement.classList.add('cnx-custom-cursor')

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      pointerX = event.clientX
      pointerY = event.clientY
      if (frame !== null) return
      frame = window.requestAnimationFrame(() => {
        const transform = `translate3d(${pointerX}px, ${pointerY}px, 0) translate(-50%, -50%)`
        dot.style.transform = transform
        ring.style.transform = transform
        dot.classList.add('cnx-cursor-visible')
        ring.classList.add('cnx-cursor-visible')
        frame = null
      })
    }

    const over = (event: PointerEvent) => {
      const target = event.target
      const interactive = target instanceof Element
        ? target.closest('a, button, input, textarea, select, [role="button"], label')
        : null
      ring.classList.toggle('cnx-cursor-interactive', Boolean(interactive))
    }

    const leave = () => {
      dot.classList.remove('cnx-cursor-visible')
      ring.classList.remove('cnx-cursor-visible', 'cnx-cursor-interactive')
    }

    document.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerover', over, { passive: true })
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      document.documentElement.classList.remove('cnx-custom-cursor')
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerover', over)
      document.documentElement.removeEventListener('pointerleave', leave)
    }
  }, [])

  return (
    <>
      <span ref={ringRef} className="cnx-cursor-ring" aria-hidden="true" />
      <span ref={dotRef} className="cnx-cursor-dot" aria-hidden="true" />
    </>
  )
}

export default CursorFollower
