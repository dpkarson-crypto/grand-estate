export function money(amount: number): string {
  const n = Math.round(amount)
  return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US')}`
}

export function clock(seconds: number): string {
  const s = Math.floor(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${Math.floor((seconds % 1) * 10)}`
}
