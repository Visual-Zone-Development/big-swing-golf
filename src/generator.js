// Generated courses (0.20.0): a fresh, playable course from a place and a code. The code is the
// seed, so the same code always gives the same course on every machine, and friends can share it
// ("Course 4F7K"). Only Seaside's place so far: the holes are laid out on its own land (its coast,
// hills and beach), dressed like it, and played by its rules.
//
//   1. the pars       a believable mix for the length (3 holes: a par 3 and two 4s; 9: three 3s,
//                      five 4s and a 5, like Seaside's own nine), in whatever order fits the land
//   2. the layout     each hole's line in turn, from a short walk off the last green (the
//                      clubhouse for the first): a direction and a length for its par, straight or
//                      bending at drive distance. It has to sit on dry land well off the shore,
//                      inside the map, clear of the buildings and of the holes before it. Of the lines
//                      that fit, the ones whose green leaves the most ways out for the next hole are
//                      tried first; if the holes after one can't be laid, it backs up and tries
//                      another. Only geometry, so thousands of tries take a moment
//   3. the dressing   a green (its size, slope and humps), a cup on it, two greenside bunkers, a
//                      fairway bunker where drives land, and on some holes a pond short of the green
//   4. the check      every hole is played with the game's physics: the drive the game sets up
//                      (aimed and clubbed at its landing spot) must stay dry and find the fairway, a
//                      par 3's tee shot the green, and the approaches must reach the green in
//                      regulation. A hole that fails loses its pond, then its fairway bunker; if it
//                      still fails, the layout is thrown away and the next one tried
//   5. the course     a course like any other (courses/index.js): its id, name and bests are the
//                      code's; trees line the holes cut deepest through the hills
//
// Plain numbers and the game's own physics (flight.js, terrain.js), no drawing.
import { clubFor, COURSE, DEF, FAIRWAY_HALF, holeYards, useCourse } from './course.js'
import { beachWidth, linksHeight, shoreDistance } from './links.js'
import { greenReach } from './green.js'
import { lieAt } from './terrain.js'
import { strike } from './shot.js'
import { bearing } from './putting.js'
import { CLUBS, YD } from './tuning.js'
import seaside from './courses/seaside.js'

/** The code's letters: no 0/O, 1/I to mix up. Four of them: about a million courses. */
export const CODE_LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const CODE_LENGTH = 4

/** A seeded random number generator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A code's number (its seed). */
export function codeSeed(code) {
  return [...String(code).toUpperCase()].reduce((a, ch) => a * CODE_LETTERS.length + Math.max(0, CODE_LETTERS.indexOf(ch)), 0)
}
/** A fresh code (from any random source). */
export function randomCode(rand = Math.random) {
  return Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[Math.floor(rand() * CODE_LETTERS.length)]).join('')
}
/** Is this a code (four of the letters)? */
export const isCode = (code) => typeof code === 'string' && code.length === CODE_LENGTH && [...code].every((ch) => CODE_LETTERS.includes(ch))

/** What each par's holes are like: yards, and how often they bend. */
const PARS = {
  3: { yards: [120, 180], bend: 0 },
  4: { yards: [270, 370], bend: 0.6 },
  5: { yards: [450, 510], bend: 0.85 }
}
/** The map's edges (game space): the land Seaside's scenery covers, less a margin. */
const BOUNDS = { x0: -470, x1: 380, z0: -800, z1: -110 }
/** Seaside's buildings, kept clear of the holes (the clubhouse, the lighthouse): centre and room. */
const BUILDINGS = [
  { x: -140, z: -398, r: 28 },
  { x: 203, z: -236, r: 26 }
]
/** Where a round starts: by the clubhouse. */
const START = { x: -110, z: -380 }
/** A full drive lands this far out (m): where a bending hole bends. */
const DRIVE = 205

