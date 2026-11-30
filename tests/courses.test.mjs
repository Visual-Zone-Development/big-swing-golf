// Courses as data (src/courses/): Seaside plays exactly as it did before it was data, another
// course is written as nothing but data, and a course's own lie (Test Flats' ice) plays as its data says.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { clubFor, COURSE, HOLES, holeYards, routesOf, useCourse } from '../src/course.js'
import { greenHeight, greenReach } from '../src/green.js'
import { bearing } from '../src/putting.js'
import { COURSES, courseById, pickable } from '../src/courses/index.js'
import { groundHeight, landHeight, lieAt, surfaceAt } from '../src/terrain.js'
import { simulate } from '../src/flight.js'
import { strike } from '../src/shot.js'
import { CLUBS, TUNING, YD } from '../src/tuning.js'
import seaside from '../src/courses/seaside.js'
import testFlats from '../src/courses/test-flats.js'

after(() => useCourse(seaside))

// Seaside's back six (0.19.0) reshape the ground south and west of the clubhouse, by design. The
// range and the front three's ground, and every shot that finishes there, must be as they were.
const OLD_GROUND = (p) => p.x >= -120 && p.x <= 260 && p.z >= -370 // clear of the back six's ground

test('the range and Seaside’s front three are exactly as they were: every height and lie on a grid over them', () => {
  useCourse(seaside)
  // A fingerprint taken from 0.18.0, before the back six were added.
  let h = 0
  const lies = {}
  for (let x = -120; x <= 260; x += 2.7) {
    for (let z = -370; z <= 900; z += 3.1) {
      h = (h * 31 + Math.round(groundHeight(x, z) * 1000) + Math.round(landHeight(x, z) * 1000) * 7) % 1000000007
      const l = lieAt(x, z)
      lies[l] = (lies[l] ?? 0) + 1
      lies['s:' + surfaceAt(x, z)] = (lies['s:' + surfaceAt(x, z)] ?? 0) + 1
    }
  }
  assert.equal(h, 74032179)
  assert.deepEqual(lies, { rough: 6853, 's:range': 11953, fairway: 4785, fringe: 67, green: 138, water: 39096, 's:water': 39096, hill: 4657, 's:hill': 4657, sand: 2104, 's:sand': 2104, bunker: 110 })
})

test('shots that finish on the range or the front three fly exactly as before: every club, face and aim from the range and each front tee', () => {
  useCourse(seaside)
  let h = 0
  let n = 0
  const froms = [null, ...seaside.holes.slice(0, 3).map((x) => x.tee), { x: 0, z: -300 }, { x: -120, z: -230 }, { x: 10, z: -160 }]
  for (const from of froms) {
    for (const club of CLUBS) {
      for (const face of [-8, 0, 12]) {
        for (const aim of [-60, 0, 120]) {
          for (const power of [0.5, 1.1]) {
            const f = strike({ power, face, path: 0 }, club, aim, 'R', TUNING.ball, { from }).flight
            if (!OLD_GROUND(f.carry) || !OLD_GROUND(f.rest)) continue
            n++
            for (const p of [f.carry, f.rest]) h = (h * 31 + Math.round(p.x * 100) * 7 + Math.round(p.z * 100) * 13) % 1000000007
            h = (h * 31 + (f.water ? 1 : 0) + (f.rough ? 2 : 0) + (f.holed ? 4 : 0)) % 1000000007
          }
        }
      }
    }
  }
  assert.equal(n, 658)
  assert.equal(h, -228882863) // the same fingerprint as 0.18.0's
})

test('a course is only data: Test Flats is plain values (no code), and playing it swaps the holes, par and ground', () => {
  for (const def of COURSES) assert.deepEqual(JSON.parse(JSON.stringify(def)), def, `${def.id} is plain data`)
  useCourse(testFlats)
  assert.deepEqual(HOLES, testFlats.holes)
  assert.deepEqual(COURSE, { id: 'test-flats', key: 'test-flats', name: 'Test Flats', route: '', routeId: 'all', par: 7 })
  // Flat land: no hills, no sea, level behind the range.
  for (const [x, z] of [[-200, -200], [150, -500], [300, -250]]) assert.equal(groundHeight(x, z), 0, `${x}, ${z}`)
  assert.equal(lieAt(-40, -250), 'fairway')
  assert.equal(lieAt(-22, -386), 'bunker')
  assert.equal(lieAt(40, -320), 'water')
  assert.equal(lieAt(-40, -330), 'ice', 'its own lie')
  assert.equal(lieAt(-200, -200), 'rough')
  useCourse(seaside)
  assert.notEqual(lieAt(-40, -330), 'ice', 'Seaside again: no ice there')
})

