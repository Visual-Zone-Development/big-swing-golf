// The course's own ground, south of the driving range, from the course being played (its `land`:
// on Seaside a stretch of coast with a headland and a bay, hills inland), with valleys mown through
// it for the holes. Plain numbers (no drawing), shared by the ball's physics and the scenery through
// terrain.js. Game space: x right of the range's tee, z downrange, metres; the course lies at z
// below about −80.
import { ALL_HOLES, APRON, DEF, distToLine, ellipseReach, FAIRWAY_HALF, LAND } from './course.js'
import { greenReach } from './green.js'

/** Where the range's ground gives way to the course's: all range above FROM, all course below TO. */
export const LINKS = { from: -55, to: -80 }

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The sea as a closed shape: the course's shore, closed far out to the east (cached per course). */
let seaFor = null
let SEA = []
const sea = () => {
  if (seaFor !== LAND) [seaFor, SEA] = [LAND, LAND.coast?.length ? [...LAND.coast, [1500, -1200], [1500, -40]] : []]
  return SEA
}

/** Signed distance (m) to the shore: positive on land, negative out at sea (no coast: all land). */
export function shoreDistance(x, z) {
  const COAST = LAND.coast ?? []
  const SEA = sea()
  if (!COAST.length) return Infinity
  let d = Infinity
  for (let i = 0; i + 1 < COAST.length; i++) {
    const [ax, az] = COAST[i]
    const [bx, bz] = COAST[i + 1]
    const dx = bx - ax
    const dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  let wet = false
  for (let i = 0, j = SEA.length - 1; i < SEA.length; j = i++) {
    const [xi, zi] = SEA[i]
    const [xj, zj] = SEA[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) wet = !wet
  }
  return wet ? -d : d
}

/** Gentle rolls everywhere off the mown ground: 0 to about 1.8 m. */
const rolls = (x, z) => 0.9 + 0.6 * Math.sin(x * 0.045 + z * 0.03) + 0.3 * Math.sin(z * 0.07 - x * 0.02 + 1)
/** The far hills that close the view, inland to the west and beyond the clubhouse to the south. */
const farHills = (x, z) => 14 + 6 * Math.sin(x * 0.021 + z * 0.013) + 4 * Math.sin(z * 0.029 - x * 0.017 + 1.3)

/**
 * How wide the beach is (m in from the shore): a narrow strip everywhere, opening out where the
 * course's land says (on Seaside, a proper beach at the head of the bay, before the second green).
 */
export function beachWidth(x, z) {
  const b = LAND.beach
  if (!b) return 7
  const bay = b.bay ? b.bay.w * Math.exp(-((x - b.bay.x) ** 2 + (z - b.bay.z) ** 2) / (2 * b.bay.r * b.bay.r)) : 0
  return b.width + bay
}

/**
 * How far (m) a point is from anything that has to lie flat: a fairway, a green and its apron, a
 * tee, a bunker or a pond. 0 on them.
 */
export function mownDistance(x, z) {
  let d = Infinity
  for (const h of ALL_HOLES) {
    if (h.fairway.length) d = Math.min(d, distToLine(x, z, h.fairway) - FAIRWAY_HALF)
    d = Math.min(d, (greenReach(x, z, h.green) - APRON) * Math.min(h.green.rx, h.green.rz))
    d = Math.min(d, Math.hypot(x - h.tee.x, z - h.tee.z) - 6)
    for (const e of [...h.sand, ...h.water, ...(h.patches ?? [])]) d = Math.min(d, (ellipseReach(x, z, e) - 1) * Math.min(e.rx, e.rz) - 2)
  }
  return Math.max(0, d)
}

/**
 * The course's land (m), without its greens: 0 on everything mown, rolling up into the hills away
 * from it, a strip of beach, then down under the sea.
 */
export function linksHeight(x, z) {
  const shore = shoreDistance(x, z)
  if (shore <= 0) return -0.6 - smooth(0, 5, -shore) * 0.9 - smooth(4, 60, -shore) * 3.4
  const open = smooth(2, 34, mownDistance(x, z)) // 0 on the mown ground, 1 well away from it
  let h = rolls(x, z) * (LAND.rolls ?? 0.7)
  for (const m of LAND.hills ?? []) {
    const e = Math.hypot((x - m.x) / m.rx, (z - m.z) / m.rz)
    if (e < 1) h += m.h * (1 - smooth(0.15, 1, e))
  }
  const far = LAND.farHills
  if (far) h += (smooth(far.west, far.west - 100, x) + smooth(far.south, far.south - 100, z)) * farHills(x, z)
  // Level by the shore, then the beach dips to the water's edge (never under anything mown).
  return h * open * smooth(6, 40, shore) - 0.6 * (1 - smooth(0, beachWidth(x, z), shore)) * smooth(0, 5, mownDistance(x, z)) + liftAt(x, z)
}

/**
 * A hole played downhill (its `lift`: how high its tee is, m): the mown ground falls from the tee to
 * level at the green, along the hole's line, and the land either side rises with it, easing off
 * over 30 m. Or uphill (a negative `lift`): the ground rises from the tee to the green, which sits
 * that high. 0 where no hole is lifted (Seaside).
 */
export function liftAt(x, z) {
  let best = 0
  for (const h of ALL_HOLES) {
    if (!h.lift) continue
    const line = [h.tee, ...h.fairway.slice(1, -1), { x: h.green.x, z: h.green.z }]
    let total = 0
    for (let i = 0; i + 1 < line.length; i++) total += Math.hypot(line[i + 1].x - line[i].x, line[i + 1].z - line[i].z)
    let walked = 0
    let near = { d: Infinity, along: 0 }
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]
      const b = line[i + 1]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const len = Math.hypot(dx, dz) || 1
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (len * len)))
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t)
      if (d < near.d) near = { d, along: walked + t * len }
      walked += len
    }
    // Downhill (lift > 0): level 30 m short of the green's middle, so the green and its apron sit
    // on the flat. Uphill (lift < 0): level at the tee, rising to full height 30 m short of the
    // green, which sits up there on the flat.
    const run = Math.min(1, near.along / Math.max(1, total - 30))
    const k = h.lift > 0 ? h.lift * (1 - run) : -h.lift * run
    const v = k * (1 - smooth(FAIRWAY_HALF + 6, FAIRWAY_HALF + 36, near.d))
    if (Math.abs(v) > Math.abs(best)) best = v
  }
  return best
}

