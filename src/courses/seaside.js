// Seaside: the first course, on the resort's own coast south of the driving range. A course is
// only data (see courses/index.js for what each field means); course.js, links.js, terrain.js and
// scenery.js read whichever course is being played.
//
// Game space as everywhere: x right of the range's tee, z downrange, metres. The course lies
// behind the range (z below −100): the sea to the east, the hills to the west.

/**
 * The holes, in the order they're played: a loop out from the clubhouse and back.
 *   tee, cup: {x, z}
 *   green: described like the practice green (green.js): a centre, half-widths, a fringe, a base
 *     height, a tilt (rise per metre along +x, and along +z) and soft humps
 *   fairway: the mown line from the tee to the green, as points (a par 3 has none: its green has
 *     an apron); `via` is where the tee shot is aimed, and clubbed for, on a hole that bends
 *   sand: bunkers, each an ellipse { x, z, rx, rz, rot (degrees, +x toward +z) } with a lobed,
 *     irregular edge (trapEdge); beaches are the shore's (links.js)
 *   water: ponds, the same way with a gentler edge (the sea is links.js's coast)
 */
const holes = [
  {
    // Along the clifftop out to the headland, bending right, the sea all down the right and the
    // lighthouse behind the green.
    name: 'Lighthouse Point',
    par: 4,
    tee: { x: -95, z: -366 },
    via: { x: 112, z: -267 }, // where a full drive comes down, round the bend
    fairway: [{ x: -95, z: -366 }, { x: 23, z: -298 }, { x: 151, z: -253 }],
    green: {
      x: 151,
      z: -253,
      rx: 13.5,
      rz: 12,
      fringe: 0.22,
      base: 0.3,
      tilt: [-0.012, -0.01], // falls toward the sea, to the east and south
      bumps: [
        { x: -5, z: 3, h: 0.14, r: 3 }, // a shoulder on the way in
        { x: 4, z: -4, h: -0.1, r: 3.2 } // a hollow by the cliff
      ]
    },
    cup: { x: 154, z: -251 },
    sand: [
      { x: 5, z: -277, rx: 13.5, rz: 7, rot: 28 }, // left of where drives land
      { x: 129, z: -240, rx: 8.5, rz: 5, rot: 35 }, // short left of the green
      { x: 174, z: -247, rx: 5, rz: 8.5, rot: 0 } // beyond it
    ],
    water: []
  },
  {
    // From the headland across the bay to a green on the beach, the huts behind it.
    name: 'Beach Hut Bay',
    par: 3,
    tee: { x: 147, z: -220 },
    fairway: [],
    green: {
      x: 23,
      z: -161,
      rx: 12,
      rz: 11,
      fringe: 0.22,
      base: 0.35,
      tilt: [0.014, 0.008], // rises away from the tee, toward the huts
      bumps: [
        { x: 4, z: -3, h: 0.12, r: 2.8 },
        { x: -4, z: 3, h: -0.09, r: 3 }
      ]
    },
    cup: { x: 21, z: -160 },
    // The beach between the bay and the green is the shore's own sand (links.js), wider here.
    sand: [
      { x: 2, z: -145, rx: 7.5, rz: 4.6, rot: -30 }, // a pot bunker behind
      { x: 5, z: -174, rx: 6, rz: 4.2, rot: 40 } // and one short left
    ],
    water: []
  },
  {
    // Back inland down a valley between the hills, bending left, to a green by the clubhouse
    // with a pond across its front.
    name: 'Shady Hill',
    par: 4,
    tee: { x: -25, z: -132 },
    via: { x: -120, z: -236 }, // a lay-up past the bend, short of the pond; the pin is a driver away over the hill
    fairway: [{ x: -25, z: -132 }, { x: -118, z: -207 }, { x: -123, z: -326 }],
    green: {
      x: -123,
      z: -326,
      rx: 13,
      rz: 12,
      fringe: 0.24,
      base: 0.45,
      tilt: [0.012, 0.01], // falls toward the front left
      bumps: [
        { x: 3, z: 0, h: 0.16, r: 3 }, // a ridge through the middle
        { x: -5, z: -4, h: -0.1, r: 2.8 }
      ]
    },
    cup: { x: -125, z: -328 },
    sand: [
      { x: -138, z: -203, rx: 7.5, rz: 13.5, rot: -35 }, // on the outside of the bend
      { x: -99, z: -329, rx: 5, rz: 9, rot: 0 }, // left of the green
      { x: -130, z: -348, rx: 8.5, rz: 4.6, rot: 0 } // behind it
    ],
    water: [{ x: -136, z: -288, rx: 23, rz: 12, rot: 0 }] // carry it, lay up, or skirt it on the left
  }
]


export default {
  id: 'seaside',
  name: 'Seaside',
  icon: '🌊',
  color: '#1f9fd6',
  blurb: 'Clifftops, a bay of beach huts and a shady valley home to the clubhouse. The sea is never far away.',
  holes,
  // The ground the holes are laid on (links.js).
  land: {
    // The shore, north to south: the land is to its west. It runs down from the range's own shore,
    // cuts in for the bay, out round the headland (the lighthouse is on its tip), and back along
    // the cliff the first hole follows.
    coast: [
      [83, -40], [80, -107], [70, -139], [60, -161], [60, -184], [83, -203], [115, -207], [151, -200], [193, -203], [220, -221], [220, -252], [180, -273],
      [118, -293], [37, -330], [-36, -388], [-91, -500], [-150, -640], [-150, -1200]
    ],
    // Soft mounds { x, z, rx, rz, h }. The holes' valleys are cut through them.
    hills: [
      { x: -170, z: -150, rx: 100, rz: 72, h: 20 }, // the big one, north-west: the third hole runs under it
      { x: -52, z: -222, rx: 44, rz: 56, h: 12 }, // inside the third hole's bend
      { x: -190, z: -268, rx: 44, rz: 62, h: 15 }, // west of the pond
      { x: -84, z: -92, rx: 66, rz: 30, h: 9 }, // between the course and the range
      { x: 60, z: -250, rx: 46, rz: 26, h: 5 }, // a low rise inside the first hole's bend
      { x: -200, z: -420, rx: 60, rz: 60, h: 14 } // behind the clubhouse
    ],
    rolls: 0.7, // gentle rolls off the mown ground (× about 0–1.8 m)
    farHills: { west: -230, south: -470 }, // far hills close the view past these
    // The beach: a narrow strip everywhere, opening out at the head of the bay, before the second green.
    beach: { width: 7, bay: { x: 58, z: -168, w: 24, r: 20 } }
  },
  // What dresses it (scenery.js).
  dressing: {
    valleys: [2], // a loose line of trees down each side of these holes' fairways
    farTrees: true, // scattered trees on the far hills to the west and south
    palms: true, // palms a little inland of the shore
    lighthouse: { x: 203, z: -236 },
    clubhouse: { x: -140, z: -398, rot: -0.5 },
    huts: [[10, -128, 0.25], [22, -124, 0], [34, -125, -0.25]] // behind the second green: [x, z, turn]
  }
}
