import { useSyncExternalStore } from 'react'

const isOn = () => document.fullscreenElement !== null
const subscribe = (changed: () => void) => {
  document.addEventListener('fullscreenchange', changed)
  return () => document.removeEventListener('fullscreenchange', changed)
}

/** iPhones give full screen only to games opened from the Home Screen. */
const isApple = /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installed = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches

/** What the full screen button does here: switch, explain the Home Screen, or not appear. */
export const FULL_SCREEN: 'switch' | 'explain' | 'none' = installed ? 'none' : document.fullscreenEnabled ? 'switch' : isApple ? 'explain' : 'none'

export const useFullScreen = (): boolean => useSyncExternalStore(subscribe, isOn)

type KeyLock = { lock?: (keys: string[]) => Promise<void>; unlock?: () => void }

export async function toggleFullScreen(): Promise<void> {
  if (FULL_SCREEN !== 'switch') return
  const { keyboard } = navigator as Navigator & { keyboard?: KeyLock }
  try {
    if (isOn()) {
      keyboard?.unlock?.()
      await document.exitFullscreen()
    } else {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      // Where allowed, Esc keeps its use in the game, and holding it leaves full screen.
      await keyboard?.lock?.(['Escape'])
    }
  } catch {
    // The browser refused, so the game stays as it was.
  }
}
