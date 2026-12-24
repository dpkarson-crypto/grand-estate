import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/** One row of buttons that slides sideways by swipe, wheel or the arrows at its ends. */
export function Strip({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })

  useEffect(() => {
    const el = row.current!
    const look = () => {
      const [left, right] = [el.scrollLeft > 4, el.scrollLeft + el.clientWidth < el.scrollWidth - 4]
      setMore((was) => (was.left === left && was.right === right ? was : { left, right }))
    }
    // An ordinary mouse wheel only turns up and down.
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault()
      el.scrollLeft += e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY
    }
    // Start with the choice in force in sight.
    const chosen = [...el.querySelectorAll<HTMLElement>('[aria-pressed=true]')].pop()
    if (chosen) el.scrollLeft = chosen.offsetLeft + chosen.offsetWidth / 2 - el.clientWidth / 2
    look()
    const resized = new ResizeObserver(look)
    resized.observe(el)
    const changed = new MutationObserver(look)
    changed.observe(el, { childList: true, subtree: true, characterData: true })
    el.addEventListener('scroll', look, { passive: true })
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      resized.disconnect()
      changed.disconnect()
      el.removeEventListener('scroll', look)
      el.removeEventListener('wheel', wheel)
    }
  }, [])

  const slide = (way: number) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.7, behavior: 'smooth' })
  const arrow = 'absolute inset-y-0 z-10 flex w-9 items-center text-pine'
  return (
    <div className="relative min-w-0 max-w-full">
      <div ref={row} role="group" aria-label={label} className={`flex touch-pan-x items-center overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
        {children}
      </div>
      {more.left && (
        <button type="button" tabIndex={-1} aria-label={`Slide ${label} left`} onClick={() => slide(-1)} className={`${arrow} left-0 justify-start bg-linear-to-r from-cream from-55% to-transparent`}>
          <ChevronLeft size={20} strokeWidth={2.6} />
        </button>
      )}
      {more.right && (
        <button type="button" tabIndex={-1} aria-label={`Slide ${label} right`} onClick={() => slide(1)} className={`${arrow} right-0 justify-end bg-linear-to-l from-cream from-55% to-transparent`}>
          <ChevronRight size={20} strokeWidth={2.6} />
        </button>
      )}
    </div>
  )
}
