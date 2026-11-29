// Mini golf test holes: one or two of the engine's pieces each (minigolf.js), so every piece can be
// tried and tested. Plain data: metres from the hole's origin, x right, z toward the cup.
//   outline: the walls all round, as [x, z] corners · walls: more walls inside, as lines of [x, z]
//   tee, cup: {x, z} · aim: the starting line from the tee (degrees, 0 = straight up the hole)
//   range: m on the flat for a full bar · ramps: { x, z (the low end's middle), dir, l, w, h0, h1 }
//   levels: { poly: [[x, z]…], h } · tunnels: { a: {x, z, dir}, b: {x, z, dir} }
//   movers: { kind: 'windmill', x, z, dir, gap, period } | { kind: 'gate', a, b, len, period }
//           | { kind: 'bar', x, z, len, period } · sand, water: ellipses { x, z, rx, rz, rot }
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
