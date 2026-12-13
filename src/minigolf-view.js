// A mini golf hole in 3D, built from its data (minigolf.js placeHole): bright felt that follows
// the ramps and decks, chunky wooden walls stepping up with it, sand, water, tunnel mouths, a tee
// mat, and the moving toys (a windmill, a sliding gate, a spinning bar) posed from the hole's clock
// every frame. Toy-like and rounded, in the resort's colours (STYLE.md). Game space: x right, z
// downrange; three.js puts game z at -z.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { moversAt } from './minigolf.js'
import { TUNING } from './tuning.js'

/** How far above the hole's surface its felt is drawn (the cup sits just above it: view3d.js). */
export const FELT_LIFT = 0.002
const FELT = '#19b39a' // teal felt, so the hole stands out from the range's grass
const FELT_RAMP = '#5fdcc0'
const FELT_DECK = '#13998a'
const WOOD = '#d08a4c'
const WOOD_TOP = '#f2c27f'
const SAND = '#f5dfa5'
const WATER = '#2fa6e0'
const TOY = ['#ff5c8a', '#ffd23f', '#2ad1c9', '#8f6bff', '#ff8a3d']

const inEllipse = (x, z, e) => {
  const a = ((e.rot ?? 0) * Math.PI) / 180
  const u = ((x - e.x) * Math.cos(a) + (z - e.z) * Math.sin(a)) / e.rx
  const v = (-(x - e.x) * Math.sin(a) + (z - e.z) * Math.cos(a)) / e.rz
  return u * u + v * v < 1
}
/** A box from game point a to b, `w` thick, from y0 up to y1, coloured (non-indexed, vertex colours). */
function slab(a, b, w, y0, y1, color, round = 0) {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const h = Math.max(0.01, y1 - y0)
  const g = round ? new RoundedBoxGeometry(w, h, len + w, 2, Math.min(round, w / 2, h / 2)) : new THREE.BoxGeometry(w, h, len + w)
  g.rotateY(-Math.atan2(b.x - a.x, b.z - a.z))
  g.translate((a.x + b.x) / 2, y0 + h / 2, -(a.z + b.z) / 2)
  return paint(g.index ? g.toNonIndexed() : g, color)
}
function paint(g, color) {
  const c = new THREE.Color(color)
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}
const merged = (parts, mat) => {
  const m = new THREE.Mesh(mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g })), mat)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** Build a hole: returns { group, update(clock) }. */
