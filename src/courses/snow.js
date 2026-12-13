// Frostpine: the snow course (0.19.0), in the evening light of its concept (art/concepts/snow-c.webp):
// a mountain resort under an aurora, lanterns along green fairways cut through the snow, a log lodge
// with warm windows, a ski lift strung with lights, a frozen lake in the middle. Off the fairways
// it's deep snow, which stops a ball dead and cuts the next shot; on the ice a ball skids on.
// A course is only data: see courses/index.js for every field.
const green = (x, z, rx, rz, base, tilt, bumps) => ({ x, z, rx, rz, fringe: 0.22, base, tilt, bumps })

export default {
  id: 'snow',
  name: 'Frostpine',
  icon: '❄️',
  color: '#7fb4ff',
  blurb: 'An evening round in the snow under the aurora: lanterns down the fairways, a frozen lake to carry, a hole straight down the ski slope. Off the fairway the snow is deep.',
  holes: [
    {
      name: 'Lantern Lane',
      par: 4,
      // From beside the lodge, down a lantern-lit fairway bending right, an icy patch where drives land.
      tee: { x: -30, z: -140 },
      via: { x: -90, z: -330 },
      fairway: [{ x: -30, z: -140 }, { x: -90, z: -330 }, { x: -150, z: -400 }],
      green: green(-150, -400, 13, 11.5, 0.35, [0.01, -0.008], [{ x: -3, z: 2, h: 0.12, r: 3 }, { x: 4, z: -3, h: -0.1, r: 2.8 }]),
      cup: { x: -148, z: -398 },
      sand: [
        { x: -130, z: -414, rx: 6, rz: 4, rot: 20 },
        { x: -166, z: -386, rx: 5, rz: 6, rot: 0 }
      ],
      water: [],
      patches: [{ lie: 'ice', x: -80, z: -300, rx: 9, rz: 14, rot: -18 }]
    },
    {
      name: 'Pine Gap',
      par: 3,
      // Through a gap in the pines to a green under the hill.
      tee: { x: -180, z: -420 },
      fairway: [],
      green: green(-260, -520, 12, 11, 0.3, [-0.01, 0.012], [{ x: 3, z: -3, h: 0.14, r: 2.6 }]),
      cup: { x: -262, z: -518 },
      sand: [
        { x: -246, z: -505, rx: 6, rz: 4, rot: 30 },
        { x: -276, z: -532, rx: 4.5, rz: 6, rot: 10 }
      ],
      water: []
    },
    {
      name: 'Long Valley',
      par: 5,
      // South down the long valley under the mountains, then east along the foot of the slope.
      tee: { x: -280, z: -550 },
      via: { x: -264, z: -715 }, // a full drive, short of the corner
      fairway: [{ x: -280, z: -550 }, { x: -260, z: -760 }, { x: -60, z: -780 }],
      green: green(-60, -780, 13.5, 12, 0.4, [0.012, 0.01], [{ x: 3, z: 3, h: 0.15, r: 3 }, { x: -5, z: -2, h: -0.1, r: 2.8 }]),
      cup: { x: -62, z: -778 },
      sand: [
        { x: -242, z: -742, rx: 10, rz: 6, rot: 40 },
        { x: -150, z: -772, rx: 12, rz: 5, rot: 0 },
        { x: -46, z: -792, rx: 6, rz: 4, rot: -20 }
      ],
      water: [],
      patches: [{ lie: 'ice', x: -120, z: -778, rx: 8, rz: 12, rot: 90 }]
    },
    {
      name: 'Ski Jump',
      par: 4,
      // Straight down the ski slope from a tee 14 m up it, beside the lift, bending right at the foot.
      lift: 14,
      tee: { x: 20, z: -790 },
      via: { x: 60, z: -600 },
      fairway: [{ x: 20, z: -790 }, { x: 60, z: -600 }, { x: 110, z: -530 }],
      green: green(110, -530, 12.5, 11.5, 0.35, [-0.01, 0.01], [{ x: -3, z: -3, h: 0.13, r: 2.8 }]),
      cup: { x: 108, z: -528 },
      sand: [
        { x: 85, z: -580, rx: 9, rz: 6, rot: 50 },
        { x: 124, z: -544, rx: 5, rz: 4, rot: 0 }
      ],
      water: []
    },
    {
      name: 'Frozen Lake',
      par: 3,
      // Right across the frozen lake: short and it skids away over the ice.
      tee: { x: 125, z: -495 },
      fairway: [],
      green: green(35, -365, 12, 11, 0.3, [0.01, 0.012], [{ x: 3, z: 2, h: 0.12, r: 2.6 }, { x: -4, z: -3, h: -0.09, r: 2.6 }]),
      cup: { x: 33, z: -363 },
      sand: [
        { x: 50, z: -352, rx: 5, rz: 4, rot: 20 },
        { x: 18, z: -372, rx: 4.5, rz: 6, rot: 0 }
      ],
      water: [],
      patches: [{ lie: 'ice', x: 60, z: -430, rx: 60, rz: 38, rot: 0 }] // the lake
    },
    {
      name: 'Frostbite',
      par: 4,
      // East from the lake shore, bending left past a bunker on the corner.
      tee: { x: 60, z: -335 },
      via: { x: 210, z: -300 },
      fairway: [{ x: 60, z: -335 }, { x: 210, z: -300 }, { x: 270, z: -180 }],
      green: green(270, -180, 12.5, 11, 0.35, [0.011, 0.009], [{ x: 4, z: -2, h: 0.13, r: 2.8 }]),
      cup: { x: 268, z: -182 },
      sand: [
        { x: 228, z: -318, rx: 9, rz: 6, rot: 30 },
        { x: 256, z: -168, rx: 5, rz: 4, rot: 0 },
        { x: 284, z: -194, rx: 6, rz: 4, rot: -30 }
      ],
      water: []
    },
    {
      name: 'Aurora Run',
      par: 4,
      // The long par 4 back south under the northern lights, round the hill.
      tee: { x: 300, z: -160 },
      via: { x: 330, z: -370 },
      fairway: [{ x: 300, z: -160 }, { x: 330, z: -370 }, { x: 270, z: -500 }],
      green: green(270, -500, 13, 12, 0.4, [-0.01, 0.012], [{ x: -3, z: 3, h: 0.14, r: 3 }]),
      cup: { x: 272, z: -502 },
      sand: [
        { x: 345, z: -390, rx: 10, rz: 6, rot: -20 },
        { x: 256, z: -488, rx: 6, rz: 4, rot: 20 },
        { x: 284, z: -516, rx: 5, rz: 4, rot: 0 }
      ],
      water: []
    },
    {
      name: 'Snowball',
      par: 3,
      // A short one to a round green in a bowl of snow.
      tee: { x: 240, z: -535 },
      fairway: [],
      green: green(170, -640, 11, 11, 0.3, [0.008, -0.01], [{ x: 2, z: 2, h: 0.12, r: 2.6 }]),
      cup: { x: 172, z: -642 },
      sand: [
        { x: 184, z: -628, rx: 5, rz: 4, rot: 30 },
        { x: 156, z: -654, rx: 5, rz: 4, rot: -10 }
      ],
      water: []
    },
    {
      name: 'Lodge Lights',
      par: 4,
      // The last: east along the foot of the mountains, bending left to a green lit by lanterns.
      tee: { x: 200, z: -680 },
      via: { x: 340, z: -750 },
      fairway: [{ x: 200, z: -680 }, { x: 340, z: -750 }, { x: 420, z: -640 }],
      green: green(420, -640, 12.5, 11.5, 0.35, [-0.012, 0.01], [{ x: 3, z: -2, h: 0.13, r: 2.8 }]),
      cup: { x: 418, z: -642 },
      sand: [
        { x: 360, z: -770, rx: 9, rz: 6, rot: 20 },
        { x: 405, z: -628, rx: 5, rz: 4, rot: 0 },
        { x: 434, z: -656, rx: 6, rz: 4, rot: -30 }
      ],
      water: []
    }
  ],
  // Played as the front 3 (0.21.0: only 3-hole rounds for now; its bests stay under '<id>-front').
  routes: [{ id: 'front', name: '', holes: [0, 1, 2] }],
  // No sea: snowy mountains all round.
  land: {
    coast: [],
    hills: [
      { x: -400, z: -300, rx: 100, rz: 160, h: 30 },
      { x: -420, z: -700, rx: 90, rz: 100, h: 28 },
      { x: 460, z: -400, rx: 90, rz: 200, h: 30 },
      { x: 300, z: -810, rx: 160, rz: 60, h: 22 },
      { x: -150, z: -620, rx: 60, rz: 60, h: 14 },
      { x: 180, z: -420, rx: 40, rz: 40, h: 10 },
      { x: 20, z: -840, rx: 120, rz: 60, h: 26 }
    ],
    rolls: 0.9,
    farHills: { west: -330, south: -790 }
  },
  palette: { rough: '#eef3ff', hillLow: '#e3ebfb', hillHigh: '#ffffff', sand: '#f3e6c4', wetSand: '#e8dcbc', fairway: '#4f9a62' },
  // Its own lies: deep snow off the fairways (stops it dead, cuts the next shot), ice that skids.
  lieMap: { rough: 'snow', hill: 'snow' },
  lies: {
    snow: { name: 'In the deep snow!', color: '#f2f6ff', land: 0.25, bounce: 0.05, rollScale: 3, roll: 3, carry: 0.7 },
    ice: { name: 'On the ice!', color: '#bfe6ff', land: 1.25, bounce: 0.25, rollScale: 0.1 }
  },
  dressing: {
    trees: 'pine',
    bushes: false,
    tufts: false,
    farTrees: true,
    scatter: 180, // pines all over the open snow
    valleys: [2, 6],
    lanterns: true,
    lodge: { x: 0, z: -110, rot: 0 },
    skiLift: { from: { x: -15, z: -805 }, to: { x: -25, z: -660 } }
  },
  // Another place: the range is hidden; an evening sky with stars and an aurora, falling snow.
  world: {
    range: false,
    sea: false,
    clouds: false,
    snow: true,
    ground: '#dfe8fb',
    sky: { top: '#0a1a46', horizon: '#3a5a9e', stars: 1, aurora: 1 },
    fog: { color: '#2b477f', near: 120, far: 720 },
    light: {
      sun: { color: '#b4c8ff', intensity: 1.6, from: [0.35, 0.75, -0.45] }, // moonlight
      fill: { sky: '#7e98e0', ground: '#e8eeff', intensity: 0.6, low: 1.25 },
      rim: { color: '#ffd59a', intensity: 1.3 }, // lantern-warm edges on the golfers
      exposure: 1.0,
      sky: 0.5
    },
    music: { roots: [45, 50, 52, 50], bpm: 86, voice: 'sine', bells: true }
  }
}
