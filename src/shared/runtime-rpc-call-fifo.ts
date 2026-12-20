/** FIFO without repeated shifts: a head index, compacted once the consumed prefix dominates. Taken
 *  slots are cleared at once, so a finished call's inputs are never held by the queue. */
export class RuntimeRpcCallFifo<TCall> {
  private items: (TCall | undefined)[] = []
  private head = 0

  get size(): number {
    return this.items.length - this.head
  }

  push(call: TCall): void {
    this.items.push(call)
  }

  take(): TCall | undefined {
    if (this.head >= this.items.length) {
      return undefined
    }
    const call = this.items[this.head]
    this.items[this.head] = undefined
    this.head += 1
    if (this.head > 32 && this.head * 2 >= this.items.length) {
      this.items.splice(0, this.head)
      this.head = 0
    }
    return call
  }

  remove(call: TCall): boolean {
    const index = this.items.indexOf(call, this.head)
    if (index === -1) {
      return false
    }
    this.items.splice(index, 1)
    return true
  }
}
