// Mini golf test holes: one or two of the engine's pieces each (minigolf.js), so every piece can be
// tried and tested. Plain data: metres from the hole's origin, x right, z toward the cup.
//   outline: the walls all round, as [x, z] corners · walls: more walls inside, as lines of [x, z]
//   tee, cup: {x, z} · aim: the starting line from the tee (degrees, 0 = straight up the hole)
//   range: m on the flat for a full bar · ramps: { x, z (the low end's middle), dir, l, w, h0, h1 }
//   levels: { poly: [[x, z]…], h } · tunnels: { a: {x, z, dir}, b: {x, z, dir} }
//   movers: { kind: 'windmill', x, z, dir, gap, period } | { kind: 'gate', a, b, len, period }
//           | { kind: 'bar', x, z, len, period } · sand, water: ellipses { x, z, rx, rz, rot }
//   props: for the look only { kind: 'lighthouse', x, z } | { kind: 'planter', x, z, w, l } · ace: a hole in one { aim, speed, clock }
export const TEST_HOLES = [
  {
    name: 'Bank Shot',
    par: 2,
    // Up a lane, then right along the top: play it off the far wall, past the sand.
    outline: [[-0.8, 0], [0.8, 0], [0.8, 5.9], [4.6, 5.9], [4.6, 7.7], [-0.8, 7.7]],
    tee: { x: 0, z: 0.6 },
    cup: { x: 3.7, z: 6.8 },
    aim: 0,
    range: 9,
    sand: [{ x: 2, z: 6.8, rx: 0.45, rz: 0.4 }]
  },
  {
    name: 'Up and Over',
    par: 3,
    // Up a ramp onto a raised deck, off the kicker at its end, over a pond to the green beyond.
    outline: [[-0.8, 0], [0.8, 0], [0.8, 9], [-0.8, 9]],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0, z: 8 },
    aim: 0,
    range: 26,
    ramps: [
      { x: 0, z: 1.5, dir: 0, l: 1, w: 1.6, h0: 0, h1: 0.2 },
      { x: 0, z: 4.5, dir: 0, l: 0.8, w: 1.6, h0: 0.2, h1: 0.38 } // the kicker
    ],
    levels: [
      { poly: [[-0.8, 2.5], [0.8, 2.5], [0.8, 4.5], [-0.8, 4.5]], h: 0.2 },
      { poly: [[-0.8, 6.3], [0.8, 6.3], [0.8, 9], [-0.8, 9]], h: 0.1 }
    ],
    water: [{ x: 0, z: 5.8, rx: 0.8, rz: 0.48 }]
  },
  {
    name: 'Tunnel Vision',
    par: 3,
    // A wall right across: the only way through is the pipe on the left. Then past the spinning bar.
    outline: [[-1, 0], [1, 0], [1, 9], [-1, 9]],
    walls: [[[-1, 4], [1, 4]]],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0, z: 8.2 },
    aim: -9,
    range: 10,
    tunnels: [{ a: { x: -0.6, z: 3.78, dir: 0 }, b: { x: 0.6, z: 4.22, dir: 0 } }],
    movers: [{ kind: 'bar', x: 0, z: 6.6, len: 1.3, period: 4 }]
  },
  {
    name: 'Windmill Lane',
    par: 3,
    // A sliding gate opens and shuts the gap in the first wall; the windmill's blades the gap in
    // the second. Time it.
    outline: [[-1, 0], [1, 0], [1, 10], [-1, 10]],
    walls: [
      [[-1, 3.5], [-0.3, 3.5]],
      [[0.3, 3.5], [1, 3.5]],
      // The windmill's base: a passage 0.5 wide through it.
      [[-1, 6.7], [-0.25, 6.7], [-0.25, 7.3], [-1, 7.3]],
      [[1, 6.7], [0.25, 6.7], [0.25, 7.3], [1, 7.3]]
    ],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0, z: 9 },
    aim: 0,
    range: 12,
    movers: [
      { kind: 'gate', a: { x: -0.66, z: 3.44 }, b: { x: 0, z: 3.44 }, len: 0.7, period: 3 },
      { kind: 'windmill', x: 0, z: 6.64, dir: 0, gap: 0.5, period: 6, blades: 4 }
    ]
  }
]

/**
 * The Boardwalk: the first mini golf course, nine toy holes on a boardwalk by the beach huts,
 * building up from a straight putt to a lighthouse to putt through. Each hole keeps `ace`: a putt
 * that holes it in one (the line in degrees, the speed in m/s, the moment on the hole's clock), so
 * the tests can show every hole can be aced.
 */
