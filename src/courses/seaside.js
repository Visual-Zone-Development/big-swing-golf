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
    // Out along the clifftop to the lighthouse, with a cove of the sea cut into the corner (0.22.0).
    // Safe: a 3-wood to the left of the cove and a short iron round it. Bold: a 200 m carry straight
    // over the water to the headland's own strip of fairway, leaving a wedge. Short of it is the beach.
    name: 'Lighthouse Point',
    par: 4,
    tee: { x: -95, z: -366 },
    via: { x: 46, z: -229 }, // the safe drive (a 3-wood), left of the cove
    fairway: [{ x: -95, z: -366 }, { x: 46, z: -229 }, { x: 151, z: -253 }],
    alt: [{ x: 102, z: -282 }, { x: 151, z: -253 }], // the headland, for a drive over the cove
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
      { x: 55, z: -200, rx: 8, rz: 5, rot: -5 }, // through the corner, for a drive that runs on
      { x: 129, z: -240, rx: 8.5, rz: 5, rot: 35 }, // short left of the green
      { x: 174, z: -247, rx: 5, rz: 8.5, rot: 0 } // beyond it
    ],
    water: []
  },
  {
    // From the headland across the bay to a long green across the beach, the huts behind it
    // (0.22.0). The cup is on its right end, tucked behind a bunker on the beach side: go at it, or
    // play to the open left end and face a long putt.
    name: 'Beach Hut Bay',
    par: 3,
    tee: { x: 147, z: -220 },
    fairway: [],
    green: {
      x: 18,
      z: -163,
      rx: 9.5,
      rz: 19,
      fringe: 0.22,
      base: 0.35,
      tilt: [0.014, 0.008], // rises away from the tee, toward the huts
      bumps: [
        { x: 4, z: -3, h: 0.12, r: 2.8 },
        { x: -4, z: 3, h: -0.09, r: 3 }
      ]
    },
    cup: { x: 19, z: -153 },
    // The beach between the bay and the green is the shore's own sand (links.js), wider here.
    sand: [
      { x: 36, z: -150, rx: 5, rz: 9, rot: 0 }, // in front of the pin
      { x: -3, z: -150, rx: 6, rz: 4, rot: 60 }, // behind it
      { x: 2, z: -187, rx: 6, rz: 4.2, rot: 40 } // off the open end
    ],
    water: []
  },
  {
    // Back inland to a green by the clubhouse with a pond across its right front (0.22.0): two
    // roads with trees between. The low road bends round to the right, wide, then over the pond.
    // The short road goes straight at it between two bunkers, with a clear look at the green.
    name: 'Shady Hill',
    par: 4,
    tee: { x: -25, z: -132 },
    via: { x: -120, z: -236 }, // the low road: a lay-up past the bend, short of the pond
    fairway: [{ x: -25, z: -132 }, { x: -118, z: -207 }, { x: -123, z: -326 }],
    alt: [{ x: -25, z: -132 }, { x: -123, z: -326 }], // the short road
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
      { x: -68, z: -258, rx: 9, rz: 4.5, rot: -127 }, // the short road's pair, either side of where drives land
      { x: -93, z: -232, rx: 8, rz: 4.5, rot: -127 },
      { x: -99, z: -329, rx: 5, rz: 9, rot: 0 }, // left of the green
      { x: -130, z: -348, rx: 8.5, rz: 4.6, rot: 0 } // behind it
    ],
    water: [{ x: -136, z: -288, rx: 23, rz: 12, rot: 0 }], // carry it from the low road
    trees: [{ x: -99, z: -222 }, { x: -95, z: -219 }, { x: -91, z: -214 }, { x: -87, z: -209 }] // between the roads
  },
  // ---- the back six (0.19.0): out from the clubhouse along the cliff, round the far hills, home ----
  {
    // South along the clifftop from beside the clubhouse, the sea all down the left, then bending
    // right into the hills to a green above the cove.
    name: 'Cliff Walk',
    par: 4,
    tee: { x: -100, z: -425 },
    via: { x: -180, z: -620 }, // where a full drive comes down, at the bend
    fairway: [{ x: -100, z: -425 }, { x: -180, z: -620 }, { x: -275, z: -690 }],
    green: {
      x: -275,
      z: -690,
      rx: 13,
      rz: 11.5,
      fringe: 0.22,
      base: 0.35,
      tilt: [0.012, -0.008],
      bumps: [
        { x: -4, z: 2, h: 0.12, r: 3 },
        { x: 4, z: -3, h: -0.1, r: 2.8 }
      ]
    },
    cup: { x: -272, z: -688 },
    sand: [
      { x: -206, z: -652, rx: 11, rz: 6, rot: -35 }, // on the outside of the bend
      { x: -258, z: -706, rx: 6, rz: 4.2, rot: 20 }, // short left of the green
      { x: -292, z: -675, rx: 4.5, rz: 7, rot: 0 } // beyond it
    ],
    water: []
  },
  {
    // West across a cove pond to a green tucked under the hills: carry it or get wet.
    name: 'Cove Carry',
    par: 3,
    tee: { x: -300, z: -705 },
    fairway: [],
    green: {
      x: -400,
      z: -630,
      rx: 12,
      rz: 11,
      fringe: 0.22,
      base: 0.3,
      tilt: [-0.01, 0.012],
      bumps: [
        { x: 3, z: -3, h: 0.14, r: 2.6 },
        { x: -4, z: 3, h: -0.08, r: 3 }
      ]
    },
    cup: { x: -402, z: -628 },
    sand: [
      { x: -386, z: -612, rx: 6, rz: 4, rot: 30 }, // back right
      { x: -419, z: -642, rx: 4.2, rz: 6.5, rot: 10 } // left of the green
    ],
    water: [{ x: -352, z: -669, rx: 24, rz: 14, rot: -37 }] // right across the line in
  },
  {
    // The long one: north up a pine-lined valley between the far hills, a cross bunker to clear
    // with the second, to a green under the big hill.
    name: 'Long Pines',
    par: 5,
    tee: { x: -420, z: -600 },
    via: { x: -440, z: -380 }, // a full drive, straight up the valley
    fairway: [{ x: -420, z: -600 }, { x: -440, z: -380 }, { x: -410, z: -150 }],
    green: {
      x: -410,
      z: -150,
      rx: 13.5,
      rz: 12,
      fringe: 0.22,
      base: 0.4,
      tilt: [0.01, 0.012],
      bumps: [
        { x: 3, z: 3, h: 0.16, r: 3 },
        { x: -5, z: -2, h: -0.1, r: 2.8 }
      ]
    },
    cup: { x: -408, z: -148 },
    sand: [
      { x: -421, z: -358, rx: 10, rz: 6, rot: 15 }, // right of where drives land
      { x: -430, z: -255, rx: 12, rz: 5, rot: 80 }, // across the fairway, for the second to carry
      { x: -393, z: -166, rx: 6, rz: 4.2, rot: -20 }, // short right of the green
      { x: -428, z: -136, rx: 4.5, rz: 6, rot: 0 } // left of it
    ],
    water: []
  },
  {
    // A short hop east over a hollow to a green in the big hill's shoulder.
    name: 'Hilltop Hop',
    par: 3,
    tee: { x: -385, z: -120 },
    fairway: [],
    green: {
      x: -275,
      z: -150,
      rx: 11,
      rz: 10,
      fringe: 0.22,
      base: 0.35,
      tilt: [-0.012, -0.01],
      bumps: [
        { x: -3, z: 2, h: 0.12, r: 2.6 },
        { x: 3, z: -3, h: -0.09, r: 2.6 }
      ]
    },
    cup: { x: -277, z: -149 },
    sand: [
      { x: -290, z: -166, rx: 6, rz: 4, rot: -25 }, // short left
      { x: -262, z: -136, rx: 5, rz: 4.2, rot: 15 } // back right
    ],
    water: []
  },
  {
    // South along the ridge, bending right past a fairway bunker to a green in a dell.
    name: 'Ridge Run',
    par: 4,
    tee: { x: -245, z: -180 },
    via: { x: -280, z: -330 },
    fairway: [{ x: -245, z: -180 }, { x: -280, z: -330 }, { x: -345, z: -420 }],
    green: {
      x: -345,
      z: -420,
      rx: 12.5,
      rz: 11,
      fringe: 0.22,
      base: 0.35,
      tilt: [0.011, 0.009],
      bumps: [
        { x: 4, z: -2, h: 0.13, r: 2.8 },
        { x: -3, z: 3, h: -0.09, r: 2.8 }
      ]
    },
    cup: { x: -347, z: -418 },
    sand: [
      { x: -300, z: -342, rx: 9, rz: 6, rot: 40 }, // on the outside of the bend
      { x: -330, z: -406, rx: 5, rz: 4, rot: 0 }, // short right
      { x: -361, z: -436, rx: 6, rz: 4, rot: -30 } // beyond it
    ],
    water: []
  },
  {
    // Home: east, then bending left round a pond on the corner, back up to a green by the clubhouse.
    // Short enough to drive the corner and pitch on, if you dare the pond.
    name: 'Home Bend',
    par: 4,
    tee: { x: -350, z: -455 },
    via: { x: -240, z: -560 }, // round the corner, past the pond
    fairway: [{ x: -350, z: -455 }, { x: -240, z: -560 }, { x: -205, z: -450 }],
    green: {
      x: -205,
      z: -450,
      rx: 12.5,
      rz: 11.5,
      fringe: 0.22,
      base: 0.4,
      tilt: [-0.01, 0.012],
      bumps: [
        { x: -3, z: -3, h: 0.14, r: 2.8 },
        { x: 4, z: 3, h: -0.1, r: 3 }
      ]
    },
    cup: { x: -207, z: -452 },
    sand: [
      { x: -226, z: -578, rx: 10, rz: 6, rot: 50 }, // on the outside of the corner
      { x: -191, z: -466, rx: 5, rz: 4, rot: 0 }, // short right
      { x: -221, z: -434, rx: 6, rz: 4, rot: 20 } // back left
    ],
    water: [{ x: -268, z: -515, rx: 15, rz: 10, rot: 45 }] // in the corner
  }
]


