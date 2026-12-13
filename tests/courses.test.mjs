// Courses as data (src/courses/): Seaside plays exactly as it did before it was data, another
// course is written as nothing but data, and a course's own lie (Test Flats' ice) plays as its data says.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { ALL_HOLES, clubFor, COURSE, HOLES, holeYards, routesOf, useCourse } from '../src/course.js'
import { greenHeight, greenReach } from '../src/green.js'
import { bearing } from '../src/putting.js'
import { COURSES, courseById, pickable } from '../src/courses/index.js'
import { groundHeight, landHeight, lieAt, surfaceAt } from '../src/terrain.js'
import { simulate } from '../src/flight.js'
import { strike } from '../src/shot.js'
import { CLUBS, TUNING, YD } from '../src/tuning.js'
import seaside from '../src/courses/seaside.js'
import testFlats from '../src/courses/test-flats.js'
import volcano from '../src/courses/volcano.js'

after(() => useCourse(seaside))

// The driving range is the game's first place: every course change leaves it exactly as it was.
// (Until 0.22.0 these also pinned Seaside's front three; 0.22.0 reworked those holes on purpose.)
const RANGE = (p) => p.x >= -120 && p.x <= 260 && p.z >= -60

test('the range is exactly as it was: every height and lie on a grid over it', () => {
  useCourse(seaside)
  // A fingerprint taken from 0.21.0, before the front three were reworked.
  let h = 0
  const lies = {}
  for (let x = -120; x <= 260; x += 2.7) {
    for (let z = -60; z <= 900; z += 3.1) {
      h = (h * 31 + Math.round(groundHeight(x, z) * 1000) + Math.round(landHeight(x, z) * 1000) * 7) % 1000000007
      const l = lieAt(x, z)
      lies[l] = (lies[l] ?? 0) + 1
      lies['s:' + surfaceAt(x, z)] = (lies['s:' + surfaceAt(x, z)] ?? 0) + 1
    }
  }
  assert.equal(h, 621275479)
  assert.deepEqual(lies, { hill: 3615, 's:hill': 3615, sand: 1384, 's:sand': 1384, water: 33333, 's:water': 33333, rough: 2451, 's:range': 5378, fairway: 2927 })
})