export const BOARDWALK = [
  {
    name: 'Straight Away',
    ace: { aim: 0, speed: 2.8, clock: 0 }, // a hole in one
    par: 2,
    outline: [[-0.75, 0], [0.75, 0], [0.75, 8], [-0.75, 8]],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0, z: 7.2 },
    range: 9
  },
  {
    name: 'Bank On It',
    ace: { aim: 22.46, speed: 3.76, clock: 0 }, // a hole in one
    par: 2,
    // Up the lane into the angled bumper in the corner, and off it along the top to the cup.
    outline: [[-0.75, 0], [0.75, 0], [0.75, 5.6], [3.2, 5.6], [3.2, 7.2], [-0.75, 7.2]],
    walls: [[[-0.75, 5.95], [0.5, 7.2]]],
    tee: { x: 0, z: 0.6 },
    cup: { x: 2.5, z: 6.5 },
    aim: 0,
    range: 13
  },
  {
    name: 'Ramp Up',
    ace: { aim: 2.15, speed: 3.68, clock: 0 }, // a hole in one
    par: 3,
    // Firm enough up the ramp onto the deck, or it rolls back to your feet.
    outline: [[-0.8, 0], [0.8, 0], [0.8, 10], [-0.8, 10]],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0.3, z: 8.6 },
    range: 14,
    ramps: [{ x: 0, z: 3, dir: 0, l: 1.5, w: 1.6, h0: 0, h1: 0.25 }],
    levels: [{ poly: [[-0.8, 4.5], [0.8, 4.5], [0.8, 10], [-0.8, 10]], h: 0.25 }]
  },
  {
    name: 'Pipe Dream',
    ace: { aim: 9.14, speed: 3.12, clock: 0 }, // a hole in one
    par: 3,
    // A wall right across: in the pipe on the right, out on the left, straight on to the cup.
    outline: [[-1.2, 0], [1.2, 0], [1.2, 10], [-1.2, 10]],
    walls: [[[-1.2, 4.5], [1.2, 4.5]]],
    tee: { x: 0, z: 0.6 },
    cup: { x: -0.75, z: 8.6 },
    aim: 6,
    range: 10,
    tunnels: [{ a: { x: 0.75, z: 4.28, dir: 0 }, b: { x: -0.75, z: 4.72, dir: 0 } }]
  },
  {
    name: 'Windmill',
    ace: { aim: 0, speed: 3.68, clock: 0 }, // a hole in one
    par: 3,
    // Through the gap under the windmill, between its blades.
    outline: [[-1, 0], [1, 0], [1, 10], [-1, 10]],
    walls: [
      [[-1, 4.7], [-0.25, 4.7], [-0.25, 5.3], [-1, 5.3]],
      [[1, 4.7], [0.25, 4.7], [0.25, 5.3], [1, 5.3]]
    ],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0, z: 8.6 },
    range: 12,
    movers: [{ kind: 'windmill', x: 0, z: 4.64, dir: 0, gap: 0.5, period: 6, blades: 4 }]
  },
  {
    name: 'Fork in the Road',
    ace: { aim: -45.6, speed: 4.9, clock: 0 }, // a hole in one
    par: 3,
    // A block splits it in two: the short way left squeezes past a pond, the safe way right is longer.
    outline: [[-2.4, 0], [2.4, 0], [2.4, 11], [-2.4, 11]],
    walls: [[[-0.6, 3], [0.6, 3], [0.6, 8], [-0.6, 8], [-0.6, 3]]],
    tee: { x: 0, z: 0.8 },
    cup: { x: -1.2, z: 9.8 },
    aim: -12,
    range: 22,
    water: [{ x: -1.65, z: 5.5, rx: 0.4, rz: 0.9 }],
    sand: [{ x: 1.5, z: 9.2, rx: 0.5, rz: 0.35 }],
    props: [{ kind: 'planter', x: 0, z: 5.5, w: 1.2, l: 5 }]
  },
  {
    name: 'Gatekeeper',
    ace: { aim: 2.36, speed: 3.12, clock: 0.5 }, // a hole in one
    par: 3,
    // The gate slides open and shut across the gap: wait for it.
    outline: [[-1, 0], [1, 0], [1, 10], [-1, 10]],
    walls: [
      [[-1, 5], [-0.3, 5]],
      [[0.3, 5], [1, 5]]
    ],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0.4, z: 8.6 },
    range: 11,
    movers: [{ kind: 'gate', a: { x: -0.66, z: 4.94 }, b: { x: 0, z: 4.94 }, len: 0.7, period: 3 }]
  },
  {
    name: 'Step Down',
    ace: { aim: -2.57, speed: 3.2, clock: 0 }, // a hole in one
    par: 3,
    // Two levels: off the end of the top deck and down onto the green below.
    outline: [[-1, 0], [1, 0], [1, 11], [-1, 11]],
    tee: { x: 0, z: 0.6 },
    cup: { x: -0.4, z: 9.5 },
    range: 10,
    levels: [{ poly: [[-1, 0], [1, 0], [1, 5], [-1, 5]], h: 0.3 }]
  },
  {
    name: 'Lighthouse',
    ace: { aim: -1.25, speed: 5, clock: 1 }, // a hole in one
    par: 4,
    // The finisher: up onto the pier, past the spinning bar, and through the lighthouse's door.
    outline: [[-1.6, 0], [1.6, 0], [1.6, 13], [-1.6, 13]],
    walls: [
      [[-1.6, 7.6], [-0.25, 7.6], [-0.25, 8.4], [-1.6, 8.4]],
      [[1.6, 7.6], [0.25, 7.6], [0.25, 8.4], [1.6, 8.4]]
    ],
    tee: { x: 0, z: 0.6 },
    cup: { x: 0.6, z: 11.8 },
    range: 24,
    ramps: [{ x: 0, z: 2.5, dir: 0, l: 1.5, w: 3.2, h0: 0, h1: 0.25 }],
    levels: [{ poly: [[-1.6, 4], [1.6, 4], [1.6, 13], [-1.6, 13]], h: 0.25 }],
    movers: [{ kind: 'bar', x: 0, z: 6, len: 1.6, period: 5 }],
    props: [{ kind: 'lighthouse', x: 0, z: 8 }]
  }
]
