import { TOUCH } from './useMediaQuery'

/** Hand the player a copy of the estate. */
export async function saveFile(text: string): Promise<void> {
  const name = `grand-estate-${new Date().toISOString().slice(0, 10)}.json`
  const file = new File([text], name, { type: 'application/json' })
  // Phones save through the share sheet, because home screen apps cannot download.
  if (window.matchMedia(TOUCH).matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Give the browser time to start reading before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
