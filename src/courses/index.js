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
//                huts: [[x, z, turn]] }
import seaside from './seaside.js'
import testFlats from './test-flats.js'

export const COURSES = [seaside, testFlats]

/** The courses players can pick: the hidden ones only with ?testcourse in the address. */
export function pickable(search = globalThis.location?.search ?? '') {
  const all = /[?&]testcourse\b/.test(search)
  return COURSES.filter((c) => all || !c.hidden)
}

/** A course by id (Seaside for an unknown one). */
export const courseById = (id) => COURSES.find((c) => c.id === id) ?? seaside
