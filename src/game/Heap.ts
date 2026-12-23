/** Small binary heap of [priority, value] pairs. */
export class Heap {
  private readonly items: [number, number][] = []

  get size(): number {
    return this.items.length
  }

  push(priority: number, value: number): void {
    const a = this.items
    let i = a.push([priority, value]) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (a[parent][0] <= a[i][0]) break
      ;[a[parent], a[i]] = [a[i], a[parent]]
      i = parent
    }
  }

  pop(): [number, number] {
    const a = this.items
    const top = a[0]
    const last = a.pop()!
    if (a.length) {
      a[0] = last
      for (let i = 0; ; ) {
        let least = i
        for (const child of [i * 2 + 1, i * 2 + 2]) if (child < a.length && a[child][0] < a[least][0]) least = child
        if (least === i) break
        ;[a[least], a[i]] = [a[i], a[least]]
        i = least
      }
    }
    return top
  }
}