/** Down in a pond (m, 0 outside): deep enough to be water, with a short bank. */
export function pondDip(x, z) {
  for (const h of ALL_HOLES) for (const e of h.water) {
    const r = ellipseReach(x, z, e)
    if (r < 1) return -3 * smooth(1, 0.88, r)
  }
  return 0
}

/**
 * How the ball lies on the course's ground (greens aside, which terrain.js checks first):
 * 'water' | 'bunker' | a course's own lie (a patch's) | 'fairway' | 'sand' (the beach along the
 * shore) | 'hill' | 'rough'.
 */
export function linksLie(x, z) {
  // A course can call its own lies by other names: the snow course's rough and hills are deep snow.
  const lie = builtInLie(x, z)
  return DEF.lieMap?.[lie] ?? lie
}
function builtInLie(x, z) {
  const shore = shoreDistance(x, z)
  if (shore < -1.5) return 'water'
  for (const h of ALL_HOLES) for (const e of h.water) if (ellipseReach(x, z, e) < 1) return 'water'
  for (const h of ALL_HOLES) for (const e of h.sand) if (ellipseReach(x, z, e) < 1) return 'bunker'
  // The course's own lies (ice, lava…): patches named in its holes.
  for (const h of ALL_HOLES) for (const e of h.patches ?? []) if (ellipseReach(x, z, e) < 1) return e.lie
  for (const h of ALL_HOLES) {
    if (h.fairway.length && distToLine(x, z, h.fairway) < FAIRWAY_HALF) return 'fairway'
    if (greenReach(x, z, h.green) < APRON) return 'fairway'
  }
  if (shore < beachWidth(x, z)) return 'sand'
  return linksHeight(x, z) > 3 ? 'hill' : 'rough'
}

/**
 * How the ball behaves on a lie, for the flight (bounce and roll), the next shot (carry) and the
 * rules (penalty). The built-in lies keep their numbers in TUNING.ball; a course adds its own in
 * `lies` (courses/index.js), any field left out acting like the fairway:
 *   land: × the club's landing pace kept · bounce: × the hop (null: the fairway's) ·
 *   roll: extra rolling drag (m/s²) · rollScale: × the club's own rolling drag ·
 *   carry: × the next full shot's carry · penalty: a stroke, played again from where it was hit
 *   name: what the TV says when a ball stops there · color: on the hole map and the ground
 */
export function lieRule(lie, B, club) {
  const own = DEF_LIES()[lie]
  // (sink: a course's own penalty lie, like lava, swallows the ball where it comes down; the sea's
  // shallows keep their old roll, the ball only lost when it's under the waterline.)
  if (own) return { name: own.name, rough: false, sand: false, land: club.land * (own.land ?? 1), bounce: own.bounce ?? B.bounce, drag: club.roll * (own.rollScale ?? 1) + (own.roll ?? 0), carry: own.carry ?? 1, penalty: Boolean(own.penalty), sink: Boolean(own.penalty), color: own.color }
  const sand = lie === 'sand' || lie === 'bunker'
  const rough = lie !== 'fairway' && lie !== 'green' && lie !== 'fringe'
  return {
    rough,
    sand,
    land: sand ? B.sandKeep : club.land * (rough ? 0.8 : 1),
    bounce: sand ? 0 : rough ? B.roughBounce : B.bounce,
    drag: club.roll + (sand ? B.sandRoll : rough ? B.roughRoll : 0),
    carry: sand ? B.sandCarry : 1,
    penalty: lie === 'water'
  }
}
/** The course's own lies ({} for none). */
const DEF_LIES = () => DEF.lies ?? {}
