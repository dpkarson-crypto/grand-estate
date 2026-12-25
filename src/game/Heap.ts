/** Small binary heap of values by priority. Plain arrays of numbers, so that long searches leave nothing to clean up. */
export class Heap {
  private readonly keys: number[] = []
  private readonly values: number[] = []

  get size(): number {
    return this.keys.length
  }

  clear(): void {
    this.keys.length = this.values.length = 0
  }

  push(priority: number, value: number): void {
    const { keys, values } = this
    let i = keys.length
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (keys[parent] <= priority) break
      keys[i] = keys[parent]
      values[i] = values[parent]
      i = parent
    }
    keys[i] = priority
    values[i] = value
  }

  /** The lowest priority waiting. */
  get least(): number {
    return this.keys[0]
  }

  /** Takes out the value with the lowest priority. */
  pop(): number {
    const { keys, values } = this
    const top = values[0]
    const key = keys.pop()!
    const value = values.pop()!
    const n = keys.length
    if (!n) return top
    let i = 0
    for (;;) {
      let child = i * 2 + 1
      if (child >= n) break
      if (child + 1 < n && keys[child + 1] < keys[child]) child++
      if (keys[child] >= key) break
      keys[i] = keys[child]
      values[i] = values[child]
      i = child
    }
    keys[i] = key
    values[i] = value
    return top
  }
}
