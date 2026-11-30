// The mini golf engine (src/minigolf.js) on its test holes (src/minigolf-holes.js): walls the ball
// never passes through, bounces at the mirrored angle, ramps, a jump, tunnels, the moving toys on a
// fixed clock, sand and water. Plain numbers, no browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { miniRoll, moversAt, placeHole } from '../src/minigolf.js'
import { TEST_HOLES } from '../src/minigolf-holes.js'
import { TUNING } from '../src/tuning.js'

const holes = TEST_HOLES.map((d) => placeHole(d))
const byName = (n) => holes.find((h) => h.name === n)
const local = (H, p) => ({ x: p.x - H.origin.x, z: p.z - H.origin.z })
/** Where along p–q (0 to 1) it crosses segment a–b, or null if it doesn't. */
function crosses(p, q, a, b) {
  const s = (u, v, w) => (v.x - u.x) * (w.z - u.z) - (v.z - u.z) * (w.x - u.x)
  const [s1, s2] = [s(a, b, p), s(a, b, q)]
  if (!(s(p, q, a) * s(p, q, b) < 0 && s1 * s2 < 0)) return null
  return s1 / (s1 - s2)
}
const FULL = Math.sqrt(2 * TUNING.mini.roll * TUNING.putting.rangeMax) // the hardest a full bar can hit it

test('the holes are only data: each survives JSON unchanged', () => {
  for (const def of TEST_HOLES) assert.deepEqual(JSON.parse(JSON.stringify(def)), def, def.name)
})

test('a ball never passes through a wall: putts at every angle at full pace, from the tee and around each hole', () => {
  let rolls = 0
  for (const H of holes) {
    const spots = [H.tee, { x: (H.tee.x + H.cup.x) / 2, z: (H.tee.z + H.cup.z) / 2 }].filter((p) => H.onHole(p.x, p.z))
    for (const from of spots) {
      for (let dir = 0; dir < 360; dir += 7.5) {
        for (const speed of [FULL, FULL * 1.3, 1.5]) {
          const r = miniRoll(H, from, dir, speed, dir / 10)
          rolls++
          for (let i = 1; i < r.points.length; i++) {
            const p = r.points[i - 1]
            const q = r.points[i]
            if (p.hidden || q.hidden) continue // in a tunnel
            for (const w of H.walls) {
              const at = crosses(p, q, w.a, w.b)
              // A ball flying over the wall (off a jump) may pass: only one low enough to meet it can't.
              if (at === null) continue
              const y = p.y + (q.y - p.y) * at - TUNING.ball.radius
              assert.ok(y >= w.top, `${H.name}: through a wall at ${dir}° ${speed.toFixed(1)} m/s, t ${q.t.toFixed(2)}`)
            }
          }
          if (!r.out) assert.ok(H.onHole(r.rest.x, r.rest.z) || r.holed, `${H.name}: stopped off the hole without being called out`)
        }
      }
    }
  }
  assert.ok(rolls > 1000)
})

test('a ball never goes through a moving toy either: at no moment of any putt does it overlap the windmill, the gate or the bar', () => {
  const near = (p, a, b) => {
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)))
    return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
  }
  let checked = 0
  for (const H of holes.filter((h) => h.movers.length)) {
    for (let dir = -40; dir <= 40; dir += 4) {
      for (const speed of [FULL, 3.4]) {
        for (const clock of [0, 0.7, 1.9, 3.1]) {
          const r = miniRoll(H, H.tee, dir, speed, clock)
          for (const p of r.points) {
            if (p.hidden) continue
            for (const m of moversAt(H, clock + p.t)) {
              if (!m.seg) continue
              checked++
              assert.ok(near(p, m.seg.a, m.seg.b) > TUNING.ball.radius * 0.9, `${H.name}: inside the ${m.kind} at ${dir}°, ${speed.toFixed(1)} m/s, clock ${clock}, t ${p.t.toFixed(2)}`)
            }
          }
        }
      }
    }
  }
  assert.ok(checked > 10000)
})

