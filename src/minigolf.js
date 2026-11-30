// Mini golf: the pieces a toy hole is built from, and the ball's roll on them. A hole is plain
// data (minigolf-holes.js); placeHole() puts it in the world and gives it the functions the rest of
// the game asks of a putting surface (its height, where it is), and miniRoll() rolls a putt on it:
//
//   walls      round every hole and inside it: the ball bounces off at the mirrored angle, losing
//              some pace, and is moved in steps small enough that it never passes through one
//   ramps      the surface rises (or falls) along them; a ramp that ends in mid-air is a jump
//   levels     raised (or sunken) flat parts, reached by ramps
//   tunnels    in at one end, out at the other a moment later, a little slower
//   movers     a windmill whose blades block the way in turn, a sliding gate, a spinning bar: each
//              moves on the hole's fixed clock, so the same putt at the same moment does the same thing
//   sand       slows the ball hard
//   water      and off the hole: a penalty stroke, played again from where the putt was taken
//
// The roll is the putting green's (putting.js): the same friction, the slope's pull, the cup that
// draws in a slow ball and lets a fast one lip out or hop over. Plain numbers, no drawing.
// Game space as everywhere: x right of the range's tee, z downrange, metres; a hole's own numbers
// are metres from its origin, z toward the cup.
import { TUNING } from './tuning.js'
import { meetCup } from './putting.js'

const G_ACC = 9.81
/**
 * Where the holes sit: on a boardwalk deck on the range's right, by the beach huts, between the
 * 50- and 100-yard boards (each hole in turn, on the same spot: only the one being played is shown).
 */
export const MINI_ORIGIN = { x: 31, z: 50 }
/** The boardwalk's ground (game space): the range keeps its tufts, bushes and flowers off it. */
export const MINI_PARK = { x0: MINI_ORIGIN.x - 4.5, x1: MINI_ORIGIN.x + 4.5, z0: MINI_ORIGIN.z - 2, z1: MINI_ORIGIN.z + 16 }
export const inMiniPark = (x, z) => x > MINI_PARK.x0 && x < MINI_PARK.x1 && z > MINI_PARK.z0 && z < MINI_PARK.z1

const inPoly = (x, z, poly) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}
const inEllipse = (x, z, e) => {
  const a = ((e.rot ?? 0) * Math.PI) / 180
  const u = ((x - e.x) * Math.cos(a) + (z - e.z) * Math.sin(a)) / e.rx
  const v = (-(x - e.x) * Math.sin(a) + (z - e.z) * Math.cos(a)) / e.rz
  return u * u + v * v < 1
}
/** The point on segment a–b closest to (x, z). */
function closest(a, b, x, z) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return { x: a.x + dx * t, z: a.z + dz * t }
}
const unit = (deg) => ({ x: Math.sin((deg * Math.PI) / 180), z: Math.cos((deg * Math.PI) / 180) })

/**
 * A hole in the world, from its data. Adds `origin` to every point and returns the hole with:
 *   height(x, z): the surface (m, the ball's bottom), surface(x, z): 'green' on the hole, 'off'
 *   outside it, reach(x, z), and G: all of that as a stand-in green (green.js), so the putting
 *   code (the read, the camera, the cup, the golfer's stance) works on it as on any green;
 *   walls: segments { a, b, top } (top: the wall's top, m), split into short pieces so each piece's
 *   top follows the ramps under it.
 */