/** The pars for a round of n holes (3 or 9): which holes the layout picks from, in any order. */
const parsFor = (n) => (n === 3 ? [3, 4, 4] : [3, 3, 3, 4, 4, 4, 4, 4, 5])
/** The list without one of this par. */
const without = (pars, par) => pars.filter((p, i) => i !== pars.indexOf(par))

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
/** Distance from p to segment a–b. */
function toSegment(p, a, b) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}
/** A hole's line, tee to green, as points every 10 m (for fitting it on the land). */
function sample(line) {
  const pts = []
  for (let i = 0; i + 1 < line.length; i++) {
    const n = Math.ceil(dist(line[i], line[i + 1]) / 10)
    for (let k = 0; k < n; k++) pts.push({ x: line[i].x + ((line[i + 1].x - line[i].x) * k) / n, z: line[i].z + ((line[i + 1].z - line[i].z) * k) / n })
  }
  pts.push(line[line.length - 1])
  return pts
}

/**
 * Where a hole may go, on a 10 m grid over the map (built once, from the place's land): dry land
 * well off the shore (a fairway's width beyond the beach), clear of the buildings. And the land's
 * own height there, before any hole is cut through it (generateCourse builds the grids first), for
 * a par 3's tee shot, which flies over whatever lies between tee and green.
 */
let DRY = null
let RAW = null
const CELL = 10
const GRID_W = Math.ceil((BOUNDS.x1 - BOUNDS.x0) / CELL) + 1
const cell = (p) => Math.round((p.z - BOUNDS.z0) / CELL) * GRID_W + Math.round((p.x - BOUNDS.x0) / CELL)
function grids() {
  if (DRY) return
  const n = GRID_W * (Math.ceil((BOUNDS.z1 - BOUNDS.z0) / CELL) + 1)
  DRY = new Uint8Array(n)
  RAW = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const c = { x: BOUNDS.x0 + (i % GRID_W) * CELL, z: BOUNDS.z0 + Math.floor(i / GRID_W) * CELL }
    DRY[i] = shoreDistance(c.x, c.z) >= beachWidth(c.x, c.z) + FAIRWAY_HALF + 4 && BUILDINGS.every((b) => dist(c, b) >= b.r) ? 1 : 0
    RAW[i] = linksHeight(c.x, c.z)
  }
}
function dry(p) {
  if (p.x < BOUNDS.x0 || p.x > BOUNDS.x1 || p.z < BOUNDS.z0 || p.z > BOUNDS.z1) return false
  return DRY[cell(p)] === 1
}
/** Is the way clear for a par 3's tee shot: the land under it well below an iron's flight (a low arc, to be safe)? */
function clearFlight(pts) {
  return pts.every((p, i) => {
    const t = i / (pts.length - 1)
    return RAW[cell(p)] < 3 + 40 * t * (1 - t)
  })
}

/** How far apart two holes' lines keep (m): two fairways' half-widths and a strip of rough between. */
const APART = FAIRWAY_HALF * 2 + 6

/** Does this line fit: on dry land well off the shore, inside the map, clear of the holes before it? */
function fits(line, placed, par = 4) {
  const pts = sample(line)
  if (!pts.every(dry) || (par === 3 && !clearFlight(pts))) return false
  const tee = line[0]
  const last = placed[placed.length - 1]
  for (const h of placed) {
    const { box } = h
    for (const p of pts) {
      if (p.x < box.x0 || p.x > box.x1 || p.z < box.z0 || p.z > box.z1) continue
      // Near its own tee, the line may pass close to the hole just played (the walk off its green),
      // but not over its green.
      if (h === last && dist(p, tee) < 70) {
        if (Math.hypot((p.x - h.green.x) / (h.green.rx + 14), (p.z - h.green.z) / (h.green.rz + 14)) < 1) return false
        continue
      }
      for (let i = 0; i + 1 < h.pts.length; i++) if (toSegment(p, h.pts[i], h.pts[i + 1]) < APART) return false
    }
  }
  return true
}

/** A green at (x, z): its shape, its slope and a hump or two, from the hole's own random numbers. */
function makeGreen(x, z, rand) {
  const r = () => (rand() - 0.5) * 2
  return {
    x: Math.round(x),
    z: Math.round(z),
    rx: Math.round((12 + rand() * 1.5) * 10) / 10,
    rz: Math.round((11 + rand() * 1.2) * 10) / 10,
    fringe: 0.22,
    base: Math.round((0.3 + rand() * 0.15) * 100) / 100,
    tilt: [Math.round(r() * 12) / 1000, Math.round(r() * 12) / 1000],
    bumps: [
      { x: Math.round(r() * 4), z: Math.round(r() * 4), h: Math.round((0.1 + rand() * 0.06) * 100) / 100, r: 2.8 },
      { x: Math.round(r() * 4), z: Math.round(r() * 4), h: -Math.round((0.08 + rand() * 0.04) * 100) / 100, r: 2.8 }
    ]
  }
}

