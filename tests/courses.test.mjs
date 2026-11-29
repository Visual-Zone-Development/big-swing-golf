// Courses as data (src/courses/): Seaside plays exactly as it did before it was data, another
// course is written as nothing but data, and a course's own lie (Test Flats' ice) plays as its data says.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { COURSE, HOLES, useCourse } from '../src/course.js'
import { COURSES, courseById, pickable } from '../src/courses/index.js'
import { groundHeight, landHeight, lieAt, surfaceAt } from '../src/terrain.js'
import { simulate } from '../src/flight.js'
import { strike } from '../src/shot.js'
import { CLUBS, TUNING } from '../src/tuning.js'
import seaside from '../src/courses/seaside.js'
import testFlats from '../src/courses/test-flats.js'

after(() => useCourse(seaside))

test('Seaside’s ground is exactly what it was before courses were data: every height and lie on a grid over the range and the course', () => {
  useCourse(seaside)
  // A fingerprint taken from 0.17.0, before the course was moved into src/courses/seaside.js.
  let h = 0
  const lies = {}
  for (let x = -560; x <= 560; x += 3.7) {
    for (let z = -800; z <= 900; z += 3.3) {
      h = (h * 31 + Math.round(groundHeight(x, z) * 1000) + Math.round(landHeight(x, z) * 1000) * 7) % 1000000007
      const l = lieAt(x, z)
      lies[l] = (lies[l] ?? 0) + 1
      lies['s:' + surfaceAt(x, z)] = (lies['s:' + surfaceAt(x, z)] ?? 0) + 1
    }
  }
  assert.equal(h, 208754146)
  assert.deepEqual(lies, { hill: 59471, 's:hill': 59471, sand: 2515, 's:sand': 2515, rough: 8018, 's:range': 11757, water: 82605, 's:water': 82605, fairway: 3450, bunker: 111, fringe: 63, green: 115 })
})

test('Seaside’s shots fly exactly as before: every club, face and aim from the range and from each tee', () => {
  useCourse(seaside)
  let h = 0
  const froms = [null, ...seaside.holes.map((x) => x.tee), { x: 0, z: -300 }, { x: -120, z: -230 }, { x: 10, z: -160 }]
  for (const from of froms) {
    for (const club of CLUBS) {
      for (const face of [-8, 0, 12]) {
        for (const aim of [-60, 0, 120]) {
          for (const power of [0.5, 1.1]) {
            const f = strike({ power, face, path: 0 }, club, aim, 'R', TUNING.ball, { from }).flight
            for (const p of [f.carry, f.rest]) h = (h * 31 + Math.round(p.x * 100) * 7 + Math.round(p.z * 100) * 13) % 1000000007
            h = (h * 31 + (f.water ? 1 : 0) + (f.rough ? 2 : 0) + (f.holed ? 4 : 0)) % 1000000007
          }
        }
      }
    }
  }
  assert.equal(h, -772361825) // the same fingerprint as 0.17.0's flights
})

test('a course is only data: Test Flats is plain values (no code), and playing it swaps the holes, par and ground', () => {
  for (const def of COURSES) assert.deepEqual(JSON.parse(JSON.stringify(def)), def, `${def.id} is plain data`)
  useCourse(testFlats)
  assert.equal(HOLES, testFlats.holes)
  assert.deepEqual(COURSE, { id: 'test-flats', name: 'Test Flats', par: 7 })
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
  assert.deepEqual(pickable('').map((c) => c.id), ['seaside'])
  assert.deepEqual(pickable('?testcourse').map((c) => c.id), ['seaside', 'test-flats'])
  assert.equal(courseById('nowhere'), seaside)
  for (const def of COURSES) {
    for (const h of def.holes) {
      for (const k of ['name', 'par', 'tee', 'cup', 'green', 'fairway', 'sand', 'water']) assert.ok(h[k] !== undefined, `${def.id} ${h.name}: ${k}`)
      for (const p of h.patches ?? []) assert.ok(def.lies?.[p.lie], `${def.id}: the ${p.lie} patch has a lie`)
    }
  }
})