export function placeHole(def, origin = MINI_ORIGIN, M = TUNING.mini) {
  const P = (p) => ({ x: origin.x + p.x, z: origin.z + p.z })
  const poly = (pts) => pts.map(([x, z]) => [origin.x + x, origin.z + z])
  const base = def.base ?? M.base
  const outline = poly(def.outline)
  const levels = (def.levels ?? []).map((l) => ({ poly: poly(l.poly), h: l.h }))
  const ramps = (def.ramps ?? []).map((r) => ({ ...r, ...P(r), u: unit(r.dir) }))
  /** The surface's height (m) at (x, z): the base, any level, any ramp (ramps over levels). */
  function height(x, z) {
    let h = 0
    for (const l of levels) if (inPoly(x, z, l.poly)) h = l.h
    for (const r of ramps) {
      const dx = x - r.x
      const dz = z - r.z
      const along = dx * r.u.x + dz * r.u.z
      const across = dx * r.u.z - dz * r.u.x
      if (along >= 0 && along <= r.l && Math.abs(across) <= r.w / 2) h = r.h0 + ((r.h1 - r.h0) * along) / r.l
    }
    return base + h
  }
  const onHole = (x, z) => inPoly(x, z, outline)
  // Walls: the outline all round, and any inside it; cut into pieces no longer than `M.wallPiece`.
  const walls = []
  const addWall = (a, b) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(len / M.wallPiece))
    for (let i = 0; i < n; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
      const q = { x: a.x + ((b.x - a.x) * (i + 1)) / n, z: a.z + ((b.z - a.z) * (i + 1)) / n }
      // Its top: the highest surface within a ball's width either side, plus the wall's height.
      let top = -Infinity
      let bottom = Infinity
      for (let k = 0; k <= 4; k++) {
        const sx = p.x + ((q.x - p.x) * k) / 4
        const sz = p.z + ((q.z - p.z) * k) / 4
        const nx = (q.z - p.z) / (len / n || 1)
        const nz = -(q.x - p.x) / (len / n || 1)
        for (const s of [-0.12, 0.12]) {
          const h = height(sx + nx * s, sz + nz * s)
          top = Math.max(top, h)
          bottom = Math.min(bottom, h)
        }
      }
      walls.push({ a: p, b: q, top: top + M.wallH, bottom })
    }
  }
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]
    addWall({ x: p[0], z: p[1] }, { x: q[0], z: q[1] })
  })
  for (const line of def.walls ?? []) for (let i = 0; i + 1 < line.length; i++) addWall(P({ x: line[i][0], z: line[i][1] }), P({ x: line[i + 1][0], z: line[i + 1][1] }))
  const xs = outline.map((p) => p[0])
  const zs = outline.map((p) => p[1])
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }
  const H = {
    def,
    name: def.name,
    par: def.par,
    origin,
    base,
    outline,
    levels,
    ramps,
    walls,
    box,
    tee: P(def.tee),
    cup: P(def.cup),
    aim: def.aim ?? 0,
    range: def.range ?? M.range,
    sand: (def.sand ?? []).map((e) => ({ ...e, ...P(e) })),
    water: (def.water ?? []).map((e) => ({ ...e, ...P(e) })),
    tunnels: (def.tunnels ?? []).map((t) => ({ ...t, a: P(t.a), b: P(t.b), ua: unit(t.a.dir), ub: unit(t.b.dir), r: t.r ?? M.tunnelMouth })),
    movers: (def.movers ?? []).map((m) => ({ ...m, ...(m.x !== undefined ? P(m) : {}), ...(m.a ? { a: P(m.a), b: P(m.b) } : {}) })),
    props: (def.props ?? []).map((p) => ({ ...p, ...P(p) })), // what stands on it, for the look (a lighthouse)
    height,
    onHole,
    surface: (x, z) => (onHole(x, z) ? 'green' : 'off'),
    reach: (x, z) => (onHole(x, z) ? 0.5 : 2)
  }
  // As a green (green.js): its middle and half-sizes, for the golfers waiting beside it.
  // (Off the hole it's the range's ground, for the golfers waiting beside it.)
  H.G = { x: (box.x0 + box.x1) / 2, z: (box.z0 + box.z1) / 2, rx: (box.x1 - box.x0) / 2, rz: (box.z1 - box.z0) / 2, fringe: 0, base, mini: H, height: (x, z) => (onHole(x, z) ? height(x, z) : 0), surface: H.surface, reach: H.reach }
  return H
}

/** How far (m) a line from `from` at `dir` degrees runs before it meets a wall (for the aim line). */
export function toWall(H, from, dir, most = 12) {
  const u = unit(dir)
  let best = most
  for (const w of H.walls) {
    const ex = w.b.x - w.a.x
    const ez = w.b.z - w.a.z
    const den = u.x * ez - u.z * ex
    if (Math.abs(den) < 1e-9) continue
    const t = ((w.a.x - from.x) * ez - (w.a.z - from.z) * ex) / den
    const s = ((w.a.x - from.x) * u.z - (w.a.z - from.z) * u.x) / den
    if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t)
  }
  return best
}

/**
 * The moving obstacles at a moment of the hole's clock (seconds): a segment each that blocks the
 * ball right now, with how fast each point of it is moving ({ a, b, vel(p) → {x, z}, kind }), and
 * what the view needs to draw them (windmill: its blades' angle; gate: its centre; bar: its angle).
 */