test('a course’s own lie plays as its data says: the same drive skids much further on Test Flats’ ice than on its fairway', () => {
  useCourse(testFlats)
  const tee = testFlats.holes[0].tee
  const club = CLUBS.find((c) => c.id === '3w') // carries onto the ice strip
  const drive = () => strike({ power: 1, face: 0, path: 0 }, club, 180, 'R', TUNING.ball, { from: tee }).flight
  const onIce = drive()
  assert.equal(lieAt(onIce.carry.x, onIce.carry.z), 'ice', `landed at ${Math.round(onIce.carry.z)}`)
  // The same course without its ice.
  const ice = testFlats.holes[0].patches
  testFlats.holes[0].patches = []
  const onGrass = drive()
  testFlats.holes[0].patches = ice
  const run = (f) => Math.hypot(f.rest.x - f.carry.x, f.rest.z - f.carry.z)
  assert.ok(run(onIce) > run(onGrass) * 2, `ran ${run(onIce).toFixed(1)} m on ice, ${run(onGrass).toFixed(1)} m on grass`)
  useCourse(seaside)
})

test('the picker lists the courses players can pick: the test course only with ?testcourse', () => {
  assert.deepEqual(pickable('').map((c) => c.id), ['seaside', 'snow', 'volcano'])
  assert.deepEqual(pickable('?testcourse').map((c) => c.id), ['seaside', 'snow', 'volcano', 'test-flats'])
  assert.equal(courseById('nowhere'), seaside)
  for (const def of COURSES) {
    for (const h of def.holes) {
      for (const k of ['name', 'par', 'tee', 'cup', 'green', 'fairway', 'sand', 'water']) assert.ok(h[k] !== undefined, `${def.id} ${h.name}: ${k}`)
      for (const p of h.patches ?? []) assert.ok(def.lies?.[p.lie], `${def.id}: the ${p.lie} patch has a lie`)
    }
  }
})

test('Seaside has two ways round: the front 3 (par 11, its bests under the old key) and all 9 (par 34, their own)', () => {
  assert.deepEqual(routesOf(seaside).map((r) => [r.id, r.name, r.holes.length, r.par, r.key]), [
    ['front', 'Front 3', 3, 11, 'seaside'],
    ['all', 'All 9', 9, 34, 'seaside-all']
  ])
  useCourse(seaside, 'all')
  assert.equal(HOLES.length, 9)
  assert.deepEqual(COURSE, { id: 'seaside', key: 'seaside-all', name: 'Seaside', route: 'All 9', routeId: 'all', par: 34 })
  // Playing the front 3, the ground is still shaped by all nine: the back six's greens are there.
  useCourse(seaside, 'front')
  assert.equal(HOLES.length, 3)
  const home = seaside.holes[8]
  assert.equal(lieAt(home.cup.x, home.cup.z), 'green')
})

test('the back six play as golf: a drive to where the game aims it finds the fairway, the approach from there finds the green, and a par 3’s tee shot finds the green', () => {
  useCourse(seaside, 'all')
  for (const h of HOLES.slice(3)) {
    const play = (from, to, opts = {}) => {
      const yd = Math.hypot(to.x - from.x, to.z - from.z) / YD
      const c = CLUBS[clubFor(yd, CLUBS)]
      return strike({ power: Math.min(1, (yd - 4) / c.carry), face: 0, path: 0 }, c, bearing(from, to), 'R', undefined, { from, cup: h.cup, ...opts }).flight
    }
    const onGreen = (f) => f.holed || greenReach(f.rest.x, f.rest.z, h.green) < 1 + h.green.fringe + 0.35
    let f = play(h.tee, h.via ?? h.cup)
    if (h.par === 3) {
      assert.ok(onGreen(f), `${h.name}: the tee shot is on the green`)
      continue
    }
    for (let shot = 2; shot <= h.par - 1 && !onGreen(f); shot++) {
      assert.equal(lieAt(f.rest.x, f.rest.z), 'fairway', `${h.name}: shot ${shot - 1} on the fairway`)
      f = play({ x: f.rest.x, z: f.rest.z }, h.cup)
    }
    assert.ok(onGreen(f), `${h.name}: on the green in regulation`)
  }
  useCourse(seaside)
})

