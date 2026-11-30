// A test player for mini golf holes (minigolf.js): it knows how far each spot is from the cup the
// way a ball has to go (round walls, up ramps but not up a step, down a drop, through a tunnel),
// and each stroke tries a fan of lines and paces and plays the one that holes it or leaves it
// nearest by that measure. If it can always hole out within the stroke limit, from the tee and from
// wherever random putts come to rest, no part of the hole traps a ball.
import { miniRoll } from '../src/minigolf.js'
import { TUNING } from '../src/tuning.js'

const CELL = 0.1

/** Distance to the cup (m, the way a ball must go) for any spot on the hole: Infinity where it can't get. */
export function pathField(H) {
  const M = TUNING.mini
  const r = TUNING.ball.radius + M.wallThick / 2
  const { x0, z0 } = H.box
  const nx = Math.ceil((H.box.x1 - x0) / CELL) + 1
  const nz = Math.ceil((H.box.z1 - z0) / CELL) + 1
  const at = (i, j) => ({ x: x0 + i * CELL, z: z0 + j * CELL })
  const inEllipse = (x, z, e) => ((x - e.x) / e.rx) ** 2 + ((z - e.z) / e.rz) ** 2 < 1
  const nearWall = (x, z) =>
    H.walls.some((w) => {
      const dx = w.b.x - w.a.x
      const dz = w.b.z - w.a.z
      const t = Math.max(0, Math.min(1, ((x - w.a.x) * dx + (z - w.a.z) * dz) / (dx * dx + dz * dz || 1)))
      return Math.hypot(x - w.a.x - dx * t, z - w.a.z - dz * t) < r
    })
  const ok = new Uint8Array(nx * nz)
  const h = new Float32Array(nx * nz)
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const p = at(i, j)
      const k = i * nz + j
      h[k] = H.height(p.x, p.z)
      ok[k] = H.onHole(p.x, p.z) && !nearWall(p.x, p.z) && !H.water.some((w) => inEllipse(p.x, p.z, w)) ? 1 : 0
    }
  }
  // Edges into each cell (reversed, for a search out from the cup): a step can't climb a ledge.
  const into = Array.from({ length: nx * nz }, () => [])
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const a = i * nz + j
      if (!ok[a]) continue
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue
          const [bi, bj] = [i + di, j + dj]
          if (bi < 0 || bj < 0 || bi >= nx || bj >= nz) continue
          const b = bi * nz + bj
          if (!ok[b] || h[b] - h[a] > 0.04) continue // a → b: no climbing a step
          into[b].push([a, Math.hypot(di, dj) * CELL])
        }
      }
    }
  }
  const cellOf = (p) => {
    const i = Math.round((p.x - x0) / CELL)
    const j = Math.round((p.z - z0) / CELL)
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : i * nz + j
  }
  for (const t of H.tunnels) {
    const exit = cellOf({ x: t.b.x + t.ub.x * (t.r + 0.1), z: t.b.z + t.ub.z * (t.r + 0.1) })
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const p = at(i, j)
        if (ok[i * nz + j] && Math.hypot(p.x - t.a.x, p.z - t.a.z) < t.r) into[exit].push([i * nz + j, 0.2])
      }
    }
  }
  // Out from the cup (a plain search: the grids are small).
  const dist = new Float64Array(nx * nz).fill(Infinity)
  const start = cellOf(H.cup)
  dist[start] = 0
  const queue = [start]
  while (queue.length) {
    let bi = 0
    for (let q = 1; q < queue.length; q++) if (dist[queue[q]] < dist[queue[bi]]) bi = q
    const c = queue.splice(bi, 1)[0]
    for (const [prev, w] of into[c]) {
      if (dist[c] + w < dist[prev]) {
        if (dist[prev] === Infinity) queue.push(prev)
        dist[prev] = dist[c] + w
      }
    }
  }
  return (p) => {
    const c = cellOf(p)
    if (c < 0) return Infinity
    // The nearest cell with a distance (a ball at rest against a wall sits just inside one that isn't).
    let best = dist[c]
    const nzc = nz
    const [ci, cj] = [Math.floor(c / nzc), c % nzc]
    for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) {
      const [i, j] = [ci + di, cj + dj]
      if (i >= 0 && j >= 0 && i < nx && j < nzc) best = Math.min(best, dist[i * nzc + j] + Math.hypot(di, dj) * CELL)
    }
    return best
  }
}

/**
 * Play a hole from `from` at the hole's `clock`: returns { strokes, holed, path: [rest spots] }.
 * Each stroke tries lines every `step` degrees at a few paces up to the hole's full bar.
 */
export function robotPlay(H, from, clock = 0, { field = pathField(H), step = 6, limit = TUNING.mini.strokes } = {}) {
  const vmax = Math.sqrt(2 * TUNING.mini.roll * H.range)
  let ball = { ...from }
  let t = clock
  const path = []
  for (let strokes = 1; strokes <= limit; strokes++) {
    let best = null
    for (let dir = -180; dir < 180; dir += step) {
      for (let k = 1; k <= 7; k++) {
        const v = (vmax * k) / 7
        const r = miniRoll(H, ball, dir, v, t)
        const score = r.holed ? -1 : r.water || r.out ? Infinity : field(r.rest)
        if (!best || score < best.score) best = { score, r }
        if (r.holed) break
      }
      if (best?.r.holed) break
    }
    if (best.r.holed) return { strokes, holed: true, path }
    if (best.score < Infinity) ball = { x: best.r.rest.x, z: best.r.rest.z }
    path.push(ball)
    t += best.r.rest.t + 1.5 // the next putt a moment after this one stops
  }
  return { strokes: limit, holed: false, path }
}