export function moversAt(H, time) {
  return H.movers.map((m) => {
    const turn = time / m.period + (m.phase ?? 0)
    if (m.kind === 'windmill') {
      // Its blades turn about a hub over the opening; the way is shut while a blade hangs down.
      const angle = turn * Math.PI * 2
      const blades = m.blades ?? 4
      const step = (Math.PI * 2) / blades
      // Blade k points straight down when angle + k·step is a whole turn: how far the nearest one is from that.
      const fromDown = step / 2 - Math.abs((((angle % step) + step) % step) - step / 2)
      const shut = fromDown < ((m.shut ?? 16) * Math.PI) / 180
      const across = unit((m.dir ?? 0) + 90)
      const half = m.gap / 2 + 0.03
      return {
        kind: 'windmill',
        angle,
        shut,
        seg: shut ? { a: { x: m.x - across.x * half, z: m.z - across.z * half }, b: { x: m.x + across.x * half, z: m.z + across.z * half }, vel: () => ({ x: 0, z: 0 }) } : null
      }
    }
    if (m.kind === 'gate') {
      // Slides from a to b and back (centre positions), along its own length.
      const s = 0.5 - 0.5 * Math.cos(turn * Math.PI * 2)
      const ds = (Math.PI / m.period) * Math.sin(turn * Math.PI * 2)
      const c = { x: m.a.x + (m.b.x - m.a.x) * s, z: m.a.z + (m.b.z - m.a.z) * s }
      const L = Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z) || 1
      const u = { x: (m.b.x - m.a.x) / L, z: (m.b.z - m.a.z) / L }
      const v = { x: (m.b.x - m.a.x) * ds, z: (m.b.z - m.a.z) * ds }
      return { kind: 'gate', centre: c, seg: { a: { x: c.x - (u.x * m.len) / 2, z: c.z - (u.z * m.len) / 2 }, b: { x: c.x + (u.x * m.len) / 2, z: c.z + (u.z * m.len) / 2 }, vel: () => v } }
    }
    // A bar spinning about its middle.
    const angle = turn * Math.PI * 2
    const w = (Math.PI * 2) / m.period
    const u = { x: Math.sin(angle), z: Math.cos(angle) }
    const c = { x: m.x, z: m.z }
    return {
      kind: 'bar',
      angle,
      seg: {
        a: { x: c.x - (u.x * m.len) / 2, z: c.z - (u.z * m.len) / 2 },
        b: { x: c.x + (u.x * m.len) / 2, z: c.z + (u.z * m.len) / 2 },
        vel: (p) => {
          const s = (p.x - c.x) * u.x + (p.z - c.z) * u.z
          return { x: w * s * u.z, z: -w * s * u.x }
        }
      }
    }
  })
}

/**
 * Roll a putt on a mini golf hole: from {x, z}, dir degrees (0 = downrange, + right), speed m/s,
 * starting at `clock` on the hole's clock. Returns { points: [{t, x, y, z, hidden?}], rest, holed,
 * water, out, bounces: [{t, kind, speed}], lipped, hopped, length } (y is the ball's centre; hidden
 * while it's in a tunnel).
 */