/** A hole's line from `from`, of this par: { par, tee, line, via }, or null if this try doesn't fit. */
function tryLine(par, from, placed, rand, n) {
  const P = PARS[par]
  const length = (P.yards[0] + rand() * (P.yards[1] - P.yards[0])) * YD
  const heading = rand() * Math.PI * 2
  const step = (p, a, d) => ({ x: Math.round(p.x + Math.sin(a) * d), z: Math.round(p.z + Math.cos(a) * d) })
  // The tee: a short walk from the last green (ahead, or off to one side of the way the hole goes).
  const tee = n === 0 ? { ...from } : step(from, heading + (rand() - 0.5) * 3, 32)
  const bends = rand() < P.bend
  const turn = (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.45) // radians: left or right
  let line
  let via = null
  if (bends) {
    const leg = Math.min(DRIVE + 15, length * 0.62)
    const corner = step(tee, heading, leg)
    line = [tee, corner, step(corner, heading + turn, length - leg)]
    via = step(tee, heading, Math.min(DRIVE, leg - 10))
  } else {
    line = [tee, step(tee, heading, length)]
    if (par > 3) via = step(tee, heading, Math.min(DRIVE, length - 110))
  }
  if (!fits(line, placed, par)) return null
  return { par, tee, line, via }
}

/** A laid line as the layout's later holes see it: its points (tee, bend, green), its green's room, a box round it. */
function asHole({ line }) {
  const xs = line.map((p) => p.x)
  const zs = line.map((p) => p.z)
  const end = line[line.length - 1]
  return {
    pts: line,
    green: { x: end.x, z: end.z, rx: 13.5, rz: 12.5 },
    box: { x0: Math.min(...xs) - APART, x1: Math.max(...xs) + APART, z0: Math.min(...zs) - APART, z1: Math.max(...zs) + APART }
  }
}

/** A laid line dressed as a hole: its green, cup, bunkers and maybe a pond. */
function dress({ par, tee, line, via }, rand) {
  const end = line[line.length - 1]
  const green = makeGreen(end.x, end.z, rand)
  const into = Math.atan2(end.x - line[line.length - 2].x, end.z - line[line.length - 2].z) // the line in to the green
  const side = (a, d) => ({ x: Math.round(end.x + Math.sin(into + a) * d), z: Math.round(end.z + Math.cos(into + a) * d) })
  const sand = []
  // Greenside: short of it to one side, and beyond it (or beside).
  const g1 = side(Math.PI * (0.75 + rand() * 0.15) * (rand() < 0.5 ? -1 : 1), green.rx + 7)
  const g2 = side((rand() - 0.5) * 0.6, green.rz + 7)
  sand.push({ x: g1.x, z: g1.z, rx: 6, rz: 4, rot: Math.round(rand() * 60 - 30) }, { x: g2.x, z: g2.z, rx: 5, rz: 4, rot: Math.round(rand() * 60 - 30) })
  // A fairway bunker where drives land, at the fairway's edge on one side.
  if (via) {
    const a = Math.atan2(via.x - tee.x, via.z - tee.z) + (rand() < 0.5 ? -1 : 1) * Math.PI * 0.5
    sand.push({ x: Math.round(via.x + Math.sin(a) * (FAIRWAY_HALF + 2)), z: Math.round(via.z + Math.cos(a) * (FAIRWAY_HALF + 2)), rx: 9, rz: 5.5, rot: Math.round((Math.atan2(via.z - tee.z, via.x - tee.x) * 180) / Math.PI), fairway: true })
  }
  // Sometimes a pond short of the green, to one side of the line in.
  const water = []
  if (rand() < 0.35) {
    const off = rand() < 0.5 ? -14 : 14
    water.push({ x: Math.round(end.x - Math.sin(into) * 38 + Math.sin(into + Math.PI / 2) * off), z: Math.round(end.z - Math.cos(into) * 38 + Math.cos(into + Math.PI / 2) * off), rx: 11, rz: 7, rot: Math.round(rand() * 180) })
  }
  return {
    name: '',
    par,
    tee,
    ...(via ? { via } : {}),
    fairway: par === 3 ? [] : line.map((p) => ({ x: p.x, z: p.z })),
    green,
    cup: { x: Math.round(green.x + (rand() - 0.5) * green.rx * 0.6), z: Math.round(green.z + (rand() - 0.5) * green.rz * 0.6) },
    sand,
    water
  }
}

