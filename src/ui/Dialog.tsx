import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

interface Props {
  title: string
  icon?: ReactNode
  /** Fills most of the screen, for the Trophy Room. */
  large?: boolean
  /** Room for two or three columns. */
  wide?: boolean
  onClose: () => void
  children: ReactNode
}

/** A window over the game. Keys pressed in it never reach the game. */
export function Dialog({ title, icon, large, wide, onClose, children }: Props) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => before?.focus?.()
  }, [])
  return (
    <div
      className="absolute inset-0 z-10 grid place-items-center bg-pine/55 p-4 compact:p-2"
      style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))', paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') onClose()
        if (e.key !== 'Tab' || !box.current) return
        // Keep the focus inside.
        const all = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
        const edge = e.shiftKey ? all[0] : all.at(-1)
        if (document.activeElement === edge || document.activeElement === box.current) {
          e.preventDefault()
          ;(e.shiftKey ? all.at(-1) : all[0])?.focus()
        }
      }}
    >
      <section ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={`panel flex max-h-full min-h-0 w-full flex-col p-4 outline-none compact:p-3 ${large ? 'h-full max-w-6xl' : wide ? 'max-w-4xl' : 'max-w-xl'}`}>
        <header className="mb-3 flex items-center justify-between gap-3 compact:mb-2">
          <h2 className="flex items-center gap-2 text-xl font-semibold compact:text-lg">{icon}{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-m-1 grid size-11 place-items-center rounded-lg hover:bg-parchment"><X size={20} /></button>
        </header>
        {children}
      </section>
    </div>
  )
}
