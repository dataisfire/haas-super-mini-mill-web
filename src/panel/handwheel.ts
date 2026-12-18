// Accumulate unwrapped angle so zero crossings, partial detents and slow
// reversals give the same pulse count at any pointer update rate.
export class Handwheel {
  private last?: number
  private ticks = 0
  private emitted = 0
  move(x: number, y: number) {
    if (x * x + y * y < 0.16 * 0.16) {
      this.last = undefined
      return 0
    }
    const angle = Math.atan2(y, x)
    const diff = angle - (this.last ?? angle)
    this.last = angle
    this.ticks += (Math.atan2(Math.sin(diff), Math.cos(diff)) * 50) / Math.PI
    const next = Math.round(this.ticks)
    const n = next - this.emitted
    this.emitted = next
    return n || 0
  }
}
