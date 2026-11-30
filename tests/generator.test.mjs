// Generated courses (src/generator.js): a code always gives the same course, every code gives one,
// and every hole it lays out is a fair hole of golf on Seaside's land, played by the game's physics.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { APRON, clubFor, COURSE, DEF, distToLine, FAIRWAY_HALF, useCourse } from '../src/course.js'
import { greenReach } from '../src/green.js'
import { beachWidth, shoreDistance } from '../src/links.js'
import { bearing } from '../src/putting.js'
import { lieAt } from '../src/terrain.js'
import { strike } from '../src/shot.js'
import { CLUBS, YD } from '../src/tuning.js'
import { CODE_LETTERS, codeSeed, generateCourse, genId, isCode, parseGenId, randomCode } from '../src/generator.js'
import seaside from '../src/courses/seaside.js'

after(() => useCourse(seaside))

/** Codes from a fixed sequence (the same every run). */
function codes(n, seed = 1) {
  let s = seed
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647
  return Array.from({ length: n }, () => randomCode(rand))
}

test('codes: four letters from a set without look-alikes, each its own number', () => {
  assert.equal(CODE_LETTERS.length, 32)
  for (const ch of '01IO') assert.ok(!CODE_LETTERS.includes(ch), `${ch} is left out`)
  for (const c of codes(50)) assert.ok(isCode(c), c)
  assert.ok(!isCode('ABC') && !isCode('AB0D') && !isCode('abcd'))
  assert.notEqual(codeSeed('AAAB'), codeSeed('AABA'))
  assert.deepEqual(parseGenId(genId('K2W7', 3)), { place: 'seaside', code: 'K2W7', holes: 3 })
  assert.equal(parseGenId('seaside'), null)
})

test('the same code and length always give the same course; another code gives another', () => {
  const a = generateCourse('K2W7', 9)
  const b = generateCourse('K2W7', 9)
  assert.deepEqual(a.holes, b.holes)
  assert.equal(a.id, 'gen-seaside-K2W7-9')
  assert.equal(a.name, 'Course K2W7')
  assert.notDeepEqual(generateCourse('K2W8', 9).holes, a.holes)
  assert.equal(generateCourse('K2W7', 3).holes.length, 3)
})

test('laying out a course leaves the course being played as it was', () => {
  useCourse(seaside, 'all')
  generateCourse('Q4ZM', 9)
  assert.equal(DEF, seaside)
  assert.equal(COURSE.key, 'seaside-all')
})

/** Play a hole the way the generator promises it plays: the drive set up, then at the green. */
function play(h) {
  const shot = (from, to) => {
    const yd = Math.hypot(to.x - from.x, to.z - from.z) / YD
    const c = CLUBS[clubFor(yd, CLUBS)]
    return strike({ power: Math.min(1, (yd - 4) / c.carry), face: 0, path: 0 }, c, bearing(from, to), 'R', undefined, { from, cup: h.cup }).flight
  }
  const onGreen = (f) => f.holed || greenReach(f.rest.x, f.rest.z, h.green) < 1 + h.green.fringe + 0.35
  const log = []
  let f = shot(h.tee, h.via ?? h.cup)
  log.push(lieAt(f.rest.x, f.rest.z))
  for (let n = 2; n <= h.par - 1 && !onGreen(f); n++) {
    if (f.water) break
    f = shot({ x: f.rest.x, z: f.rest.z }, h.cup)
    log.push(lieAt(f.rest.x, f.rest.z))
  }
  return { gir: onGreen(f) && !f.water, log }
}

test('every code makes a course: 9 holes (three 3s, five 4s, a 5: par 34) or 3 (par 11), quickly', () => {
  for (const holes of [9, 3]) {
    const times = []
    for (const code of codes(25, holes)) {
      const t = performance.now()
      const def = generateCourse(code, holes)
      times.push(performance.now() - t)
      const pars = def.holes.map((h) => h.par).sort()
      assert.deepEqual(pars, holes === 9 ? [3, 3, 3, 4, 4, 4, 4, 4, 5] : [3, 4, 4], code)
      assert.equal(new Set(def.holes.map((h) => h.name)).size, holes, `${code}: every hole its own name`)
    }
    const mean = times.reduce((a, b) => a + b, 0) / times.length
    // (About 0.25 s for nine holes and 0.03 s for three on a desktop; generous for a busy machine.)
    assert.ok(mean < (holes === 9 ? 2000 : 400), `${holes} holes: ${Math.round(mean)} ms on average`)
  }
})

test('every generated hole is fair golf: on dry land, clear of the other holes, its traps where they say, and it plays in regulation', () => {
  for (const code of codes(12, 77)) {
    const def = generateCourse(code, 9)
    useCourse(def)
    def.holes.forEach((h, i) => {
      const where = `${code} hole ${i + 1} (par ${h.par})`
      const line = [h.tee, ...h.fairway.slice(1, -1), { x: h.green.x, z: h.green.z }]
      for (const p of line) assert.ok(shoreDistance(p.x, p.z) > beachWidth(p.x, p.z) + FAIRWAY_HALF, `${where}: off the beach`)
      assert.equal(lieAt(h.cup.x, h.cup.z), 'green', `${where}: the cup on its green`)
      for (const e of h.sand) assert.equal(lieAt(e.x, e.z), 'bunker', `${where}: a bunker`)
      for (const e of h.water) assert.equal(lieAt(e.x, e.z), 'water', `${where}: a pond`)
      // No other hole's fairway runs over this green or tee.
      for (const o of def.holes) {
        if (o === h || !o.fairway.length) continue
        assert.ok(distToLine(h.green.x, h.green.z, o.fairway) > FAIRWAY_HALF + Math.max(h.green.rx, h.green.rz) * APRON * 0.5, `${where}: green clear of another fairway`)
      }
      const { gir, log } = play(h)
      assert.ok(gir, `${where}: on in regulation (${log.join(' → ')})`)
      if (h.par > 3) assert.equal(log[0], 'fairway', `${where}: the drive finds the fairway`)
    })
  }
})
