const pool = new Uint32Array(512)
let used = pool.length

/** A number from 0 up to 1. */
export function random(): number {
  if (used === pool.length) {
    crypto.getRandomValues(pool)
    used = 0
  }
  return (pool[used++] ?? 0) / 2 ** 32
}