test('the back six are laid out like the front: tees on the flat, raised greens with level aprons, traps that lie as traps, and lengths for their par', () => {
  useCourse(seaside, 'all')
  const pars = HOLES.slice(3).map((h) => h.par).sort()
  assert.deepEqual(pars, [3, 3, 4, 4, 4, 5], 'two par 3s, three par 4s and a par 5')
  for (const h of HOLES.slice(3)) {
    assert.equal(groundHeight(h.tee.x, h.tee.z), 0, `${h.name}: the tee is on the flat`)
    assert.equal(lieAt(h.cup.x, h.cup.z), 'green')
    assert.ok(groundHeight(h.cup.x, h.cup.z) > 0.1, `${h.name}: raised`)
    const yd = holeYards(h)
    const [lo, hi] = { 3: [110, 200], 4: [270, 420], 5: [450, 560] }[h.par]
    assert.ok(yd >= lo && yd <= hi, `${h.name}: ${yd} yd for a par ${h.par}`)
    for (const e of h.sand) assert.equal(lieAt(e.x, e.z), 'bunker', `${h.name}: the bunker at ${e.x}, ${e.z}`)
    for (const e of h.water) assert.equal(lieAt(e.x, e.z), 'water', `${h.name}: the pond`)
    for (const o of HOLES) if (o !== h) assert.equal(greenHeight(h.green.x, h.green.z, o.green), 0, `${h.name} and ${o.name} overlap`)
  }
  useCourse(seaside)
})

// ---- Frostpine (snow) and Ember Isle (volcano) -------------------------------------------------------
import snow from '../src/courses/snow.js'
import volcano from '../src/courses/volcano.js'
import { liftAt, lieRule } from '../src/links.js'

/** The drive the game sets up and the approaches from there, the way the back six were checked. */
function playsAsGolf(def) {
  useCourse(def, 'all')
  for (const h of HOLES) {
    const play = (from, to) => {
      const yd = Math.hypot(to.x - from.x, to.z - from.z) / YD
      const c = CLUBS[clubFor(yd, CLUBS)]
      return strike({ power: Math.min(1, (yd - 4) / c.carry), face: 0, path: 0 }, c, bearing(from, to), 'R', undefined, { from, cup: h.cup }).flight
    }
    const onGreen = (f) => f.holed || greenReach(f.rest.x, f.rest.z, h.green) < 1 + h.green.fringe + 0.35
    let f = play(h.tee, h.via ?? h.cup)
    assert.equal(f.water, false, `${def.name} · ${h.name}: the tee shot stays dry`)
    if (h.par === 3) {
      assert.ok(onGreen(f), `${def.name} · ${h.name}: the tee shot is on the green`)
      continue
    }
    for (let shot = 2; shot <= h.par - 1 && !onGreen(f); shot++) {
      assert.equal(lieAt(f.rest.x, f.rest.z), 'fairway', `${def.name} · ${h.name}: shot ${shot - 1} on the fairway`)
      f = play({ x: f.rest.x, z: f.rest.z }, h.cup)
    }
    assert.ok(onGreen(f), `${def.name} · ${h.name}: on the green in regulation`)
  }
  useCourse(seaside)
}

test('Frostpine and Ember Isle are nine holes each, front 3 or all 9, plain data, and play as golf', () => {
  for (const def of [snow, volcano]) {
    assert.equal(def.holes.length, 9)
    assert.deepEqual(routesOf(def).map((r) => [r.id, r.holes.length]), [['front', 3], ['all', 9]])
    assert.deepEqual(JSON.parse(JSON.stringify(def)), def, def.name)
    const pars = def.holes.map((h) => h.par)
    assert.ok(pars.includes(3) && pars.includes(4) && pars.includes(5), `${def.name}: a mix of pars`)
    playsAsGolf(def)
  }
})

