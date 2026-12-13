// The course: holes on their own ground south of the driving range, played as real golf:
// everyone tees off, then whoever is farthest from the pin plays next, until all have holed out;
// then on to the next tee. Fewest strokes over the round wins. Plain numbers and rules only (no
// drawing), so it can be tested. The ground itself (coast, hills) is links.js.
//
// Game space as everywhere: x right of the range's tee, z downrange, metres. The course lies
// behind the range (z below −100): the sea to the east, the hills to the west.
import { YD } from './tuning.js'

import seaside from './courses/seaside.js'

/**
 * The course being played (courses/*.js: a course is only data). Live bindings: useCourse() swaps
 * them, and everything that reads them (here, links.js, terrain.js, scenery.js, the game) follows.
 * Seaside until another is picked.
 *   DEF        the course
 *   ALL_HOLES  all its holes: the ground is shaped by every one of them, whichever are played
 *   HOLES      the holes being played, in order: the route's (Seaside: the front 3, or all 9)
 *   LAND       its ground
 *   COURSE     { id, key (its bests' save key), name, route (its name, '' with only one), par }
 */
export let DEF = seaside
export let ALL_HOLES = seaside.holes
export let HOLES = seaside.holes
export let LAND = seaside.land
export let COURSE = { id: seaside.id, key: seaside.id, name: seaside.name, route: '', par: 0 }

/**
 * A course's routes: its own `routes` ({ id, name, holes: [indices], key? }), or every hole as one.
 * A route's bests are saved under its `key`: the course's id for a course with one route, else
 * `<id>-<route id>` unless it says otherwise (Seaside's front 3 keep the bests from before it had 9).
 */
export function routesOf(def) {
  const routes = def.routes ?? [{ id: 'all', name: '', holes: def.holes.map((_, i) => i), key: def.id }]
  return routes.map((r) => ({ ...r, key: r.key ?? `${def.id}-${r.id}`, par: r.holes.reduce((a, i) => a + def.holes[i].par, 0) }))
}

/** Play this course (a courses/*.js object), on one of its routes (its first by default), from now on. */
export function useCourse(def, routeId = null) {
  for (const h of def.holes) {
    // An uphill hole (a negative lift) has its green up the slope: it sits that high (links.js liftAt).
    h.green.raise = h.lift < 0 ? -h.lift : 0
    for (const e of h.sand) e.wobble ??= 1
    for (const e of h.water) e.wobble ??= 0.45
    for (const e of (h.patches ??= [])) e.wobble ??= 0.45
  }
  const routes = routesOf(def)
  const route = routes.find((r) => r.id === routeId) ?? routes[0]
  DEF = def
  ALL_HOLES = def.holes
  HOLES = route.holes.map((i) => def.holes[i])
  LAND = def.land
  COURSE = { id: def.id, key: route.key, name: def.name, route: route.name, routeId: route.id, par: route.par }
  return def
}
useCourse(seaside)

/**
 * A trap's edge isn't a plain oval: how far out it reaches (1 = the ellipse) in the direction
 * `a` (radians, in the ellipse's own axes). Lobes of 2, 3 and 5 to a turn, different for every trap.
 */
export function trapEdge(e, a) {
  const k = e.x * 0.37 + e.z * 0.61
  return 1 + (e.wobble ?? 0) * (0.17 * Math.sin(3 * a + k) + 0.09 * Math.sin(2 * a + k * 1.7) + 0.05 * Math.sin(5 * a + k * 0.6))
}

/** How far out of a trap (or any ellipse) a point is: < 1 inside. */
export function ellipseReach(x, z, e) {
  const a = ((e.rot ?? 0) * Math.PI) / 180
  const u = ((x - e.x) * Math.cos(a) + (z - e.z) * Math.sin(a)) / e.rx
  const v = (-(x - e.x) * Math.sin(a) + (z - e.z) * Math.cos(a)) / e.rz
  return Math.hypot(u, v) / (e.wobble ? trapEdge(e, Math.atan2(v, u)) : 1)
}