test('off a wall at the mirrored angle, a little slower', () => {
  // A plain box: putt at 30° to the right into the side wall.
  const H = placeHole({ name: 'Box', par: 2, outline: [[-1, 0], [1, 0], [1, 12], [-1, 12]], tee: { x: 0, z: 1 }, cup: { x: 0, z: 11.5 } }, { x: 0, z: 0 })
  const r = miniRoll(H, H.tee, 30, 3, 0)
  assert.equal(r.bounces[0].kind, 'wall')
  // The point nearest the wall is where it bounced.
  const hitAt = r.points.reduce((best, p, i) => (p.x > r.points[best].x ? i : best), 0)
  const before = r.points[hitAt - 6]
  const atWall = r.points[hitAt]
  const after = r.points[hitAt + 8]
  const inAngle = (Math.atan2(atWall.x - before.x, atWall.z - before.z) * 180) / Math.PI
  const outAngle = (Math.atan2(after.x - atWall.x, after.z - atWall.z) * 180) / Math.PI
  assert.ok(Math.abs(inAngle - 30) < 2, `in at ${inAngle.toFixed(1)}°`)
  assert.ok(outAngle < -15 && outAngle > -32, `out at ${outAngle.toFixed(1)}° (mirrored, the slide shaving a little off)`)
  const sp = (a, b) => Math.hypot(b.x - a.x, b.z - a.z) / (b.t - a.t)
  assert.ok(sp(atWall, after) < sp(before, atWall), 'slower after the bounce')
})

test('ramps: up onto the raised deck with pace, and a gentle putt rolls back down', () => {
  const H = byName('Up and Over')
  const deck = H.base + 0.2
  const up = miniRoll(H, H.tee, 0, 3.2, 0)
  assert.ok(Math.abs(up.rest.y - TUNING.ball.radius - deck) < 0.01, `rests on the deck: ${up.rest.y.toFixed(3)}`)
  const back = miniRoll(H, H.tee, 0, 1.9, 0)
  const top = Math.max(...back.points.map((p) => p.z))
  assert.ok(local(H, { x: 0, z: top }).z > 1.6, 'it got onto the ramp')
  assert.ok(local(H, back.rest).z < 1.5, `and rolled back down to ${local(H, back.rest).z.toFixed(2)}`)
})

test('the jump: off the kicker the ball flies over the pond with pace, and drops in the water without it', () => {
  const H = byName('Up and Over')
  const firm = miniRoll(H, H.tee, 0, 5.2, 0)
  assert.ok(firm.bounces.some((b) => b.kind === 'land' && b.t > 0.5), 'it landed from a flight')
  assert.equal(firm.water, false)
  assert.ok(local(H, firm.rest).z > 6.3 || firm.holed, `beyond the pond: ${local(H, firm.rest).z.toFixed(2)}`)
  // In the air it's higher than the surface below it.
  assert.ok(firm.points.some((p) => p.y - TUNING.ball.radius > H.height(p.x, p.z) + 0.1), 'it flew')
  const soft = miniRoll(H, H.tee, 0, 3.9, 0)
  assert.equal(soft.water, true, `short of the far side: ${local(H, soft.rest).z.toFixed(2)}`)
})

test('a tunnel: in at the mouth on the left, out beyond the wall on the right a moment later', () => {
  const H = byName('Tunnel Vision')
  const r = miniRoll(H, H.tee, -9, 3, 0)
  const hidden = r.points.filter((p) => p.hidden)
  assert.equal(hidden.length, 2, 'in, then out')
  assert.ok(hidden[1].t - hidden[0].t > 0.1, 'it takes a moment')
  const outAt = local(H, hidden[1])
  assert.ok(outAt.z > 4 && outAt.x > 0.3, `out on the far side, right: ${outAt.x.toFixed(2)}, ${outAt.z.toFixed(2)}`)
  assert.ok(local(H, r.rest).z > 4, 'and it carries on up the hole')
  // Straight up the middle meets the wall instead.
  const blocked = miniRoll(H, H.tee, 0, 3, 0)
  assert.ok(local(H, blocked.rest).z < 4)
  assert.equal(blocked.points.some((p) => p.hidden), false)
})

test('the toys move on the hole’s fixed clock: the same putt at the same moment always does the same thing, and timing decides it', () => {
  const H = byName('Windmill Lane')
  for (const clock of [0, 1.3, 4.7]) assert.deepEqual(miniRoll(H, H.tee, 0, 4.4, clock), miniRoll(H, H.tee, 0, 4.4, clock), `at ${clock}`)
  // The gate and the windmill: at some moments the putt gets through both, at others it's turned back.
  const outcomes = new Set()
  for (let clock = 0; clock < 6; clock += 0.25) {
    const r = miniRoll(H, H.tee, 0, 5, clock)
    outcomes.add(r.holed || local(H, r.rest).z > 7.3 ? 'through' : r.bounces.some((b) => b.kind === 'gate' || b.kind === 'windmill') ? 'blocked' : 'other')
  }
  assert.ok(outcomes.has('through') && outcomes.has('blocked'), [...outcomes].join(', '))
  // The windmill is shut while a blade hangs over the gap, open between blades.
  const shut = []
  for (let t = 0; t < 6; t += 0.05) shut.push(moversAt(H, t).find((m) => m.kind === 'windmill').shut)
  const share = shut.filter(Boolean).length / shut.length
  assert.ok(share > 0.15 && share < 0.5, `shut ${Math.round(share * 100)}% of the time`)
})