test('Frostpine: off the fairway is deep snow (stops a ball dead, cuts the next shot), the frozen lake skids, and one hole is played down the ski slope', () => {
  useCourse(snow, 'all')
  const club = CLUBS.find((c) => c.id === '7i')
  const lake = snow.holes[4].patches[0]
  assert.equal(lieAt(lake.x, lake.z), 'ice')
  assert.equal(lieAt(-300, -300), 'snow', 'the open ground')
  const deep = lieRule('snow', TUNING.ball, club)
  assert.ok(deep.carry < 1, 'deep snow cuts the next shot')
  // The same shot landing on the fairway, on the ice and in deep snow: it runs on, skids, and stops.
  const runOn = (from, dir) => {
    const f = strike({ power: 0.8, face: 0, path: 0 }, club, dir, 'R', TUNING.ball, { from }).flight
    return { lie: lieAt(f.carry.x, f.carry.z), run: Math.hypot(f.rest.x - f.carry.x, f.rest.z - f.carry.z) }
  }
  const ice = runOn({ x: lake.x, z: lake.z + 125 }, 180)
  const snowy = runOn({ x: -300, z: -180 }, 180)
  assert.equal(ice.lie, 'ice')
  assert.equal(snowy.lie, 'snow')
  assert.ok(ice.run > snowy.run * 4, `ran ${ice.run.toFixed(1)} m on ice, ${snowy.run.toFixed(1)} m in snow`)
  const jump = snow.holes.find((h) => h.lift > 0)
  assert.equal(jump.name, 'Ski Jump')
  assert.ok(groundHeight(jump.tee.x, jump.tee.z) > 10, 'its tee is up the slope')
  assert.ok(groundHeight(jump.via.x, jump.via.z) < groundHeight(jump.tee.x, jump.tee.z) - 4, 'and the fairway runs down it')
  assert.equal(liftAt(jump.green.x, jump.green.z), 0, 'level at the green')
  useCourse(seaside)
})

test('Ember Isle: lava is a hazard the ball sinks in (a penalty), a steam vent puffing knocks a rolling ball away, the bunkers are black ash, and the last hole climbs to the crater', () => {
  useCourse(volcano, 'all')
  const river = volcano.holes[1].patches[0]
  assert.equal(lieAt(river.x, river.z), 'lava')
  const rule = lieRule('lava', TUNING.ball, CLUBS[0])
  assert.equal(rule.penalty, true)
  // A short iron into the lava river: it sinks where it comes down.
  const tee = volcano.holes[1].tee
  const sw = CLUBS.find((c) => c.id === 'sw')
  const toRiver = (Math.hypot(river.x - tee.x, river.z - tee.z) / YD - 4) / sw.carry
  const wet = strike({ power: toRiver, face: 0, path: 0 }, sw, bearing(tee, river), 'R', TUNING.ball, { from: tee }).flight
  assert.equal(wet.water, true)
  assert.equal(lieAt(wet.rest.x, wet.rest.z), 'lava')
  // The same chip rolling past a vent: knocked off its line while the vent puffs, not when it's quiet.
  const hole = volcano.holes[2]
  const vent = hole.vents[0]
  const from = { x: vent.x - 2, z: vent.z + 18 } // a chip that lands just short of the vent and rolls past it
  const chip = (clock) => strike({ power: 0.25, face: 0, path: 0 }, sw, 180, 'R', TUNING.ball, { from, vents: hole.vents, clock }).flight.rest
  const none = strike({ power: 0.25, face: 0, path: 0 }, sw, 180, 'R', TUNING.ball, { from }).flight.rest // no vents at all
  const off = []
  for (let clock = 0; clock < 4; clock += 0.25) off.push(Math.hypot(chip(clock).x - none.x, chip(clock).z - none.z))
  assert.ok(Math.max(...off) > 1, `a puff knocks it ${Math.max(...off).toFixed(2)} m off where it would stop`)
  assert.ok(Math.min(...off) < 0.01, 'between puffs it rolls by untouched')
  assert.deepEqual(chip(2.5), chip(2.5), 'the same shot at the same moment is the same')
  assert.equal(volcano.palette.bunker, '#5c5862')
  const climb = volcano.holes[8]
  assert.ok(climb.lift < 0)
  assert.ok(groundHeight(climb.cup.x, climb.cup.z) > groundHeight(climb.tee.x, climb.tee.z) + 10, 'the green is up the slope')
  assert.equal(climb.green.raise, -climb.lift)
  useCourse(seaside)
})
