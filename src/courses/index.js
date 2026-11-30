// Every course, and the one being played. A course is a plain object, so a new one is a new file
// here and nothing else:
//
//   id, name                 its save key and its name
//   icon, color, blurb       for the picker: an emoji on the phones' cards, a colour, a line about it
//   hidden                   left off the picker (a test course), unless the address has ?testcourse
//   holes: [{                in the order they're played
//     name, par, tee: {x, z}, cup: {x, z}
//     via?                   where a tee shot round a bend is aimed and clubbed for
//     fairway: [{x, z}]      the mown line from the tee to the green (none on a par 3)
//     green                  { x, z, rx, rz, fringe, base, tilt: [x, z], bumps: [{ x, z, h, r }] } (green.js)
//     sand, water            bunkers and ponds: ellipses { x, z, rx, rz, rot }
//     patches?               any other lie: ellipses with `lie` naming one of the course's `lies`
//   }]
//   land: {                  the ground the holes lie on (links.js)
//     coast: [[x, z]…]       the shore, the land to its west (none: no sea)
//     hills: [{ x, z, rx, rz, h }]
//     rolls?, farHills?: { west, south }, beach?: { width, bay?: { x, z, w, r } }
//   }
//   lies?: { id: { name, color, land, bounce, roll, rollScale, carry, penalty } }   lies of its own (lieRule)
//   dressing?: { valleys: [hole index], farTrees, palms, lighthouse: {x, z}, clubhouse: {x, z, rot},
//                huts: [[x, z, turn]], trees: 'pine', bushes: false, tufts: false, lanterns,
//                lodge: {x, z, rot}, skiLift: { from, to }, scatter, scatterPalms, rocks,
//                volcano: { x, z, r, h }, bridges: [{ x, z, rot, len }] }
//   holes[].vents?: steam vents [{ x, z, phase }] (flight.js: they puff on TUNING.vents' timing)
//   palette.bunker, palette.bunkerLip: [face, crest]  the bunkers' colour (the volcano's black ash)
//   lies[].glow: a lie lit from within (lava); with penalty it sinks the ball
//   routes?: [{ id, name, holes: [indices], key? }]   ways round (Seaside: the front 3 or all 9)
//   lieMap?: { builtIn: own }  call a built-in lie by one of its own (the snow course: rough → snow)
//   palette?: { rough, hillLow, hillHigh, sand, wetSand }  its ground's colours
//   holes[].lift?             the tee this high (m): the hole is played downhill to its green
//   world?: another place's sky, haze, sea, ground, light and music (scenery.js setWorld,
//           lighting.js setWorld, sfx.js setMusic): { range: false, sea: false | true | 'open',
//           clouds, snow, ground, sky: { top, horizon, stars, aurora }, fog: { color, near, far },
//           light: { sun, fill, rim, exposure, sky }, music: { roots, bpm, voice, bells } }
import seaside from './seaside.js'
import testFlats from './test-flats.js'
import snow from './snow.js'
import volcano from './volcano.js'

export const COURSES = [seaside, snow, volcano, testFlats]

/** The courses players can pick: the hidden ones only with ?testcourse in the address. */
export function pickable(search = globalThis.location?.search ?? '') {
  const all = /[?&]testcourse\b/.test(search)
  return COURSES.filter((c) => all || !c.hidden)
}

/** A course by id (Seaside for an unknown one). */
export const courseById = (id) => COURSES.find((c) => c.id === id) ?? seaside