export function buildMiniHole(H) {
  const M = TUNING.mini
  const group = new THREE.Group()
  const vertexMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  const glossMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 })

  // The felt: a fine grid over the hole, each square kept if it's on the hole, every corner at the
  // surface's height; ramps a lighter green, decks a deeper one, sand and water their own colours.
  const step = 0.08
  const { x0, x1, z0, z1 } = H.box
  const nx = Math.ceil((x1 - x0) / step)
  const nz = Math.ceil((z1 - z0) / step)
  const pos = []
  const col = []
  const c = new THREE.Color()
  const shade = (x, z) => {
    if (H.water.some((w) => inEllipse(x, z, w))) return WATER
    if (H.sand.some((s) => inEllipse(x, z, s))) return SAND
    const along = (r) => (x - r.x) * r.u.x + (z - r.z) * r.u.z
    const across = (r) => (x - r.x) * r.u.z - (z - r.z) * r.u.x
    if (H.ramps.some((r) => along(r) >= 0 && along(r) <= r.l && Math.abs(across(r)) <= r.w / 2)) return FELT_RAMP
    return H.height(x, z) > H.base + 0.05 ? FELT_DECK : FELT
  }
  const corner = (x, z) => {
    pos.push(x, H.height(x, z) + FELT_LIFT, -z)
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const ax = x0 + i * step
      const az = z0 + j * step
      const bx = Math.min(x1, ax + step)
      const bz = Math.min(z1, az + step)
      const mx = (ax + bx) / 2
      const mz = (az + bz) / 2
      if (!H.onHole(mx, mz)) continue
      // A gentle checker of mown felt, so it reads as a surface from the couch.
      c.set(shade(mx, mz)).multiplyScalar((Math.floor(mx / 0.5) + Math.floor(mz / 0.5)) % 2 ? 1 : 0.94)
      // Wound to face up (three's z is game −z).
      for (const [x, z] of [[ax, az], [bx, az], [bx, bz], [ax, az], [bx, bz], [ax, bz]]) {
        corner(x, z)
        col.push(c.r, c.g, c.b)
      }
    }
  }
  const felt = new THREE.BufferGeometry()
  felt.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  felt.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  felt.computeVertexNormals()
  const feltMesh = new THREE.Mesh(felt, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  feltMesh.receiveShadow = true
  group.add(feltMesh)

  // The boardwalk: planks under and round the hole, a little proud of the grass.
  const parts = []
  const m = 0.7
  for (let x = x0 - m, k = 0; x < x1 + m; x += 0.3, k++) {
    parts.push(slab({ x: x + 0.14, z: z0 - m }, { x: x + 0.14, z: z1 + m }, 0.27, 0, 0.05, k % 2 ? '#c7905a' : '#b98050'))
  }
  // A wooden plinth under the felt, and the walls on top of it.
  const outline = H.outline.map(([x, z]) => ({ x, z }))
  outline.forEach((p, i) => parts.push(slab(p, outline[(i + 1) % outline.length], M.wallThick + 0.04, 0, H.base, '#b0703a')))
  for (const w of H.walls) {
    parts.push(slab(w.a, w.b, M.wallThick, w.bottom - 0.01, w.top - 0.02, WOOD))
    parts.push(slab(w.a, w.b, M.wallThick + 0.02, w.top - 0.03, w.top, WOOD_TOP, 0.01))
  }
  // The tee: a little mat.
  parts.push(slab({ x: H.tee.x, z: H.tee.z - 0.15 }, { x: H.tee.x, z: H.tee.z + 0.15 }, 0.36, H.height(H.tee.x, H.tee.z), H.height(H.tee.x, H.tee.z) + 0.012, '#1d8c4c'))
  group.add(merged(parts, vertexMat))

  // Tunnels: a round pipe mouth at each end, dark inside.
  for (const t of H.tunnels) {
    for (const [end, u] of [[t.a, t.ua], [t.b, t.ub]]) {
      const y = H.height(end.x, end.z)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(t.r + 0.02, 0.045, 10, 24, Math.PI), new THREE.MeshStandardMaterial({ color: '#8f6bff', roughness: 0.4 }))
      ring.position.set(end.x, y, -end.z)
      ring.rotation.y = -Math.atan2(u.x, u.z)
      ring.castShadow = true
      const hole = new THREE.Mesh(new THREE.CircleGeometry(t.r + 0.01, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#0b1a36' }))
      hole.position.copy(ring.position)
      hole.rotation.y = ring.rotation.y
      hole.position.y += 0.002
      group.add(ring, hole)
    }
  }

  // What stands on it: a lighthouse over a passage (its walls are the hole's), red and white bands,
  // a lamp room that glows, a red cap.
  const lamps = []
  for (const p of H.props ?? []) {
    if (p.kind === 'planter') {
      // A hedge in a wooden box, with blossoms on top: fills a block the walls go round.
      const y = H.height(p.x, p.z)
      const hedge = []
      hedge.push(paint(new THREE.BoxGeometry(p.w - 0.04, 0.22, p.l - 0.04).translate(p.x, y + 0.11, -p.z).toNonIndexed(), '#b98050'))
      hedge.push(paint(new RoundedBoxGeometry(p.w - 0.16, 0.34, p.l - 0.16, 3, 0.12).translate(p.x, y + 0.36, -p.z).toNonIndexed(), '#3f9d4a'))
      for (let i = 0; i < Math.round(p.l * 2.4); i++) {
        const bz = p.z - p.l / 2 + 0.25 + ((i * 0.618) % 1) * (p.l - 0.5)
        const bx = p.x + (((i * 0.37) % 1) - 0.5) * (p.w - 0.4)
        hedge.push(paint(new THREE.SphereGeometry(0.06, 8, 6).translate(bx, y + 0.54, -bz).toNonIndexed(), TOY[i % TOY.length]))
      }
      group.add(merged(hedge, vertexMat))
      continue
    }
    if (p.kind !== 'lighthouse') continue
    const y = H.height(p.x, p.z)
    const tower = new THREE.Group()
    tower.position.set(p.x, y, -p.z)
    const bands = []
    for (let i = 0; i < 5; i++) bands.push(paint(new THREE.CylinderGeometry(0.5 - (i + 1) * 0.03, 0.5 - i * 0.03, 0.36, 18).translate(0, 0.42 + 0.18 + i * 0.36, 0).toNonIndexed(), i % 2 ? '#fff8ec' : '#e8473f'))
    tower.add(
      merged(
        [
          // The base: a block either side of the door and a lintel over it.
          paint(new THREE.BoxGeometry(0.5, 0.42, 0.8).translate(-0.5, 0.21, 0).toNonIndexed(), '#fff8ec'),
          paint(new THREE.BoxGeometry(0.5, 0.42, 0.8).translate(0.5, 0.21, 0).toNonIndexed(), '#fff8ec'),
          paint(new THREE.BoxGeometry(0.6, 0.14, 0.8).translate(0, 0.35, 0).toNonIndexed(), '#e8473f'),
          ...bands,
          paint(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 18).translate(0, 0.42 + 1.8 + 0.04, 0).toNonIndexed(), '#0b1a36'),
          paint(new THREE.ConeGeometry(0.4, 0.4, 18).translate(0, 0.42 + 1.8 + 0.42 + 0.2, 0).toNonIndexed(), '#e8473f')
        ],
        glossMat
      )
    )
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.34, 16).translate(0, 0.42 + 1.8 + 0.25, 0), new THREE.MeshStandardMaterial({ color: '#fff3b0', emissive: '#ffd23f', emissiveIntensity: 0.8, roughness: 0.2 }))
    tower.add(lamp)
    lamps.push(lamp)
    group.add(tower)
  }

  // The toys.
  const toys = H.movers.map((m, i) => {
    const color = TOY[(i * 2) % TOY.length]
    const y = H.height(m.x ?? m.a.x, m.z ?? m.a.z)
    if (m.kind === 'windmill') {
      // A round tower behind the gap with a cone roof, the blades on its front over the gap.
      const u = { x: Math.sin(((m.dir ?? 0) * Math.PI) / 180), z: Math.cos(((m.dir ?? 0) * Math.PI) / 180) }
      const tower = new THREE.Group()
      tower.position.set(m.x + u.x * 0.36, y, -(m.z + u.z * 0.36))
      tower.add(
        merged(
          [
            paint(new THREE.CylinderGeometry(0.42, 0.55, 1.2, 16).translate(0, 0.6 + 0.36, 0).toNonIndexed(), '#fff4dc'),
            paint(new THREE.ConeGeometry(0.62, 0.55, 16).translate(0, 1.2 + 0.36 + 0.27, 0).toNonIndexed(), color),
            // Its base: a block either side of the gap and a lintel over it, the ball's way open beneath.
            paint(new THREE.BoxGeometry(0.32, 0.36, 0.6).translate(-0.42, 0.18, 0).toNonIndexed(), '#fff4dc'),
            paint(new THREE.BoxGeometry(0.32, 0.36, 0.6).translate(0.42, 0.18, 0).toNonIndexed(), '#fff4dc'),
            paint(new THREE.BoxGeometry(0.54, 0.12, 0.6).translate(0, 0.3, 0).toNonIndexed(), color)
          ],
          glossMat
        )
      )
      tower.rotation.y = -Math.atan2(u.x, u.z)
      const blades = new THREE.Group()
      blades.position.set(m.x - u.x * 0.1, y + 1.05, -(m.z - u.z * 0.1))
      blades.rotation.y = -Math.atan2(u.x, u.z)
      const spinner = new THREE.Group()
      blades.add(spinner)
      for (let k = 0; k < (m.blades ?? 4); k++) {
        const b = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.95, 0.03, 2, 0.015).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: k % 2 ? '#fff8ec' : color, roughness: 0.5 }))
        b.rotation.z = (k * Math.PI * 2) / (m.blades ?? 4)
        b.castShadow = true
        spinner.add(b)
      }
      spinner.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.3 })))
      group.add(tower, blades)
      return { m, pose: (s) => (spinner.rotation.z = s.angle) }
    }
    if (m.kind === 'gate') {
      const gate = new THREE.Mesh(new RoundedBoxGeometry(m.len, 0.2, M.toyThick, 2, 0.02), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }))
      gate.castShadow = true
      gate.rotation.y = Math.atan2(m.b.z - m.a.z, m.b.x - m.a.x) // along its slide
      group.add(gate)
      return { m, pose: (s) => gate.position.set(s.centre.x, y + 0.1, -s.centre.z) }
    }
    // The spinning bar, on a post.
    const bar = new THREE.Group()
    bar.position.set(m.x, y, -m.z)
    const arm = new THREE.Mesh(new RoundedBoxGeometry(M.toyThick + 0.02, 0.1, m.len, 2, 0.02).translate(0, 0.08, 0), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }))
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.2, 12).translate(0, 0.1, 0), new THREE.MeshStandardMaterial({ color: '#fff8ec', roughness: 0.4 }))
    arm.castShadow = true
    bar.add(arm, post)
    group.add(bar)
    return { m, pose: (s) => (arm.rotation.y = -s.angle) }
  })

  return {
    group,
    /** Pose the toys at this moment of the hole's clock. */
    update(clock) {
      const states = moversAt(H, clock)
      toys.forEach((t, i) => t.pose(states[i]))
      for (const l of lamps) l.material.emissiveIntensity = 0.6 + 0.4 * Math.sin(clock * 2.4)
    }
  }
}