export default {
  id: 'seaside',
  name: 'Seaside',
  icon: '🌊',
  color: '#1f9fd6',
  blurb: 'Clifftops, a bay of beach huts and a shady valley home to the clubhouse. The sea is never far away.',
  holes,
  // Played as the front 3 (0.21.0: only 3-hole rounds for now; all nine was its second way round
  // from 0.19.0, under 'seaside-all'). Its bests carry on under 'seaside'. The back six still
  // shape the ground.
  routes: [{ id: 'front', name: '', holes: [0, 1, 2], key: 'seaside' }],
  // The ground the holes are laid on (links.js).
  land: {
    // The shore, north to south: the land is to its west. It runs down from the range's own shore,
    // cuts in for the bay, out round the headland (the lighthouse is on its tip), in again for the
    // cove in the first hole's corner (0.22.0), and back along the cliff.
    coast: [
      [83, -40], [80, -107], [70, -139], [60, -161], [60, -184], [83, -203], [115, -207], [151, -200], [193, -203], [220, -221], [220, -252], [180, -273],
      [109, -298], [86, -289], [62, -272], [31, -281], [1, -311], [-24, -329], [-36, -350], [-33, -377], [-36, -388], [-91, -500], [-150, -640], [-150, -1200]
    ],
    // Soft mounds { x, z, rx, rz, h }. The holes' valleys are cut through them.
    hills: [
      { x: -170, z: -150, rx: 100, rz: 72, h: 20 }, // the big one, north-west: the third hole runs under it
      { x: -52, z: -222, rx: 44, rz: 56, h: 12 }, // inside the third hole's bend
      { x: -190, z: -268, rx: 44, rz: 62, h: 15 }, // west of the pond
      { x: -84, z: -92, rx: 66, rz: 30, h: 9 }, // between the course and the range
      { x: 60, z: -250, rx: 46, rz: 26, h: 5 }, // a low rise on the headland's neck
      { x: -200, z: -420, rx: 60, rz: 60, h: 14 } // behind the clubhouse
    ],
    rolls: 0.7, // gentle rolls off the mown ground (× about 0–1.8 m)
    farHills: { west: -230, south: -470 }, // far hills close the view past these
    // The beach: a narrow strip everywhere, opening out at the head of the bay, before the second green.
    beach: { width: 7, bay: { x: 58, z: -168, w: 24, r: 20 } }
  },
  // What dresses it (scenery.js).
  dressing: {
    valleys: [2, 5], // a loose line of trees down each side of these holes' fairways
    farTrees: true, // scattered trees on the far hills to the west and south
    palms: true, // palms a little inland of the shore
    lighthouse: { x: 203, z: -236 },
    clubhouse: { x: -140, z: -398, rot: -0.5 },
    huts: [[10, -128, 0.25], [22, -124, 0], [34, -125, -0.25]] // behind the second green: [x, z, turn]
  }
}
