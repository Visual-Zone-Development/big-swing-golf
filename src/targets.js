// Target challenge scoring: where the ball first lands (its carry) against the target greens.
// Each green has rings; the innermost ring the ball lands in scores its points times the green's
// multiplier (further greens are worth more). Missing every green scores nothing.
// Since 0.17.0 the game calls a green for every ball (calledOrder): landing on the called green
// scores its points times calledBonus as well; another green still scores, without the bonus.
import { TUNING, YD } from './tuning.js'

/**
 * @param p where the ball first landed ({ x, z } in metres)
 * @param called the called green's index, or -1 / undefined for none (any green, no bonus)
 * @returns {{ points, green: index | -1, ring: index | -1, name, called: boolean, miss: yards to the called green's middle (or the nearest green's) }}
 */
export function scoreLanding(p, T = TUNING.targets, called = -1) {
  const out = p.z / YD
  const side = p.x / YD
  const away = (g) => Math.hypot(out - g.yards, side - g.side)
  let best = { points: 0, green: -1, ring: -1, name: 'Missed', called: false, miss: Infinity }
  T.greens.forEach((g, gi) => {
    const d = away(g)
    best.miss = Math.min(best.miss, d)
    const ri = T.rings.findIndex((r) => d <= r.r)
    if (ri < 0) return
    const hit = gi === called
    const points = Math.round(T.rings[ri].points * g.mult * (hit ? (T.calledBonus ?? 1) : 1))
    if (hit || (points > best.points && !best.called)) best = { ...best, points, green: gi, ring: ri, name: T.rings[ri].name, called: hit }
  })
  if (called >= 0 && T.greens[called]) best.miss = away(T.greens[called])
  best.miss = Math.round(best.miss)
  return best
}

/** A small seeded random number generator (mulberry32): the same seed, the same numbers. */
function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Is this order fair to play: never the same green twice running, never three short or three long running? */
export function fairOrder(order, greens) {
  const n = greens
  const band = (i) => (i < n / 2 - 0.5 ? 'short' : i > n / 2 - 0.5 ? 'long' : 'middle')
  for (let i = 1; i < order.length; i++) {
    if (order[i] === order[i - 1]) return false
    if (i >= 2 && band(order[i]) !== 'middle' && band(order[i]) === band(order[i - 1]) && band(order[i]) === band(order[i - 2])) return false
  }
  return true
}

/**
 * The called target for every ball of a game: each green the same number of times (10 balls, 5
 * greens: twice each), shuffled by the seed into a fair order (see fairOrder). Every player in a
 * game gets the same order, so it's fair; a new game gets a new seed.
 */
export function calledOrder(seed, balls = TUNING.targets.balls, greens = TUNING.targets.greens.length) {
  const rand = seeded(seed)
  const pool = Array.from({ length: balls }, (_, i) => i % greens)
  for (let tries = 0; tries < 500; tries++) {
    const order = pool.slice()
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    if (fairOrder(order, greens)) return order
  }
  // Never needed in practice: short and long in turn.
  return pool.map((_, i) => (i % 2 ? greens - 1 - ((i >> 1) % greens) : (i >> 1) % greens))
}

/** The challenge's scoreboard: totals, best first (ties keep seat order). */
export function standings(seats) {
  return seats
    .map((s, i) => ({ s, i, total: s.shots.reduce((a, x) => a + (x.points ?? 0), 0) }))
    .sort((a, b) => b.total - a.total || a.i - b.i)
    .map(({ s, total }) => ({ id: s.id, name: s.name, total }))
}