/** How many ways out a hole's green leaves: of 12 headings, those a hole `len` m long could take from it. */
function room(h, placed, len) {
  let ways = 0
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const tee = { x: h.green.x + Math.sin(a) * 32, z: h.green.z + Math.cos(a) * 32 }
    if (fits([tee, { x: tee.x + Math.sin(a) * len, z: tee.z + Math.cos(a) * len }], placed)) ways++
  }
  return ways
}
/** Which par to try next, from those left: the long hole sooner (it needs the most room). */
function pickPar(left, rand) {
  const weights = left.map((p) => (p === 5 ? 4 : 1))
  let r = rand() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < left.length; i++) if ((r -= weights[i]) < 0) return left[i]
  return left[left.length - 1]
}

/** The hole, played: does the drive the game sets up stay dry and find the fairway, and the approaches the green? */
function playable(h) {
  const play = (from, to) => {
    const yd = dist(from, to) / YD
    const c = CLUBS[clubFor(yd, CLUBS)]
    return strike({ power: Math.min(1, (yd - 4) / c.carry), face: 0, path: 0 }, c, bearing(from, to), 'R', undefined, { from, cup: h.cup }).flight
  }
  const onGreen = (f) => f.holed || greenReach(f.rest.x, f.rest.z, h.green) < 1 + h.green.fringe + 0.35
  if (lieAt(h.cup.x, h.cup.z) !== 'green') return false
  for (const e of h.sand) if (lieAt(e.x, e.z) !== 'bunker') return false
  let f = play(h.tee, h.via ?? h.cup)
  if (f.water) return false
  if (h.par === 3) return onGreen(f)
  for (let shot = 2; shot <= h.par - 1 && !onGreen(f); shot++) {
    if (f.water || lieAt(f.rest.x, f.rest.z) !== 'fairway') return false
    f = play({ x: f.rest.x, z: f.rest.z }, h.cup)
  }
  return onGreen(f) && !f.water
}

/** Names from the place, in the hole's character. */
const WORDS = {
  3: ['Pebble Pitch', 'Gull Rock', 'Tide Pool', 'Shell Hop', 'Kite Hill', 'Starfish', 'Sandpiper'],
  4: ['Driftwood', 'Sea Breeze', 'Dune Run', 'Lantern Bend', 'Coral Way', 'Harbour Mile', 'Pine Point', 'Saltmarsh', 'Hilltop'],
  5: ['The Long Shore', 'Kingfisher', 'Far Horizon', 'Lighthouse Mile', 'The Marathon']
}

/**
 * A course from a code: `place` (only 'seaside' so far), `holes` (3 or 9). The same code and
 * length always give the same course. Returns a course (courses/index.js), with `generated:
 * { code, holes, tries }`. The course being played before is put back afterwards.
 */