export function miniRoll(H, from, dir, speed, clock = 0, P = TUNING.putting, M = TUNING.mini) {
  const r = TUNING.ball.radius
  const a = (dir * Math.PI) / 180
  let x = from.x
  let z = from.z
  let y = H.height(x, z) // the ball's bottom
  let vx = Math.sin(a) * speed
  let vz = Math.cos(a) * speed
  let vy = 0
  let air = false
  let t = 0
  let length = 0
  let holed = false
  let water = false
  let out = false
  let lipped = false
  let hopped = false
  let overCup = false
  const bounces = []
  const points = [{ t: 0, x, y: y + r, z }]
  const DT = 1 / 480
  const cup = H.cup
  /** Bounce off a segment if the ball touches it: mirrored off its face, less pace, pushed clear. */
  function hit(seg, kind, top = Infinity, thick = 0) {
    if (air && y > top) return
    const q = closest(seg.a, seg.b, x, z)
    let dx = x - q.x
    let dz = z - q.z
    let d = Math.hypot(dx, dz)
    const reach = r + thick // the ball meets the wall's face, half its thickness off its line
    if (d >= reach) return
    if (d < 1e-9) {
      // Dead on the line: back the way it came.
      const v = Math.hypot(vx, vz) || 1
      ;[dx, dz, d] = [-vx / v, -vz / v, 1]
    }
    const nx = dx / d
    const nz = dz / d
    const sv = seg.vel ? seg.vel(q) : { x: 0, z: 0 }
    let rx = vx - sv.x
    let rz = vz - sv.z
    const vn = rx * nx + rz * nz
    if (vn < 0) {
      const tx = rx - vn * nx
      const tz = rz - vn * nz
      rx = tx * M.slide - vn * M.bounce * nx
      rz = tz * M.slide - vn * M.bounce * nz
      vx = rx + sv.x
      vz = rz + sv.z
      if (-vn > 0.15) bounces.push({ t, kind, speed: -vn })
    }
    x = q.x + nx * (reach + 1e-4)
    z = q.z + nz * (reach + 1e-4)
  }
  let steps = 0
  outer: while (t < M.maxTime) {
    const v = Math.hypot(vx, vz)
    const n = Math.max(1, Math.ceil((v * DT) / (r * 0.35)))
    const h = DT / n
    for (let k = 0; k < n; k++) {
      if (!air) {
        // The slope's pull (5/7 of it, a rolling ball), the cup's draw near it, friction.
        const e = 0.02
        const gx = (H.height(x + e, z) - H.height(x - e, z)) / (2 * e)
        const gz = (H.height(x, z + e) - H.height(x, z - e)) / (2 * e)
        const pull = (5 / 7) * G_ACC
        let ax = -pull * gx
        let az = -pull * gz
        const toCup = Math.hypot(cup.x - x, cup.z - z)
        const sp = Math.hypot(vx, vz)
        if (toCup < P.pull.r && toCup > 1e-6 && sp < P.pull.speed) {
          const kk = (P.pull.acc * (1 - toCup / P.pull.r)) / toCup
          ax += (cup.x - x) * kk
          az += (cup.z - z) * kk
        }
        const f = M.roll * (H.sand.some((s) => inEllipse(x, z, s)) ? M.sandDrag : 1)
        if (sp < P.stop && Math.hypot(ax, az) < f) {
          vx = vz = 0
          break outer
        }
        const slow = sp > 1e-6 ? Math.min(sp, f * h) / sp : 0
        vx = vx - vx * slow + ax * h
        vz = vz - vz * slow + az * h
        const nx = x + vx * h
        const nz = z + vz * h
        const ny = H.height(nx, nz)
        const follow = (ny - y) / h // how fast it would have to rise or fall to stay on the surface
        if (follow < vy - G_ACC * h - M.launch) {
          // The surface drops away faster than the ball can fall (the end of a jump ramp): it flies.
          air = true
          x = nx
          z = nz
          y += vy * h
        } else {
          x = nx
          z = nz
          vy = follow
          y = ny
        }
      } else {
        vy -= G_ACC * h
        x += vx * h
        z += vz * h
        y += vy * h
        const g = H.height(x, z)
        if (y <= g) {
          // Down: it lands, losing some pace, and rolls on.
          y = g
          air = false
          bounces.push({ t, kind: 'land', speed: -vy })
          vy = 0
          vx *= M.landKeep
          vz *= M.landKeep
        }
      }
      // Walls, and whatever is moving right now.
      for (const w of H.walls) hit(w, 'wall', w.top, M.wallThick / 2)
      for (const m of moversAt(H, clock + t)) if (m.seg) hit(m.seg, m.kind, Infinity, M.toyThick / 2)
      t += h
      length += Math.hypot(vx, vz) * h
      if (air) continue
      // Off the hole (over a wall, off a jump) or in the water: a penalty.
      if (!H.onHole(x, z)) {
        out = true
        break outer
      }
      if (H.water.some((w) => inEllipse(x, z, w))) {
        water = true
        break outer
      }
      // A tunnel's mouth, moving into it: out of the other end a moment later.
      for (const tun of H.tunnels) {
        const sp = Math.hypot(vx, vz)
        if (Math.hypot(x - tun.a.x, z - tun.a.z) < tun.r && vx * tun.ua.x + vz * tun.ua.z > 0) {
          points.push({ t, x, y: y + r, z, hidden: true })
          const len = tun.len ?? Math.hypot(tun.b.x - tun.a.x, tun.b.z - tun.a.z)
          t += len / Math.max(sp, 0.6)
          const keep = Math.max(sp * M.tunnelKeep, M.tunnelMin)
          x = tun.b.x + tun.ub.x * (tun.r + r)
          z = tun.b.z + tun.ub.z * (tun.r + r)
          y = H.height(x, z)
          vx = tun.ub.x * keep
          vz = tun.ub.z * keep
          vy = 0
          points.push({ t, x, y: y + r, z, hidden: true })
          continue outer
        }
      }
      // The cup.
      const cx = x - cup.x
      const cz = z - cup.z
      if (Math.hypot(cx, cz) < P.cup && !overCup) {
        overCup = true
        const m = meetCup(cx, cz, vx, vz, P)
        if (m.holed) {
          holed = true
          break outer
        }
        lipped ||= m.lipped
        hopped ||= m.hopped
        ;[vx, vz] = [m.vx, m.vz]
      } else if (Math.hypot(cx, cz) >= P.cup) overCup = false
    }
    if (++steps % 4 === 0) points.push({ t, x, y: y + r, z })
  }
  if (holed) {
    const y0 = H.height(cup.x, cup.z) + r
    points.push({ t: t + 0.05, x: cup.x, y: y0 - r, z: cup.z }, { t: t + 0.15, x: cup.x, y: y0 - r * 2.5, z: cup.z })
    t += 0.15
  }
  const rest = holed ? points[points.length - 1] : { t, x, y: y + r, z }
  if (!holed) points.push(rest)
  return { points, rest, holed, water, out, lipped, hopped, bounces, length }
}