test('shots on the range fly exactly as before: every club, face and aim', () => {
  useCourse(seaside)
  let h = 0
  let n = 0
  for (const club of CLUBS) {
    for (const face of [-8, 0, 12]) {
      for (const aim of [-60, 0, 120]) {
        for (const power of [0.5, 1.1]) {
          const f = strike({ power, face, path: 0 }, club, aim, 'R', TUNING.ball, { from: null }).flight
          if (!RANGE(f.carry) || !RANGE(f.rest)) continue
          n++
          for (const p of [f.carry, f.rest]) h = (h * 31 + Math.round(p.x * 100) * 7 + Math.round(p.z * 100) * 13) % 1000000007
          h = (h * 31 + (f.water ? 1 : 0) + (f.rough ? 2 : 0) + (f.holed ? 4 : 0)) % 1000000007
        }
      }
    }
  }
  assert.equal(n, 100)
  assert.equal(h, -89892232) // the same fingerprint as 0.21.0's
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

test('a hole’s second fairway (alt, 0.22.0) is mown fairway like its first: the lie, the flat ground under it, and the hole map', () => {
  const split = JSON.parse(JSON.stringify(testFlats))
  const spot = { x: 20, z: -300 } // 60 m right of the fairway: rough on the plain course
  useCourse(testFlats)
  assert.equal(lieAt(spot.x, spot.z), 'rough')
  split.holes[0].alt = [{ x: -40, z: -160 }, { x: 20, z: -260 }, { x: 20, z: -330 }, { x: -40, z: -390 }]
  useCourse(split)
  assert.equal(lieAt(spot.x, spot.z), 'fairway')
  assert.equal(lieAt(spot.x + 30, spot.z), 'rough', 'only as wide as a fairway')
  assert.equal(landHeight(spot.x, spot.z), 0, 'mown ground is flat')
  useCourse(seaside)
})

test('a hole’s own trees stand in the rough, clear of its fairways and traps, so the scenery plants every one', () => {
  for (const course of [seaside, volcano]) {
    useCourse(course)
    for (const h of HOLES) {
      for (const t of h.trees ?? []) {
        assert.ok(['rough', 'hill'].includes(lieAt(t.x, t.z)), `${h.name}: the tree at ${t.x}, ${t.z} is in the ${lieAt(t.x, t.z)}`)
        for (const e of [...h.sand, ...(h.water ?? []), ...(h.patches ?? [])]) {
          const reach = Math.hypot((t.x - e.x) / e.rx, (t.z - e.z) / e.rz) // a rough reach; the scenery wants well clear
          assert.ok(reach > 1.6, `${h.name}: the tree at ${t.x}, ${t.z} is in a trap`)
        }
      }
    }
  }
  useCourse(seaside)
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
  assert.deepEqual(pickable('').map((c) => c.id), ['seaside', 'volcano'])
  assert.deepEqual(pickable('?testcourse').map((c) => c.id), ['seaside', 'volcano', 'test-flats'])
  assert.equal(courseById('nowhere'), seaside)
  assert.equal(courseById('snow'), seaside, 'the snow course is gone (0.22.0): an old pick of it is Seaside')
  for (const def of COURSES) {
    for (const h of def.holes) {
      for (const k of ['name', 'par', 'tee', 'cup', 'green', 'fairway', 'sand', 'water']) assert.ok(h[k] !== undefined, `${def.id} ${h.name}: ${k}`)
      for (const p of h.patches ?? []) assert.ok(def.lies?.[p.lie], `${def.id}: the ${p.lie} patch has a lie`)
    }
  }
})

test('every course is played as its 3 holes (0.21.0), under the bests it always had; an old pick of all 9 plays the 3', () => {
  for (const [def, key, par] of [[seaside, 'seaside', 11], [volcano, 'volcano-front', 11]]) {
    assert.deepEqual(routesOf(def).map((r) => [r.holes.length, r.par, r.key]), [[3, par, key]], def.id)
    useCourse(def, 'all')
    assert.equal(HOLES.length, 3)
    assert.deepEqual(COURSE, { id: def.id, key, name: def.name, route: '', routeId: 'front', par })
  }
  // The ground is still shaped by all nine of Seaside's: the back six's greens are there.
  useCourse(seaside)
  const home = seaside.holes[8]
  assert.equal(lieAt(home.cup.x, home.cup.z), 'green')
})

test('the back six play as golf: a drive to where the game aims it finds the fairway, the approach from there finds the green, and a par 3’s tee shot finds the green', () => {
  useCourse(seaside)
  for (const h of ALL_HOLES.slice(3)) {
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
  useCourse(seaside)
  const pars = ALL_HOLES.slice(3).map((h) => h.par).sort()
  assert.deepEqual(pars, [3, 3, 4, 4, 4, 5], 'two par 3s, three par 4s and a par 5')
  for (const h of ALL_HOLES.slice(3)) {
    assert.equal(groundHeight(h.tee.x, h.tee.z), 0, `${h.name}: the tee is on the flat`)
    assert.equal(lieAt(h.cup.x, h.cup.z), 'green')
    assert.ok(groundHeight(h.cup.x, h.cup.z) > 0.1, `${h.name}: raised`)
    const yd = holeYards(h)
    const [lo, hi] = { 3: [110, 200], 4: [270, 420], 5: [450, 560] }[h.par]
    assert.ok(yd >= lo && yd <= hi, `${h.name}: ${yd} yd for a par ${h.par}`)
    for (const e of h.sand) assert.equal(lieAt(e.x, e.z), 'bunker', `${h.name}: the bunker at ${e.x}, ${e.z}`)
    for (const e of h.water) assert.equal(lieAt(e.x, e.z), 'water', `${h.name}: the pond`)
    for (const o of ALL_HOLES) if (o !== h) assert.equal(greenHeight(h.green.x, h.green.z, o.green), 0, `${h.name} and ${o.name} overlap`)
  }
  useCourse(seaside)
})

// ---- Ember Isle (volcano) -------------------------------------------------------------------------
import { lieRule } from '../src/links.js'

/** The drive the game sets up and the approaches from there, the way the back six were checked. */
function playsAsGolf(def) {
  useCourse(def)
  for (const h of ALL_HOLES) {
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

test('Ember Isle has nine holes (played as the front 3), plain data, and every one plays as golf', () => {
  for (const def of [volcano]) {
    assert.equal(def.holes.length, 9)
    assert.deepEqual(routesOf(def).map((r) => [r.id, r.holes.length]), [['front', 3]])
    assert.deepEqual(JSON.parse(JSON.stringify(def)), def, def.name)
    const pars = def.holes.map((h) => h.par)
    assert.ok(pars.includes(3) && pars.includes(4) && pars.includes(5), `${def.name}: a mix of pars`)
    playsAsGolf(def)
  }
})

test('Ember Isle: lava is a hazard the ball sinks in (a penalty), a steam vent puffing knocks a rolling ball away, the bunkers are black ash, and the last hole climbs to the crater', () => {
  useCourse(volcano)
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

// ---- Every hole a choice (0.22.0): the three holes each course plays have a safe way and a bold one ----
// The safe way is the line the game aims (playsAsGolf above, and Seaside's below); these pin down the
// bold way and the hazard that makes it a choice.

/** A shot from → to: the club that reaches unless one is named, full power at that club unless given. */
function hit(h, from, to, { club = null, power = null, face = 0, clock = 1.3 } = {}) {
  const yd = Math.hypot(to.x - from.x, to.z - from.z) / YD
  const c = club ? CLUBS.find((k) => k.id === club) : CLUBS[clubFor(yd, CLUBS)]
  const f = strike({ power: power ?? Math.min(1, (yd - 4) / c.carry), face, path: 0 }, c, bearing(from, to), 'R', undefined, { from, cup: h.cup, vents: h.vents, clock }).flight
  return { ...f, lie: lieAt(f.rest.x, f.rest.z), landed: lieAt(f.carry.x, f.carry.z), from }
}
const onTheGreen = (h, f) => f.holed || greenReach(f.rest.x, f.rest.z, h.green) < 1 + h.green.fringe + 0.35
const runOut = (f) => Math.hypot(f.rest.x - f.carry.x, f.rest.z - f.carry.z)
/** The lies along a straight line from a to b, a sample every metre. */
const liesAlong = (a, b) => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z))
  return Array.from({ length: n + 1 }, (_, i) => lieAt(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n))
}

test('Seaside, every hole a choice: over the cove or round it, the tucked pin or the open end, the short road or the low road', () => {
  useCourse(seaside)
  assert.deepEqual(HOLES.map((h) => h.name), ['Lighthouse Point', 'Beach Hut Bay', 'Shady Hill'])
  // The safe lines, as the other courses' holes are checked.
  playsAsGolf({ ...seaside, holes: seaside.holes.slice(0, 3) })
  useCourse(seaside)
  const [point, bay, shady] = HOLES
  // Lighthouse Point: straight at the headland is over the sea; a full driver carries it, a 3-wood finds the beach.
  const headland = point.alt[0]
  assert.ok(liesAlong(point.tee, headland).includes('water'), 'the straight line crosses the cove')
  assert.equal(hit(point, point.tee, point.via).water, false, 'the safe drive stays dry')
  const bold = hit(point, point.tee, headland, { club: 'dr', power: 1 })
  assert.equal(bold.water, false)
  assert.equal(bold.lie, 'fairway', 'a full drive carries the cove onto the headland')
  assert.ok(Math.hypot(bold.rest.x - point.cup.x, bold.rest.z - point.cup.z) < 80, 'leaving a wedge')
  assert.ok(onTheGreen(point, hit(point, bold.rest, point.cup)), 'the wedge is on')
  assert.equal(hit(point, point.tee, headland, { club: '3w', power: 1 }).lie, 'sand', 'a 3-wood comes down on the beach')
  // Beach Hut Bay: a long green across the line, the cup at one end behind a bunker.
  assert.ok(bay.green.rz >= bay.green.rx * 1.8, 'a long, narrow green')
  const guard = bay.sand[0]
  assert.equal(lieAt(guard.x, guard.z), 'bunker')
  assert.ok(Math.hypot(guard.x - bay.cup.x, guard.z - bay.cup.z) < 18, 'the bunker is in front of the pin')
  const open = { x: bay.green.x, z: bay.green.z - bay.green.rz * 0.6 }
  assert.ok(Math.hypot(open.x - bay.cup.x, open.z - bay.cup.z) > 20, 'the open end leaves a long putt')
  assert.ok(onTheGreen(bay, hit(bay, bay.tee, bay.cup)), 'a good shot at the pin holds the green')
  // Shady Hill: the low road's approach is over the pond, the short road's isn't.
  const low = liesAlong(shady.via, shady.cup)
  assert.ok(low.includes('water'), 'from the low road the approach crosses the pond')
  const drive = hit(shady, shady.tee, { x: shady.tee.x + (shady.cup.x - shady.tee.x) * 0.55, z: shady.tee.z + (shady.cup.z - shady.tee.z) * 0.55 })
  assert.equal(drive.lie, 'fairway', 'a drive down the short road finds its fairway')
  assert.ok(!liesAlong(drive.rest, shady.cup).includes('water'), 'with a dry look at the green')
  assert.ok(onTheGreen(shady, hit(shady, drive.rest, shady.cup)))
})

test('Ember Isle, every hole a choice: either side of the lava finger, at the green over the river or bail out, past the vents or round them', () => {
  useCourse(volcano)
  const [jungle, crossing, vents] = HOLES
  // Jungle Start: two fairways with a finger of lava between them; both lead to the green.
  const mid = { x: (jungle.via.x + jungle.alt[1].x) / 2, z: (jungle.via.z + jungle.alt[1].z) / 2 }
  assert.equal(lieAt(mid.x, mid.z), 'lava', 'lava between the two')
  for (const target of [jungle.via, jungle.alt[1]]) {
    const drive = hit(jungle, jungle.tee, target)
    assert.equal(drive.lie, 'fairway')
    assert.ok(onTheGreen(jungle, hit(jungle, drive.rest, jungle.cup)))
  }
  assert.ok(liesAlong(jungle.via, jungle.cup).includes('bunker'), 'from the right a bunker is in the way')
  assert.ok(!liesAlong(jungle.alt[1], jungle.cup).includes('bunker'), 'from the left the green is open')
  // Lava Crossing: the river runs right under the green's front; the bail-out apron is dry and a chip from it is on.
  const line = liesAlong(crossing.tee, crossing.cup)
  const lastLava = line.lastIndexOf('lava')
  const firstGreen = line.indexOf('green')
  assert.ok(lastLava > 0 && firstGreen - lastLava < 16, `the river is ${firstGreen - lastLava} m short of the green`)
  const apron = { x: (crossing.alt[0].x + crossing.alt[1].x) / 2, z: (crossing.alt[0].z + crossing.alt[1].z) / 2 }
  const bail = hit(crossing, crossing.tee, apron)
  assert.equal(bail.water, false)
  assert.equal(bail.lie, 'fairway')
  assert.ok(onTheGreen(crossing, hit(crossing, bail.rest, crossing.cup)), 'and the chip over is on')
  // Steam Vents: a driver straight down the vents' fairway is knocked away while the vent puffs, not between.
  const straight = vents.alt[1]
  const at = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((clock) => hit(vents, vents.tee, straight, { club: 'dr', power: 1, clock }).rest)
  const quiet = hit(vents, vents.tee, straight, { club: 'dr', power: 1, clock: 3 }).rest
  const knocked = at.map((p) => Math.hypot(p.x - quiet.x, p.z - quiet.z))
  assert.ok(Math.max(...knocked) > 5, `a puff knocks the drive ${Math.max(...knocked).toFixed(1)} m`)
  assert.ok(knocked.filter((d) => d < 0.5).length >= 2, 'between puffs it rolls on untouched')
  assert.equal(lieAt(vents.patches[0].x, vents.patches[0].z), 'lava', 'the lava pool beside the straight way')
})
