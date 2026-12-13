// Ember Isle: the volcano course (0.19.0), in the sunny look of its concept
// (art/concepts/volcano-a.webp): a tropical island under a friendly smoking volcano, green
// fairways edged with black rock, palms, ferns and flowers, a lava river crossing a hole with a
// footbridge for the golfers, steam vents puffing beside the fairways, black ash bunkers, and the
// sea all round. Lava is the water hazard (the ball fizzes and sinks: a penalty); a vent puffing as
// a ball rolls past knocks it away. A course is only data: see courses/index.js for every field.
const green = (x, z, rx, rz, base, tilt, bumps) => ({ x, z, rx, rz, fringe: 0.22, base, tilt, bumps })

export default {
  id: 'volcano',
  name: 'Ember Isle',
  icon: '🌋',
  color: '#ff7a1a',
  blurb: 'A tropical island under a smoking volcano: carry the lava river, mind the steam vents, and climb to a green under the crater. Black ash in the bunkers.',
  holes: [
    {
      name: 'Jungle Start',
      par: 4,
      // Into the island from the beach, where a finger of lava splits the fairway in two (0.22.0).
      // Right is the wide way, but a bunker guards the green from there; left is tight against the
      // lava and a bunker, and opens the green up.
      tee: { x: 0, z: -110 },
      via: { x: -151, z: -201 }, // the right-hand fairway
      fairway: [{ x: 0, z: -110 }, { x: -151, z: -201 }, { x: -200, z: -300 }],
      alt: [{ x: 0, z: -110 }, { x: -120, z: -260 }, { x: -200, z: -300 }], // the left-hand one
      green: green(-200, -300, 13, 11.5, 0.35, [0.01, -0.008], [{ x: -3, z: 2, h: 0.12, r: 3 }, { x: 4, z: -3, h: -0.1, r: 2.8 }]),
      cup: { x: -198, z: -298 },
      sand: [
        { x: -104, z: -286, rx: 9, rz: 5, rot: -146 }, // left of the left-hand fairway
        { x: -191, z: -272, rx: 8, rz: 4.5, rot: 104 }, // in front of the green from the right
        { x: -184, z: -314, rx: 5, rz: 4, rot: 0 }
      ],
      water: [],
      patches: [{ lie: 'lava', x: -117, z: -216, rx: 42, rz: 5, rot: -136 }] // the finger between the two
    },
    {
      name: 'Lava Crossing',
      par: 3,
      // Over the lava river, which now runs right under the green's front edge (0.22.0): go at it, or
      // bail out to the apron on the near bank and chip over. The footbridge is for walking.
      tee: { x: -230, z: -330 },
      fairway: [],
      alt: [{ x: -305, z: -357 }, { x: -325, z: -358 }], // the bail-out apron
      green: green(-320, -430, 12, 11, 0.3, [-0.01, 0.012], [{ x: 3, z: -3, h: 0.14, r: 2.6 }]),
      cup: { x: -322, z: -432 },
      sand: [
        { x: -316, z: -457, rx: 6, rz: 4, rot: 30 },
        { x: -345, z: -428, rx: 4.5, rz: 6, rot: 10 }
      ],
      water: [],
      patches: [{ lie: 'lava', x: -305, z: -413, rx: 70, rz: 6, rot: 130 }] // the river
    },
    {
      name: 'Steam Vents',
      par: 4,
      // Two ways to the green (0.22.0): round to the right on the safe fairway, or straight at it
      // down the vents' fairway, past a lava pool on the left. One vent where drives finish and two
      // either side of the way onto the green: one puffing as you roll by knocks you away.
      tee: { x: -340, z: -460 },
      via: { x: -360, z: -640 },
      fairway: [{ x: -340, z: -460 }, { x: -360, z: -640 }, { x: -260, z: -740 }],
      alt: [{ x: -340, z: -460 }, { x: -260, z: -740 }], // straight at it
      green: green(-260, -740, 13, 12, 0.4, [0.012, 0.01], [{ x: 3, z: 3, h: 0.15, r: 3 }]),
      cup: { x: -262, z: -738 },
      sand: [
        { x: -378, z: -660, rx: 9, rz: 6, rot: 20 },
        { x: -246, z: -726, rx: 6, rz: 4, rot: -20 },
        { x: -272, z: -756, rx: 5, rz: 4, rot: 0 }
      ],
      water: [],
      patches: [{ lie: 'lava', x: -248, z: -654, rx: 16, rz: 8, rot: -84 }], // the pool
      vents: [{ x: -275, z: -693 }, { x: -261, z: -714, phase: 0.33 }, { x: -275, z: -716, phase: 0.66 }]
    },
    {
      name: 'Black Rock',
      par: 5,
      // The long one, east along the south shore under the volcano, black rock all the way.
      tee: { x: -220, z: -770 },
      via: { x: -20, z: -790 },
      fairway: [{ x: -220, z: -770 }, { x: -20, z: -790 }, { x: 200, z: -760 }],
      green: green(200, -760, 13.5, 12, 0.4, [-0.012, 0.01], [{ x: -3, z: 3, h: 0.15, r: 3 }, { x: 5, z: -2, h: -0.1, r: 2.8 }]),
      cup: { x: 198, z: -758 },
      sand: [
        { x: -10, z: -772, rx: 10, rz: 6, rot: 0 },
        { x: 100, z: -790, rx: 12, rz: 5, rot: 10 },
        { x: 186, z: -746, rx: 6, rz: 4, rot: 30 }
      ],
      water: [],
      patches: [{ lie: 'lava', x: 90, z: -745, rx: 14, rz: 7, rot: 10 }]
    },
    {
      name: 'Fern Gully',
      par: 3,
      // Up a gully of ferns and flowers.
      tee: { x: 230, z: -730 },
      fairway: [],
      green: green(330, -650, 11.5, 11, 0.3, [0.008, -0.01], [{ x: 2, z: 2, h: 0.12, r: 2.6 }]),
      cup: { x: 332, z: -652 },
      sand: [
        { x: 316, z: -638, rx: 5, rz: 4, rot: 30 },
        { x: 344, z: -664, rx: 5, rz: 4, rot: -10 }
      ],
      water: []
    },
    {
      name: 'Ash Bowl',
      par: 4,
      // North up the east side into a bowl ringed with black ash bunkers.
      tee: { x: 350, z: -620 },
      via: { x: 380, z: -420 },
      fairway: [{ x: 350, z: -620 }, { x: 380, z: -420 }, { x: 300, z: -320 }],
      green: green(300, -320, 12.5, 11.5, 0.35, [0.011, 0.009], [{ x: 4, z: -2, h: 0.13, r: 2.8 }]),
      cup: { x: 302, z: -318 },
      sand: [
        { x: 395, z: -440, rx: 9, rz: 6, rot: -20 },
        { x: 360, z: -400, rx: 8, rz: 5, rot: 40 },
        { x: 286, z: -306, rx: 6, rz: 4, rot: 20 },
        { x: 314, z: -336, rx: 6, rz: 4, rot: -30 },
        { x: 284, z: -334, rx: 4.5, rz: 4, rot: 0 }
      ],
      water: []
    },
    {
      name: 'Hot Springs',
      par: 4,
      // West through the palms to a green beside a pool of lava, a vent at its back.
      tee: { x: 280, z: -290 },
      via: { x: 220, z: -140 },
      fairway: [{ x: 280, z: -290 }, { x: 220, z: -140 }, { x: 100, z: -120 }],
      green: green(100, -120, 12.5, 11, 0.35, [-0.01, 0.012], [{ x: -3, z: -3, h: 0.14, r: 2.8 }]),
      cup: { x: 102, z: -122 },
      sand: [
        { x: 240, z: -126, rx: 9, rz: 6, rot: -40 },
        { x: 116, z: -106, rx: 5, rz: 4, rot: 0 }
      ],
      water: [],
      patches: [{ lie: 'lava', x: 122, z: -142, rx: 9, rz: 6, rot: 30 }],
      vents: [{ x: 84, z: -100, phase: 0.5 }]
    },
    {
      name: 'Palm Hop',
      par: 3,
      // A short hop south over the palms.
      tee: { x: 80, z: -160 },
      fairway: [],
      green: green(110, -280, 11, 11, 0.3, [0.01, 0.01], [{ x: 2, z: -2, h: 0.12, r: 2.6 }]),
      cup: { x: 112, z: -282 },
      sand: [
        { x: 96, z: -266, rx: 5, rz: 4, rot: 20 },
        { x: 124, z: -294, rx: 5, rz: 4, rot: -20 }
      ],
      water: []
    },
    {
      name: 'Crater Climb',
      par: 4,
      // The finisher: south, uphill all the way toward the crater, lava pools either side.
      lift: -12,
      tee: { x: 120, z: -330 },
      via: { x: 100, z: -520 },
      fairway: [{ x: 120, z: -330 }, { x: 100, z: -520 }, { x: 40, z: -620 }],
      green: green(40, -620, 13, 12, 0.4, [0.01, 0.012], [{ x: 3, z: 3, h: 0.15, r: 3 }]),
      cup: { x: 42, z: -622 },
      sand: [
        { x: 120, z: -540, rx: 9, rz: 6, rot: 20 },
        { x: 26, z: -606, rx: 6, rz: 4, rot: 30 },
        { x: 56, z: -636, rx: 5, rz: 4, rot: 0 }
      ],
      water: [],
      patches: [
        { lie: 'lava', x: 72, z: -450, rx: 10, rz: 7, rot: 60 },
        { lie: 'lava', x: 132, z: -590, rx: 9, rz: 6, rot: -30 }
      ]
    }
  ],
  // Played as the front 3 (0.21.0: only 3-hole rounds for now; its bests stay under '<id>-front').
  routes: [{ id: 'front', name: '', holes: [0, 1, 2] }],
  // An island: the open sea all round (its world), low hills of black rock and jungle inland.
  land: {
    coast: [],
    hills: [
      { x: -420, z: -300, rx: 70, rz: 140, h: 16 },
      { x: 450, z: -420, rx: 60, rz: 160, h: 14 },
      { x: 0, z: -420, rx: 50, rz: 50, h: 10 },
      { x: -120, z: -620, rx: 60, rz: 60, h: 12 },
      { x: 230, z: -500, rx: 50, rz: 60, h: 10 }
    ],
    rolls: 0.7
  },
  palette: { rough: '#4f9a3a', hillLow: '#3e7a34', hillHigh: '#2e2a2e', bunker: '#5c5862', bunkerLip: ['#3a3640', '#4a4650'], fairway: '#6fd24a' },
  lies: {
    lava: { name: 'Into the lava!', color: '#ff6a1a', glow: true, penalty: true }
  },
  dressing: {
    trees: 'broadleaf',
    farTrees: false,
    valleys: [0, 6],
    scatterPalms: 140,
    scatter: 120,
    rocks: 260,
    volcano: { x: 60, z: -1000, r: 300, h: 220 },
    bridges: [{ x: -335, z: -386, rot: -0.87, len: 16 }]
  },
  world: {
    range: false,
    sea: 'open',
    clouds: true,
    ground: '#1f9fd6',
    sky: { top: '#2a7fe8', horizon: '#cfeeff' },
    fog: { color: '#cfeeff', near: 220, far: 1500 },
    light: { sun: { color: '#fff0d0', intensity: 3.2, from: [-0.45, 0.65, 0.6] }, exposure: 0.92 },
    music: { roots: [50, 55, 57, 55], bpm: 112, voice: 'triangle' }
  }
}
