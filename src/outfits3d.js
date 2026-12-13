// Wardrobe pieces built in code (0.19.0), first made for the snow and volcano courses: a bobble hat, a woolly
// scarf and earmuffs; a pith helmet and explorer goggles. Each is built once in its own space
// (+z is the bean's front, y up, metres, roughly a bean's head size) and then fitted to a bean:
// the sculpted beans through the kit's PROPS (beans.js fits it by width and height), the
// hand-built ones in characters.js. Rounded and chunky, in the toy style (STYLE.md).
import * as THREE from 'three'

const mat = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough })
const at = (geo, m, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(geo, m)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  return mesh
}
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n)

/** A knitted bobble hat: a red dome with cream stripes, a folded cuff and a white pompom. */
function bobble() {
  const g = new THREE.Group()
  const r = 0.33
  g.add(at(lathe([[r, 0.06], [r - 0.01, 0.14], [r - 0.06, 0.24], [r - 0.15, 0.31], [0, 0.33]]), mat('#e8473f')))
  g.add(at(new THREE.CylinderGeometry(r - 0.035, r - 0.025, 0.025, 28, 1, true), mat('#fff4dc'), 0, 0.17, 0))
  g.add(at(new THREE.CylinderGeometry(r - 0.06, r - 0.045, 0.022, 28, 1, true), mat('#fff4dc'), 0, 0.23, 0))
  g.add(at(new THREE.TorusGeometry(r + 0.005, 0.045, 10, 32).rotateX(Math.PI / 2), mat('#c93a33'), 0, 0.05, 0))
  g.add(at(new THREE.IcosahedronGeometry(0.075, 2), mat('#ffffff', 1), 0, 0.37, 0))
  return g
}
/** A woolly scarf: a fat striped ring round where a neck would be, a tail hanging down the front. */
function scarf() {
  const g = new THREE.Group()
  const r = 0.36
  for (let i = 0; i < 6; i++) {
    const ring = at(new THREE.TorusGeometry(r, 0.055, 10, 36, Math.PI / 3 + 0.02).rotateX(Math.PI / 2).rotateY((i * Math.PI) / 3), mat(i % 2 ? '#fff4dc' : '#2ab7b0'), 0, 0.06, 0)
    g.add(ring)
  }
  for (let k = 0; k < 4; k++) g.add(at(new THREE.BoxGeometry(0.12, 0.07, 0.05), mat(k % 2 ? '#fff4dc' : '#2ab7b0'), 0.12, -0.02 - k * 0.075, r + 0.03))
  return g
}
/** Fluffy pink earmuffs on a band over the top of the head. */
function earmuffs() {
  const g = new THREE.Group()
  const w = 0.34
  g.add(at(new THREE.TorusGeometry(w, 0.022, 8, 28, Math.PI).rotateY(Math.PI / 2), mat('#8f6bff', 0.5), 0, 0.12, 0))
  for (const s of [-1, 1]) g.add(at(new THREE.SphereGeometry(0.1, 16, 12).scale(0.6, 1, 1), mat('#ff9ac0', 1), s * w, 0.1, 0))
  return g
}
/** A khaki pith helmet: a high dome, a band, and a brim all round, longer at the front. */
function pith() {
  const g = new THREE.Group()
  const r = 0.33
  const khaki = mat('#d9c48e', 0.8)
  g.add(at(lathe([[r, 0.04], [r - 0.01, 0.13], [r - 0.07, 0.24], [r - 0.17, 0.3], [0, 0.315]]), khaki))
  g.add(at(new THREE.CylinderGeometry(r + 0.002, r + 0.006, 0.045, 28, 1, true), mat('#7a5a32'), 0, 0.07, 0))
  const brim = at(lathe([[r, 0.04], [r + 0.12, 0.0], [r + 0.17, -0.03]]), khaki)
  brim.scale.set(1, 1, 1.12)
  brim.position.z = 0.02
  g.add(brim)
  g.add(at(new THREE.SphereGeometry(0.025, 10, 8), mat('#7a5a32'), 0, 0.315, 0))
  return g
}
/** Explorer goggles pushed up on the forehead: a brown strap round the head, two round lenses in front. */
function goggles() {
  const g = new THREE.Group()
  const r = 0.33
  g.add(at(new THREE.TorusGeometry(r, 0.022, 8, 36).rotateX(Math.PI / 2), mat('#7a5a32', 0.7), 0, 0.06, 0))
  for (const s of [-1, 1]) {
    g.add(at(new THREE.TorusGeometry(0.07, 0.022, 10, 20), mat('#b98050', 0.5), s * 0.085, 0.07, r - 0.01))
    g.add(at(new THREE.CircleGeometry(0.06, 20), new THREE.MeshStandardMaterial({ color: '#7fd6ff', roughness: 0.1, metalness: 0.3 }), s * 0.085, 0.07, r + 0.005))
  }
  return g
}

/**
 * The pieces, by outfit id: slot, how to build it, and how it sits on a sculpted bean (beans.js
 * PROPS: width across, its bottom's height, forward, turn, tilt). The hand-built beans fit them to
 * their own head (characters.js) from `bottom` and `width`.
 */
export const BUILT_OUTFITS = {
  bobble: { slot: 'hat', build: bobble, width: 0.72, bottom: 1.2, z: -0.01, turn: 0, tilt: 0 },
  pith: { slot: 'hat', build: pith, width: 0.86, bottom: 1.22, z: 0, turn: 0, tilt: 0 },
  scarf: { slot: 'top', build: scarf, width: 0.86, bottom: 0.5, z: 0.01, turn: 0, tilt: 0 }, // (its bottom is the tail's: the ring sits at the shoulders)
  earmuffs: { slot: 'acc', build: earmuffs, width: 0.82, bottom: 1.02, z: 0, turn: 0, tilt: 0 },
  goggles: { slot: 'acc', build: goggles, width: 0.72, bottom: 1.2, z: 0.02, turn: 0, tilt: -0.1 }
}