export function generateCourse(code, holes = 9, place = 'seaside') {
  const was = { def: DEF, route: COURSE.routeId }
  const base = seaside
  const seed = codeSeed(code) * 31 + holes
  let tries = 0
  const shellDef = shell(code, holes, place, base)
  const fresh = () => ({ ...shellDef, dressing: { ...shellDef.dressing } })
  try {
    useCourse({ ...shellDef, holes: [] })
    grids()
    for (let attempt = 0; attempt < 400; attempt++) {
      const rand = rng(seed + attempt * 7919)
      const laid = layHoles(parsFor(holes), rand)
      if (!laid) continue
      const course = { ...fresh(), holes: laid.map((x) => x.hole) }
      useCourse(course)
      // Play every hole; one that fails loses its pond, then its fairway bunker, and is played again.
      const ok = course.holes.every((h) => {
        if (playable(h)) return true
        if (h.water.length) {
          h.water = []
          useCourse(course)
          if (playable(h)) return true
        }
        if (h.sand.some((e) => e.fairway)) {
          h.sand = h.sand.filter((e) => !e.fairway)
          useCourse(course)
          if (playable(h)) return true
        }
        return false
      })
      if (!ok) continue
      // Trees down each side of the holes cut deepest through the hills (scenery.js valleys).
      const deep = (h) => {
        const pts = sample([h.tee, ...h.fairway.slice(1, -1), h.green])
        return pts.reduce((a, p) => a + RAW[cell(p)], 0) / pts.length
      }
      course.dressing.valleys = course.holes.map((h, i) => ({ i, d: h.fairway.length ? deep(h) : 0 })).filter((v) => v.d > 6).sort((a, b) => b.d - a.d).slice(0, 2).map((v) => v.i)
      const used = new Set()
      for (const h of course.holes) {
        const names = WORDS[h.par].filter((w) => !used.has(w))
        h.name = names[Math.floor(rand() * names.length)]
        used.add(h.name)
        for (const e of h.sand) delete e.fairway
      }
      return { ...course, generated: { code, holes, tries } }
    }
    throw new Error(`no course from ${code}`)
  } finally {
    useCourse(was.def, was.route)
  }

  // Lay the next hole from `from` (of any par still to come: the layout picks what fits), then the
  // rest after it: a few lines that fit, the roomiest first; if the holes after one can't be laid,
  // back up and try the next. Up to 3000 tries a layout. Returns [{ hole, as }] (as: its line for the layout).
  function layHoles(pars, rand) {
    const budget = tries + 3000
    const go = (from, laid, left) => {
      if (!left.length) return laid
      const placed = laid.map((x) => x.as)
      const found = []
      for (let k = 0; k < 40 && found.length < 4 && tries < budget; k++) {
        tries++
        const l = tryLine(pickPar(left, rand), from, placed, rand, laid.length)
        if (!l) continue
        const as = asHole(l)
        // Room for the shortest of the holes still to come (straight; a bending one takes less).
        const next = without(left, l.par)
        found.push({ l, as, room: next.length ? room(as, [...placed, as], Math.min(...next.map((p) => PARS[p].yards[0])) * YD * 0.85) : 1 })
      }
      found.sort((a, b) => b.room - a.room)
      for (const { l, as, room: r } of found) {
        if (!r) continue
        const done = go(l.line[l.line.length - 1], [...laid, { hole: dress(l, rand), as }], without(left, l.par))
        if (done) return done
      }
      return null
    }
    return go({ ...START }, [], pars)
  }

}

/** Everything a generated course takes from its place: the land, its look, its rules. */
function shell(code, holes, place, base) {
  return {
    id: genId(code, holes, place),
    name: `Course ${code}`,
    icon: '🎲',
    color: '#c9721b',
    blurb: `${holes} holes laid out by the game on ${base.name}'s coast. Share the code ${code}: anyone who enters it plays this same course.`,
    land: base.land,
    dressing: { farTrees: true, palms: true, clubhouse: base.dressing.clubhouse, lighthouse: base.dressing.lighthouse }
  }
}

/** A generated course's id (its save key for bests): 'gen-seaside-4F7K-9'. */
export const genId = (code, holes, place = 'seaside') => `gen-${place}-${code}-${holes}`
/** A generated course's id as { place, code, holes }, or null for any other id. */
export function parseGenId(id) {
  const m = /^gen-([a-z]+)-([0-9A-Z]{4})-(3|9)$/.exec(String(id))
  return m && isCode(m[2]) ? { place: m[1], code: m[2], holes: Number(m[3]) } : null
}

/** Its par and each hole's yards, for a quick look. */
export const summary = (def) => ({ par: def.holes.reduce((a, h) => a + h.par, 0), yards: def.holes.map(holeYards) })
