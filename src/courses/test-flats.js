// Test Flats: a throwaway course that proves a course is only data. Two flat holes behind the
// range, with a strip of ice across the first fairway (a lie only this course has). It's not on
// the picker for players: only with ?testcourse in the address (the tests use it).
const flat = (x, z, rx, rz) => ({ x, z, rx, rz, fringe: 0.22, base: 0.3, tilt: [0, 0], bumps: [] })

export default {
  id: 'test-flats',
  name: 'Test Flats',
  icon: '🧪',
  color: '#9fd8ff',
  blurb: 'Two flat holes and a strip of ice, to check that a course is only data.',
  hidden: true,
  holes: [
    {
      name: 'Ice Strip',
      par: 4,
      tee: { x: -40, z: -140 },
      fairway: [{ x: -40, z: -140 }, { x: -40, z: -400 }],
      green: flat(-40, -400, 13, 12),
      cup: { x: -40, z: -401 },
      sand: [{ x: -22, z: -386, rx: 6, rz: 4.5, rot: 20 }],
      water: [],
      // A strip of ice where drives land: the ball skids on.
      patches: [{ lie: 'ice', x: -40, z: -345, rx: 24, rz: 30, rot: 0 }]
    },
    {
      name: 'Short Way Home',
      par: 3,
      tee: { x: 40, z: -420 },
      fairway: [],
      green: flat(40, -283, 12, 11),
      cup: { x: 41, z: -282 },
      sand: [],
      water: [{ x: 40, z: -320, rx: 14, rz: 7, rot: 0 }]
    }
  ],
  // Flat land: no coast, no hills.
  land: { coast: [], hills: [], rolls: 0 },
  // Its own lie: a skidding ball. Values as in links.js's lieRule().
  lies: {
    ice: { name: 'On the ice!', color: '#d9f3ff', land: 1.25, bounce: 0.25, rollScale: 0.1 }
  },
  dressing: { clubhouse: { x: -110, z: -170, rot: 0.6 } }
}