test('the spinning bar knocks a ball back at some moments and lets it by at others', () => {
  const H = byName('Tunnel Vision')
  const kinds = new Set()
  for (let clock = 0; clock < 4; clock += 0.2) {
    const r = miniRoll(H, H.tee, -9, 3.4, clock)
    kinds.add(r.bounces.some((b) => b.kind === 'bar') ? 'hit' : 'missed')
  }
  assert.deepEqual([...kinds].sort(), ['hit', 'missed'])
})

test('sand slows the ball hard; water ends the putt (a penalty)', () => {
  const H = byName('Bank Shot')
  const into = miniRoll(H, { x: H.origin.x + 0.8 - 0.1, z: H.origin.z + 6.8 }, 90, 1.6, 0) // along the top, through the sand
  const noSand = placeHole({ ...TEST_HOLES[0], sand: [] })
  const clear = miniRoll(noSand, { x: H.origin.x + 0.8 - 0.1, z: H.origin.z + 6.8 }, 90, 1.6, 0)
  assert.ok(into.length < clear.length * 0.75, `with sand ${into.length.toFixed(2)} m, without ${clear.length.toFixed(2)} m`)
  const wet = miniRoll(byName('Up and Over'), byName('Up and Over').tee, 0, 3.9, 0)
  assert.equal(wet.water, true)
  assert.equal(wet.holed, false)
})

// ---- the Boardwalk: the first mini golf course ----------------------------------------------------
import { BOARDWALK } from '../src/minigolf-holes.js'
import { pathField, robotPlay } from './mini-robot.mjs'

const boardwalk = BOARDWALK.map((d) => placeHole(d))

test('the Boardwalk is nine named holes, par 2 to 4, all plain data', () => {
  assert.equal(BOARDWALK.length, 9)
  for (const def of BOARDWALK) {
    assert.ok(def.name && def.par >= 2 && def.par <= 4, def.name)
    assert.deepEqual(JSON.parse(JSON.stringify(def)), def, def.name)
  }
  assert.equal(BOARDWALK.reduce((a, h) => a + h.par, 0), 26)
})

test('every Boardwalk hole can be holed in one: its ace drops, at a pace a full bar can give', () => {
  for (const [i, H] of boardwalk.entries()) {
    const { aim, speed, clock } = BOARDWALK[i].ace
    const r = miniRoll(H, H.tee, aim, speed, clock)
    assert.equal(r.holed, true, `${H.name}: the ace at ${aim}°, ${speed} m/s, ${clock} s`)
    assert.ok(speed <= Math.sqrt(2 * TUNING.mini.roll * H.range), `${H.name}: within the full bar`)
  }
})

test('no Boardwalk hole traps a ball: from the tee and from wherever random putts stop, the test player always holes out within the stroke limit', () => {
  let seed = 11
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const H of boardwalk) {
    const field = pathField(H)
    assert.ok(field(H.tee) < Infinity, `${H.name}: the cup can be reached from the tee`)
    const starts = [H.tee]
    while (starts.length < 3) {
      const r = miniRoll(H, H.tee, (rand() - 0.5) * 140, 0.8 + rand() * 3.2, rand() * 6)
      if (!r.water && !r.out && !r.holed) starts.push({ x: r.rest.x, z: r.rest.z })
    }
    for (const s of starts) {
      assert.ok(field(s) < Infinity, `${H.name}: a ball at ${(s.x - H.origin.x).toFixed(2)}, ${(s.z - H.origin.z).toFixed(2)} can still get to the cup`)
      const play = robotPlay(H, s, 0, { field, step: 10 })
      assert.equal(play.holed, true, `${H.name}: holed out from ${(s.x - H.origin.x).toFixed(2)}, ${(s.z - H.origin.z).toFixed(2)}`)
      assert.ok(play.strokes <= TUNING.mini.strokes)
    }
  }
})
