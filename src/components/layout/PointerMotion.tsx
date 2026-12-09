import { useEffect, useRef } from 'react'

/**
 * A subtle cursor spotlight for mouse/trackpad users. It never replaces the
 * native cursor, ignores touch pointers, and is disabled for reduced motion.
 */
function PointerMotion() {
  const glowRef = useRef<HTMLSpanElement>(null)
  const dotRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!finePointer.matches || reducedMotion.matches) return

    let targetX = -500
    let targetY = -500
    let currentX = targetX
    let currentY = targetY
    let frame = 0

    const animate = () => {
      currentX += (targetX - currentX) * 0.22
      currentY += (targetY - currentY) * 0.22

      const glow = glowRef.current
      const dot = dotRef.current
      if (glow) glow.style.transform = `translate3d(${currentX - 190}px, ${currentY - 190}px, 0)`
      if (dot) dot.style.transform = `translate3d(${targetX - 4}px, ${targetY - 4}px, 0)`

      if (Math.abs(targetX - currentX) > 0.35 || Math.abs(targetY - currentY) > 0.35) {
        frame = window.requestAnimationFrame(animate)
      } else {
        frame = 0
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      targetX = event.clientX
      targetY = event.clientY
      if (glowRef.current) glowRef.current.style.opacity = '1'
      if (dotRef.current) dotRef.current.style.opacity = '1'
      if (!frame) frame = window.requestAnimationFrame(animate)
    }

    const hide = () => {
      if (glowRef.current) glowRef.current.style.opacity = '0'
      if (dotRef.current) dotRef.current.style.opacity = '0'
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('blur', hide)
    document.documentElement.addEventListener('pointerleave', hide)

    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('blur', hide)
      document.documentElement.removeEventListener('pointerleave', hide)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <>
      <span ref={glowRef} className="cnx-cursor-glow" aria-hidden="true" />
      <span ref={dotRef} className="cnx-cursor-dot" aria-hidden="true" />
    </>
  )
}

export default PointerMotion