/** A trap's outline as n points in game space ({x, z}), pushed `grow` metres outward. */
export function trapOutline(e, n = 64, grow = 0) {
  const r = ((e.rot ?? 0) * Math.PI) / 180
  const pts = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const f = trapEdge(e, a)
    const u = (e.rx * f + grow) * Math.cos(a)
    const v = (e.rz * f + grow) * Math.sin(a)
    pts.push({ x: e.x + u * Math.cos(r) - v * Math.sin(r), z: e.z + u * Math.sin(r) + v * Math.cos(r) })
  }
  return pts
}

/** Distance (m) from a point to a line of points. */
export function distToLine(x, z, pts) {
  let best = Infinity
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t))
  }
  return best
}

/** Half the width of a mown fairway (m), and how far round a green its apron is mown (in reach). */
export const FAIRWAY_HALF = 16
/**
 * A hole's mown lines: its fairway, and its `alt` if it has one (a second fairway, 0.22.0: a split
 * fairway's other side, or a bail-out apron short of a hazard). Lies, ground and scenery use both.
 */
export const mownLines = (h) => [h.fairway, h.alt ?? []].filter((l) => l.length)
export const APRON = 1.75

/** A hole's length in yards, along its fairway from the tee to the pin (straight, on a par 3). */
export function holeYards(h) {
  const pts = h.fairway.length ? [...h.fairway.slice(0, -1), h.cup] : [h.tee, h.cup]
  let m = 0
  for (let i = 0; i + 1 < pts.length; i++) m += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z)
  return Math.round(m / YD)
}

/** After this many strokes on a hole, the ball is picked up. */
export const MAX_STROKES = 10

/** Yards from a point to the pin. */
export const yardsToPin = (p, cup) => Math.hypot(cup.x - p.x, cup.z - p.z) / YD

/** The name for a score on a hole: 'Hole in one!', 'Eagle!', 'Birdie!', 'Par', 'Bogey', '+3'… */
export function scoreName(strokes, par) {
  if (strokes === 1) return 'Hole in one!'
  const d = strokes - par
  return { [-3]: 'Albatross!', [-2]: 'Eagle!', [-1]: 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey', 3: 'Triple bogey' }[d] ?? (d < 0 ? `${d}` : `+${d}`)
}

/**
 * The club for this distance: the shortest one whose full carry gets there, so the bar's full
 * swing is about right (a wedge for anything inside its carry). clubs: CLUBS, longest first.
 */
export function clubFor(yards, clubs) {
  for (let i = clubs.length - 1; i >= 0; i--) if (clubs[i].carry >= yards - 5) return i
  return 0
}

/**
 * Who plays next: of the seats still playing (not holed out, still connected), whoever is farthest
 * from the pin; ties (everyone on the tee) go round in seat order after the one who just played.
 * Returns the seat index, or -1 when everyone has holed out.
 */
export function nextToPlay(seats, turn, cup, live = () => true) {
  const n = seats.length
  const after = (i) => (i - turn + n) % n || n
  const far = (s) => Math.hypot(cup.x - s.ball.x, cup.z - s.ball.z)
  const left = seats.map((s, i) => ({ s, i })).filter(({ s }) => !s.done && s.ball && live(s))
  if (!left.length) return -1
  left.sort((a, b) => far(b.s) - far(a.s) || after(a.i) - after(b.i))
  return left[0].i
}

/**
 * A seat's strokes over the round so far: the holes on its card, plus the hole being played
 * (a finished hole is on the card already).
 */
export const roundTotal = (s) => (s.card ?? []).reduce((a, x) => a + (x ?? 0), 0) + (s.done ? 0 : (s.strokes ?? 0))

/** How a round's total reads against par: 'Level par', '2 under', '3 over'. */
export function toPar(total, par = COURSE.par) {
  const d = total - par
  return d === 0 ? 'Level par' : d < 0 ? `${-d} under` : `${d} over`
}

/** The scoreboard: fewest strokes over the round first (ties keep seat order). */
export function courseStandings(seats) {
  return seats
    .map((s, i) => ({ s, i, total: roundTotal(s) }))
    .sort((a, b) => a.total - b.total || a.i - b.i)
    .map(({ s, total }) => ({ id: s.id, name: s.name, total }))
}
