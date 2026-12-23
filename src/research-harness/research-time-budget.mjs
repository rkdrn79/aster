// A wall-clock budget for a read made of steps (the state brief): each step runs while time is
// left, a step still running when the budget ends is given up on (its fallback is used and its
// work is left to finish unheard), and every skipped step is named for a "truncated" note.

const GAVE_UP = Symbol('gave up')

export function timeBudget(ms, now = () => Date.now()) {
  const deadline = now() + Math.max(0, ms)
  const skipped = []
  return {
    skipped,
    left: () => Math.max(0, deadline - now()),
    /** `work()` when it finishes in time, else `fallback`; errors propagate as they would. */
    async step(label, work, fallback) {
      const left = deadline - now()
      if (left <= 0) {
        skipped.push(label)
        return fallback
      }
      let timer
      const late = new Promise((resolve) => {
        timer = setTimeout(() => resolve(GAVE_UP), left)
      })
      try {
        const result = await Promise.race([work(), late])
        if (result === GAVE_UP) {
          skipped.push(label)
          return fallback
        }
        return result
      } finally {
        clearTimeout(timer)
      }
    }
  }
}
