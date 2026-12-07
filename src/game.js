// Big Swing Golf: the TV runs everything. Players join from their phones (controller.html: the
// phone is the club: pick a club, aim, hold SET and swing) or with controllers here; "Play on
// this screen" is a solo game with this machine's own controls. Two places to play: the driving
// range (Practice: hit as many as you like, see every number; the Target challenge: 10 balls each
// at five ringed greens) and the putting green (Practice: a fresh putt every turn, short, middling
// and long; the Putting challenge: nine holes, fewest putts, farthest from the cup putts first).
// Turns rotate between seats after every shot.
//
// A shot comes from the phone's swing reader (club speed, face, path), a three-press meter
// (controller, keyboard) or a pull-and-flick (mouse, touch, a phone without sensors); shot.js
// turns it into a ball, flight.js flies it (over terrain.js's hills and into its sea), view3d.js
// draws it. Each seat plays as one of the bean crew (tuning.js CREW), in that golfer's colour,
// dressed from the phone's Wardrobe (tuning.js OUTFITS; remembered per player name).
//
// What each player sees: party.public (every phone: whose turn, the phase, the clubs, scores),
// party.view(id) (only that phone: is it your shot, your club and aim, your last shot), the rest
// stays on the TV.
import { input } from './input.js'
import { createMenu, QUIT_TO_LIBRARY } from './menu.js'
import { fitCanvas } from './fit.js'
import { createAudio } from './audio.js'
import { createSave, createSettings } from './save.js'
import { createSettingsScreen } from './settings.js'
import { drawPrompts } from './prompts.js'
import { createParty } from './party.js'
import { createPartyLobby, drawJoinBadge } from './party-lobby.js'
import { createMotion } from './motion.js'
import { createPhoneMenus } from './phone-menus.js'
import { CLUBS, CREW, OUTFITS, TUNING, YD } from './tuning.js'
import { createView } from './view3d.js'
import { createSfx } from './sfx.js'
import { readPhoneSwing, settle, strike, strokePower } from './shot.js'
import { fairwayHalf, groundHeight, lieAt } from './terrain.js'
import { ALL_HOLES, clubFor, COURSE, courseStandings, DEF, HOLES, holeYards, MAX_STROKES, nextToPlay, roundTotal, routesOf, scoreName, toPar, useCourse, yardsToPin } from './course.js'
import { courseById, pickable } from './courses/index.js'
import { CODE_LETTERS, generateCourse, genId, parseGenId, randomCode } from './generator.js'
import { lieRule } from './links.js'
import { miniRoll, placeHole, toWall } from './minigolf.js'
import { BOARDWALK, TEST_HOLES } from './minigolf-holes.js'
import { greenReach } from './green.js'
import { calledOrder, scoreLanding, standings } from './targets.js'
import { LEVEL_OPTIONS, levelId, LEVELS, levelOf } from './levels.js'
import { bearing, describePutt, FT, GREEN, holeAt, planPutt, practicePutt, previewPutt, puttHeight, puttSpeed, puttStandings, puttStroke, readPutt, rollPutt, settlePutt, startLine } from './putting.js'

const ID = 'big-swing-golf'
// A party game is on a TV: the drawing space grows from 1280×800 to the screen's shape (1422×800
// on 16:9, 1280×960 on a 4:3 tablet), so there are no bars. W and H follow the screen; layout()
// runs on every resize. Centred content shifts down by DY on taller screens.
const MIN_W = 1280
const MIN_H = 800
let W = MIN_W
let H = MIN_H
let DY = 0
const BG = '#16305a'
const INK = '#fff8ec'
const QUIET = '#bcd0f2'
const PINK = '#ff5c8a'
const GOLD = '#ffd23f'
const TEAL = '#2ad1c9'
const LIME = '#b6f04a'
const PANEL = 'rgba(11,26,54,0.78)'

const glCanvas = document.getElementById('gl')
const view = createView(glCanvas)
const glFit = fitCanvas(glCanvas, { w: MIN_W, h: MIN_H, context: 'webgl', buffer: false, letterbox: BG, fill: true })
const canvas = document.getElementById('game')
const fit = fitCanvas(canvas, { w: MIN_W, h: MIN_H, letterbox: BG, fill: true })
const ctx = fit.ctx
input.attach(canvas, MIN_W, MIN_H)

for (const [family, file, weight] of [
  ['Lilita One', 'lilita-one-latin-400-normal.woff2', '400'],
  ['Rubik', 'rubik-latin-700-normal.woff2', '700'],
  ['Rubik', 'rubik-latin-500-normal.woff2', '500']
]) {
  const f = new FontFace(family, `url(./fonts/${file})`, { weight })
  f.load().then((loaded) => document.fonts.add(loaded)).catch(() => {})
}

// Graphics is the runtime's quality (settings.data.quality), in two steps: High (the game as
// designed) and Low (light mode). It starts on Low where the launcher or the app calls the device
// slow (every TV) and with no GPU (a software renderer), otherwise on High. Once the player picks
// one it is saved and wins; until then it follows the device on every start.
const GRAPHICS_DEFAULT = view.software ? 'low' : 'high'
const settings = createSettings(ID, { quality: GRAPHICS_DEFAULT, mode: 'practice', hand: 'R', flipFace: false, hints: 'auto' })
// Saves from before 0.20.1 kept it as `graphics`, written even when nobody had touched it. One that
// differs from this machine's default was the player's pick, so it carries over; one that matches
// was only the default, so the device decides (Low on a TV).
const oldGraphics = settings.data.graphics
if (oldGraphics !== undefined) {
  delete settings.data.graphics
  if ((oldGraphics === 'high' || oldGraphics === 'low') && oldGraphics !== GRAPHICS_DEFAULT) settings.data.quality = oldGraphics
  settings.save()
}
if (settings.data.quality !== 'low') settings.data.quality = 'high' // no Medium here: it draws as High
view.setGraphics(settings.data.quality)
const ts = () => settings.data.textScale ?? 1
const head = (px) => `${Math.round(px * ts())}px 'Lilita One', 'Arial Rounded MT Bold', system-ui, sans-serif`
const body = (px, w = 700) => `${w} ${Math.round(px * ts())}px Rubik, system-ui, sans-serif`
/** The same faces at an exact size (no text-size setting): for fitFont() and the logo. */
const rubik = (px, w = 700) => `${w} ${Math.round(px)}px Rubik, system-ui, sans-serif`
const lilita = (px) => `${Math.round(px)}px 'Lilita One', 'Arial Rounded MT Bold', system-ui, sans-serif`
/** Text that didn't fit its box even at its smallest, this frame: [text, width, room] (tests read it). */
let overflow = []
/**
 * The font for text that must stay inside a box: make(size) at px, or smaller (down to 60%) until
 * every string fits in room. Big text-size settings and long names shrink instead of spilling.
 */
function fitFont(make, px, room, ...strs) {
  for (let size = Math.round(px); ; size--) {
    ctx.font = make(size)
    const widest = Math.max(...strs.map((str) => ctx.measureText(str).width))
    if (widest <= room) return make(size)
    if (size <= px * 0.6) {
      overflow.push([strs.join(' | '), Math.round(widest), Math.round(room)])
      return make(size)
    }
  }
}
const audio = createAudio({ settings })
const sfx = createSfx(audio)
const save = createSave(ID, 1, { longest: {}, targetsBest: {}, shots: 0, puttBest: {}, longestPutt: {}, courseBest: {}, roundBest: {} })
save.data.puttBest ??= {} // saves from before the putting green
save.data.longestPutt ??= {}
// Called targets (0.17.0) score differently from the free-for-all before them, so their bests are
// their own; targetsBest keeps the old free-for-all bests untouched.
save.data.calledBest ??= {}
save.data.outfits ??= {} // player name → { hat, top, acc }
save.data.hands ??= {} // player name → 'R' | 'L', picked on the phone
save.data.levels ??= {} // player name → 'easy' | 'normal' | 'pro' (levels.js)
save.data.courseBest ??= {} // (until 0.10: fewest strokes on the one test hole)
// Fewest strokes over a round, per course (0.18.0): course id → player name → strokes. Seaside's
// carry over from roundBest, its bests from before there was more than one course.
save.data.courseBests ??= {}
save.data.courseBests.seaside ??= { ...(save.data.roundBest ?? {}) }
save.data.roundBest ??= {} // player name → fewest strokes over the course's round

const party = createParty({ input, minPlayers: 1, maxPlayers: 4 })
const lobby = createPartyLobby(party, input, { title: 'Big Swing Golf', accent: GOLD, panel: 'rgba(11,26,54,0.86)' })
const motion = createMotion(party)
const phoneMenus = createPhoneMenus(party, input)

const state = {
  screen: 'title', // title | wardrobe | lobby | playing | paused | settings | gameover
  from: 'title',
  resumeTo: 'playing',
  mode: ['targets', 'putting', 'putts', 'course'].includes(settings.data.mode) ? settings.data.mode : 'practice',
  hole: 0, // Putting challenge: which of the nine
  seats: [], // { id, name, color, crew, kind: 'phone' | 'local' | 'tv', club, aim, shots: [], hand, level }
  turn: 0,
  phase: 'aim', // lineup | aim | meter | flight | result
  meter: null, // { stage: 'power' | 'accuracy', v, power }
  flick: null,
  shot: null, // the ball in the air: { result, t, landed, seat, input }
  swingPose: 0, // the golfer's club angle (degrees: + back, - through)
  follow: 0, // follow-through animation time left
  banner: null, // { text, sub, color, t }
  resultTime: 0,
  lit: -1, // the green that was just hit
  miniClock: 0, // Mini golf: the hole's clock (s), which moves its toys
  ventClock: 0, // The course's clock (s): its steam vents puff on it
  called: [], // Target challenge: the green called for each ball (calledOrder), the same for everyone
  recent: [], // the session's shots for the map: { x, z, color }
  safe: new Set(), // phones that have read the safety tips this party
  ready: new Set(), // seats that said I'm ready in this game's Line-up
  tipsGame: false, // this Line-up shows the safety tips (someone hasn't read them yet this party)
  lineupTime: 0
}
window.__game = { state, TUNING, CLUBS, party, settings, save, view, get titleMenu() { return titleMenu }, get wardrobeMenu() { return wardrobeMenu }, get pickMenu() { return pickMenu }, get coursePickMenu() { return coursePickMenu }, get routePickMenu() { return routePickMenu() }, get randomMenu() { return randomMenu }, get codeMenu() { return codeMenu }, get gen() { return gen }, get course() { return COURSE }, get pauseMenu() { return pauseMenu }, get overMenu() { return overMenu }, get pauseButton() { return PAUSE_BUTTON }, get settingsMenu() { return settingsScreen.menu }, get overflow() { return overflow }, get hud() { return hud }, get lineup() { return lineupLayout }, get miniHole() { return isMini() ? miniHole() : null } }
const debug = new URLSearchParams(location.search).has('debug')

const MODES = [
  { value: 'practice', label: 'Driving range', title: 'Driving range: practice' },
  { value: 'targets', label: 'Target challenge', title: 'Target challenge · 10 balls' },
  { value: 'putting', label: 'Putting practice', title: 'Putting green: practice' },
  { value: 'putts', label: 'Putting challenge', title: 'Putting challenge · 9 holes' },
  {
    value: 'course',
    label: 'The course',
    // The course being played (it changes with the course picker).
    get title() {
      return `${courseName()}: ${HOLES.length} holes · par ${COURSE.par}`
    }
  }
]
/**
 * Mini golf (minigolf.js): the Boardwalk, nine toy holes by the beach huts (minigolf-holes.js).
 * With ?minigolf in the address, the engine's test holes instead (one or two pieces each).
 */
const MINI_ON = /[?&]minigolf\b/.test(globalThis.location?.search ?? '')
const MINI = (MINI_ON ? TEST_HOLES : BOARDWALK).map((def) => placeHole(def))
const MINI_NAME = MINI_ON ? 'test holes' : 'the Boardwalk'
const MINI_PAR = MINI.reduce((a, h) => a + h.par, 0)
MODES.push({ value: 'mini', label: 'Mini golf', title: `Mini golf: ${MINI_NAME} · ${MINI.length} holes · par ${MINI_PAR}` })
const HANDS = [
  { value: 'R', label: 'Right-handed' },
  { value: 'L', label: 'Left-handed' }
]
const titleMenu = createMenu(
  [
    { id: 'party', label: 'Play with phones' },
    { id: 'solo', label: 'Play on this screen' },
    { id: 'wardrobe', label: 'Wardrobe' },
    { id: 'settings', label: 'Settings' }
  ],
  // The clubhouse rail: a column of tiles down the left (drawn by drawTitle()). Inside the
  // launcher a fifth tile, Quit to library, goes back to the games (menu.js adds it there only).
  { y: 250, width: 330, height: 70, gap: 12, accent: GOLD, quitToLibrary: true }
)
/** menu.js lifts a menu half a row when it adds Quit to library; the rail keeps its top under the logo. */
const titleLift = titleMenu.items.some((i) => i.id === QUIT_TO_LIBRARY) ? (70 + 12) / 2 : 0
/** The TV's own wardrobe, for playing on this screen: the first crew bean's outfit (saved by name). */
const wardrobeMenu = createMenu(
  [
    ...Object.entries({ hat: 'Hat', top: 'Top', acc: 'Extra' }).map(([slot, label]) => ({
      id: slot,
      label,
      type: 'choice',
      value: 'none',
      options: OUTFITS[slot].map((o) => ({ value: o.id, label: o.label })),
      onChange: (v) => dressTitle(slot, v)
    })),
    // Which way you swing, playing on this screen (each phone picks its own in its Wardrobe).
    { id: 'hand', label: 'Swing', type: 'choice', value: 'R', options: HANDS, onChange: (v) => ((settings.data.hand = v), settings.save(), view.react(TITLE_LOOK, 'happy'), sfx.blip()) },
    { id: 'done', label: 'Done' }
  ],
  { y: 250, width: 330, height: 70, gap: 12, accent: GOLD }
)
/** What a mode is, in a line, for the picker's tiles on the phones. */
const MODE_SHORT = {
  practice: 'Hit away and see every number',
  targets: 'Ten balls, each at the green we call',
  putting: 'A fresh putt every turn',
  putts: 'Nine holes on the green, fewest putts',
  course: 'Real holes and par: then pick a course',
  mini: MINI_ON ? 'Walls, ramps, a jump, a tunnel and a windmill' : 'Nine toy holes on the boardwalk'
}
const MODE_ICON = { practice: '🏌️', targets: '🎯', putting: '⛳', putts: '🏆', course: '🌊', mini: '🌀' }
/**
 * "What are we playing?": after everyone has joined (or for play on this screen), from the pause
 * menu and from the results. On the TV it's the clubhouse rail; on every phone big cards
 * (phone-menus.js sends each item's line and icon), and anyone can pick.
 */
const pickMenu = createMenu(
  [...MODES.map((m) => ({ id: m.value, label: m.label, sub: MODE_SHORT[m.value], icon: MODE_ICON[m.value] })), { id: 'back', label: 'Back' }],
  { y: 250, width: 330, height: 70, gap: 12, accent: GOLD }
)
/**
 * "Which course?": after The course is picked. A tile per course on the rail (its picture and line
 * on the card beside it), and on every phone a big card each with its icon and holes. Built from
 * courses/index.js, so a new course appears here by being written.
 */
const coursePickMenu = createMenu(
  [
    // A tile per course; a course with more than one way round asks next (routePickMenus).
    ...pickable().map((c) => {
      const routes = routesOf(c)
      const all = routes[routes.length - 1]
      return { id: c.id, label: c.name, sub: routes.length > 1 ? `${routes.map((r) => r.holes.length).join(' or ')} holes` : `${all.holes.length} holes · par ${all.par}`, icon: c.icon }
    }),
    // A course the game lays out (generator.js), from a code anyone can share.
    { id: 'random', label: 'Random course', sub: 'A new one every time, or a friend\'s code', icon: '🎲' },
    { id: 'back', label: 'Back' }
  ],
  { y: 250, width: 330, height: 70, gap: 12, accent: GOLD }
)
/** "How many holes?": a course's ways round (Seaside: the front 3 or all 9), one menu per course. */
const routePickMenus = new Map(
  pickable()
    .filter((c) => routesOf(c).length > 1)
    .map((c) => [c.id, createMenu([...routesOf(c).map((r) => ({ id: `${c.id}:${r.id}`, label: r.name, sub: `${r.holes.length} holes · par ${r.par}`, icon: c.icon })), { id: 'back', label: 'Back' }], { y: 250, width: 330, height: 70, gap: 12, accent: GOLD })])
)
const routePickMenu = () => routePickMenus.get(state.pickCourse)
/**
 * Random course (generator.js): the course on offer (its code and length), and every one laid out
 * this session, by id. A course is laid out the first time it's asked for (about a quarter of a
 * second for nine holes), then kept.
 */
const gen = { code: null, holes: 9 }
const genCourses = new Map()
/** The generated course for a code and length (laid out the first time), or null if none can be. */
function genCourse(code = gen.code, holes = gen.holes) {
  const id = genId(code, holes)
  if (!genCourses.has(id)) {
    try {
      genCourses.set(id, generateCourse(code, holes))
    } catch {
      return null // (every code tried in the tests makes one; this is for safety)
    }
  }
  return genCourses.get(id)
}
/** Offer a new course: a fresh code that makes one. */
function rollCourse() {
  do gen.code = randomCode()
  while (!genCourse())
  syncRandomMenu()
}
/** "Random course": play the course on offer, its length, another one, or one from a code. */
const randomMenu = createMenu(
  [
    { id: 'play', label: 'Play', sub: '', icon: '🎲' },
    { id: 'holes', label: 'Holes', type: 'choice', value: 9, options: [{ value: 9, label: '9 holes' }, { value: 3, label: '3 holes' }], onChange: (v) => {
      gen.holes = v
      if (!genCourse()) rollCourse()
      syncRandomMenu()
      publish()
    } },
    { id: 'another', label: 'Another course', icon: '🎲' },
    { id: 'code', label: 'Enter a code' },
    { id: 'back', label: 'Back' }
  ],
  { y: 250, width: 330, height: 70, gap: 12, accent: GOLD }
)
/** The Play tile names the course on offer: 'Play Course 4F7K', '9 holes · par 34'. */
function syncRandomMenu() {
  const def = genCourse()
  const play = randomMenu.items.find((i) => i.id === 'play')
  play.label = `Play ${def.name}`
  play.sub = `${def.holes.length} holes · par ${def.holes.reduce((a, h) => a + h.par, 0)}`
  randomMenu.items.find((i) => i.id === 'holes').value = gen.holes
}
/** "Enter a code": its four letters, each changed with left and right, then use it. */
const codeMenu = createMenu(
  [
    ...[0, 1, 2, 3].map((k) => ({ id: `letter${k}`, label: `Letter ${k + 1}`, type: 'choice', value: CODE_LETTERS[0], options: [...CODE_LETTERS].map((ch) => ({ value: ch, label: ch })), onChange: () => publish() })),
    { id: 'use', label: 'Use this code' },
    { id: 'back', label: 'Back' }
  ],
  { y: 250, width: 330, height: 58, gap: 10, accent: GOLD }
)
/** The code being entered. */
const enteredCode = () => [0, 1, 2, 3].map((k) => codeMenu.value(`letter${k}`)).join('')
/** The level of whoever is up (labelled with their name when the menu opens): any seat can change it mid-game. */
const PAUSE_LEVEL = { id: 'level', label: 'Difficulty', type: 'choice', value: 'normal', options: LEVEL_OPTIONS, onChange: (v) => seat() && pickLevel(seat(), v) }
const pauseMenu = createMenu(
  [
    { id: 'resume', label: 'Resume' },
    PAUSE_LEVEL,
    { id: 'restart', label: 'Restart' },
    { id: 'pick', label: 'Choose a game' },
    { id: 'settings', label: 'Settings' },
    { id: 'title', label: 'Quit to title' }
  ],
  // The clubhouse rail, as on the title (drawPause()); Quit to library joins it in the launcher.
  // A little shorter than the title's tiles: with the level row and Quit to library that's seven.
  { y: 236, width: 330, height: 62, gap: 10, accent: GOLD }
)
const pauseLift = pauseMenu.items.some((i) => i.id === QUIT_TO_LIBRARY) ? (62 + 10) / 2 : 0
const overMenu = createMenu(
  [
    { id: 'again', label: 'Play again' },
    { id: 'pick', label: 'Choose a game' },
    { id: 'title', label: 'Quit to title' }
  ],
  { y: 560, width: 420, height: 60, gap: 12, accent: GOLD }
)
const settingsScreen = createSettingsScreen({
  settings,
  audio,
  width: 600, // the clubhouse look: a column of tiles, with the card beside it (drawSettings)
  extra: [
    // The runtime's Graphics row (settings.data.quality), with this game's two steps.
    { id: 'quality', label: 'Graphics', type: 'choice', value: settings.data.quality, options: [{ value: 'high', label: 'High' }, { value: 'low', label: 'Low' }], onChange: (v) => view.setGraphics(v) },
    { id: 'flipFace', label: 'Flip hook and slice', type: 'toggle', value: settings.data.flipFace },
    { id: 'hints', label: 'Button hints', type: 'choice', value: settings.data.hints ?? 'auto', options: [{ value: 'auto', label: 'Auto' }, { value: 'always', label: 'Always' }, { value: 'off', label: 'Off' }] }
  ]
})

const PAUSE_BUTTON = { x: W - 88, y: 32, w: 56, h: 56 }
const inside = (p, r) => r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const lerp = (a, b, t) => a + (b - a) * t
// On-screen controls for mouse and touch (drawn only in those modes).
const TOUCH = {
  aimL: { x: 40, y: 690, w: 76, h: 76 },
  aimR: { x: 124, y: 690, w: 76, h: 76 },
  clubL: { x: W - 320, y: 690, w: 76, h: 76 },
  clubR: { x: W - 116, y: 690, w: 76, h: 76 }
}
const SAFETY_OK = { x: W / 2 - 110, y: 676, w: 220, h: 64 }

/** Fit everything to the screen's current shape: menus centred, buttons on the real edges. */
function layout() {
  W = fit.w
  H = fit.h
  DY = Math.round((H - MIN_H) / 2)
  view.resize(W, H)
  view.setSharpness(fit.scale * fit.dpr) // High: as many pixels as the screen shows
  Object.assign(PAUSE_BUTTON, { x: W - 88, y: 32 })
  Object.assign(TOUCH.aimL, { x: 40, y: H - 110 })
  Object.assign(TOUCH.aimR, { x: 124, y: H - 110 })
  Object.assign(TOUCH.clubL, { x: W - 320, y: H - 110 })
  Object.assign(TOUCH.clubR, { x: W - 116, y: H - 110 })
  Object.assign(SAFETY_OK, { x: W / 2 - 110, y: 676 + DY })
  // The rail: centred in the left column; the menus inside it start under the logo.
  titleMenu.place({ x: RAIL.w / 2, y: 244 + DY + titleLift })
  wardrobeMenu.place({ x: RAIL.w / 2, y: 244 + DY })
  pickMenu.place({ x: RAIL.w / 2, y: 236 + DY })
  coursePickMenu.place({ x: RAIL.w / 2, y: 236 + DY })
  for (const m of routePickMenus.values()) m.place({ x: RAIL.w / 2, y: 236 + DY })
  randomMenu.place({ x: RAIL.w / 2, y: 236 + DY })
  codeMenu.place({ x: RAIL.w / 2, y: 236 + DY })
  pauseMenu.place({ x: RAIL.w / 2, y: 206 + DY + pauseLift })
  overMenu.place({ x: W / 2, y: 560 + DY })
  settingsScreen.place({ x: W / 2, y: 190 + DY })
}

input.onPause(() => {
  if (state.screen === 'playing') pause()
  save.save()
})

// ---- seats and turns ---------------------------------------------------------------------------

const seat = () => state.seats[state.turn]
const connected = (s) => s.kind === 'tv' || party.player(s.id)?.connected !== false
/**
 * A seat plays as the next bean of the crew, in that bean's colour, wearing what this player
 * wore last time (by name) or the crew's outfit. look is what the view draws: { id, color, outfit }.
 */
const newSeat = (p, i) => {
  const crew = CREW[i % CREW.length]
  const look = { id: `${p.id}:${crew.id}`, color: crew.color, outfit: { ...crew.outfit, ...save.data.outfits[p.name] } }
  // Putting: ball and cup where this seat's next putt is from and to, paim its aim off the line to
  // the cup, card the challenge's putts per hole, strokes this hole, done when it's holed out.
  return { id: p.id, name: p.name, color: crew.color, crew, look, kind: p.kind, club: 0, aim: 0, shots: [], hand: p.kind === 'phone' ? (save.data.hands[p.name] ?? 'R') : settings.data.hand, level: levelId(save.data.levels[p.name]), handPicked: p.kind === 'phone' && Boolean(save.data.hands[p.name]), ball: null, cup: null, paim: 0, card: [], strokes: 0, done: false }
}
/** The title screen's crew: the first bean (dressed in the TV's wardrobe, by its name) and three more. */
const TITLE_LOOK = { id: 'title', color: CREW[0].color, outfit: { ...CREW[0].outfit, ...save.data.outfits[CREW[0].name] } }
const TITLE_CREW = [TITLE_LOOK, ...CREW.slice(1, 4).map((c) => ({ id: `title-${c.id}`, color: c.color, outfit: c.outfit }))]
const TITLE_FACES = ['joy', 'cheer', 'smug', 'idle']
/** A change in the TV's wardrobe: dress the title bean and remember it for the first crew bean. */
function dressTitle(slot, id) {
  TITLE_LOOK.outfit = { ...TITLE_LOOK.outfit, [slot]: id }
  save.data.outfits[CREW[0].name] = { ...TITLE_LOOK.outfit }
  save.save()
  view.react(TITLE_LOOK, 'happy')
  sfx.blip()
}
/** A phone picks right- or left-handed: the bean turns round, and it's remembered by name. */
function pickHand(s, hand) {
  if (s.hand === hand && s.handPicked) return
  s.hand = hand
  s.handPicked = true
  save.data.hands[s.name] = hand
  save.save()
  view.react(s.look, 'happy')
  sfx.blip()
  publish()
}
/** A player picks their level (phone Wardrobe, or the pause menu for whoever is up): remembered by name. */
function pickLevel(s, id) {
  if (!LEVELS.includes(id) || s.level === id) return
  s.level = id
  save.data.levels[s.name] = id
  save.save()
  // A putt being lined up: the read (aim on the break, the guide) follows the new level at once.
  if (isPutting() && s === seat() && s.ball && s.cup) setupPutt(s)
  view.react(s.look, 'happy')
  sfx.blip()
  publish()
}
/** Everything the seat's level decides (levels.js): swing power, straight help, the putt read, meter, cup, gimme. */
const lvl = (s) => levelOf(s?.level)
/** A wardrobe change from a phone: only known pieces, slot by slot. */
function dress(s, change) {
  let changed = false
  for (const slot of Object.keys(OUTFITS)) {
    const id = change[slot]
    if (typeof id === 'string' && OUTFITS[slot].some((o) => o.id === id) && s.look.outfit[slot] !== id) {
      s.look.outfit = { ...s.look.outfit, [slot]: id }
      changed = true
    }
  }
  if (!changed) return
  save.data.outfits[s.name] = { ...s.look.outfit }
  save.save()
  view.react(s.look, 'happy')
  sfx.blip()
  publish()
}
const isTargets = () => state.mode === 'targets'
const isCourse = () => state.mode === 'course'
/** On the course: on the green, its fringe, or just off it (close enough to putt from). */
/** The course's hole being played. */
const hole = () => HOLES[Math.min(state.hole, HOLES.length - 1)]
const onGreen = (s) => Boolean(s?.ball) && greenReach(s.ball.x, s.ball.z, hole().green) < 1 + hole().green.fringe + 0.35
/** Putting now: the putting modes, or the course with the ball on the green. */
const isMini = () => state.mode === 'mini'
/** The mini golf hole being played (minigolf.js placeHole). */
const miniHole = () => MINI[Math.min(state.hole, MINI.length - 1)]
const isPutting = () => state.mode === 'putting' || state.mode === 'putts' || isMini() || (isCourse() && onGreen(seat()))
const isPutts = () => state.mode === 'putts'
/** The green this seat putts on: the course's, or the practice green. */
const greenOf = () => (isMini() ? miniHole().G : isCourse() ? hole().green : GREEN)
const PT = TUNING.putting
/** A seat's putt for the view: from, cup, the aimed direction (radians) and the green. */
const puttOf = (s) => (s?.ball && s.cup ? { from: s.ball, cup: s.cup, dir: ((bearing(s.ball, s.cup) + (s.paim ?? 0)) * Math.PI) / 180, green: greenOf() } : null)
/** The course: the line from the ball to the pin (degrees from downrange). */
const lineDeg = (s) => lineFrom(s.ball, s)
/**
 * The line a shot from this spot starts on: to the pin, except from the tee of a hole that bends,
 * where it's down the fairway.
 */
const lineFrom = (spot, s) => bearing(spot, targetFrom(spot, s))
/** What a shot from this spot is played toward: the pin, or from the tee of a hole that bends, its landing spot. */
const targetFrom = (spot, s) => (isCourse() && hole().via && Math.hypot(spot.x - hole().tee.x, spot.z - hole().tee.z) < 1 ? hole().via : s.cup)
/** In sand (a bunker or a beach): every club but the sand wedge loses a third of its distance. */
/** How the ball lies for the next full shot (links.js lieRule: its carry, whether it's a penalty). */
const lieOf = (s) => lieRule(lieAt(s.ball.x, s.ball.z), TUNING.ball, CLUBS[0])
/** A lie that cuts the next shot's carry (sand on Seaside; a course's own, like deep snow). */
const inSand = (s) => isCourse() && Boolean(s?.ball) && s.strokes > 0 && lieOf(s).carry < 1 // (teed up, it's always a clean lie)
const sandCarry = (s, club) => (inSand(s) && club.id !== 'sw' ? lieOf(s).carry : 1)
/** The course: a seat on the tee of the hole being played, nothing played. */
function toTee(s) {
  s.ball = { ...hole().tee }
  s.cup = { ...hole().cup }
  s.strokes = 0
  s.done = false
}
/** Mini golf: put a seat on the current hole's tee. */
function toMiniTee(s) {
  s.ball = { ...miniHole().tee }
  s.cup = { ...miniHole().cup }
  s.strokes = 0
  s.done = false
}
/** Put a seat on the challenge's current hole, at its start. */
function toHole(s) {
  const h = holeAt(state.hole)
  s.ball = { ...h.start }
  s.cup = { ...h.cup }
  s.strokes = 0
  s.done = false
}
const ballsLeft = (s) => TUNING.targets.balls - s.shots.length
/** Target challenge: the index of the green called for this seat's next ball (-1 when none is left). */
const calledFor = (s) => (isTargets() && s ? (state.called[s.shots.length] ?? -1) : -1)
/** …and that green ({ yards, side, color, mult }), or null. */
const calledGreen = (s) => TUNING.targets.greens[calledFor(s)] ?? null
/** How the called target reads: '135 yd · ×2'. */
const calledText = (g) => `${g.yards} yd · ×${g.mult}`

party.on('join', (p) => {
  sfx.join()
  // Joined mid-game: take a seat and join the rotation.
  if ((state.screen === 'playing' || state.screen === 'paused') && state.seats[0]?.kind !== 'tv' && !state.seats.some((s) => s.id === p.id)) {
    const s = newSeat(p, state.seats.length)
    if (isPutts()) toHole(s) // a latecomer starts on the hole being played
    if (isMini()) {
      // A latecomer takes the most there is on each hole already played, and can't set a best.
      for (let i = 0; i < state.hole; i++) s.card[i] = TUNING.mini.strokes + 1
      s.late = state.hole > 0
      toMiniTee(s)
    }
    if (isCourse()) {
      // A latecomer takes a double bogey on each hole already played, and can't set a best.
      for (let i = 0; i < state.hole; i++) s.card[i] = HOLES[i].par + 2
      s.late = state.hole > 0
      toTee(s)
    }
    state.seats.push(s)
    if (state.phase === 'lineup' && !state.safe.has(p.id)) state.tipsGame = true
    publish()
  }
})
party.on('end', () => {
  if (state.screen !== 'title') state.screen = 'title'
})
party.on('msg', ({ from, data }) => {
  if (!data || typeof data !== 'object') return
  if (data.pause && state.screen === 'playing') return pause()
  if (data.resume && state.screen === 'paused') return resume()
  if (data.again && state.screen === 'gameover') return newGame()
  // I'm ready, from the Line-up (it also means the safety tips were read; { safe } is the older phone page's).
  if (data.ready || data.safe) {
    const inLineup = state.screen === 'playing' && state.phase === 'lineup' && state.seats.some((x) => x.id === from)
    if (!state.safe.has(from) || (inLineup && !state.ready.has(from))) sfx.blip()
    state.safe.add(from)
    if (inLineup) state.ready.add(from)
    return publish()
  }
  // The Wardrobe: any seated phone, any time.
  if (data.outfit && typeof data.outfit === 'object') {
    const mine = state.seats.find((x) => x.id === from)
    if (mine) dress(mine, data.outfit)
    return
  }
  // Right- or left-handed, from the phone's Wardrobe: any seated phone, any time.
  if (data.hand === 'R' || data.hand === 'L') {
    const mine = state.seats.find((x) => x.id === from)
    if (mine) pickHand(mine, data.hand)
    return
  }
  // Easy, Normal or Pro, from the phone's Wardrobe: any seated phone, any time.
  if (typeof data.level === 'string' && LEVELS.includes(data.level)) {
    const mine = state.seats.find((x) => x.id === from)
    if (mine) pickLevel(mine, data.level)
    return
  }
  const s = seat()
  if (state.screen !== 'playing' || !s || s.id !== from || state.phase !== 'aim') return
  if (typeof data.club === 'number' && !isPutting()) setClub(s, data.club)
  if (data.shot && typeof data.shot === 'object') {
    const sw = readPhoneSwing(data.shot, { strength: lvl(s).strength })
    // Which way you swing is your pick (right-handed until you pick), never the phone's guess
    // from how it was held: that guess wobbles, and the bean would flip sides between swings.
    take({ ...sw, hand: s.hand, how: 'phone', raw: data.shot })
  }
  if (data.flick && typeof data.flick === 'object') take({ power: Number(data.flick.power) || 0, face: (Number(data.flick.face) || 0) * TUNING.flick.faceGain, path: 0, how: 'pad' })
})

function newGame() {
  if (state.seats[0]?.kind !== 'tv') state.seats = party.players.map(newSeat)
  for (const s of state.seats) {
    s.shots = []
    s.card = []
    s.late = false
    s.ball = s.cup = null
  }
  state.hole = 0
  state.called = isTargets() ? calledOrder((Math.random() * 2 ** 32) >>> 0) : []
  if (isPutts()) state.seats.forEach(toHole)
  if (isCourse()) state.seats.forEach(toTee)
  if (isMini()) state.seats.forEach(toMiniTee)
  state.miniClock = 0
  state.turn = 0
  state.recent = []
  view.clearMarks()
  state.banner = isCourse() ? holeBanner() : isMini() ? miniBanner() : null
  state.screen = 'playing'
  party.public.paused = false
  sfx.music(true)
  // Every game starts with the Line-up: everyone picks their level (and outfit), sees the others',
  // and says I'm ready. The first game of a party also shows the safety tips.
  state.phase = 'lineup'
  state.ready = new Set()
  state.lineupTime = 0
  state.tipsGame = unread().length > 0
  if (isPutting()) setupPutt(seat())
  snapCamera(seat())
  publish()
}
/** Seated, connected phones that haven't read the safety tips this party. */
const unread = () => state.seats.filter((x) => x.kind === 'phone' && connected(x) && !state.safe.has(x.id))
/** Seats the Line-up waits for: every connected phone and local pad that hasn't said I'm ready. */
const needsReady = (x) => (x.kind === 'phone' || x.kind === 'local') && connected(x)
const notReady = () => state.seats.filter((x) => needsReady(x) && !state.ready.has(x.id))
/** One step easier (-1) or harder (+1), for controllers in the Line-up. */
function stepLevel(s, d) {
  const i = clamp(LEVELS.indexOf(s.level) + d, 0, LEVELS.length - 1)
  if (LEVELS[i] !== s.level) pickLevel(s, LEVELS[i])
}
/** Mini golf: what a hole is, as it starts. */
const miniBanner = () => ({ text: `Hole ${state.hole + 1}`, sub: `${miniHole().name} · par ${miniHole().par}`, color: GOLD, t: 0 })
/** The course: what a hole is, as it starts. */
const holeBanner = () => ({ text: `Hole ${state.hole + 1}`, sub: `${hole().name} · par ${hole().par} · ${holeYards(hole())} yd`, color: GOLD, t: 0 })
function soloGame() {
  state.seats = [newSeat({ id: 'tv', name: CREW[0].name, kind: 'tv' }, 0)]
  newGame()
}

function startTurn() {
  const s = seat()
  state.aimFor = 0
  state.resultHold = null // (a hole in one holds its moment longer)
  if (s) {
    const kind = hintKind(s)
    hintTurns.set(kind, (hintTurns.get(kind) ?? 0) + 1)
  }
  state.phase = 'aim'
  state.meter = null
  state.flick = null
  state.shot = null
  state.lit = -1
  state.swingPose = 0
  if (isPutting()) setupPutt(s)
  else if (isTargets() && s && calledGreen(s)) {
    // The called target: aimed at it, with a club that gets there inside a full swing.
    const g = calledGreen(s)
    s.aim = (Math.atan2(g.side, g.yards) * 180) / Math.PI
    s.club = clubFor(g.yards + 5, CLUBS)
  } else if (isCourse() && s) {
    // A full shot on the course: aimed at the pin, with the club that gets there.
    s.aim = 0
    // From sand the clubs go two-thirds as far, so it takes more club (or the wedge, if it reaches).
    const yd = yardsToPin(s.ball, targetFrom(s.ball, s))
    const wedge = CLUBS.findIndex((c) => c.id === 'sw')
    s.club = inSand(s) ? (CLUBS[wedge].carry >= yd - 5 ? wedge : clubFor(yd / lieOf(s).carry, CLUBS)) : clubFor(yd, CLUBS)
  }
  snapCamera(s)
  publish()
}
/**
 * Putting: where this seat's putt is from (practice: a fresh one every turn, short, middling,
 * long), and the help's read of it. With the read on (Easy and Normal, the default), the aim starts on
 * the line that allows for the break, a guide shows the roll, and the bars mark the pace.
 */
function setupPutt(s) {
  if (isPutts()) {
    if (!s.ball) toHole(s)
  } else if (isCourse() || isMini()) {
    // On the course's green, or a mini golf hole: putt from where it lies.
  } else {
    const spot = practicePutt(s.shots.length)
    s.ball = spot.start
    s.cup = spot.cup
  }
  if (isMini()) {
    // No read on a mini golf hole (walls and toys): from the tee it's aimed up the hole's own line,
    // after that at the cup, and the player banks it off whatever they like.
    s.plan = null
    s.paim = s.strokes === 0 ? wrapDeg(miniHole().aim - bearing(s.ball, s.cup)) : 0
    return
  }
  s.plan = planPutt(s.ball, s.cup, lvl(s).P, greenOf())
  s.paim = puttHelp(s) ? s.plan.aim : 0
}
/** An angle in degrees, wrapped to −180…180. */
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180
/** Does the game read this seat's putts (Easy and Normal; Pro reads the green alone; never in mini golf)? */
const puttHelp = (s = seat()) => lvl(s).read && !isMini()
/**
 * How far (m, on the flat) a full putting bar rolls for this seat's putt: twice the putt, so the
 * middle of the bar is the cup. With the help, the help's pace (the slope allowed for); without
 * it, just the distance (and a little past), so reading the slope is still up to you.
 */
function puttRange(s) {
  if (isMini()) return miniHole().range // a full bar on a mini golf hole: the hole says
  if (!s?.ball || !s.cup) return PT.full * FT
  return clamp(puttFlat(s) * PT.range, PT.rangeMin, PT.rangeMax)
}
/** The putt's length on the flat (m): at the help's pace when the help is on, else the distance and a little past. */
function puttFlat(s) {
  return puttHelp(s) && s.plan ? s.plan.speed ** 2 / (2 * PT.roll) : Math.hypot(s.cup.x - s.ball.x, s.cup.z - s.ball.z) + PT.planPast
}
function snapCamera(s) {
  if (isPutting() && s?.ball) view.snapPutt(puttOf(s))
  else if (isCourse() && s?.ball) view.snap(lineDeg(s) + s.aim, s.hand ?? settings.data.hand, s.ball)
  else view.snap(s?.aim ?? 0, s?.hand ?? settings.data.hand)
}

function nextTurn() {
  state.banner = null
  const n = state.seats.length
  if (isPutts()) return nextPutter()
  if (isMini()) {
    // Farthest from the cup putts next; everyone on the tee goes in seat order.
    const i = nextToPlay(state.seats, state.turn, miniHole().cup, connected)
    if (i >= 0) {
      state.turn = i
      return startTurn()
    }
    if (state.hole + 1 >= MINI.length) return gameOver()
    state.hole++
    state.seats.forEach(toMiniTee)
    state.turn = Math.max(0, state.seats.findIndex(connected))
    state.banner = miniBanner()
    return startTurn()
  }
  if (isCourse()) {
    // Whoever is farthest from the pin plays next; everyone on the tee goes in seat order.
    const i = nextToPlay(state.seats, state.turn, hole().cup, connected)
    if (i >= 0) {
      state.turn = i
      return startTurn()
    }
    // Everyone has holed out: the next tee, or the scorecard after the last hole.
    if (state.hole + 1 >= HOLES.length) return gameOver()
    state.hole++
    state.seats.forEach(toTee)
    state.turn = Math.max(0, state.seats.findIndex(connected))
    view.clearMarks()
    state.banner = holeBanner()
    return startTurn()
  }
  if (isTargets()) {
    // Whoever has hit the fewest balls goes next (latecomers catch up), in seat order after this one.
    const live = state.seats.map((x, i) => ({ x, i })).filter((o) => ballsLeft(o.x) > 0 && connected(o.x))
    if (!live.length) return gameOver()
    const after = (i) => (i - state.turn + n) % n || n
    live.sort((a, b) => a.x.shots.length - b.x.shots.length || after(a.i) - after(b.i))
    state.turn = live[0].i
  } else {
    for (let k = 1; k <= n; k++) {
      const i = (state.turn + k) % n
      if (connected(state.seats[i])) {
        state.turn = i
        break
      }
    }
  }
  startTurn()
}

/**
 * Putting challenge: whoever is farthest from the cup putts next (ties: seat order after this
 * one). When everyone has holed out, on to the next hole; after the last, the results.
 */
function nextPutter() {
  const n = state.seats.length
  const live = state.seats.map((x, i) => ({ x, i })).filter((o) => !o.x.done && connected(o.x))
  if (!live.length) {
    if (state.hole + 1 >= PT.holes) return gameOver()
    state.hole++
    state.seats.forEach(toHole)
    state.turn = Math.max(0, state.seats.findIndex(connected))
    state.banner = { text: `Hole ${state.hole + 1}`, sub: `${Math.round(readPutt(holeAt(state.hole).start, holeAt(state.hole).cup).feet)} ft`, color: GOLD, t: 0 }
    return startTurn()
  }
  const far = (x) => Math.hypot(x.ball.x - x.cup.x, x.ball.z - x.cup.z)
  const after = (i) => (i - state.turn + n) % n || n
  live.sort((a, b) => far(b.x) - far(a.x) || after(a.i) - after(b.i))
  state.turn = live[0].i
  startTurn()
}

function gameOver() {
  state.screen = 'gameover'
  sfx.stopFly()
  for (const s of state.seats) s.newBest = false
  if (isCourse()) {
    for (const s of state.seats) {
      if (s.late || s.card.filter((x) => x).length < HOLES.length) continue // only a full round counts
      const bests = (save.data.courseBests[COURSE.key] ??= {})
      if (roundTotal(s) < (bests[s.name] ?? Infinity)) {
        bests[s.name] = roundTotal(s)
        s.newBest = true
      }
    }
  } else if (isMini()) {
    save.data.miniBest ??= {}
    for (const s of state.seats) {
      if (s.late || s.card.filter((x) => x).length < MINI.length) continue // only a full round counts
      if (roundTotal(s) < (save.data.miniBest[s.name] ?? Infinity)) {
        save.data.miniBest[s.name] = roundTotal(s)
        s.newBest = true
      }
    }
  } else if (isPutts()) {
    for (const r of puttStandings(state.seats)) {
      const s = state.seats.find((x) => x.id === r.id)
      if (s.card.filter((x) => x).length < PT.holes) continue // only a full round counts
      if (r.total < (save.data.puttBest[s.name] ?? Infinity)) {
        save.data.puttBest[s.name] = r.total
        s.newBest = true
      }
    }
  } else for (const r of standings(state.seats)) {
    const s = state.seats.find((x) => x.id === r.id)
    if (r.total > (save.data.calledBest[s.name] ?? -1)) {
      save.data.calledBest[s.name] = r.total
      s.newBest = true
    }
  }
  save.save()
  overMenu.select('again')
  publish()
}

function setClub(s, i) {
  const c = clamp(Math.round(i), 0, CLUBS.length - 1)
  if (c !== s.club) sfx.blip(c < s.club)
  s.club = c
}

// ---- taking a shot ------------------------------------------------------------------------------

/** Any swing, from any input: { power, face, path, how, hand?, mph?, raw? }. */
function take(sw) {
  if (isPutting()) return takePutt(sw)
  const s = seat()
  const club = CLUBS[s.club]
  const flip = settings.data.flipFace ? -1 : 1
  const clean = settle({ power: sw.power, face: sw.face * flip, path: sw.path * flip }, { assist: lvl(s).assist })
  const hand = sw.hand ?? s.hand ?? settings.data.hand
  // On the course, from wherever it lies, aimed off the line to the pin (and it can go in).
  const from = isCourse() ? { ...s.ball } : null
  // (The course's steam vents puff on its clock: the shot is played against them from now.)
  const vents = isCourse() ? ALL_HOLES.flatMap((h) => h.vents ?? []) : []
  const result = isCourse() ? strike({ ...clean, power: clean.power * sandCarry(s, club) }, club, lineDeg(s) + s.aim, hand, TUNING.ball, { from, cup: s.cup, clock: state.ventClock, vents }) : strike(clean, club, s.aim, hand)
  state.shot = { result, t: 0, landed: false, seat: s, input: { ...sw, ...clean }, club, from, clock0: state.ventClock }
  state.phase = 'flight'
  state.follow = 0.5
  state.meter = null
  sfx.hit(clean.power, result.shape === 'Straight!')
  view.bump(0.25 + clean.power * 0.3)
  buzz(s, 30)
  save.data.shots++
  publish()
}
/** A putt: the stroke's speed rolls the ball, its face sets where it starts. */
function takePutt(sw) {
  const s = seat()
  const flip = settings.data.flipFace ? -1 : 1
  const L = lvl(s)
  const clean = settlePutt({ face: sw.face * flip, path: sw.path * flip }, { assist: L.assist })
  const strength = L.strength
  const range = puttRange(s)
  const speed = puttSpeed({ how: sw.how, speed: sw.raw?.speed, back: sw.raw?.back, power: sw.power }, { strength, range })
  // A through-stroke too gentle for the backstroke: the putt is softer than the bar promised.
  if (sw.how === 'phone' && sw.raw) sw = { ...sw, lazy: strokePower(sw.raw, puttStroke(strength, { range })).lazy }
  const dir = bearing(s.ball, s.cup) + s.paim + startLine(clean)
  const roll = isMini() ? miniRoll(miniHole(), s.ball, dir, speed, state.miniClock, L.P) : rollPutt(s.ball, dir, speed, s.cup, L.P, greenOf())
  state.shot = { putt: true, roll, t: 0, landed: false, seat: s, from: { ...s.ball }, cup: { ...s.cup }, dir, speed, input: { ...sw, ...clean }, clock0: state.miniClock, bounced: 0 }
  state.phase = 'flight'
  state.follow = 0.5
  state.meter = null
  sfx.putt(speed / 4)
  buzz(s, 20)
  save.data.shots++
  publish()
}
function buzz(s, ms) {
  if (s?.kind === 'phone') party.send(s.id, { buzz: ms })
}

/** The active seat's controls, plus this machine's (keyboard, mouse, touch, its pad). */
function aimControls(dt) {
  const s = seat()
  const pad = s.kind === 'local' ? party.inputs[s.id] ?? {} : {}
  const phone = s.kind === 'phone' ? party.inputs[s.id] ?? {} : {}
  const pressed = (b) => input.pressed(b) || (s.kind === 'local' && party.pressed(s.id, b))
  const p = input.pointer
  const touching = (r) => p.down && inside(p, r) && (input.mode === 'touch' || input.mode === 'mouse')
  // Aim: stick / arrows / the phone's ◀ ▶ / on-screen buttons.
  const ax = (Math.abs(input.x) > 0.25 ? input.x : 0) + (Math.abs(pad.x ?? 0) > 0.25 ? pad.x : 0) + (Number(phone.ax) || 0) + (touching(TOUCH.aimL) ? -1 : 0) + (touching(TOUCH.aimR) ? 1 : 0)
  if (ax && state.phase === 'aim' && isPutting()) {
    const before = Math.round(s.paim * 2)
    const most = isMini() ? TUNING.mini.aimMax : PT.aimMax // mini golf: any way at all, for bank shots
    s.paim = clamp(s.paim + clamp(ax, -1, 1) * PT.aimSpeed * (isMini() ? 3 : 1) * dt, -most, most)
    if (Math.round(s.paim * 2) !== before) sfx.tick(0.2)
  } else if (ax && state.phase === 'aim') {
    const before = Math.round(s.aim)
    s.aim = clamp(s.aim + clamp(ax, -1, 1) * TUNING.range.aimSpeed * dt, -TUNING.range.aimMax, TUNING.range.aimMax)
    if (Math.round(s.aim) !== before) sfx.tick(0.2)
  }
  // Club: up/down or LB/RB, or the on-screen buttons (the putting green has just the putter).
  if (state.phase === 'aim' && !isPutting()) {
    if (pressed('up') || pressed('lb') || (p.pressed && inside(p, TOUCH.clubL))) setClub(s, s.club - 1)
    if (pressed('down') || pressed('rb') || (p.pressed && inside(p, TOUCH.clubR))) setClub(s, s.club + 1)
  }
  // The three-press meter: A starts the backswing, A sets the power, A on the line strikes.
  const M = lvl(s).meter
  if (state.phase === 'aim' && pressed('a')) {
    state.phase = 'meter'
    state.meter = { stage: 'power', v: 0, power: 0 }
    sfx.blip()
  } else if (state.phase === 'meter') {
    const m = state.meter
    if (pressed('b')) {
      state.phase = 'aim'
      state.meter = null
      return
    }
    if (m.stage === 'power') {
      m.v += dt / M.rise
      if (Math.floor(m.v * 10) !== Math.floor((m.v - dt / M.rise) * 10)) sfx.tick(m.v)
      if (pressed('a') || m.v >= TUNING.swing.maxPower) {
        m.power = Math.min(m.v, TUNING.swing.maxPower)
        m.stage = 'accuracy'
        sfx.blip()
      }
    } else {
      m.v -= dt / M.fall
      // The line is at 0; past it (below) the face gets worse quickly.
      if (pressed('a') || m.v < -0.25) {
        const off = m.v // + early (face open), - late (closed)
        const face = Math.abs(off) <= M.window ? 0 : (Math.sign(off) * (Math.abs(off) - M.window) * M.faceAtEdge) / 0.2
        take({ power: m.power, face, path: 0, how: 'meter' })
      }
    }
  }
  pointerSwing()
}

/** Mouse / touch on the TV: pull down anywhere on the course, then flick up. */
function pointerSwing() {
  if (state.phase !== 'aim') return
  const p = input.pointer
  const now = performance.now() / 1000
  const onButton = Object.values(TOUCH).some((r) => inside(p, r)) || inside(p, PAUSE_BUTTON)
  if (p.pressed && !onButton && p.y > 140) state.flick = { pts: [{ x: p.x, y: p.y, t: now }] }
  const f = state.flick
  if (!f) return
  if (p.down) {
    f.pts.push({ x: p.x, y: p.y, t: now })
    if (f.pts.length > 60) f.pts.splice(1, 1)
  }
  if (p.released) {
    state.flick = null
    const low = f.pts.reduce((a, q) => (q.y > a.y ? q : a), f.pts[0])
    const z = f.pts[f.pts.length - 1]
    if (low.y - z.y < 90) return
    let k = f.pts.length - 1
    while (k > 0 && z.t - f.pts[k].t < 0.1) k--
    const v = (f.pts[k].y - z.y) / Math.max(0.016, z.t - f.pts[k].t)
    const face = (Math.atan2(z.x - low.x, low.y - z.y) * 180) / Math.PI
    take({ power: v / TUNING.flick.full, face: face * TUNING.flick.faceGain, path: 0, how: 'flick' })
  }
}

// ---- the ball in the air -----------------------------------------------------------------------

/** Where the ball is at time t of its flight (interpolated), and the points so far. */
function ballAt(points, t) {
  let i = 0
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (points[mid].t <= t) lo = mid
    else hi = mid - 1
  }
  i = lo
  const a = points[i]
  const b = points[Math.min(points.length - 1, i + 1)]
  const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0
  // In a mini golf tunnel (both ends hidden): out of sight.
  return { pos: { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), hidden: Boolean(a.hidden && b.hidden) }, n: i + 1 }
}

function flightUpdate(dt) {
  const sh = state.shot
  const r = sh.result
  const fl = r.flight
  // The bounces and the roll play at the flight's pace (not fast-forwarded), so it visibly hops,
  // runs out and eases to a stop.
  sh.t = Math.min(fl.rest.t, sh.t + dt * TUNING.flightSpeed)
  const { pos, n } = ballAt(fl.points, sh.t)
  sh.pos = pos
  sh.trailN = n
  const v = n > 1 ? Math.hypot(fl.points[n - 1].x - fl.points[Math.max(0, n - 2)].x, fl.points[n - 1].y - fl.points[Math.max(0, n - 2)].y, fl.points[n - 1].z - fl.points[Math.max(0, n - 2)].z) * 60 : 0
  if (!sh.landed) sfx.fly(v)
  if (!sh.landed && sh.t >= fl.carry.t) {
    sh.landed = true
    sfx.stopFly()
    if (fl.water) DEF.lies?.[lieAt(fl.carry.x, fl.carry.z)]?.glow && isCourse() ? sfx.fizz() : sfx.splash()
    else sfx.land(fl.rough)
    view.land(fl.carry)
    if (isTargets()) {
      const called = calledFor(sh.seat)
      const sc = scoreLanding(fl.carry, TUNING.targets, called)
      sh.score = sc
      sh.called = called
      if (sc.points) {
        state.lit = sc.green
        sfx.target(sc.ring)
        cheer(sh.seat, sc.ring === 0 ? 'cheer' : 'happy')
        view.burst(fl.carry, [TUNING.targets.greens[sc.green].color, GOLD, '#ffffff', TEAL], sc.ring === 0 ? 120 : 60)
        view.bump(sc.ring === 0 ? 0.8 : 0.4)
        buzz(sh.seat, sc.ring === 0 ? 220 : 100)
        const hit = TUNING.targets.greens[sc.green]
        state.banner = sc.called || called < 0
          ? { text: called < 0 ? `+${sc.points}` : `Called it! +${sc.points}`, sub: sc.name, color: GOLD, t: 0, points: sc.points }
          : { text: `Wrong green +${sc.points}`, sub: `The ${hit.yards} yd, not the ${TUNING.targets.greens[called].yards}`, color: TEAL, t: 0, points: sc.points }
      } else {
        sfx.miss()
        view.react(sh.seat.look, 'sad')
        state.banner = { text: 'Missed', sub: `${sc.miss} yd from the ${called < 0 ? 'nearest green' : 'target'}`, color: QUIET, t: 0 }
      }
    }
  }
  if (sh.t >= fl.rest.t) finishShot()
}

// ---- the ball on the green ----------------------------------------------------------------------

function rollUpdate(dt) {
  const sh = state.shot
  const pts = sh.roll.points
  sh.t = Math.min(sh.roll.rest.t, sh.t + dt * (isMini() ? TUNING.mini.rollSpeed : PT.rollSpeed))
  const { pos, n } = ballAt(pts, sh.t)
  sh.pos = pos
  sh.trailN = n
  if (isMini()) {
    // The toys move on with the ball; a knock off a wall or a toy, a landing off the jump.
    state.miniClock = sh.clock0 + sh.t
    const bounces = sh.roll.bounces
    while (sh.bounced < bounces.length && bounces[sh.bounced].t <= sh.t) {
      const b = bounces[sh.bounced++]
      if (b.kind === 'land') sfx.land(false)
      else sfx.tick(Math.min(1, b.speed / 3))
    }
  }
  if (sh.t >= sh.roll.rest.t) finishPutt()
}

function finishPutt() {
  const sh = state.shot
  const s = sh.seat
  const r = sh.roll
  const how = describePutt(sh.from, r.rest, sh.cup, r.holed)
  const feet = Math.hypot(sh.cup.x - sh.from.x, sh.cup.z - sh.from.z) / FT
  sh.how = how
  let sub = how.text
  if (r.holed) {
    sfx.cup()
    cheer(s, feet > 10 ? 'cheer' : 'happy')
    view.burst({ ...sh.cup, y: puttHeight(sh.cup.x, sh.cup.z, greenOf()) }, [s.color, GOLD, '#ffffff', TEAL], feet > 10 ? 90 : 40)
    buzz(s, 160)
  } else if (r.lipped) {
    sfx.lip()
    view.react(s.look, 'wince')
  } else {
    sfx.miss()
    if (how.left > 6) view.react(s.look, 'sad')
  }
  if (isMini()) {
    s.strokes++
    let text = r.lipped ? 'Lip out!' : ''
    let color = INK
    if (r.holed) {
      s.done = true
      text = scoreName(s.strokes, miniHole().par)
      sub = s.strokes === 1 ? `${miniHole().name} in one!` : `${s.strokes} strokes`
      color = GOLD
      if (s.strokes === 1) {
        // A hole in one: its own big moment. A fanfare, confetti from the cup, everyone cheering,
        // the camera jolts, the phone buzzes long, and the moment holds a little longer.
        sfx.target(0)
        cheer(s, 'cheer')
        for (const o of state.seats) if (o !== s) view.react(o.look, 'cheer')
        const cup = { ...miniHole().cup, y: miniHole().height(miniHole().cup.x, miniHole().cup.z) }
        view.burst(cup, [s.color, GOLD, '#ffffff', TEAL, PINK], 200)
        view.bump(0.6)
        buzz(s, 400)
        state.resultHold = 4.8
        state.aces = (state.aces ?? 0) + 1
      }
    } else if (r.water || r.out) {
      // In the water or off the hole: a penalty stroke, played again from where it was putted.
      s.strokes++
      text = r.water ? 'Splash!' : 'Off the hole!'
      sub = '+1 stroke · play it again from there'
      color = '#7fd6ff'
      sfx.splash()
      view.react(s.look, 'sad')
    } else s.ball = { x: r.rest.x, z: r.rest.z }
    if (!s.done && s.strokes >= TUNING.mini.strokes) {
      s.done = true
      s.strokes = TUNING.mini.strokes + 1
      text = 'Picked up'
      sub = `${s.strokes} on this hole`
      color = QUIET
    }
    if (s.done) s.card[state.hole] = s.strokes
    state.banner = text ? { text, sub, color, t: 0 } : null
  } else if (isPutts()) {
    s.strokes++
    let text = r.holed ? (s.strokes === 1 ? 'In!' : 'Holed!') : r.lipped ? 'Lip out!' : how.left < 1.5 ? 'So close!' : ''
    if (r.holed) {
      s.done = true
      sub = s.strokes === 1 ? 'One putt!' : `${s.strokes} putts`
    } else if (lvl(s).gimme && how.left <= lvl(s).gimme) {
      // Close enough: it's given, one more putt.
      s.strokes++
      s.done = true
      text = text || 'Gimme'
      sub = `${how.text} · ${s.strokes} putts`
    } else if (s.strokes >= PT.maxPutts) {
      s.done = true
      s.strokes = PT.maxPutts + 1
      text = 'Picked up'
      sub = `${s.strokes} on this hole`
    } else s.ball = { x: r.rest.x, z: r.rest.z }
    if (s.done) s.card[state.hole] = s.strokes
    // A banner for the moments (in, lip out, gimme, picked up); a plain miss has the panel.
    state.banner = text ? { text, sub, color: r.holed ? GOLD : text === 'Picked up' ? QUIET : INK, t: 0 } : null
  } else if (isCourse()) {
    s.strokes++
    let text = r.lipped ? 'Lip out!' : how.left < 1.5 ? 'So close!' : ''
    if (r.holed) {
      s.done = true
      text = scoreName(s.strokes, hole().par)
      sub = `${s.strokes} strokes`
    } else if (lvl(s).gimme && how.left <= lvl(s).gimme) {
      // Close enough: it's given, one more stroke.
      s.strokes++
      s.done = true
      text = `Gimme · ${scoreName(s.strokes, hole().par)}`
      sub = `${s.strokes} strokes`
    } else s.ball = { x: r.rest.x, z: r.rest.z }
    if (!s.done && s.strokes >= MAX_STROKES) {
      s.done = true
      text = 'Picked up'
      sub = `${s.strokes} on this hole`
    }
    if (s.done) s.card[state.hole] = s.strokes
    state.banner = text ? { text, sub, color: s.done && text !== 'Picked up' ? GOLD : text === 'Picked up' ? QUIET : INK, t: 0 } : null
  } else {
    s.shots.push({ holed: r.holed, feet: Math.round(feet), left: Math.round(how.left * 10) / 10, putt: true })
    if (r.holed) {
      const best = save.data.longestPutt[s.name] ?? 0
      if (feet > best) save.data.longestPutt[s.name] = Math.round(feet)
      state.banner = { text: feet > best && best ? 'Longest putt!' : 'In!', sub: `${Math.round(feet)} ft`, color: GOLD, t: 0 }
    } else state.banner = r.lipped ? { text: 'Lip out!', sub: how.text, color: PINK, t: 0 } : null
  }
  save.save()
  if (s.kind === 'phone') party.view(s.id).last = (r.holed ? `In from ${Math.round(feet)} ft!` : `${how.text} · from ${Math.round(feet)} ft`) + (sh.input.lazy ? ' · stroke through firmer for the full bar' : '')
  state.phase = 'result'
  state.resultTime = 0
  publish()
}

/** The golfer reacts, and on a good shot everyone waiting hops too. */
function cheer(s, kind) {
  view.react(s.look, kind)
  if (kind === 'cheer' || kind === 'happy') for (const o of state.seats) if (o !== s) view.react(o.look, 'happy')
}

function finishShot() {
  if (isCourse()) return finishCourseShot()
  const sh = state.shot
  const s = sh.seat
  const r = sh.result
  view.mark(r.flight.rest, s.color)
  state.recent.push({ x: r.flight.rest.x, z: r.flight.rest.z, color: s.color })
  if (state.recent.length > 40) state.recent.shift()
  const rec = { carry: r.carry, total: r.total, offline: r.offline, shape: r.shape, club: sh.club.short, points: sh.score?.points ?? 0, target: sh.called ?? -1, called: Boolean(sh.score?.called) }
  s.shots.push(rec)
  if (!isTargets()) {
    // Practice: a long-drive record per player name, and a name for the shot.
    const longest = save.data.longest[s.name] ?? 0
    if (r.total > longest && sh.club.id === 'dr') {
      save.data.longest[s.name] = r.total
      if (longest) state.banner = { text: 'New longest drive!', sub: `${r.total} yd`, color: GOLD, t: 0 }
      sfx.long()
    }
    const offChip = Math.abs(r.offline) < 1 ? 'on line' : `${Math.abs(r.offline)} yd ${r.offline > 0 ? 'right' : 'left'}`
    state.banner ??= { text: r.shape, chips: [{ text: `${r.carry} yd`, gold: true }, { text: offChip }], color: r.shape === 'Straight!' ? LIME : INK, t: 0 }
    const good = r.shape === 'Straight!' && sh.input.power > 0.75
    // A big hook or slice makes them wince; the sea makes them sad (below).
    if (!r.flight.water) cheer(s, good ? 'cheer' : Math.abs(r.offline) < 12 ? 'happy' : Math.abs(r.offline) < 30 ? 'wince' : 'sad')
  }
  if (r.flight.water) {
    state.banner = { text: 'Splash!', sub: 'Into the sea', color: '#7fd6ff', t: 0 }
    view.react(s.look, 'sad')
  }
  save.save()
  const off = r.flight.water ? 'in the sea' : Math.abs(r.offline) < 1 ? 'on line' : `${Math.abs(r.offline)} yd ${r.offline > 0 ? 'right' : 'left'}`
  // The phone gets the numbers in full (the TV keeps to the moment): practice is about the details.
  const i = sh.input
  const detail = state.mode === 'practice' && i.how === 'phone'
    ? ` · ${r.total} yd total · ${Math.round(i.power * 100)}%${i.mph ? ` · ${i.mph} mph` : ''} · face ${Math.abs(i.face) < 0.5 ? 'square' : `${Math.round(Math.abs(i.face))}° ${i.face > 0 ? 'open' : 'closed'}`} · path ${Math.abs(i.path) < 0.5 ? 'straight' : `${Math.round(Math.abs(i.path))}° ${i.path > 0 ? 'out' : 'in'}`}${i.raw ? ` · tempo ${i.raw.tempo}:1` : ''}`
    : ''
  if (s.kind === 'phone') party.view(s.id).last = `${r.carry} yd carry · ${r.shape} · ${off}${detail}${i.lazy ? ' · swing through faster for the full bar' : ''}`
  state.phase = 'result'
  state.resultTime = 0
  publish()
}

/** How the course's lies read on the TV. */
const LIES = { green: 'On the green!', fringe: 'Just off the green', fairway: 'Fairway', rough: 'In the rough', hill: 'Up on the hill', sand: 'On the beach', bunker: 'In the bunker!', wrong: 'Wrong green!' }

/**
 * A full shot on the course has stopped: count it, move the ball to where it lies (the sea is a
 * penalty stroke, played again from where it was hit), and say how it lies and how far is left.
 */
function finishCourseShot() {
  const sh = state.shot
  const s = sh.seat
  const r = sh.result
  const f = r.flight
  s.strokes++
  let banner
  if (f.water || lieRule(lieAt(f.rest.x, f.rest.z), TUNING.ball, CLUBS[0]).penalty) {
    s.strokes++
    // The course's own penalty lie says itself (Into the lava!); water is a splash.
    const own = DEF.lies?.[lieAt(f.rest.x, f.rest.z)]
    banner = { text: own?.penalty ? own.name : 'Splash!', sub: '+1 stroke · play it again from there', color: own?.glow ? '#ff8a3d' : '#7fd6ff' }
    view.react(s.look, 'sad')
  } else if (f.holed) {
    s.ball = { ...s.cup }
    s.done = true
    banner = { text: scoreName(s.strokes, hole().par), sub: `In from ${r.total} yd!`, color: GOLD }
    sfx.cup()
    cheer(s, 'cheer')
    view.burst({ ...s.cup, y: groundHeight(s.cup.x, s.cup.z) }, [s.color, GOLD, '#ffffff', TEAL], 120)
    buzz(s, 220)
  } else {
    // No marker where it stopped (the range's coloured pins): the next shot is played from right
    // there, and the camera would be inside it.
    s.ball = { x: f.rest.x, z: f.rest.z }
    // Another hole's green is only somewhere to play from.
    const found = lieAt(s.ball.x, s.ball.z)
    const lie = (found === 'green' || found === 'fringe') && !onGreen(s) ? 'wrong' : found
    const yd = Math.round(yardsToPin(s.ball, s.cup))
    banner = { text: LIES[lie] ?? DEF.lies?.[lie]?.name ?? r.shape, sub: lie === 'green' ? `${Math.round(yardsToPin(s.ball, s.cup) * 3)} ft to the pin` : `${yd} yd to the pin`, color: lie === 'green' ? LIME : INK }
    cheer(s, lie === 'green' ? 'cheer' : lie === 'fairway' || lie === 'fringe' ? 'happy' : 'wince')
  }
  if (!s.done && s.strokes >= MAX_STROKES) {
    s.done = true
    banner = { text: 'Picked up', sub: `${s.strokes} on this hole`, color: QUIET }
  }
  if (s.done) s.card[state.hole] = s.strokes
  state.banner = { ...banner, t: 0 }
  save.save()
  if (s.kind === 'phone') party.view(s.id).last = `${r.carry} yd carry · ${r.shape} · ${banner.text}${banner.sub ? ` · ${banner.sub}` : ''}${sh.input.lazy ? ' · swing through faster for the full bar' : ''}`
  state.phase = 'result'
  state.resultTime = 0
  publish()
}

// ---- flow --------------------------------------------------------------------------------------

function openLobby() {
  state.seats = []
  state.safe = new Set()
  lobby.open()
  state.screen = 'lobby'
}
function pause() {
  state.resumeTo = state.screen === 'lobby' ? 'lobby' : 'playing'
  // Difficulty for whoever is up; not in the lobby, where nobody is seated yet.
  const s = state.resumeTo === 'playing' ? seat() : null
  const at = pauseMenu.items.indexOf(PAUSE_LEVEL)
  if (!s && at >= 0) pauseMenu.items.splice(at, 1)
  if (s && at < 0) pauseMenu.items.splice(1, 0, PAUSE_LEVEL)
  if (s) Object.assign(PAUSE_LEVEL, { label: `${s.name.length > 8 ? s.name.slice(0, 7) + '…' : s.name}'s level`, value: s.level })
  pauseMenu.select('resume')
  state.screen = 'paused'
  party.public.paused = true
  sfx.stopFly()
  save.save()
}
function resume() {
  state.screen = state.resumeTo
  party.public.paused = false
}
function openSettings(from) {
  settingsScroll = 0
  state.from = from
  state.screen = 'settings'
}
function quitToTitle() {
  if (state.seats[0]?.kind !== 'tv') party.close()
  state.seats = []
  state.screen = 'title'
  sfx.music(false)
  sfx.stopFly()
}
/** Open the game picker, from the lobby, play on this screen, the pause menu or the results. */
function openPick(from) {
  state.pickFrom = from
  pickMenu.select(state.mode)
  state.screen = 'pick'
  sfx.blip()
  publish()
}
/** The course was picked: which course? (the last one played highlighted) */
function openCoursePick() {
  const last = String(settings.data.course ?? DEF.id).split(':')[0]
  coursePickMenu.select(parseGenId(last) ? 'random' : last)
  state.screen = 'coursePick'
  sfx.blip()
  publish()
}
/** A picker tile's id ('seaside:all') as its course and route. */
function pickedCourse(id) {
  const [cid, rid] = String(id).split(':')
  const g = parseGenId(cid)
  const def = (g && genCourse(g.code, g.holes)) || courseById(cid)
  const routes = routesOf(def)
  return { def, route: routes.find((r) => r.id === rid) ?? routes[0] }
}
/** Random course: the last generated course played (its code and length), or a new one. */
function openRandomPick() {
  const last = parseGenId(String(settings.data.course ?? '').split(':')[0])
  if (last) Object.assign(gen, { code: last.code, holes: last.holes })
  if (!gen.code || !genCourse()) rollCourse()
  syncRandomMenu()
  randomMenu.select('play')
  state.screen = 'randomPick'
  sfx.blip()
  publish()
}
/** The course's name with its route: 'Seaside · All 9' ('Test Flats' with only one route). */
const courseName = () => (COURSE.route ? `${COURSE.name} · ${COURSE.route}` : COURSE.name)
/** Play this course and route: the rules, ground and scenery switch to it (built the first time), then the game starts. */
function playCourse(id) {
  const { def, route } = pickedCourse(id)
  if (def !== DEF || route.id !== COURSE.routeId) {
    if (def !== DEF) view.setCourse(useCourse(def, route.id))
    else useCourse(def, route.id)
    holeMaps.clear()
  }
  settings.data.course = `${def.id}:${route.id}`
  playMode('course')
}
/** A game was picked: remember it and start it (the same party, or this screen alone). */
function playMode(mode) {
  state.mode = mode
  settings.data.mode = mode
  settings.save()
  if (state.pickFrom === 'solo') soloGame()
  else newGame()
}

function update(dt) {
  party.update()
  motion.update(dt)
  sfx.update()
  switch (state.screen) {
    case 'title': {
      phoneMenus.input(null) // no phones until the lobby
      const choice = titleMenu.update(input, dt)
      if (choice === 'party') openLobby()
      if (choice === 'solo') openPick('solo')
      if (choice === 'settings') openSettings('title')
      if (choice === 'wardrobe') {
        for (const it of wardrobeMenu.items) if (it.type) it.value = it.id === 'hand' ? settings.data.hand : (TITLE_LOOK.outfit[it.id] ?? 'none')
        wardrobeMenu.select('hat')
        state.screen = 'wardrobe'
      }
      break
    }
    case 'wardrobe': {
      phoneMenus.input(null)
      const choice = wardrobeMenu.update(input, dt)
      if (choice === 'done' || choice === 'back') state.screen = 'title'
      break
    }
    case 'settings':
      if (settingsScreen.update(phoneMenus.input(state.from === 'paused' ? settingsScreen.menu : null), dt) === 'back') state.screen = state.from
      break
    case 'lobby': {
      phoneMenus.input(null) // phones have their own lobby screen
      if (input.pressed('menu')) {
        pause()
        break
      }
      const result = lobby.update()
      if (result === 'start') openPick('lobby') // everyone's in: what are we playing?
      if (result === 'back') state.screen = 'title'
      break
    }
    case 'paused': {
      const choice = pauseMenu.update(phoneMenus.input(pauseMenu), dt)
      if (choice === 'resume' || choice === 'back') resume()
      if (choice === 'restart') state.resumeTo === 'lobby' ? resume() : newGame()
      if (choice === 'pick') state.resumeTo === 'lobby' ? resume() : openPick('paused')
      if (choice === 'settings') openSettings('paused')
      if (choice === 'title') quitToTitle()
      break
    }
    case 'pick': {
      const choice = pickMenu.update(phoneMenus.input(pickMenu), dt)
      if (choice === 'back') {
        state.screen = { lobby: 'lobby', solo: 'title', paused: 'paused', gameover: 'gameover' }[state.pickFrom] ?? 'title'
        publish()
      } else if (choice === 'course') openCoursePick()
      else if (choice) playMode(choice)
      break
    }
    case 'coursePick': {
      const choice = coursePickMenu.update(phoneMenus.input(coursePickMenu), dt)
      if (choice === 'back') {
        state.screen = 'pick'
        sfx.blip(true)
        publish()
      } else if (choice === 'random') openRandomPick()
      else if (choice && routePickMenus.has(choice)) {
        // How many holes? (the last way round played highlighted)
        state.pickCourse = choice
        routePickMenu().select(String(settings.data.course ?? '').startsWith(`${choice}:`) ? settings.data.course : `${choice}:${routesOf(courseById(choice))[0].id}`)
        state.screen = 'routePick'
        sfx.blip()
        publish()
      } else if (choice) playCourse(choice)
      break
    }
    case 'randomPick': {
      const choice = randomMenu.update(phoneMenus.input(randomMenu), dt)
      if (choice === 'back') {
        state.screen = 'coursePick'
        sfx.blip(true)
        publish()
      } else if (choice === 'play') playCourse(`${genId(gen.code, gen.holes)}:all`)
      else if (choice === 'another') {
        rollCourse()
        sfx.blip()
        publish()
      } else if (choice === 'code') {
        // Start from the code on offer.
        ;[...gen.code].forEach((ch, k) => (codeMenu.items[k].value = ch))
        codeMenu.select('letter0')
        state.screen = 'codePick'
        sfx.blip()
        publish()
      }
      break
    }
    case 'codePick': {
      const choice = codeMenu.update(phoneMenus.input(codeMenu), dt)
      if (choice === 'back') {
        state.screen = 'randomPick'
        sfx.blip(true)
        publish()
      } else if (choice === 'use') {
        const was = gen.code
        gen.code = enteredCode()
        if (genCourse()) {
          syncRandomMenu()
          randomMenu.select('play')
          state.screen = 'randomPick'
          sfx.blip()
        } else {
          gen.code = was
          sfx.blip(true)
        }
        publish()
      }
      break
    }
    case 'routePick': {
      const choice = routePickMenu().update(phoneMenus.input(routePickMenu()), dt)
      if (choice === 'back') {
        state.screen = 'coursePick'
        sfx.blip(true)
        publish()
      } else if (choice) playCourse(choice)
      break
    }
    case 'gameover': {
      const choice = overMenu.update(phoneMenus.input(overMenu), dt)
      if (choice === 'again') newGame()
      if (choice === 'pick') openPick('gameover')
      if (choice === 'title' || choice === 'back') quitToTitle()
      break
    }
    case 'playing':
      phoneMenus.input(null)
      playUpdate(dt)
      break
  }
}

function playUpdate(dt) {
  if (input.pointer.pressed && inside(input.pointer, PAUSE_BUTTON)) input.requestMenu()
  if (input.pressed('menu')) return pause()
  const s = seat()
  if (!s) return quitToTitle()
  if (state.phase === 'lineup') return lineupUpdate(dt)
  if (state.banner) state.banner.t += dt
  // The course's vents puff on: in real time between shots, with the ball's own time during one.
  if (isCourse()) state.ventClock = state.phase === 'flight' && state.shot && !state.shot.putt ? state.shot.clock0 + state.shot.t : state.ventClock + dt
  // Mini golf: the toys keep moving between putts (during one, the roll moves the clock: rollUpdate).
  if (isMini() && state.phase !== 'flight') state.miniClock += dt * TUNING.mini.clockRate
  if (state.phase === 'aim' || state.phase === 'meter') state.aimFor = (state.aimFor ?? 0) + dt
  // The golfer: follows the phone's swing live, or plays the follow-through after a hit.
  const live = s.kind === 'phone' ? party.inputs[s.id] ?? {} : {}
  // A putting stroke is small: shown bigger so the TV can see it rock.
  const k = isPutting() ? 3 : 1
  const meterTop = isPutting() ? 60 : 230
  if (state.phase === 'aim' && live.a) state.swingPose = clamp((Number(live.sw) || 0) * k, -200, 270)
  else if (state.phase === 'meter' && state.meter) state.swingPose = state.meter.stage === 'power' ? state.meter.v * meterTop : Math.max(0, state.meter.v) * meterTop
  else if (state.phase === 'flight' || state.phase === 'result') state.swingPose = lerp(state.swingPose, isPutting() ? -40 : -170, Math.min(1, dt * 9))
  else state.swingPose = lerp(state.swingPose, 0, Math.min(1, dt * 6))
  // The player left: pass the turn on.
  if (!connected(s) && (state.phase === 'aim' || state.phase === 'meter')) return nextTurn()
  if (state.phase === 'aim' || state.phase === 'meter') aimControls(dt)
  else if (state.phase === 'flight') state.shot?.putt ? rollUpdate(dt) : flightUpdate(dt)
  else if (state.phase === 'result') {
    state.resultTime += dt
    const skip = input.pressed('a') || (s.kind === 'local' && party.pressed(s.id, 'a')) || (input.pointer.pressed && !inside(input.pointer, PAUSE_BUTTON))
    if (state.resultTime > (state.resultHold ?? 3.2) || (state.resultTime > 0.6 && skip)) nextTurn()
  }
}

/**
 * The Line-up: it waits for every phone's (and local pad's) I'm ready, or for A / Start now on
 * this machine: at once, unless the safety tips are up and haven't been up long enough to read.
 * A local pad's ◀ ▶ changes its own level and its A says it's ready; playing on this screen,
 * ◀ ▶ changes yours and A starts.
 */
function lineupUpdate(dt) {
  state.lineupTime += dt
  const solo = state.seats[0]?.kind === 'tv'
  for (const x of state.seats) {
    if (x.kind === 'local') {
      const d = (party.pressed(x.id, 'right') ? 1 : 0) - (party.pressed(x.id, 'left') ? 1 : 0)
      if (d) stepLevel(x, d)
      if (party.pressed(x.id, 'a') && !state.ready.has(x.id)) {
        state.ready.add(x.id)
        sfx.blip()
        publish()
      }
    } else if (x.kind === 'tv') {
      if (input.navX) stepLevel(x, input.navX)
      const hit = input.pointer.pressed && lineupLayout?.arrows.find((r) => inside(input.pointer, r))
      if (hit) stepLevel(x, hit.d)
    }
  }
  const early = solo || !state.tipsGame || state.lineupTime > TUNING.safetyMin
  const ok = input.pressed('a') || (input.pointer.pressed && inside(input.pointer, SAFETY_OK))
  const allReady = !solo && state.seats.some(needsReady) && !notReady().length
  if (allReady || (early && ok)) {
    sfx.blip()
    startTurn()
  }
}

/** What the phones show. */
function publish() {
  const s = seat()
  const playing = state.screen === 'playing' || state.screen === 'paused'
  party.public.phase = state.screen === 'gameover' ? 'over' : playing ? (state.phase === 'meter' ? 'aim' : state.phase) : 'menu'
  party.public.mode = state.mode
  party.public.putting = isPutting()
  party.public.turn = s?.id ?? null
  party.public.turnName = s?.name ?? ''
  const strength = lvl(s).strength
  const SW = TUNING.swing
  party.public.clubs = isPutting() ? [{ short: 'PT', sub: 'putter' }] : CLUBS.map((c) => ({ short: c.short, carry: c.carry }))
  // The phone's swing reader (a full swing, or a putting stroke: small and slow), and what its bar
  // needs: how far back is full power, and how fast the downswing has to be to deliver it.
  const bar = { commit: SW.commit, maxBack: SW.maxBack }
  if (isPutting()) {
    const st = puttStroke(strength, { range: puttRange(s) })
    party.public.swing = { ...PT.reader, ...bar, commit: st.commit, backFull: Math.round(st.backFull * 10) / 10, full: Math.round(st.full) }
  } else party.public.swing = { ...SW.reader, ...bar, backFull: SW.backFull[strength] ?? SW.backFull.normal, full: SW.full[strength] ?? SW.full.normal }
  party.public.wardrobe = OUTFITS
  party.public.levels = LEVELS.map((id) => ({ id, label: levelOf(id).label, sub: levelOf(id).sub, icon: levelOf(id).icon }))
  // The Line-up: everyone's pick, so each phone can see what the others chose.
  party.public.lineup = playing && state.phase === 'lineup' ? state.seats.map((x) => ({ name: x.name, color: x.color, level: x.level, ready: !needsReady(x) || state.ready.has(x.id) })) : null
  party.public.cards = state.seats.map((x) => ({ id: x.id, name: x.name, color: x.color, score: scoreText(x) }))
  party.public.banner = state.banner?.text ?? null
  // Whatever menu the TV shows, every phone shows too, so nobody has to touch the TV.
  if (state.screen === 'paused') phoneMenus.publish(pauseMenu, 'Paused')
  else if (state.screen === 'settings' && state.from === 'paused') phoneMenus.publish(settingsScreen.menu, 'Settings')
  else if (state.screen === 'gameover') phoneMenus.publish(overMenu, isCourse() || isMini() ? 'Round over' : 'Challenge over')
  else if (state.screen === 'pick') phoneMenus.publish(pickMenu, 'What are we playing?')
  else if (state.screen === 'coursePick') phoneMenus.publish(coursePickMenu, 'Which course?')
  else if (state.screen === 'routePick') phoneMenus.publish(routePickMenu(), 'How many holes?')
  else if (state.screen === 'randomPick') phoneMenus.publish(randomMenu, 'Random course')
  else if (state.screen === 'codePick') phoneMenus.publish(codeMenu, `Code ${enteredCode()}`)
  else phoneMenus.publish(null)
  // Target challenge: the green called for this ball, for every phone.
  const cg = calledGreen(s)
  party.public.called = cg ? { yards: cg.yards, mult: cg.mult, color: cg.color, text: `Go for the ${calledText(cg)} green` } : null
  party.public.ballsLeft = isMini() && s?.ball ? `Hole ${state.hole + 1} of ${MINI.length} · ${miniHole().name} · par ${miniHole().par} · ${s.name} is away` : isTargets() && s ? `${s.name}: ball ${Math.min(TUNING.targets.balls, s.shots.length + 1)} of ${TUNING.targets.balls}${cg ? ` · the ${calledText(cg)}` : ''}` : isPutts() && s ? `Hole ${state.hole + 1} of ${PT.holes} · ${s.name} is away` : isCourse() && s?.ball ? `Hole ${state.hole + 1} of ${HOLES.length} · ${hole().name} · par ${hole().par} · ${s.name} is away, ${Math.round(yardsToPin(s.ball, s.cup))} yd out` : ''
  // Every phone gets its own view, seated or not (a phone that joins mid-game sees it at once).
  for (const p of party.players) {
    if (p.kind !== 'phone') continue
    const v = party.view(p.id)
    const mine = state.seats.find((x) => x.id === p.id)
    v.active = Boolean(s && s.id === p.id && playing)
    v.seated = Boolean(mine)
    v.club = isPutting() ? 0 : (mine?.club ?? 0)
    v.aim = isPutting() ? Math.round((mine?.paim ?? 0) * 2) / 2 : Math.round(mine?.aim ?? 0)
    v.putt = isPutting() && mine?.ball && mine.cup ? puttRead(mine) : null
    // The help's pace, as a mark on the phone's bar (the bar is the backstroke: ball speed ÷ a full one's).
    // The bar is scaled to the putt (puttRange): the help's pace is its middle, near enough.
    v.puttMark = isPutting() && puttHelp(mine) && mine?.plan ? Math.round((mine.plan.speed ** 2 / (2 * PT.roll) / puttRange(mine)) * 100) / 100 : null
    // How far a full bar rolls (ft), so the phone can say how far this stroke will go as you take it back.
    v.puttRange = isPutting() && mine?.ball && mine.cup ? Math.round((puttRange(mine) / FT) * 10) / 10 : null
    v.golfer = mine ? { name: mine.crew.name, color: mine.crew.color } : null
    v.outfit = mine ? mine.look.outfit : null
    v.hand = mine ? mine.hand : null
    v.level = mine ? mine.level : null
    v.safe = state.safe.has(p.id)
    v.ready = state.phase === 'lineup' && state.ready.has(p.id)
    v.tips = state.phase === 'lineup' && state.tipsGame
  }
}
const total = (s) => s.shots.reduce((a, x) => a + (x.points ?? 0), 0)
const putts = (s) => s.card.reduce((a, x) => a + (x ?? 0), 0)
function scoreText(s) {
  if (isPutts()) return `${putts(s) + (s.done ? 0 : s.strokes)}`
  if (isCourse() || isMini()) return s.done ? `${roundTotal(s)} ✓` : `${roundTotal(s)}`
  if (state.mode === 'putting') return s.shots.length ? `${s.shots.filter((x) => x.holed).length}/${s.shots.length}` : '–'
  if (isTargets()) return `${total(s)}`
  return s.shots.length ? `${Math.max(...s.shots.map((x) => x.total))} yd` : '–'
}
/** The read of a seat's putt: '18 ft · uphill 3 in'. */
function puttRead(s) {
  const r = readPutt(s.ball, s.cup, greenOf())
  const ft = r.feet < 10 ? r.feet.toFixed(1) : Math.round(r.feet)
  const rise = Math.abs(r.rise) < 1 ? 'flat' : `${r.rise > 0 ? 'uphill' : 'downhill'} ${Math.round(Math.abs(r.rise))} in`
  return `${ft} ft · ${rise}`
}

// ---- draw --------------------------------------------------------------------------------------

function draw(dt) {
  const s = seat()
  const inGame = state.screen === 'playing' || state.screen === 'paused' || state.screen === 'gameover' || (state.screen === 'settings' && state.from === 'paused')
  const sh = state.shot
  const lineup = inGame && state.phase === 'lineup' && state.screen !== 'gameover'
  const P = inGame && isPutting() ? puttOf(s) : null
  let mode = state.screen === 'title' || state.screen === 'wardrobe' || state.screen === 'pick' || state.screen === 'coursePick' || state.screen === 'routePick' || state.screen === 'randomPick' || state.screen === 'codePick' || state.screen === 'lobby' || (state.screen === 'settings' && state.from === 'title') ? 'title' : 'overview'
  if (inGame && s && P) mode = state.phase === 'flight' ? 'roll' : state.phase === 'result' ? 'rolled' : 'putt'
  else if (inGame && s) mode = state.phase === 'flight' ? 'flight' : state.phase === 'result' ? 'landed' : 'address'
  const pts = sh ? (sh.putt ? sh.roll.points : sh.result.flight.points) : []
  // On the green, the ball waits at the seat's spot; a putt rolls from where it was struck.
  if (P && sh?.putt) Object.assign(P, { from: sh.from, cup: sh.cup, dir: (sh.dir * Math.PI) / 180 })
  if (P && puttHelp(s) && s?.plan && !sh && (state.phase === 'aim' || state.phase === 'meter')) P.path = guide(s)
  // Mini golf: the aim line stops at the first wall it meets.
  if (P && isMini()) P.reach = toWall(miniHole(), P.from, (P.dir * 180) / Math.PI)
  if (P) P.balls = state.seats.filter((o) => o !== s && (isPutts() || isCourse() || isMini()) && o.ball && !o.done && connected(o) && greenReach(o.ball.x, o.ball.z, P.green) < 1.4).map((o) => ({ ...o.ball, color: o.color }))
  // The course: a full shot is played from where the ball lies (teed up on the tee).
  const course = inGame && isCourse() && s?.ball && !P
  const teed = course && s.strokes === 0
  const ballAtRest = P && !sh?.pos ? { x: P.from.x, y: puttHeight(P.from.x, P.from.z, P.green) + TUNING.ball.radius, z: P.from.z } : course && !sh?.pos ? { x: s.ball.x, y: groundHeight(s.ball.x, s.ball.z) + (teed ? 0.13 : TUNING.ball.radius), z: s.ball.z } : null
  const spot = course ? (sh?.from ?? s.ball) : null
  // Another place (a course's world): its sky, light and music while it's being played.
  const world = inGame && isCourse() ? (DEF.world ?? null) : null
  if (world !== view.world) {
    view.setWorld(world)
    sfx.setMusic(world?.music ?? null)
  }
  view.draw({
    mode,
    putting: P,
    aim: course ? lineFrom(spot, s) + s.aim : (s?.aim ?? 0),
    tee: course ? { x: spot.x, z: spot.z, dir: (lineFrom(spot, s) * Math.PI) / 180 } : null,
    flag: inGame && isCourse() ? { cup: hole().cup, green: hole().green } : null,
    // (Inside a mini golf tunnel the ball is out of sight.)
    ball: sh?.pos?.hidden ? { ...sh.pos, y: -20 } : (sh?.pos ?? ballAtRest),
    trail: sh ? pts.slice(0, sh.trailN ?? 0).concat(sh.pos ? [{ ...sh.pos }] : []) : [],
    trailColor: s?.color,
    golfer: inGame && s ? s.look : null,
    club: s ? CLUBS[s.club]?.id : null,
    face: inGame && s ? faceOf(s) : 'smug',
    // The title: the crew lined up beside the rail, smiling at the camera.
    // In the Line-up everyone's bean is out (the first up at the tee), smiling once they're ready.
    waiting: lineup ? state.seats.filter((o) => o !== s).map((o) => ({ ...o.look, face: state.ready.has(o.id) ? 'joy' : 'idle' })) : inGame ? state.seats.filter((o) => o !== s && connected(o)).map((o) => o.look) : TITLE_CREW.map((l, i) => ({ ...l, face: TITLE_FACES[i] })),
    ground: sh?.pos ? (sh.putt ? puttHeight(sh.pos.x, sh.pos.z, greenOf()) : groundHeight(sh.pos.x, sh.pos.z)) : 0,
    land: sh?.landed && !sh.putt ? sh.result.flight.carry : null,
    swing: inGame ? state.swingPose : 0,
    hand: s?.hand ?? settings.data.hand,
    lit: state.lit,
    called: inGame && isTargets() && (state.phase === 'aim' || state.phase === 'meter' || state.phase === 'flight') ? calledFor(s) : -1,
    targets: !(inGame && (isCourse() || isMini())),
    miniClock: state.miniClock,
    ventClock: state.ventClock,
    dt,
    reducedShake: settings.data.reducedShake
  })
  ctx.clearRect(0, 0, W, H)
  overflow = []
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  canvas.style.cursor = state.screen === 'playing' && input.mode === 'mouse' && state.phase === 'flight' ? 'none' : ''
  // Paused: the course goes soft and dim behind the rail.
  const soft = state.screen === 'paused' ? 'blur(4px) brightness(0.62) saturate(0.85)' : ''
  if (glCanvas.style.filter !== soft) glCanvas.style.filter = soft

  if (state.screen === 'title' || state.screen === 'wardrobe' || state.screen === 'pick' || state.screen === 'coursePick' || state.screen === 'routePick' || state.screen === 'randomPick' || state.screen === 'codePick') drawTitle()
  else if (state.screen === 'settings') {
    drawSettings()
  } else if (state.screen === 'lobby') {
    veil(0.4)
    lobby.draw(ctx, W, H)
  } else if (state.screen === 'gameover') drawResults()
  else {
    if (state.screen === 'paused') drawPause(s)
    else drawHud(s)
  }
  if (debug) drawDebug()
}

/**
 * Paused: the clubhouse rail, as on the title (the course soft and dim behind it), with what's
 * being played under the word, and a cream card with the scores so far.
 */
function drawPause(s) {
  hud = {}
  ctx.save()
  ctx.fillStyle = 'rgba(11,26,54,0.95)'
  ctx.beginPath()
  ctx.roundRect(-RAIL.radius, 0, RAIL.w + RAIL.radius, H, RAIL.radius)
  ctx.fill()
  ctx.restore()
  const rs = Math.min(ts(), 1.2)
  text('Paused', 34, 92 + DY, lilita(70), GOLD, 'left')
  const what = state.resumeTo === 'lobby' ? 'Waiting for players' : (MODES.find((m) => m.value === state.mode)?.title ?? '')
  plain(what, 36, 150 + DY, fitFont((px) => rubik(px, 500), 19 * rs, RAIL.w - 70, what), QUIET, 'left')
  railTiles(pauseMenu, rs)
  hud.pauseRail = true
  // The scores so far (once there are any to show).
  const seats = state.resumeTo === 'lobby' ? [] : state.seats
  if (!seats.length) return
  const x = RAIL.w + 46
  const w = W - x - 48
  const cs = Math.min(ts(), 1.25)
  const h = Math.round(118 * cs)
  const y = H - 48 - h
  panel(x, y + 8, w, h, 26, 'rgba(11,26,54,0.35)')
  panel(x, y, w, h, 26, INK)
  plain('The scores so far', x + 30, y + 36 * cs, lilita(30 * cs), '#0b1a36', 'left')
  const col = (w - 60) / Math.min(4, seats.length)
  seats.slice(0, 4).forEach((o, i) => {
    const cx = x + 30 + i * col
    const cy = y + h - 36 * cs
    dot(cx + 14, cy, 15, '#e5d9c2')
    dot(cx + 14, cy, 12, o.color)
    const name = o.name.slice(0, 10)
    const nf = fitFont(rubik, 20 * cs, col - 90, name)
    plain(name, cx + 36, cy + 1, nf, '#0b1a36', 'left')
    ctx.font = nf
    plain(scoreText(o), cx + 44 + ctx.measureText(name).width, cy + 1, rubik(20 * cs), '#5b6b8c', 'left')
  })
}

/** The help's guide: the roll at the current aim and the help's pace (cached until the aim moves). */
let guideKey = ''
let guidePts = null
function guide(s) {
  const key = `${s.id}:${s.ball.x}:${s.ball.z}:${s.paim.toFixed(2)}`
  if (key !== guideKey) {
    guideKey = key
    guidePts = previewPutt(s.ball, bearing(s.ball, s.cup) + s.paim, s.plan.speed, lvl(s).P, greenOf())
  }
  return guidePts
}

/**
 * The golfer's face for the moment (a reaction to a shot plays over it): focused at address,
 * nervous over a short putt in the challenge, straining on the downswing.
 */
function faceOf(s) {
  if (state.phase === 'lineup') return state.ready.has(s.id) ? 'joy' : 'idle'
  const live = s.kind === 'phone' ? party.inputs[s.id] ?? {} : {}
  if (state.phase === 'meter') return state.meter?.stage === 'accuracy' ? 'effort' : 'focus'
  if (state.phase === 'aim') {
    if (live.a && live.swp === 'down') return 'effort'
    if (isPutts() && s.ball && s.cup && Math.hypot(s.cup.x - s.ball.x, s.cup.z - s.ball.z) < 8 * FT) return 'nervous'
    return 'focus'
  }
  if (state.phase === 'flight') return 'focus'
  return 'idle'
}

function veil(a) {
  ctx.fillStyle = `rgba(11,26,54,${a})`
  ctx.fillRect(0, 0, W, H)
}
function text(str, x, y, font, color, align = 'center') {
  ctx.font = font
  ctx.textAlign = align
  ctx.lineJoin = 'round'
  ctx.lineWidth = 8
  ctx.strokeStyle = 'rgba(11,26,54,0.85)'
  ctx.strokeText(str, x, y)
  ctx.fillStyle = color
  ctx.fillText(str, x, y)
}
/** Text without the outline: for dark words on light panels (the title's tiles and card). */
function plain(str, x, y, font, color, align = 'center') {
  ctx.font = font
  ctx.textAlign = align
  ctx.fillStyle = color
  ctx.fillText(str, x, y)
}
function panel(x, y, w, h, r = 18, fill = PANEL) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}
function dot(x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

/** The rail's tiles for a menu (menu.js handles the input), and the prompts along its foot. */
function railTiles(menu, rs, wardrobe = false) {
  menu.items.forEach((it, i) => {
    const r = menu.rect(i)
    const on = it === menu.selected
    ctx.save()
    if (on) {
      ctx.fillStyle = '#c99a12'
      ctx.beginPath()
      ctx.roundRect(r.x, r.y + 6, r.w, r.h, 20)
      ctx.fill()
    }
    ctx.fillStyle = on ? GOLD : '#16305a'
    ctx.beginPath()
    ctx.roundRect(r.x, r.y, r.w, r.h, 20)
    ctx.fill()
    ctx.restore()
    const icon = (menu === coursePickMenu || menu === routePickMenu()) && it.id !== 'back' && it.id !== 'random' ? 'course' : menu === codeMenu && it.type ? 'code' : it.id === 'mini' ? 'putting' : it.id === 'play' ? 'course' : it.id
    railIcon(icon, r.x + 14, r.y + r.h / 2 - 21, on) // a course's tile: the course flag
    const ink = on ? '#0b1a36' : INK
    const room = r.w - 70 - 16
    if (it.type) {
      // Room for the ‹ › arrows whether or not it's selected, so the text doesn't jump.
      const value = menu.display(it)
      ;(on ? plain : text)(it.label, r.x + 70, r.y + r.h * 0.34, fitFont(rubik, 19 * rs, room - 56, it.label), on ? '#0b1a36' : QUIET, 'left')
      ;(on ? plain : text)(value, r.x + 70, r.y + r.h * 0.72, fitFont(rubik, 21 * rs, room - 56, value), ink, 'left')
      if (on) plain('‹  ›', r.x + r.w - 18, r.y + r.h / 2 + 1, rubik(26), ink, 'right')
    } else (on ? plain : text)(it.label, r.x + 70, r.y + r.h / 2 + 1, fitFont(rubik, 23 * rs, room, it.label), ink, 'left')
  })
  const prompt = (label, words, x, y) => {
    ctx.font = rubik(17 * rs)
    const w = ctx.measureText(label).width + 16
    panel(x, y - 13 * rs, w, 26 * rs, 7, INK)
    plain(label, x + w / 2, y + 1, rubik(17 * rs), '#0b1a36')
    plain(words, x + w + 8, y + 1, rubik(17 * rs, 500), QUIET, 'left')
    ctx.font = rubik(17 * rs, 500)
    return x + w + 8 + ctx.measureText(words).width + 18
  }
  let px = wardrobe ? prompt('◀ ▶', 'change', 34, H - 40) : prompt(input.label('a'), 'choose', 34, H - 40)
  prompt(input.dpadLabel(), 'move', px, H - 40)
}

/** The clubhouse rail's size: a navy column down the left, the crew in the scene to its right. */
const RAIL = { w: 400, radius: 40 }
/** What each title item does, in the card at the bottom right. */
const TITLE_CARD = {
  party: { title: 'Everyone grabs a phone', steps: [['Scan the code on the TV', TEAL], ['Dress your bean', PINK], ['Hold SET and swing', LIME]] },
  solo: { title: 'Just you, on this screen', text: 'Swing with the meter (A to start, A for power, A on the line), or pull down and flick with a mouse or touch.' },
  wardrobe: { title: 'Dress your bean', text: 'A hat, a top and one extra for playing on this screen. Phones have their own wardrobe.' },
  settings: { title: 'Settings', text: 'Sound, text size, graphics, swing power, and how much help with straight shots and putts.' },
  [QUIT_TO_LIBRARY]: { title: 'Back to your games', text: 'Leave Big Swing Golf for the library. Your bests and outfits are saved.' }
}
/** Random course's tile, and a code not yet laid out. */
const RANDOM_CARD = { title: 'A course nobody has played', text: 'The game lays out a new course on the coast, 3 or 9 holes, every one played through first to be sure it can be. Each has a code: share it, and anyone can play the same one.' }
const CODE_CARD = (code) => ({ title: `Code ${code}`, text: 'Every code is a course: the same code always lays out the same holes, on any machine. Change the letters, then Use this code.' })
const MODE_TEXT = {
  practice: 'Hit as many as you like and see every number: carry, curve, club speed, tempo.',
  targets: 'Ten balls each. Every ball, we call a green: land on it for double points. Further greens are worth more.',
  putting: 'A fresh putt every turn, short, middling and long. The help reads the break.',
  putts: 'Nine holes, fewest putts wins. Whoever is farthest from the cup putts next.',
  course: 'Real golf, hole by hole: everyone tees off, then whoever is farthest from the pin plays next. Fewest strokes wins. Pick the course next.',
  mini: MINI_ON
    ? `${MINI.length} toy holes to try every piece: bank it off the walls, up the ramp and over the pond, through the tunnel, past the gate and the windmill. Up to ${TUNING.mini.strokes} strokes a hole; farthest from the cup putts next.`
    : `Nine toy holes on the boardwalk by the beach huts: banks, a ramp, a pipe, the windmill, a gate, two levels and the lighthouse to finish. Up to ${TUNING.mini.strokes} strokes a hole; farthest from the cup putts next.`
}

function drawTitle() {
  const wardrobe = state.screen === 'wardrobe'
  const routes = state.screen === 'routePick'
  const random = state.screen === 'randomPick'
  const coding = state.screen === 'codePick'
  const courses = state.screen === 'coursePick' || routes || random || coding
  const picking = state.screen === 'pick' || courses
  const menu = wardrobe ? wardrobeMenu : routes ? routePickMenu() : random ? randomMenu : coding ? codeMenu : courses ? coursePickMenu : picking ? pickMenu : titleMenu
  // The rail.
  ctx.save()
  ctx.fillStyle = 'rgba(11,26,54,0.95)'
  ctx.beginPath()
  ctx.roundRect(-RAIL.radius, 0, RAIL.w + RAIL.radius, H, RAIL.radius)
  ctx.fill()
  ctx.restore()
  // The rail is a fixed width: its text grows with the text size a little, then fits.
  const rs = Math.min(ts(), 1.2)
  if (routes) {
    text('How many', 34, 96 + DY, lilita(54), GOLD, 'left')
    text('holes?', 34, 156 + DY, lilita(54), LIME, 'left')
  } else if (random) {
    text('Random', 34, 96 + DY, lilita(54), GOLD, 'left')
    text('course', 34, 156 + DY, lilita(54), LIME, 'left')
  } else if (coding) {
    text('Enter a', 34, 96 + DY, lilita(54), GOLD, 'left')
    text(`code ${enteredCode()}`, 34, 156 + DY, lilita(54), LIME, 'left')
  } else if (courses) {
    text('Which', 34, 96 + DY, lilita(54), GOLD, 'left')
    text('course?', 34, 156 + DY, lilita(54), LIME, 'left')
  } else if (picking) {
    // The same question the phones ask.
    text('What are we', 34, 96 + DY, lilita(54), GOLD, 'left')
    text('playing?', 34, 156 + DY, lilita(54), LIME, 'left')
  } else {
    text('Big Swing', 34, 92 + DY, lilita(74), GOLD, 'left')
    text('Golf', 34, 160 + DY, lilita(74), LIME, 'left')
  }
  if (wardrobe) text('Wardrobe', RAIL.w - 34, 160 + DY, rubik(22 * rs), QUIET, 'right')
  railTiles(menu, rs, wardrobe)
  // The card: what the highlighted tile does.
  if (wardrobe) return
  const sel = menu.selected?.id
  if (picking && sel === 'back') return
  // A generated course: the one on offer (Random course); while a code is entered, that code's once
  // it has been laid out (laying one out takes a moment, too long for every letter).
  const entered = coding && genCourses.get(genId(enteredCode(), gen.holes))
  if (random || entered) {
    const def = entered || genCourse()
    return courseCard({ def, route: routesOf(def)[0] })
  }
  if (courses && !coding && sel !== 'random') return courseCard(routes ? pickedCourse(sel) : { ...pickedCourse(`${sel}:${routesOf(courseById(sel)).at(-1).id}`), whole: true }) // a course: all of it
  const card = coding ? CODE_CARD(enteredCode()) : sel === 'random' ? RANDOM_CARD : picking ? { title: MODES.find((m) => m.value === sel)?.title, text: MODE_TEXT[sel] } : (TITLE_CARD[sel] ?? TITLE_CARD.party)
  const x = RAIL.w + 46
  const w = W - x - 48
  const cs = ts()
  const title = card.title
  const best = Object.entries(save.data.longest).sort((a, b) => b[1] - a[1])[0]
  const bestText = best && sel === 'party' && !picking ? `Longest drive: ${best[1]} yd (${best[0]})` : ''
  ctx.font = rubik(18 * cs, 600)
  const bestW = bestText ? ctx.measureText(bestText).width + 24 : 0
  // The words, wrapped, decide the card's height.
  const lh = Math.round(22 * cs * 1.3)
  const col = (w - 60) / 3
  const stepFont = rubik(21 * cs, 600)
  const textFont = rubik(22 * cs, 600)
  const words = card.text
  const lines = card.steps ? Math.max(...card.steps.map(([str]) => wrapLines(str, col - 56, stepFont).length)) : wrapLines(words, w - 60, textFont).length
  const titleH = 40 * cs
  const h = Math.round(24 + titleH + 20 + lines * lh + 22)
  const y = H - 40 - h
  ctx.save()
  ctx.fillStyle = 'rgba(11,26,54,0.25)'
  ctx.beginPath()
  ctx.roundRect(x, y + 12, w, h, 30)
  ctx.fill()
  ctx.fillStyle = '#fff8ec'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 30)
  ctx.fill()
  ctx.restore()
  const ty = y + 24 + titleH / 2
  plain(title, x + 30, ty, fitFont(lilita, 40 * cs, w - 60 - bestW, title), '#0b1a36', 'left')
  if (bestText) plain(bestText, x + w - 30, ty, rubik(18 * cs, 600), '#2a8f8a', 'right')
  const by = y + 24 + titleH + 20 + lh / 2
  if (card.steps) {
    card.steps.forEach(([str, color], i) => {
      const cx = x + 30 + i * col
      const r = Math.round(16 * cs)
      dot(cx + r, by, r, color)
      plain(String(i + 1), cx + r, by + 1, rubik(19 * cs), '#0b1a36')
      wrap(str, cx + 2 * r + 12, by, col - 56, stepFont, '#0b1a36', plain, lh)
    })
  } else wrap(words, x + 30, by, w - 60, textFont, '#28354f', plain, lh)
}

/**
 * The course picker's card: the course's name, holes and par, its line, the best round on it, and
 * its picture: the routing drawn from its data (land and sea, hills, fairways, greens, traps, its
 * own lies), so a new course brings its own picture.
 */
function courseCard({ def, route, whole = false }) {
  const x = RAIL.w + 46
  const w = W - x - 48
  const cs = ts()
  // The whole course (Which course?): its name, its ways round, a best on any of them. A way round
  // (How many holes?): that route's holes, par and best.
  const routes = routesOf(def)
  const title = whole || !route.name ? def.name : `${def.name} · ${route.name}`
  const sub = whole && routes.length > 1 ? `${routes.map((r) => r.holes.length).join(' or ')} holes · par ${routes.map((r) => r.par).join(' or ')}` : `${route.holes.length} holes · par ${route.par}`
  const bestOf = (r) => Object.entries(save.data.courseBests[r.key] ?? {}).sort((a, b) => a[1] - b[1])[0]
  const shown = whole ? routes.find((r) => bestOf(r)) : route
  const b = shown && bestOf(shown)
  const best = b ? `Best round: ${b[1]} (${b[0]})${whole && routes.length > 1 ? ` · ${shown.name}` : ''}` : ''
  const textFont = rubik(22 * cs, 600)
  const lh = Math.round(22 * cs * 1.3)
  const pic = Math.min(300, Math.round(w * 0.42))
  const textW = w - 60 - pic - 24
  const lines = wrapLines(def.blurb, textW, textFont)
  const titleH = 40 * cs
  const h = Math.max(pic + 40, Math.round(24 + titleH + 12 + 30 * cs + 14 + lines.length * lh + (best ? 40 : 0) + 22))
  const y = H - 40 - h
  ctx.save()
  ctx.fillStyle = 'rgba(11,26,54,0.25)'
  ctx.beginPath()
  ctx.roundRect(x, y + 12, w, h, 30)
  ctx.fill()
  ctx.fillStyle = '#fff8ec'
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 30)
  ctx.fill()
  ctx.restore()
  const ty = y + 24 + titleH / 2
  plain(title, x + 30, ty, fitFont(lilita, 40 * cs, textW, title), NAVY, 'left')
  plain(sub, x + 30, ty + titleH / 2 + 12 + 15 * cs, fitFont((px) => rubik(px, 700), 22 * cs, textW, sub), '#2a8f8a', 'left')
  const by = ty + titleH / 2 + 12 + 30 * cs + 14 + lh / 2
  lines.forEach((l, i) => plain(l, x + 30, by + i * lh, textFont, '#28354f', 'left'))
  if (best) plain(best, x + 30, by + lines.length * lh + 14, fitFont((px) => rubik(px, 700), 19 * cs, textW, best), def.color ?? '#2a8f8a', 'left')
  // The picture, on the right.
  const px = x + w - 20 - pic
  const py = y + (h - pic) / 2
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(px, py, pic, pic, 22)
  ctx.clip()
  ctx.drawImage(coursePicture(def, route), px, py, pic, pic)
  ctx.restore()
  hud.courseCard = { id: def.id, title, sub, best }
}
const coursePictures = new Map()
/** A course route's picture, painted once from its data: its holes framed on its land, numbered in order. */
function coursePicture(def, route = routesOf(def)[0]) {
  if (coursePictures.has(route.key)) return coursePictures.get(route.key)
  const played = route.holes.map((i) => def.holes[i])
  const N = 300
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')
  // Frame every tee, green and fairway point, with room round them.
  const pts = played.flatMap((h) => [h.tee, h.green, ...h.fairway])
  const minX = Math.min(...pts.map((p) => p.x)) - 40
  const maxX = Math.max(...pts.map((p) => p.x)) + 40
  const minZ = Math.min(...pts.map((p) => p.z)) - 40
  const maxZ = Math.max(...pts.map((p) => p.z)) + 40
  const k = N / Math.max(maxX - minX, maxZ - minZ)
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  // Downrange (+z) is up the picture, as from the range's tee.
  const to = (p) => [N / 2 + (p.x - cx) * k, N / 2 - (p.z - cz) * k]
  g.fillStyle = '#4a9c3f'
  g.fillRect(0, 0, N, N)
  const coast = def.land?.coast ?? []
  if (coast.length) {
    g.fillStyle = '#2f96d8'
    g.beginPath()
    coast.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...to({ x: p[0], z: p[1] })))
    g.lineTo(...to({ x: 1500, z: -1200 }))
    g.lineTo(...to({ x: 1500, z: -40 }))
    g.closePath()
    g.fill()
  }
  for (const m of def.land?.hills ?? []) {
    g.fillStyle = 'rgba(40,110,50,0.55)'
    g.beginPath()
    g.ellipse(...to(m), m.rx * k, m.rz * k, 0, 0, Math.PI * 2)
    g.fill()
  }
  const blob = (e, color) => {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(...to(e), e.rx * k, e.rz * k, -((e.rot ?? 0) * Math.PI) / 180, 0, Math.PI * 2)
    g.fill()
  }
  g.lineCap = 'round'
  g.lineJoin = 'round'
  played.forEach((h, i) => {
    const line = h.fairway.length ? h.fairway : [h.tee, h.green]
    g.strokeStyle = h.fairway.length ? '#7fd957' : 'rgba(255,255,255,0.5)'
    g.lineWidth = h.fairway.length ? Math.max(5, 32 * k) : 2
    if (!h.fairway.length) g.setLineDash([4, 5])
    g.beginPath()
    line.forEach((p, j) => g[j ? 'lineTo' : 'moveTo'](...to(p)))
    g.stroke()
    g.setLineDash([])
    for (const e of h.sand) blob(e, '#f1dfa6')
    for (const e of h.water) blob(e, '#2f96d8')
    for (const e of h.patches ?? []) blob(e, def.lies?.[e.lie]?.color ?? '#ffffff')
    blob({ ...h.green, rx: h.green.rx * 1.3, rz: h.green.rz * 1.3 }, '#bdf794')
    // The tee, numbered.
    const [tx, ty] = to(h.tee)
    g.fillStyle = '#0b1a36'
    g.beginPath()
    g.arc(tx, ty, 11, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffd23f'
    g.font = '800 14px Rubik, system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(i + 1), tx, ty + 1)
    // The flag.
    const [fx, fy] = to(h.cup)
    g.strokeStyle = '#0b1a36'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(fx, fy)
    g.lineTo(fx, fy - 14)
    g.stroke()
    g.fillStyle = '#ff5c8a'
    g.beginPath()
    g.moveTo(fx, fy - 14)
    g.lineTo(fx + 9, fy - 11)
    g.lineTo(fx, fy - 8)
    g.fill()
  })
  coursePictures.set(route.key, c)
  return c
}

/** What each setting does, for the card beside the list. */
const SETTING_TEXT = {
  master: 'Everything you hear, all at once.',
  music: 'The bouncy tune in the background.',
  sfx: 'Swishes, cracks, splashes and cheers.',
  reducedShake: 'Keeps the camera steadier on the big moments.',
  textScale: 'Bigger words on the TV, for the back of the room.',
  quality: 'High is the full look at your screen\'s own sharpness, with soft shadows and swaying grass. Low runs smoother on slow machines and TVs.',
  flipFace: 'If your slices curve the wrong way on your phone, turn this on.',
  hints: 'How to swing, on screen. Auto shows it for your first shots and again if you stand at the ball a while; Always every shot; Off never.',
  back: ''
}

/**
 * The settings screen, in the clubhouse look: a column of rounded tiles (gold when selected), each
 * value drawn as what it is (a level bar, a switch, a ‹ choice ›), and a card beside it saying
 * what the selected setting does. The list is taller than the screen, so it scrolls to keep the
 * selected row (and a bit of the next) in view, moving the runtime menu with place() so clicks
 * still land on the rows. Words shrink to fit their tile rather than spill.
 */
let settingsScroll = 0
function drawSettings() {
  const m = settingsScreen.menu
  const rowW = 600
  const cardW = Math.min(520, W - rowW - 40 - 96)
  const left = Math.round((W - (rowW + 40 + cardW)) / 2)
  const cx = left + rowW / 2
  const top = 150 + DY
  const step = 58 + 12
  const n = m.items.length
  const i = Math.max(0, m.items.indexOf(m.selected))
  // Whole rows only: as many as fit above the prompts, scrolled a row at a time.
  const rows = Math.min(n, Math.floor((H - 76 - top + 12) / step))
  let first = Math.round(settingsScroll / step)
  if (i < first) first = i
  if (i >= first + rows) first = i - rows + 1
  first = Math.max(0, Math.min(first, n - rows))
  settingsScroll = first * step
  const room = rows * step - 12
  const bottom = top + room
  m.place({ x: cx, y: top - settingsScroll })

  veil(0.55)
  // The heading.
  text('Settings', left, 84 + DY, lilita(64), GOLD, 'left')
  ctx.font = lilita(64)
  const hw = ctx.measureText('Settings').width
  text(state.from === 'paused' ? 'Paused' : 'Clubhouse', left + hw + 18, 92 + DY, rubik(22), QUIET, 'left')

  // The tiles.
  const rs = Math.min(ts(), 1.25)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, top - 2, W, room + 10)
  ctx.clip()
  m.items.forEach((it, k) => {
    const r = m.rect(k)
    if (r.y < top - 1 || r.y + r.h > bottom + 1) return
    const on = it === m.selected
    if (on) panel(r.x, r.y + 5, r.w, r.h, 18, '#c99a12')
    panel(r.x, r.y, r.w, r.h, 18, on ? GOLD : 'rgba(22,48,90,0.96)')
    const ink = on ? '#0b1a36' : INK
    if (it.id === 'back') {
      plain('‹  ' + it.label, r.x + r.w / 2, r.y + r.h / 2 + 1, fitFont(rubik, 24 * rs, r.w - 40, it.label), ink)
      return
    }
    settingIcon(it.id, r.x + 10, r.y + 9, on)
    const valueW = 210
    plain(it.label, r.x + 64, r.y + r.h / 2 + 1, fitFont(rubik, 22 * rs, r.w - 64 - valueW - 16, it.label), ink, 'left')
    drawValue(it, m.display(it), r.x + r.w - valueW - 14, r.y + r.h / 2, valueW, on, rs)
  })
  ctx.restore()
  // More above or below: arrows beside the list.
  if (first > 0) text('▲', left + rowW + 20, top + 29, rubik(18), GOLD)
  if (first + rows < n) text('▼', left + rowW + 20, bottom - 29, rubik(18), GOLD)

  // The card: what the selected setting does.
  const it = m.selected
  const words = it?.id === 'back' ? (state.from === 'paused' ? 'Back to the game. Your changes are saved.' : 'Back to the clubhouse. Your changes are saved.') : (SETTING_TEXT[it?.id] ?? '')
  const kx = left + rowW + 40
  const cs = ts()
  const lh = Math.round(22 * cs * 1.35)
  const font = rubik(22 * cs, 600)
  const lines = wrapLines(words, cardW - 60, font).length
  const titleH = 38 * cs
  const h = Math.round(26 + titleH + 18 + lines * lh + 26)
  const ky = top
  panel(kx, ky + 10, cardW, h, 30, 'rgba(11,26,54,0.25)')
  panel(kx, ky, cardW, h, 30, '#fff8ec')
  const title = it?.id === 'back' ? 'Done' : (it?.label ?? '')
  plain(title, kx + 30, ky + 26 + titleH / 2, fitFont(lilita, 38 * cs, cardW - 60, title), '#0b1a36', 'left')
  wrap(words, kx + 30, ky + 26 + titleH + 18 + lh / 2, cardW - 60, font, '#28354f', plain, lh)
  // Text size shows itself.
  if (it?.id === 'textScale') plain('Aa', kx + cardW - 30, ky + 26 + titleH / 2, lilita(38 * cs), '#2a8f8a', 'right')

  // The prompts.
  const prompt = (label, said, x, y) => {
    ctx.font = rubik(17 * rs)
    const w = ctx.measureText(label).width + 16
    panel(x, y - 13 * rs, w, 26 * rs, 7, INK)
    plain(label, x + w / 2, y + 1, rubik(17 * rs), '#0b1a36')
    plain(said, x + w + 8, y + 1, rubik(17 * rs, 500), QUIET, 'left')
    ctx.font = rubik(17 * rs, 500)
    return x + w + 8 + ctx.measureText(said).width + 22
  }
  let px = prompt(input.dpadLabel(), 'move', left, H - 34)
  px = prompt('◀ ▶', 'change', px, H - 34)
  prompt(input.label('b'), 'back', px, H - 34)
}

/** A setting's value as what it is: a level bar, a switch, or a ‹ choice ›. */
function drawValue(it, shown, x, cy, w, on, rs) {
  const ink = on ? '#0b1a36' : INK
  const dim = on ? 'rgba(11,26,54,0.22)' : 'rgba(255,248,236,0.16)'
  const fill = on ? '#0b1a36' : LIME
  if (it.type === 'range') {
    const f = (it.value - (it.min ?? 0)) / ((it.max ?? 1) - (it.min ?? 0))
    const bars = 10
    const bw = 9
    const gap = 4
    for (let b = 0; b < bars; b++) {
      const bh = 8 + b * 1.6
      panel(x + b * (bw + gap), cy + 11 - bh, bw, bh, 3, b < Math.round(f * bars) ? fill : dim)
    }
    plain(shown, x + w, cy + 1, fitFont(rubik, 21 * rs, w - bars * (bw + gap) - 8, shown), ink, 'right')
  } else if (it.type === 'toggle') {
    const sw = 58
    const sx = x + w - sw
    panel(sx, cy - 15, sw, 30, 15, it.value ? fill : dim)
    ctx.fillStyle = on ? (it.value ? GOLD : '#0b1a36') : it.value ? '#0b1a36' : INK
    ctx.beginPath()
    ctx.arc(it.value ? sx + sw - 15 : sx + 15, cy, 11, 0, Math.PI * 2)
    ctx.fill()
    plain(shown, sx - 12, cy + 1, rubik(20 * rs), ink, 'right')
  } else {
    plain('‹', x + 8, cy, rubik(26), ink)
    plain('›', x + w - 8, cy, rubik(26), ink)
    plain(shown, x + w / 2, cy + 1, fitFont(rubik, 21 * rs, w - 44, shown), ink)
  }
}

/** The settings tiles' icons, drawn like the rail's. */
function settingIcon(id, x, y, on) {
  ctx.save()
  ctx.fillStyle = on ? '#0b1a36' : '#24467d'
  ctx.beginPath()
  ctx.roundRect(x, y, 40, 40, 12)
  ctx.fill()
  ctx.translate(x + 20, y + 20)
  ctx.strokeStyle = on ? GOLD : INK
  ctx.fillStyle = on ? GOLD : INK
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (id === 'master' || id === 'sfx') {
    // A speaker, with waves (or a burst for effects).
    ctx.moveTo(-10, -4)
    ctx.lineTo(-5, -4)
    ctx.lineTo(1, -9)
    ctx.lineTo(1, 9)
    ctx.lineTo(-5, 4)
    ctx.lineTo(-10, 4)
    ctx.closePath()
    if (id === 'master') {
      ctx.moveTo(5, -5)
      ctx.quadraticCurveTo(9, 0, 5, 5)
      ctx.moveTo(8, -9)
      ctx.quadraticCurveTo(15, 0, 8, 9)
    } else {
      ctx.moveTo(6, -6)
      ctx.lineTo(10, -9)
      ctx.moveTo(7, 0)
      ctx.lineTo(12, 0)
      ctx.moveTo(6, 6)
      ctx.lineTo(10, 9)
    }
  } else if (id === 'music') {
    ctx.moveTo(-3, 7)
    ctx.lineTo(-3, -9)
    ctx.lineTo(8, -11)
    ctx.lineTo(8, 5)
    ctx.moveTo(-3, -4)
    ctx.lineTo(8, -6)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(-6, 8, 4, 3, -0.3, 0, Math.PI * 2)
    ctx.ellipse(5, 6, 4, 3, -0.3, 0, Math.PI * 2)
    ctx.fill()
  } else if (id === 'reducedShake') {
    ctx.rect(-7, -8, 14, 16)
    ctx.moveTo(-12, -4)
    ctx.lineTo(-12, 4)
    ctx.moveTo(12, -4)
    ctx.lineTo(12, 4)
  } else if (id === 'textScale') {
    ctx.font = lilita(22)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Aa', 0, 1)
  } else if (id === 'quality') {
    // A TV with a sparkle.
    ctx.roundRect(-11, -9, 22, 15, 3)
    ctx.moveTo(-5, 11)
    ctx.lineTo(5, 11)
    ctx.moveTo(1, -5)
    ctx.lineTo(1, 2)
    ctx.moveTo(-2.5, -1.5)
    ctx.lineTo(4.5, -1.5)
  } else if (id === 'flipFace') {
    ctx.moveTo(-10, -4)
    ctx.lineTo(9, -4)
    ctx.moveTo(5, -8)
    ctx.lineTo(9, -4)
    ctx.lineTo(5, 0)
    ctx.moveTo(10, 5)
    ctx.lineTo(-9, 5)
    ctx.moveTo(-5, 1)
    ctx.lineTo(-9, 5)
    ctx.lineTo(-5, 9)
  } else {
    ctx.arc(0, 0, 8, 0, Math.PI * 2)
  }
  ctx.stroke()
  ctx.restore()
}

/** The rail's little icons, drawn on a rounded square. */
function railIcon(id, x, y, on) {
  ctx.save()
  ctx.fillStyle = on ? '#0b1a36' : '#24467d'
  ctx.beginPath()
  ctx.roundRect(x, y, 42, 42, 13)
  ctx.fill()
  ctx.translate(x + 21, y + 21)
  ctx.strokeStyle = on ? GOLD : INK
  ctx.fillStyle = on ? GOLD : INK
  ctx.lineWidth = 2.6
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (id === 'resume') {
    ctx.moveTo(-5, -9)
    ctx.lineTo(9, 0)
    ctx.lineTo(-5, 9)
    ctx.closePath()
  } else if (id === 'restart') {
    ctx.arc(0, 0, 9, -Math.PI * 0.35, Math.PI * 1.45)
    ctx.moveTo(9, -10)
    ctx.lineTo(6, -3)
    ctx.lineTo(-1, -6)
  } else if (id === 'pick') {
    // Four tiles: choose a game.
    ctx.roundRect(-10, -10, 8, 8, 2)
    ctx.roundRect(2, -10, 8, 8, 2)
    ctx.roundRect(-10, 2, 8, 8, 2)
    ctx.roundRect(2, 2, 8, 8, 2)
  } else if (id === 'title') {
    // A clubhouse.
    ctx.moveTo(-10, -1)
    ctx.lineTo(0, -10)
    ctx.lineTo(10, -1)
    ctx.moveTo(-7, -3)
    ctx.lineTo(-7, 9)
    ctx.lineTo(7, 9)
    ctx.lineTo(7, -3)
    ctx.moveTo(-2, 9)
    ctx.lineTo(-2, 3)
    ctx.lineTo(2, 3)
    ctx.lineTo(2, 9)
  } else if (id === QUIT_TO_LIBRARY) {
    // A door with an arrow out of it.
    ctx.moveTo(1, -10)
    ctx.lineTo(9, -10)
    ctx.lineTo(9, 10)
    ctx.lineTo(1, 10)
    ctx.moveTo(4, 0)
    ctx.lineTo(-10, 0)
    ctx.moveTo(-5, -5)
    ctx.lineTo(-10, 0)
    ctx.lineTo(-5, 5)
  } else if (id === 'party') {
    ctx.roundRect(-6, -11, 12, 22, 3)
    ctx.moveTo(-2, 7)
    ctx.lineTo(2, 7)
  } else if (id === 'solo') {
    ctx.roundRect(-11, -5, 22, 12, 6)
    ctx.moveTo(-6, -1)
    ctx.lineTo(-6, 3)
    ctx.moveTo(-8, 1)
    ctx.lineTo(-4, 1)
  } else if (id === 'putts') {
    // A trophy.
    ctx.moveTo(-7, -10)
    ctx.lineTo(7, -10)
    ctx.lineTo(6, -2)
    ctx.quadraticCurveTo(0, 5, -6, -2)
    ctx.closePath()
    ctx.moveTo(0, 3)
    ctx.lineTo(0, 8)
    ctx.moveTo(-5, 10)
    ctx.lineTo(5, 10)
    ctx.moveTo(-7, -7)
    ctx.quadraticCurveTo(-12, -6, -7, -1)
    ctx.moveTo(7, -7)
    ctx.quadraticCurveTo(12, -6, 7, -1)
  } else if (id === 'course') {
    // A flag over a wave.
    ctx.moveTo(-3, 4)
    ctx.lineTo(-3, -11)
    ctx.lineTo(8, -7)
    ctx.lineTo(-3, -3)
    ctx.moveTo(-12, 9)
    ctx.quadraticCurveTo(-8, 5, -4, 9)
    ctx.quadraticCurveTo(0, 13, 4, 9)
    ctx.quadraticCurveTo(8, 5, 12, 9)
  } else if (id === 'back') {
    ctx.moveTo(9, 0)
    ctx.lineTo(-8, 0)
    ctx.moveTo(-2, -6)
    ctx.lineTo(-8, 0)
    ctx.lineTo(-2, 6)
  } else if (id === 'mode' || id === 'putting') {
    ctx.moveTo(-5, 11)
    ctx.lineTo(-5, -11)
    ctx.lineTo(8, -6)
    ctx.lineTo(-5, -1)
  } else if (id === 'top') {
    // A T-shirt.
    ctx.moveTo(-4, -9)
    ctx.lineTo(-11, -5)
    ctx.lineTo(-8, 0)
    ctx.lineTo(-6, -1)
    ctx.lineTo(-6, 10)
    ctx.lineTo(6, 10)
    ctx.lineTo(6, -1)
    ctx.lineTo(8, 0)
    ctx.lineTo(11, -5)
    ctx.lineTo(4, -9)
    ctx.quadraticCurveTo(0, -5, -4, -9)
  } else if (id === 'hand' || id === 'practice') {
    // A club and ball.
    ctx.moveTo(6, -11)
    ctx.lineTo(-3, 8)
    ctx.lineTo(-9, 8)
    ctx.moveTo(10, 8)
    ctx.arc(7, 8, 3, 0, Math.PI * 2)
  } else if (id === 'wardrobe' || id === 'hat') {
    ctx.moveTo(-10, 4)
    ctx.quadraticCurveTo(-10, -8, 0, -8)
    ctx.quadraticCurveTo(10, -8, 10, 4)
    ctx.moveTo(-12, 4)
    ctx.lineTo(12, 4)
  } else if (id === 'acc' || id === 'targets') {
    ctx.arc(0, 0, 8, 0, Math.PI * 2)
    ctx.moveTo(4, 0)
    ctx.arc(0, 0, 4, 0, Math.PI * 2)
  } else if (id === 'level') {
    // Three steps, rising: easy, normal, pro.
    ctx.moveTo(-11, 10)
    ctx.lineTo(-11, 4)
    ctx.lineTo(-4, 4)
    ctx.lineTo(-4, -3)
    ctx.lineTo(3, -3)
    ctx.lineTo(3, -10)
    ctx.lineTo(10, -10)
    ctx.lineTo(10, 10)
    ctx.closePath()
  } else if (id === 'random' || id === 'another') {
    // A die, showing five.
    ctx.roundRect(-10, -10, 20, 20, 5)
    ctx.stroke()
    ctx.beginPath()
    for (const [dx, dy] of [[-5, -5], [5, -5], [0, 0], [-5, 5], [5, 5]]) ctx.moveTo(dx + 1.6, dy), ctx.arc(dx, dy, 1.6, 0, Math.PI * 2)
    ctx.fill()
  } else if (id === 'code') {
    // A ticket: a code to share.
    ctx.roundRect(-12, -7, 24, 14, 3)
    ctx.moveTo(-6, -2)
    ctx.lineTo(-6, 2)
    ctx.moveTo(-1, -2)
    ctx.lineTo(-1, 2)
    ctx.moveTo(4, -2)
    ctx.lineTo(4, 2)
  } else if (id === 'holes') {
    // Three flags in a row.
    for (const dx of [-8, 0, 8]) {
      ctx.moveTo(dx - 2, 9)
      ctx.lineTo(dx - 2, -7)
      ctx.lineTo(dx + 3, -4)
      ctx.lineTo(dx - 2, -2)
    }
  } else if (id === 'done') {
    ctx.moveTo(-8, 0)
    ctx.lineTo(-2, 6)
    ctx.lineTo(9, -6)
  } else {
    // Settings: a cog.
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4
      ctx.moveTo(Math.cos(a) * 8, Math.sin(a) * 8)
      ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11)
    }
  }
  ctx.stroke()
  ctx.restore()
}

/** The pause button, for mouse and touch (controllers and keys have Start / Esc). */
function drawPauseButton() {
  hud.pause = true
  panel(PAUSE_BUTTON.x, PAUSE_BUTTON.y, PAUSE_BUTTON.w, PAUSE_BUTTON.h, 14, 'rgba(11,26,54,0.6)')
  ctx.fillStyle = INK
  ctx.fillRect(PAUSE_BUTTON.x + 18, PAUSE_BUTTON.y + 16, 7, 24)
  ctx.fillRect(PAUSE_BUTTON.x + 31, PAUSE_BUTTON.y + 16, 7, 24)
}
/**
 * What the HUD showed this frame (tests): the how-to hint, the scoreboard, the pause button, the
 * result's readout ('strip' or null), and the meter's cup mark (0–1 of its bar).
 */
let hud = {}
/** Turns each kind of input has had this session (hint()). */
const hintTurns = new Map()
/** A seat's kind of input, for hints: each phone on its own; this machine by how it's played; swing or putt. */
const hintKind = (s) => `${s?.kind === 'phone' ? s.id : input.mode}:${isPutting() ? 'putt' : 'swing'}`
/**
 * Show the how-to? "Button hints": Auto shows it for the first two turns of each kind (a phone,
 * the keys, touch; swing or putt) and again when someone has stood at the ball for 7 s; Always;
 * Off. Experienced players get a clean screen; nobody is left stuck.
 */
function hint(kind) {
  const mode = settings.data.hints ?? 'auto'
  if (mode === 'off') return false
  if (mode === 'always') return true
  return (hintTurns.get(kind) ?? 0) <= 2 || (state.aimFor ?? 0) > 7
}

/**
 * The HUD, game-style corners: a hole card top left (when there's a hole, ball or stroke to
 * count), everyone's chip along the top with two or more players (the one up raised), the shot
 * panel bottom right (the club and a power arc), a name tag over the golfer and the distance over
 * the flag, in the scene. The middle of the screen is left to the golf: how-to only when it
 * helps (in a card over the shot panel), one result said once as a ribbon, and a phone player's
 * detailed numbers on their phone.
 */
/**
 * A player's level as a small pill (Easy in lime, Pro in pink; Normal shows nothing), its left
 * edge at x and centred on y. Returns its width (0 for none); draw: false only measures it, and
 * dark: true is a navy pill with the level's colour as its words (on a coloured name tag).
 */
function levelTag(s, x, y, px, { draw = true, dark = false } = {}) {
  if (!s?.level || s.level === 'normal') return 0
  const label = levelOf(s.level).label
  const font = rubik(px * Math.min(ts(), 1.2), 800)
  ctx.font = font
  const w = Math.round(ctx.measureText(label).width + px)
  if (!draw) return w
  const h = Math.round(px * 1.45)
  const color = s.level === 'easy' ? LIME : PINK
  panel(x, y - h / 2, w, h, h / 2, dark ? '#0b1a36' : color)
  plain(label, x + w / 2, y + 1, font, dark ? color : '#0b1a36')
  return w
}

function drawHud(s) {
  hud = {}
  if (!s) return
  lineupLayout = null
  if (state.phase === 'lineup') {
    drawLineup()
    if (input.mode === 'mouse' || input.mode === 'touch') drawPauseButton()
    return
  }
  const aiming = state.phase === 'aim' || state.phase === 'meter'
  holeBadge(s)
  if (aiming) {
    clubCard(s)
    nameTag(s)
    pinTag(s)
    targetTag(s)
  }
  const pointer = input.mode === 'mouse' || input.mode === 'touch'
  // Pause: a button for mouse and touch; controllers and keys have Start / Esc.
  if (pointer) drawPauseButton()
  // Everyone's chip along the top: only when there's someone to compare with.
  if (state.seats.length > 1) playerStrip(s)

  // The middle and bottom of the HUD sit DY lower on a taller screen.
  ctx.save()
  ctx.translate(0, DY)
  if ((state.phase === 'aim' || state.phase === 'meter') && state.screen !== 'paused') drawAimHelp(s) // not behind the pause menu
  if (state.phase === 'meter') drawMeter()
  if (state.phase === 'flight' && state.shot?.putt && state.shot.pos) {
    // Rolling: how far it still is from the cup.
    const p = state.shot.pos
    const ft = Math.hypot(p.x - state.shot.cup.x, p.z - state.shot.cup.z) / FT
    const top = hud.scoreboard ? 36 : 0 // under the players' chips
    text(ft < 10 ? ft.toFixed(1) : `${Math.round(ft)}`, W / 2, 84 + top, head(64), INK)
    text('ft to the cup', W / 2, 128 + top, body(20, 500), QUIET)
  } else if (state.phase === 'flight' && state.shot?.pos) {
    const p = state.shot.pos
    const o = state.shot.from ?? { x: 0, z: 0 }
    const yd = Math.round(Math.hypot(p.x - o.x, p.z - o.z) / YD)
    const top = hud.scoreboard ? 36 : 0
    text(`${yd}`, W / 2, 84 + top, head(64), INK)
    text('yards', W / 2, 128 + top, body(20, 500), QUIET)
  }
  if (state.phase === 'result' && state.shot) state.shot.putt ? drawPuttReadout(state.shot) : drawReadout(state.shot)
  ctx.restore()
  // The moment: one ribbon, said once, that bounces in and fades.
  if (state.banner) drawBanner(state.banner)
  // The shot map: practice once there are shots on it; the Target challenge always (the called green is ringed on it).
  if (((state.mode === 'practice' && state.recent.length) || isTargets()) && state.phase !== 'flight') drawMap()
  if (isCourse() && state.phase !== 'flight') drawHoleMap(s)
  // Join with code: top right (the bottom left is the club card's).
  drawJoinBadge(ctx, party, W - 210 - (pointer ? 104 : 32), 32)
}

/** Along the top: a chip per player in their colour with their score, the one up raised and ringed. */
function playerStrip(s) {
  hud.scoreboard = true
  const rs = Math.min(ts(), 1.2)
  const seats = state.seats
  const chips = seats.map((o) => {
    const up = o === s
    const r = Math.round((up ? 19 : 15) * rs)
    const name = o.name.slice(0, 9)
    const nameFont = rubik((up ? 19 : 16) * rs)
    const scoreFont = rubik(14 * rs, 500)
    ctx.font = nameFont
    const tw = Math.max(ctx.measureText(name).width, (ctx.font = scoreFont, ctx.measureText(scoreText(o)).width))
    return { o, up, r, name, nameFont, scoreFont, w: 8 + 2 * r + 10 + tw + 18, h: 2 * r + 14 }
  })
  const gap = 10
  let x = W / 2 - (chips.reduce((a, c) => a + c.w, 0) + gap * (chips.length - 1)) / 2
  hud.strip = chips.map((c) => c.name)
  const b = state.banner
  for (const c of chips) {
    const y = 18 + (c.up ? 6 : 0)
    panel(x, y + 5, c.w, c.h, c.h / 2, 'rgba(5,14,33,0.35)')
    if (c.up) panel(x - 3, y - 3, c.w + 6, c.h + 6, c.h / 2 + 3, GOLD)
    panel(x, y, c.w, c.h, c.h / 2, c.up ? 'rgba(15,33,71,0.95)' : 'rgba(15,33,71,0.78)')
    dot(x + 8 + c.r, y + c.h / 2, c.r + 2, '#ffffff')
    dot(x + 8 + c.r, y + c.h / 2, c.r, c.o.color)
    plain(c.name[0].toUpperCase(), x + 8 + c.r, y + c.h / 2 + 2, lilita(c.r * 1.1), '#ffffff')
    const tx = x + 8 + 2 * c.r + 10
    plain(c.name, tx, y + c.h / 2 - 8 * rs, c.nameFont, connected(c.o) ? INK : QUIET, 'left')
    plain(scoreText(c.o), tx, y + c.h / 2 + 11 * rs, c.scoreFont, c.up ? GOLD : QUIET, 'left')
    // Points just won pop up beside the chip.
    if (c.up && b?.points && b.t < 2.4) {
      const pop = 1 + Math.max(0, 0.25 - b.t) * 2
      ctx.save()
      ctx.globalAlpha = clamp(1 - (b.t - 1.8) / 0.6, 0, 1)
      ctx.translate(x + c.w + 30, y + c.h / 2 - Math.min(b.t, 0.4) * 20)
      ctx.scale(pop, pop)
      text(`+${b.points}`, 0, 2, lilita(30 * rs), LIME)
      ctx.restore()
    }
    x += c.w + gap
  }
}

/** A colour darker (k = 0..1 toward black), for a ribbon's shadow and tails. */
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v) => Math.round(v * (1 - k))
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`
}

/** The moment: a ribbon in the shot's colour that bounces in, its numbers as chips under it, then fades. */
function drawBanner(b) {
  const t = b.t
  const fade = clamp(1 - (t - 2.4) / 0.6, 0, 1)
  if (fade <= 0) return
  // A bounce: overshoot, settle.
  const pop = t < 0.35 ? 0.6 + (t / 0.35) * 0.55 : 1 + Math.max(0, 0.15 - (t - 0.35)) * 1
  const rs = Math.min(ts(), 1.2)
  const size = (b.text.length > 10 ? 58 : 80) * rs
  const font = lilita(size)
  ctx.font = font
  const tw = ctx.measureText(b.text).width
  const rw = tw + 110
  const rh = size * 1.18
  const fill = b.color?.startsWith('#') ? b.color : GOLD
  ctx.save()
  ctx.globalAlpha = fade
  ctx.translate(W / 2, 256 + DY)
  ctx.scale(pop, pop)
  hud.banner = b.text
  ctx.save()
  ctx.rotate(-0.045)
  // The tails, folded behind.
  ctx.fillStyle = shade(fill, 0.28)
  for (const side of [-1, 1]) {
    const ex = side * (rw / 2 + 36)
    const ix = side * (rw / 2 - 14)
    ctx.beginPath()
    ctx.moveTo(ix, -rh * 0.28)
    ctx.lineTo(ex, -rh * 0.28)
    ctx.lineTo(ex - side * 18, rh * 0.06)
    ctx.lineTo(ex, rh * 0.4)
    ctx.lineTo(ix, rh * 0.4)
    ctx.closePath()
    ctx.fill()
  }
  panel(-rw / 2, -rh / 2 + 9, rw, rh, 20, shade(fill, 0.4))
  panel(-rw / 2 - 4, -rh / 2 - 4, rw + 8, rh + 8, 23, '#ffffff')
  panel(-rw / 2, -rh / 2, rw, rh, 20, fill)
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 9 * rs
  ctx.strokeStyle = shade(fill, 0.62)
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.strokeText(b.text, 0, 4)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(b.text, 0, 4)
  ctx.restore()
  // Under it, the numbers that matter as chips (the carry in gold), or its one line.
  const chips = b.chips ?? (b.sub ? [{ text: b.sub }] : [])
  const cf = rubik(22 * rs, 800)
  ctx.font = cf
  const widths = chips.map((c) => ctx.measureText(c.text).width + 32)
  let cx = -(widths.reduce((a, w) => a + w, 0) + 12 * (chips.length - 1)) / 2
  const cy = rh / 2 + 22
  chips.forEach((c, i) => {
    panel(cx, cy + 4, widths[i], 42, 21, 'rgba(5,14,33,0.3)')
    panel(cx, cy, widths[i], 42, 21, c.gold ? GOLD : 'rgba(15,33,71,0.92)')
    plain(c.text, cx + widths[i] / 2, cy + 22, cf, c.gold ? '#0b1a36' : INK)
    cx += widths[i] + 12
  })
  ctx.restore()
}

/** Top left: the hole (or ball) badge, when there's a hole, ball or stroke to count. */
function holeBadge(s) {
  let num
  let title
  let sub
  if (isCourse()) [num, title, sub] = [String(state.hole + 1), `Par ${hole().par}`, s.done ? 'Holed' : `Stroke ${s.strokes + 1}`]
  else if (isMini()) [num, title, sub] = [String(state.hole + 1), `${miniHole().name} · par ${miniHole().par}`, s.done ? 'Holed' : `Stroke ${s.strokes + 1}`]
  else if (isPutts()) [num, title, sub] = [String(state.hole + 1), `Hole ${state.hole + 1} of ${PT.holes}`, s.done ? 'Holed' : `Putt ${s.strokes + 1}`]
  else if (isTargets()) {
    // The ball being played counts from the address until it's scored (finishShot records it).
    const ball = Math.min(TUNING.targets.balls, s.shots.length + (state.phase === 'aim' || state.phase === 'meter' || state.phase === 'flight' ? 1 : 0))
    const g = state.phase === 'result' ? null : calledGreen(s)
    ;[num, title, sub] = [String(ball), `Ball ${ball} of ${TUNING.targets.balls}`, g ? `Go for the ${calledText(g)}` : 'Target challenge']
    hud.called = g ? calledText(g) : null
  } else return
  hud.badge = title
  // A navy card: the num in a gold disc, the title, and the line under it.
  const rs = Math.min(ts(), 1.2)
  const titleFont = lilita(28 * rs)
  const subFont = rubik(16 * rs)
  ctx.font = titleFont
  const tw = ctx.measureText(title).width
  ctx.font = subFont
  const sw = ctx.measureText(sub).width
  const r = Math.round(26 * rs)
  const h = 2 * r + 28
  const w = 14 + 2 * r + 14 + Math.max(tw, sw) + 26
  panel(28, 28, w, h, 22, 'rgba(5,14,33,0.35)')
  panel(28, 22, w, h, 22, 'rgba(15,33,71,0.92)')
  dot(42 + r, 22 + h / 2, r, GOLD)
  plain(num, 42 + r, 22 + h / 2 + 2, lilita(30 * rs), '#0b1a36')
  plain(title, 42 + 2 * r + 14, 22 + h / 2 - 10 * rs, titleFont, INK, 'left')
  plain(sub, 42 + 2 * r + 14, 22 + h / 2 + 17 * rs, subFont, QUIET, 'left')
}

/**
 * The power the shot has so far, for the shot panel's arc: { v, mark } with v from 0 to
 * TUNING.swing.maxPower (1 is a full swing), the phone's live backswing or the meter's.
 */
function shotPower(s) {
  if (s.kind === 'phone') {
    const inp = party.inputs[s.id] ?? {}
    if (!inp.a) return { v: 0 }
    const sw = party.public.swing ?? {}
    const down = inp.swp === 'down' || inp.swp === 'done'
    const v = clamp((Number(down ? inp.bk : inp.sw) || 0) / (sw.backFull || 200), 0, 1)
    return { v, mark: isPutting() ? (party.views?.[s.id]?.puttMark ?? null) : null, live: true }
  }
  if (state.phase === 'meter' && state.meter) return { v: Math.max(0, state.meter.stage === 'power' ? state.meter.v : state.meter.power), live: true }
  return { v: 0 }
}

/** Bottom right: the shot panel: the club, how far it carries (or the putt's read), the clubs as pips, and the power arc. */
function clubCard(s) {
  const putting = isPutting()
  const club = CLUBS[s.club]
  const short = putting ? 'PT' : club.short
  const name = putting ? 'Putter' : club.name
  const line = putting ? (s.ball && s.cup ? puttRead(s) : '') : sandCarry(s, club) < 1 ? `${Math.round(club.carry * sandCarry(s, club))} yd from sand` : inSand(s) ? `${club.carry} yd · good from sand` : `${club.carry} yd carry`
  const aim = putting ? Math.round(s.paim * 2) / 2 : Math.round(s.aim)
  const aimText = aim ? `aim ${Math.abs(aim)}° ${aim > 0 ? 'right' : 'left'}` : ''
  hud.club = `${short} ${name}`
  const rs = Math.min(ts(), 1.2)
  const nameFont = lilita(28 * rs)
  const lineFont = rubik(18 * rs)
  const aimFont = rubik(15 * rs, 500)
  ctx.font = nameFont
  let tw = ctx.measureText(name).width
  ctx.font = lineFont
  tw = Math.max(tw, ctx.measureText(line).width)
  ctx.font = aimFont
  tw = Math.max(tw, aimText ? ctx.measureText(aimText).width : 0, putting ? 0 : CLUBS.length * 26)
  const sq = Math.round(76 * rs)
  const h = sq + 28
  const arcW = Math.round(124 * rs)
  const w = 14 + sq + 16 + tw + 14 + arcW + 10
  const x = W - 28 - w
  // Above the touch buttons' row when there are touch buttons (layout()).
  const y = (input.mode === 'touch' || input.mode === 'mouse') && s.kind !== 'phone' ? TOUCH.clubL.y - 40 - h : H - 28 - h
  hud.clubCard = { x, y, w, h }
  panel(x, y + 6, w, h, 24, 'rgba(5,14,33,0.35)')
  panel(x, y, w, h, 24, 'rgba(15,33,71,0.92)')
  panel(x + 14, y + 14, sq, sq, 18, INK)
  plain(short, x + 14 + sq / 2, y + 14 + sq / 2 + 2, fitFont(lilita, 36 * rs, sq - 12, short), '#0b1a36')
  const tx = x + 14 + sq + 16
  plain(name, tx, y + h / 2 - 22 * rs, nameFont, INK, 'left')
  plain(line, tx, y + h / 2 + 6 * rs, lineFont, GOLD, 'left')
  if (aimText) plain(aimText, tx, y + h / 2 + 30 * rs, aimFont, QUIET, 'left')
  else if (!putting) {
    // Which club of the bag, as pips: the one in hand gold.
    CLUBS.forEach((c, i) => panel(tx + i * 26, y + h / 2 + 26 * rs, 22, 8, 4, i === s.club ? GOLD : 'rgba(255,255,255,0.22)'))
  }
  // The power arc: a half ring that fills as the backswing (or the meter) builds power, lime at
  // full, a white tick at full (and at the putt's pace mark with the help).
  const p = shotPower(s)
  const max = TUNING.swing.maxPower
  const cx = x + w - 10 - arcW / 2
  const cy = y + h / 2 + 22 * rs
  const R = arcW / 2 - 12
  hud.power = p.v
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineWidth = 15 * rs
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.beginPath()
  ctx.arc(cx, cy, R, Math.PI, 0)
  ctx.stroke()
  if (p.v > 0.01) {
    ctx.strokeStyle = p.v >= 0.98 && p.v <= 1.05 ? LIME : p.v > 1.05 ? PINK : GOLD
    ctx.beginPath()
    ctx.arc(cx, cy, R, Math.PI, Math.PI + Math.PI * Math.min(1, p.v / max))
    ctx.stroke()
  }
  const tick = (k, color) => {
    const a = Math.PI + Math.PI * Math.min(1, k / max)
    ctx.strokeStyle = color
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * (R - 11 * rs), cy + Math.sin(a) * (R - 11 * rs))
    ctx.lineTo(cx + Math.cos(a) * (R + 11 * rs), cy + Math.sin(a) * (R + 11 * rs))
    ctx.stroke()
  }
  tick(1, INK)
  if (p.mark != null) tick(Math.min(1, p.mark), LIME)
  ctx.restore()
  plain(p.live ? `${Math.round(p.v * 100)}%` : '—', cx, cy - 12 * rs, lilita(26 * rs), INK)
  plain('POWER', cx, cy + 8 * rs, rubik(11 * rs, 500), QUIET)
}

/** A tag over the golfer's head: who's up. */
function nameTag(s) {
  const p = view.headOf(s.look.id)
  if (!p || p.y < 40 || p.y > H - 40 || p.x < 40 || p.x > W - 40) return
  hud.nameTag = s.name
  const font = rubik(18 * Math.min(ts(), 1.2), 800)
  // The player's level after the name (Easy / Pro; Normal has none).
  const tag = levelTag(s, 0, 0, 14, { draw: false })
  ctx.font = font
  const nw = ctx.measureText(s.name).width
  const w = nw + 24 + (tag ? tag + 8 : 0)
  const y = Math.max(12, p.y - 34) // close up, the head can be near the top: keep the tag on screen
  panel(p.x - w / 2, y, w, 30, 12, s.color)
  ctx.fillStyle = s.color
  ctx.beginPath()
  ctx.moveTo(p.x - 7, y + 29)
  ctx.lineTo(p.x + 7, y + 29)
  ctx.lineTo(p.x, y + 37)
  ctx.fill()
  plain(s.name, p.x - w / 2 + 12 + nw / 2, y + 16, font, '#0b1a36')
  if (tag) levelTag(s, p.x - w / 2 + 12 + nw + 8, y + 15, 14, { dark: true })
}

/** Over the flag: how far it is (yards on the course, feet on the green). */
/**
 * Target challenge: over the called green's flag, a gold tag with its distance and multiplier
 * (riding the top edge when the flag's top is off screen), so it's clear which one to go for.
 */
function targetTag(s) {
  const g = calledGreen(s)
  if (!g) return
  const p = view.targetTop(calledFor(s))
  if (!p || p.x < 60 || p.x > W - 60 || p.y > H - 80) return
  const words = `${g.yards} yd`
  const mult = `×${g.mult}`
  hud.targetTag = `${words} ${mult}`
  const rs = Math.min(ts(), 1.2)
  const font = lilita(26 * rs)
  const mFont = rubik(18 * rs, 800)
  ctx.font = font
  const ww = ctx.measureText(words).width
  ctx.font = mFont
  const mw = ctx.measureText(mult).width + 16
  const w = ww + mw + 36
  const y = Math.max(12, p.y - 50)
  panel(p.x - w / 2, y, w, 40, 14, GOLD)
  ctx.fillStyle = GOLD
  ctx.beginPath()
  ctx.moveTo(p.x - 9, y + 40)
  ctx.lineTo(p.x + 9, y + 40)
  ctx.lineTo(p.x, y + 51)
  ctx.fill()
  plain(words, p.x - w / 2 + 14 + ww / 2, y + 22, font, NAVY)
  panel(p.x + w / 2 - 12 - mw, y + 8, mw, 24, 12, NAVY)
  plain(mult, p.x + w / 2 - 12 - mw / 2, y + 21, mFont, g.color)
}
function pinTag(s) {
  if (!s.ball || !s.cup) return
  const p = view.flagTop()
  // Close to the green the flag's top can be above the screen: the tag then rides the top edge.
  if (!p || p.y > H - 80 || p.x < 60 || p.x > W - 60) return
  const putting = isPutting()
  const ft = putting ? readPutt(s.ball, s.cup, greenOf()).feet : 0
  const words = putting ? `${ft < 10 ? ft.toFixed(1) : Math.round(ft)} ft` : `${Math.round(yardsToPin(s.ball, s.cup))} yd`
  hud.pinTag = words
  const font = lilita(26 * Math.min(ts(), 1.2))
  ctx.font = font
  const w = ctx.measureText(words).width + 28
  const y = Math.max(12, p.y - 46)
  panel(p.x - w / 2, y, w, 38, 14, 'rgba(11,26,54,0.8)')
  ctx.fillStyle = 'rgba(11,26,54,0.8)'
  ctx.beginPath()
  ctx.moveTo(p.x - 8, y + 38)
  ctx.lineTo(p.x + 8, y + 38)
  ctx.lineTo(p.x, y + 48)
  ctx.fill()
  plain(words, p.x, y + 21, font, INK)
}

const TIPS = [
  ['Give yourself room', 'Keep a full swing clear of people, pets, the TV and lamps.', TEAL, 'room'],
  ['Hold on tight', 'Both hands on the phone all the way through. A wrist strap helps.', PINK, 'grip'],
  ['Smooth beats hard', 'A smooth swing reads as well as a wild one. Never let go.', LIME, 'smooth']
]
const LEVEL_COLOR = { easy: LIME, normal: TEAL, pro: PINK }
const NAVY = '#0b1a36'
const CREAM = '#fff4dc'
/** The Line-up's blocks as drawn this frame (screen space), for the tests: { header, tips, cards, say, start }. */
let lineupLayout = null
/** Words wrapped into at most `lines` lines of width: the font shrinks (to 60%) until they fit. */
function fitWrap(make, px, width, lines, str) {
  for (let size = Math.round(px); ; size--) {
    const out = wrapLines(str, width, make(size))
    const widest = Math.max(...out.map((l) => ctx.measureText(l).width))
    if ((out.length <= lines && widest <= width) || size <= px * 0.6) {
      if (out.length > lines || widest > width) overflow.push([str, Math.round(widest), Math.round(width)])
      return { font: make(size), lines: out.slice(0, lines), size }
    }
  }
}
/** What the Line-up asks everyone to do, in one line. */
function lineupSay(solo) {
  if (solo) return 'Pick your level, then start'
  const waiting = notReady()
  if (!waiting.length) return 'Everyone’s ready!'
  const names = waiting.map((x) => x.name)
  const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.length} players`
  const phones = waiting.some((x) => x.kind === 'phone')
  const pads = waiting.some((x) => x.kind === 'local')
  const how = phones && pads ? 'tap I’m ready, or press ' + input.label('a') : phones ? 'tap I’m ready on your phone' : 'press ' + input.label('a')
  return `Waiting for ${who}: pick a level, then ${how}`
}
/**
 * The Line-up, before the first swing of every game, top to bottom: what's being played; the
 * safety tips (in full on a party's first game, as three short reminders after that, none when no
 * phone swings); a card per player with their level and whether they're ready; one line saying who
 * the game is waiting for; and the one gold button that starts it. No two of them overlap, at any
 * player count or text size (`lineupLayout`, checked by the tests).
 */
function drawLineup() {
  veil(0.3)
  ctx.save()
  ctx.translate(0, DY)
  const solo = state.seats[0]?.kind === 'tv'
  const phones = state.seats.some((x) => x.kind === 'phone')
  const M = 36 // margin from the screen's edges
  const L = (lineupLayout = { cards: [], tips: null, arrows: [] })
  const box = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y + DY), w: Math.round(w), h: Math.round(h) })

  // What we're playing: Line-up on top, the game in a cream pill under it.
  const game = MODES.find((m) => m.value === state.mode)?.title ?? ''
  text('Line-up', W / 2, 54, fitFont(head, 52, W - 2 * M, 'Line-up'), GOLD)
  const gameFont = fitFont((px) => rubik(px, 700), 22 * Math.min(ts(), 1.25), W - 2 * M - 40, game)
  ctx.font = gameFont
  const gw = ctx.measureText(game).width + 40
  panel(W / 2 - gw / 2, 84, gw, 38, 19, CREAM)
  plain(game, W / 2, 104, gameFont, NAVY)
  L.header = box(W / 2 - gw / 2, 30, gw, 92)
  let y = 140

  // The safety tips: in full the first time in a party, then three short reminders.
  if (phones) {
    const gap = 16
    const tw = (W - 2 * M - 2 * gap) / 3
    const th = state.tipsGame ? 136 : 56
    // The three lines share one size: the largest at which each fits in two lines.
    const lineSize = Math.min(...TIPS.map(([, line]) => fitWrap((px) => rubik(px, 500), 20 * Math.min(ts(), 1.25), tw - 40, 2, line).size))
    TIPS.forEach(([title, line, color, icon], i) => {
      const x = M + i * (tw + gap)
      if (state.tipsGame) {
        panel(x, y, tw, th, 22, CREAM)
        tipIcon(icon, color, x + 44, y + 42, 26)
        plain(title, x + 82, y + 42, fitFont((px) => rubik(px, 800), 24 * Math.min(ts(), 1.25), tw - 98, title), NAVY, 'left')
        const w = fitWrap((px) => rubik(px, 500), lineSize, tw - 40, 2, line)
        w.lines.forEach((l, k) => plain(l, x + 20, y + 86 + k * Math.round(w.size * 1.3), w.font, '#3a4a68', 'left'))
      } else {
        panel(x, y, tw, th, 28, 'rgba(11,26,54,0.86)')
        tipIcon(icon, color, x + 30, y + th / 2, 18)
        text(title, x + 58, y + th / 2, fitFont((px) => rubik(px, 700), 22 * Math.min(ts(), 1.25), tw - 74, title), INK, 'left')
      }
    })
    L.tips = { ...box(M, y, W - 2 * M, th), full: state.tipsGame }
    y += th + 20
  }

  // A card per player: colour and name, the level as a big pill (‹ › when this machine changes
  // it), what the level does, and a status bar: Ready in lime, or what they still have to do.
  const n = state.seats.length
  const gap = 16
  const cw = Math.min(300, (W - 2 * M - (n - 1) * gap) / n)
  const ch = 236
  const x0 = W / 2 - (n * cw + (n - 1) * gap) / 2
  const rs = Math.min(ts(), 1.25)
  state.seats.forEach((x, i) => {
    const cx = x0 + i * (cw + gap)
    const lv = levelOf(x.level)
    const ready = state.ready.has(x.id) || (solo && x.kind === 'tv')
    const here = connected(x)
    const ours = x.kind === 'tv' || x.kind === 'local' // changed with ◀ ▶ on this machine
    panel(cx, y, cw, ch, 24, 'rgba(11,26,54,0.9)')
    if (ready && !solo) {
      ctx.strokeStyle = LIME
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.roundRect(cx + 2, y + 2, cw - 4, ch - 4, 22)
      ctx.stroke()
    }
    ctx.save()
    ctx.globalAlpha = here ? 1 : 0.45
    // Colour disc with the initial, and the name.
    dot(cx + 34, y + 36, 18, x.color)
    plain(x.name.slice(0, 1).toUpperCase(), cx + 34, y + 37, rubik(20, 800), NAVY)
    text(x.name, cx + 62, y + 37, fitFont((px) => rubik(px, 800), 26 * rs, cw - 78, x.name), INK, 'left')
    // The level pill.
    const px = cx + 16
    const pw = cw - 32
    panel(px, y + 66, pw, 54, 27, LEVEL_COLOR[lv.id])
    plain(lv.label, cx + cw / 2, y + 95, fitFont(head, 32 * rs, pw - (ours ? 84 : 24), lv.label), NAVY)
    if (ours) {
      plain('‹', px + 24, y + 91, rubik(34, 800), NAVY)
      plain('›', px + pw - 24, y + 91, rubik(34, 800), NAVY)
      // A click or tap on either end changes it too (playing on this screen with a mouse or touch).
      if (x.kind === 'tv') L.arrows.push({ d: -1, ...box(px, y + 66, 54, 54) }, { d: 1, ...box(px + pw - 54, y + 66, 54, 54) })
    }
    const sub = fitWrap((px) => rubik(px, 500), 18 * rs, cw - 28, 2, lv.sub)
    sub.lines.forEach((l, k) => text(l, cx + cw / 2, y + 142 + k * Math.round(sub.size * 1.25), sub.font, QUIET))
    // Status.
    const status = !here ? 'Away' : solo ? (input.mode === 'mouse' || input.mode === 'touch' ? '‹ › to change' : '◀ ▶ to change') : ready ? '✓ Ready' : x.kind === 'phone' ? 'Picking on their phone' : `${input.label('a')} when ready`
    const sy = y + ch - 54
    panel(cx + 16, sy, cw - 32, 38, 19, ready && !solo ? LIME : 'rgba(255,255,255,0.1)')
    const sFont = fitFont((px) => rubik(px, 700), 19 * rs, cw - 56, status)
    if (ready && !solo) plain(status, cx + cw / 2, sy + 20, sFont, NAVY)
    else text(status, cx + cw / 2, sy + 20, sFont, solo ? GOLD : QUIET)
    ctx.restore()
    L.cards.push({ ...box(cx, y, cw, ch), name: x.name, level: lv.id, ready, status })
  })

  // How it starts: one gold button on the bottom edge (a press on A works too), with the line
  // above it saying who we're waiting for. While the tips are up it fills as they're read.
  const early = solo || !state.tipsGame || state.lineupTime > TUNING.safetyMin
  const pointer = input.mode === 'mouse' || input.mode === 'touch'
  const label = solo ? 'Start' : 'Start now'
  const key = pointer ? '' : input.label('a')
  const bFont = rubik(26 * Math.min(ts(), 1.15), 800)
  const kFont = rubik(20 * Math.min(ts(), 1.15), 800)
  ctx.font = bFont
  const lw = ctx.measureText(label).width
  ctx.font = kFont
  const kw = key ? ctx.measureText(key).width + 24 : 0
  const bw = Math.round(Math.max(220, lw + kw + (key ? 14 : 0) + 64))
  const bh = 64
  const by = MIN_H - M - bh
  Object.assign(SAFETY_OK, { x: Math.round(W / 2 - bw / 2), y: by + DY, w: bw, h: bh })
  const bx = W / 2 - bw / 2
  panel(bx, by, bw, bh, 32, early ? GOLD : 'rgba(255,210,63,0.35)')
  if (!early) {
    // Filling up while the tips can be read.
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(bx, by, bw, bh, 32)
    ctx.clip()
    ctx.fillStyle = GOLD
    ctx.fillRect(bx, by, (bw * state.lineupTime) / TUNING.safetyMin, bh)
    ctx.restore()
  }
  let lx = W / 2 - (lw + kw + (key ? 14 : 0)) / 2
  if (key) {
    panel(lx, by + 15, kw, 34, 10, NAVY)
    plain(key, lx + kw / 2, by + 33, kFont, GOLD)
    lx += kw + 14
  }
  plain(label, lx, by + 33, bFont, NAVY, 'left')
  L.start = { ...box(bx, by, bw, bh), ready: early, label: key ? `${key} ${label}` : label }
  // Who we're waiting for, on a navy pill above the button.
  const say = lineupSay(solo)
  const sayFont = fitFont((px) => rubik(px, 700), 22 * Math.min(ts(), 1.25), W - 2 * M - 40, say)
  ctx.font = sayFont
  const sw = ctx.measureText(say).width + 40
  const sh = 44
  const syy = by - 14 - sh
  panel(W / 2 - sw / 2, syy, sw, sh, 22, 'rgba(11,26,54,0.86)')
  text(say, W / 2, syy + 23, sayFont, notReady().length || solo ? INK : LIME)
  L.say = { ...box(W / 2 - sw / 2, syy, sw, sh), text: say }
  ctx.restore()
}
/** A tip's icon: its glyph on a disc in its colour. */
function tipIcon(kind, color, x, y, r) {
  dot(x, y, r, color)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(r / 34, r / 34)
  ctx.translate(-x, -y)
  safetyIcon(kind, x, y)
  ctx.restore()
}
/** Simple glyphs for the tips: arms out, two hands on a phone, a smooth arc. */
function safetyIcon(kind, x, y) {
  ctx.save()
  ctx.strokeStyle = '#0b1a36'
  ctx.fillStyle = '#0b1a36'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  if (kind === 'room') {
    ctx.arc(x, y - 12, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x, y - 4)
    ctx.lineTo(x, y + 12)
    ctx.moveTo(x - 18, y)
    ctx.lineTo(x + 18, y)
    ctx.moveTo(x, y + 12)
    ctx.lineTo(x - 8, y + 22)
    ctx.moveTo(x, y + 12)
    ctx.lineTo(x + 8, y + 22)
    ctx.stroke()
  } else if (kind === 'grip') {
    ctx.roundRect(x - 8, y - 18, 16, 30, 4)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x - 9, y + 6, 7, 0, Math.PI * 2)
    ctx.arc(x + 9, y + 6, 7, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // A smooth swing arc, with the ball at the end of it.
    ctx.arc(x, y - 14, 22, Math.PI * 0.15, Math.PI * 0.85)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x + 19, y - 3, 5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
/** Text wrapped to a width, left aligned. */
/** str broken into lines no wider than width in font. */
function wrapLines(str, width, font) {
  ctx.font = font
  const lines = []
  let line = ''
  for (const w of str.split(' ')) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width > width && line) {
      lines.push(line)
      line = w
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}
function wrap(str, x, y, width, font, color, draw = text, lh = 28) {
  wrapLines(str, width, font).forEach((line, i) => draw(line, x, y + i * lh, font, color, 'left'))
}

/**
 * The how-to (or what's blocking the shot), in a pill at the bottom middle: off the golfer and the
 * ball, between the club card and the scores. Called inside drawHud's DY shift; it sits on the real
 * bottom edge (above the touch buttons' row when there are touch buttons).
 */
/** The how-to: a card over the shot panel, right-aligned with it (drawn in the DY-shifted space). */
function hintPill(main, sub = '') {
  const rs = Math.min(ts(), 1.2)
  const room = Math.min(W - 2 * 28, 760)
  const mainFont = fitFont((px) => rubik(px, 800), 21 * rs, room - 36, main)
  const subFont = fitFont((px) => rubik(px, 500), 16 * rs, room - 36, sub)
  ctx.font = mainFont
  let w = ctx.measureText(main).width
  if (sub) {
    ctx.font = subFont
    w = Math.max(w, ctx.measureText(sub).width)
  }
  w += 36
  const h = Math.round((sub ? 64 : 44) * rs)
  const above = hud.clubCard ? hud.clubCard.y - 12 : H - 28
  const y = above - h - DY
  const x = W - 28 - w
  hud.hintPill = { x, y: y + DY, h, w }
  panel(x, y + 4, w, h, 18, 'rgba(5,14,33,0.3)')
  panel(x, y, w, h, 18, 'rgba(15,33,71,0.88)')
  if (sub) {
    plain(main, x + 18, y + h / 2 - 11 * rs, mainFont, GOLD, 'left')
    plain(sub, x + 18, y + h / 2 + 14 * rs, subFont, INK, 'left')
  } else plain(main, x + 18, y + h / 2 + 1, mainFont, GOLD, 'left')
}

function drawAimHelp(s) {
  const touchUi = input.mode === 'touch' || input.mode === 'mouse'
  const told = hint(hintKind(s))
  if (s.kind === 'phone') {
    const inp = party.inputs[s.id] ?? {}
    const st = inp.st
    const putting = isPutting()
    // What blocks the shot is always said; how to swing only as a hint (hint()).
    const blocked = !state.safe.has(s.id) ? 'Read the safety card on your phone first' : st === 'ask' ? 'Tap "Allow motion" on your phone' : st !== 'on' && st !== 'touch' ? 'Waiting for the phone’s sensors…' : ''
    if (blocked) hintPill(blocked)
    else if (told && !inp.a) {
      hud.hint = true
      hintPill(
        st === 'touch' ? 'Pull down on your phone’s pad, then flick up' : putting ? 'Hold SET on your phone and putt' : 'Hold SET on your phone and swing',
        st === 'touch' ? 'No motion sensors on this phone: the pad swings for you' : putting ? 'The backstroke sets how far it rolls' : 'Your backswing fills the bar; swing through to deliver it',
      )
    }
    // The live swing fills the shot panel's power arc (clubCard).
  } else if (state.phase === 'aim' && told) {
    hud.hint = true
    if (touchUi) hintPill(isPutting() ? 'Pull down on the green, then flick up to putt' : 'Pull down on the course, then flick up to swing', isPutting() ? 'A longer flick rolls it further' : 'Flick straight up for a straight shot')
    else if (isPutting()) hintPill(`${input.label('a')} to putt · ${input.stickLabel()} to aim`)
    else hintPill(`${input.label('a')} to swing · ${input.stickLabel()} to aim · ${input.dpadLabel()} ▲▼ club`)
  }
  if (touchUi && s.kind !== 'phone' && state.phase === 'aim') {
    ctx.save()
    ctx.translate(0, -DY) // these sit on the real bottom edge (layout())
    for (const [k, label] of isPutting() ? [['aimL', '◀'], ['aimR', '▶']] : [['aimL', '◀'], ['aimR', '▶'], ['clubL', '−'], ['clubR', '+']]) {
      const r = TOUCH[k]
      panel(r.x, r.y, r.w, r.h, 18)
      text(label, r.x + r.w / 2, r.y + r.h / 2 + 2, body(34), INK)
    }
    text('aim', 120, TOUCH.aimL.y - 14, body(18, 500), QUIET)
    if (!isPutting()) text(CLUBS[s.club].short, W - 198, TOUCH.clubL.y + 38, head(40), GOLD)
    ctx.restore()
  }
  if (state.flick) {
    // The pull: a line from where the finger went down to where it is (pointer space: no offset).
    ctx.save()
    ctx.translate(0, -DY)
    const f = state.flick
    const a = f.pts[0]
    const z = f.pts[f.pts.length - 1]
    ctx.strokeStyle = 'rgba(255,248,236,0.8)'
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(z.x, z.y)
    ctx.stroke()
    ctx.restore()
  }
}

/** The classic three-press meter: up for power, back down to the line for a straight strike. */
function drawMeter() {
  const m = state.meter
  const x = W / 2 - 280
  const y = 600
  const w = 560
  const told = hint(hintKind(seat()))
  hud.hint ||= told
  panel(x - 18, y - (told ? 52 : 18), w + 36, told ? 116 : 82, 18, 'rgba(11,26,54,0.55)')
  if (told) text(m.stage === 'power' ? `Power: ${input.label('a')} to set it` : `${input.label('a')} on the line to strike`, W / 2, y - 26, body(22), INK)
  const max = TUNING.swing.maxPower
  const zero = x + w * 0.2 // the strike line; left of it is late (hook), right of it early
  const px = (v) => zero + (v / max) * (w * 0.8)
  panel(x, y, w, 40, 20, '#0b1a36')
  panel(px(1) - 3, y - 6, 6, 52, 3, 'rgba(255,255,255,0.4)')
  ctx.fillStyle = 'rgba(182,240,74,0.55)'
  const win = lvl(seat()).meter.window // the level's sweet spot
  ctx.fillRect(zero - win * w * 0.8, y, win * 2 * w * 0.8, 40)
  if (m.stage === 'accuracy') panel(zero, y, Math.max(0, px(m.power) - zero), 40, 20, 'rgba(255,210,63,0.45)')
  ctx.fillStyle = INK
  ctx.fillRect(zero - 2, y - 8, 4, 56)
  const v = m.stage === 'power' ? m.v : m.v
  dot(clamp(px(v), x + 10, x + w - 10), y + 20, 18, m.stage === 'power' ? (v > 1 ? PINK : GOLD) : TEAL)
  text('100%', px(1), y + 62, body(18, 500), QUIET)
  // Putting: where the meter rolls it as far as the cup on a flat green.
  const s = seat()
  if (isPutting() && s?.ball && s.cup) {
    // The meter putts on the putt's own bar (puttRange): the cup is where its length falls on it,
    // with the help the help's pace (slope and all), without it the straight distance.
    const k = clamp(puttFlat(s) / puttRange(s), 0, max)
    hud.meterCup = k
    panel(px(k) - 3, y - 6, 6, 52, 3, LIME)
    text('cup', px(k), y - 18, body(16, 500), LIME)
  }
}

/**
 * A slim strip of numbers along the bottom, after a shot: [label, value] pairs. The banner has
 * already said what happened; this is the detail, for those who want it.
 */
function statStrip(pairs, note = '') {
  hud.readout = 'strip'
  const y = 712
  const rs = Math.min(ts(), 1.2)
  const keyFont = rubik(16 * rs, 500)
  const valFont = rubik(20 * rs)
  const gap = 26
  const widths = pairs.map(([k, v]) => {
    ctx.font = keyFont
    const kw = ctx.measureText(k).width
    ctx.font = valFont
    return kw + 8 + ctx.measureText(v).width
  })
  const total = widths.reduce((a, b) => a + b, 0) + gap * (pairs.length - 1)
  const w = Math.min(W - 80, total + 44)
  panel(W / 2 - w / 2, y - 22, w, 44, 22, 'rgba(11,26,54,0.62)')
  let x = W / 2 - total / 2
  pairs.forEach(([k, v], i) => {
    text(k, x, y + 1, keyFont, QUIET, 'left')
    ctx.font = keyFont
    text(v, x + ctx.measureText(k).width + 8, y + 1, valFont, INK, 'left')
    x += widths[i] + gap
  })
  if (note) text(note, W / 2, y - 46, rubik(20 * rs), GOLD)
}

/** After a putt: how far it finished (the banner has the moments: in, lip out, gimme). */
function drawPuttReadout(sh) {
  const i = sh.input
  const from = Math.round(Math.hypot(sh.cup.x - sh.from.x, sh.cup.z - sh.from.z) / FT)
  const left = sh.how.left < 10 ? sh.how.left.toFixed(1) : `${Math.round(sh.how.left)}`
  const pairs = sh.roll.holed ? [['Holed from', `${from} ft`]] : [['Left', `${left} ft`], ['', sh.how.text], ['From', `${from} ft`]]
  // Practice: the stroke too.
  if (state.mode === 'putting' && i.how === 'phone' && i.raw) pairs.push(['Stroke', `${i.raw.back}° back · ${i.raw.speed}°/s`])
  statStrip(pairs.filter(([, v]) => v), i.lazy ? 'Stroke through firmer: your backstroke had more in it' : '')
}

/** After a shot: in practice, the numbers in one strip; elsewhere the banner says it all. */
function drawReadout(sh) {
  const r = sh.result
  const i = sh.input
  const note = i.lazy ? 'Swing through faster: your backswing had more in it' : ''
  if (state.mode !== 'practice') {
    if (note) text(note, W / 2, 690, rubik(20 * Math.min(ts(), 1.2)), GOLD)
    return
  }
  // A phone player's numbers are on their phone: say so, once, small.
  if (i.how === 'phone') {
    hud.readout = 'phone'
    const words = `Face, path, tempo and club speed are on ${sh.seat.name}'s phone`
    const font = rubik(17 * Math.min(ts(), 1.2))
    ctx.font = font
    const w = ctx.measureText(words).width + 36
    panel(W / 2 - w / 2, 708, w, 36, 18, 'rgba(11,26,54,0.6)')
    plain(words, W / 2, 727, font, QUIET)
    if (note) text(note, W / 2, 680, rubik(20 * Math.min(ts(), 1.2)), GOLD)
    return
  }
  const off = Math.abs(r.offline) < 1 ? 'on line' : `${Math.abs(r.offline)} yd ${r.offline > 0 ? 'right' : 'left'}`
  const face = Math.abs(i.face) < 0.5 ? 'square' : `${Math.round(Math.abs(i.face))}° ${i.face > 0 ? 'R' : 'L'}`
  const pairs = [
    ['Total', `${r.total} yd`],
    ['Offline', off],
    ['Power', `${Math.round(i.power * 100)}%${i.mph ? ` · ${i.mph} mph` : ''}`],
    ['Face', face]
  ]
  if (i.how === 'phone') pairs.push(['Path', Math.abs(i.path) < 0.5 ? 'straight' : `${Math.round(Math.abs(i.path))}° ${i.path > 0 ? 'out' : 'in'}`])
  if (i.how === 'phone' && i.raw) pairs.push(['Tempo', `${i.raw.tempo}:1`])
  statStrip(pairs, note)
}

/** Practice: a top-down map of where this session's balls stopped. */
function drawMap() {
  const x = W - 172
  const y = 310
  const w = 140
  const h = 260
  panel(x - 10, y - 10, w + 20, h + 20, 16, 'rgba(11,26,54,0.5)')
  const maxZ = 280 * YD
  const sx = (gx) => x + w / 2 + (gx / (fairwayHalf(maxZ) * 1.6)) * (w / 2)
  const sy = (gz) => y + h - 10 - (gz / maxZ) * (h - 20)
  ctx.fillStyle = 'rgba(95,207,74,0.35)'
  ctx.beginPath()
  ctx.moveTo(sx(-fairwayHalf(0)), sy(0))
  ctx.lineTo(sx(-fairwayHalf(maxZ)), sy(maxZ))
  ctx.lineTo(sx(fairwayHalf(maxZ)), sy(maxZ))
  ctx.lineTo(sx(fairwayHalf(0)), sy(0))
  ctx.fill()
  ctx.font = body(14, 500)
  for (let yd = 50; yd <= 250; yd += 50) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.fillRect(x, sy(yd * YD), w, 1)
    ctx.fillStyle = QUIET
    ctx.textAlign = 'left'
    ctx.fillText(String(yd), x + 2, sy(yd * YD) - 7)
  }
  for (const g of TUNING.targets.greens) dot(sx(g.side * YD), sy(g.yards * YD), 5, g.color)
  // The called target: a gold ring round its dot.
  const cg = state.phase === 'aim' || state.phase === 'meter' || state.phase === 'flight' ? calledGreen(seat()) : null
  if (cg) {
    ctx.strokeStyle = GOLD
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(sx(cg.side * YD), sy(cg.yards * YD), 10, 0, Math.PI * 2)
    ctx.stroke()
    hud.mapCalled = TUNING.targets.greens.indexOf(cg)
  }
  state.recent.forEach((p, i) => {
    // Kept inside the map: a ball far off to the side (in the sea) sits on its edge.
    const px = clamp(sx(p.x), x + 6, x + w - 6)
    const py = clamp(sy(p.z), y + 6, y + h - 6)
    dot(px, py, i === state.recent.length - 1 ? 6 : 4, p.color)
    if (i === state.recent.length - 1) {
      ctx.strokeStyle = INK
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(px, py, 9, 0, Math.PI * 2)
      ctx.stroke()
    }
  })
  dot(sx(0), sy(0), 5, INK)
}

/** The course: the hole from above, turned so it plays up the card, with the pin and everyone's ball. */
const HOLE_MAP = { x: 0, y: 310, w: 140, h: 260, tints: { water: '#2f96d8', sand: '#f1dfa6', bunker: '#f1dfa6', fairway: '#7fd957', green: '#bdf794', fringe: '#9fe676', rough: '#4a9c3f', hill: '#37803a' } }
const holeMaps = new Map()
/** World → card for a hole: the tee near the bottom, the green near the top. */
function holeMapView(H) {
  const { w, h } = HOLE_MAP
  const len = Math.hypot(H.green.x - H.tee.x, H.green.z - H.tee.z)
  const u = { x: (H.green.x - H.tee.x) / len, z: (H.green.z - H.tee.z) / len }
  const k = (h - 56) / len
  return {
    k,
    to: (p) => ({ x: w / 2 + ((p.x - H.tee.x) * u.z - (p.z - H.tee.z) * u.x) * k, y: h - 22 - ((p.x - H.tee.x) * u.x + (p.z - H.tee.z) * u.z) * k }),
    from: (mx, my) => {
      const side = (mx - w / 2) / k
      const along = (h - 22 - my) / k
      return { x: H.tee.x + along * u.x + side * u.z, z: H.tee.z + along * u.z - side * u.x }
    }
  }
}
/** The ground of a hole's card, painted once: what lies where, in little squares. */
function holeMapImage(i) {
  if (holeMaps.has(i)) return holeMaps.get(i)
  const { w, h, tints } = HOLE_MAP
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  const v = holeMapView(HOLES[i])
  const cell = 2
  for (let my = 0; my < h; my += cell) {
    for (let mx = 0; mx < w; mx += cell) {
      const p = v.from(mx + cell / 2, my + cell / 2)
      const lie = lieAt(p.x, p.z)
      g.fillStyle = tints[lie] ?? DEF.lies?.[lie]?.color ?? tints.rough
      g.fillRect(mx, my, cell, cell)
    }
  }
  holeMaps.set(i, c)
  return c
}
function drawHoleMap(s) {
  const { y, w, h } = HOLE_MAP
  const x = W - 172
  const { tee, cup, name } = hole()
  const v = holeMapView(hole())
  const at = (p) => {
    const m = v.to(p)
    return { x: x + clamp(m.x, 6, w - 6), y: y + clamp(m.y, 6, h - 6) }
  }
  panel(x - 10, y - 10, w + 20, h + 20, 16, 'rgba(11,26,54,0.6)')
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, 10)
  ctx.clip()
  ctx.globalAlpha = 0.92
  ctx.drawImage(holeMapImage(state.hole), x, y)
  ctx.restore()
  dot(at(tee).x, at(tee).y, 5, INK)
  // The pin.
  const pin = at(cup)
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(pin.x, pin.y)
  ctx.lineTo(pin.x, pin.y - 16)
  ctx.stroke()
  ctx.fillStyle = PINK
  ctx.beginPath()
  ctx.moveTo(pin.x, pin.y - 16)
  ctx.lineTo(pin.x + 10, pin.y - 12)
  ctx.lineTo(pin.x, pin.y - 8)
  ctx.fill()
  // Everyone's ball (the one up ringed).
  for (const o of state.seats) {
    if (!o.ball || o.done) continue
    const b = at(o.ball)
    ctx.strokeStyle = '#0b1a36'
    ctx.lineWidth = 2
    dot(b.x, b.y, o === s ? 6 : 5, o.color)
    ctx.stroke()
    if (o === s) {
      ctx.strokeStyle = INK
      ctx.beginPath()
      ctx.arc(b.x, b.y, 10, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  text(name, x + w / 2, y + 12, fitFont(rubik, 16, w - 10, name), INK)
}

/** Where the results card, its rows and its buttons sit for n players: one card, centred. */
function resultsLayout(n) {
  const rowsH = n * 78 - 10
  const menuH = overMenu.items.length * 72 - 12
  const h = 122 + rowsH + 28 + menuH + 30
  const top = Math.round((MIN_H - h) / 2) + DY
  return { top, h, rows: top + 122, menu: top + 122 + rowsH + 28 }
}

/** A rounded label: dark words on a bright pill. Returns its width. Drawn leftward from x with align 'right'. */
function pill(str, x, cy, font, fill, align = 'left') {
  ctx.font = font
  const w = Math.ceil(ctx.measureText(str).width) + 24
  const left = align === 'right' ? x - w : x
  panel(left, cy - 15, w, 30, 15, fill)
  plain(str, left + w / 2, cy + 1, font, '#0b1a36')
  return w
}

/** The results: a navy scorecard in the clubhouse rail's style, with the rail's tiles as its buttons. */
function drawResults() {
  veil(0.55)
  // One row per player, whatever was played.
  let kicker = 'Final scores'
  let title
  let rows
  const seat = (r) => state.seats.find((x) => x.id === r.id)
  if (isMini()) {
    kicker = `Round over · ${MINI.length} holes · par ${MINI_PAR}`
    title = MINI_ON ? 'Mini golf' : 'The Boardwalk'
    rows = courseStandings(state.seats).map((r) => {
      const s = seat(r)
      return { s, total: r.total, detail: toPar(r.total, MINI_PAR), good: r.total <= MINI_PAR }
    })
  } else if (isCourse()) {
    kicker = `Round over · ${HOLES.length} holes · par ${COURSE.par}`
    title = `${courseName()} course`
    rows = courseStandings(state.seats).map((r) => {
      const s = seat(r)
      return { s, total: r.total, detail: toPar(r.total), good: r.total <= COURSE.par }
    })
  } else if (isPutts()) {
    title = 'Putting challenge'
    rows = puttStandings(state.seats).map((r) => {
      const s = seat(r)
      const ones = s.card.filter((x) => x === 1).length
      return { s, total: r.total, detail: `${ones} one-putt${ones === 1 ? '' : 's'}` }
    })
  } else {
    title = 'Target challenge'
    rows = standings(state.seats).map((r) => {
      const s = seat(r)
      return { s, total: r.total, detail: `${s.shots.filter((x) => x.called).length}/${s.shots.length} called` }
    })
  }
  const L = resultsLayout(rows.length)
  overMenu.place({ x: W / 2, y: L.menu })
  const cw = 760
  const x = W / 2 - 340
  panel(W / 2 - cw / 2, L.top, cw, L.h, RAIL.radius, 'rgba(11,26,54,0.95)')
  ctx.save()
  ctx.letterSpacing = '3px'
  plain(kicker.toUpperCase(), W / 2, L.top + 36, fitFont(rubik, 15 * Math.min(ts(), 1.2), cw - 80, kicker.toUpperCase()), QUIET)
  ctx.restore()
  plain(title, W / 2, L.top + 80, fitFont(lilita, 50 * Math.min(ts(), 1.2), cw - 80, title), GOLD)
  const rs = Math.min(ts(), 1.2)
  rows.forEach((r, i) => {
    const y = L.rows + i * 78
    const cy = y + 35
    const first = i === 0 && rows.length > 1
    panel(x, y, 680, 68, 20, '#16305a')
    if (first) {
      ctx.strokeStyle = GOLD
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.roundRect(x + 1.5, y + 1.5, 677, 65, 19)
      ctx.stroke()
    }
    plain(`${i + 1}`, x + 38, cy + 1, lilita(34), i === 0 ? GOLD : QUIET)
    dot(x + 84, cy, 15, '#fff8ec')
    dot(x + 84, cy, 12, r.s.color)
    // From the right: the score, then what it was called; the name gets the room that's left.
    plain(`${r.total}`, x + 652, cy + 2, lilita(42), i === 0 ? GOLD : INK, 'right')
    ctx.font = lilita(42)
    let right = x + 652 - Math.max(46, ctx.measureText(`${r.total}`).width) - 18
    const detailFont = rubik(17 * rs)
    if (r.good) right -= pill(r.detail, right, cy, detailFont, LIME, 'right') + 12
    else {
      plain(r.detail, right, cy + 1, detailFont, QUIET, 'right')
      ctx.font = detailFont
      right -= ctx.measureText(r.detail).width + 14
    }
    const bestFont = rubik(14 * rs)
    ctx.font = bestFont
    const bestW = r.s.newBest ? ctx.measureText('New best!').width + 24 + 12 : 0
    const tagW = levelTag(r.s, 0, 0, 15, { draw: false })
    const nameFont = fitFont(rubik, 26 * rs, right - (x + 110) - bestW - (tagW ? tagW + 12 : 0), r.s.name)
    plain(r.s.name, x + 110, cy + 1, nameFont, INK, 'left')
    ctx.font = nameFont
    let after = x + 110 + ctx.measureText(r.s.name).width + 12
    // The player's level (Easy / Pro), then a new best.
    if (tagW) after += levelTag(r.s, after, cy, 15) + 10
    if (r.s.newBest) pill('New best!', after, cy, bestFont, TEAL)
  })
  // The buttons: menu.js handles the input; these are the rail's tiles, gold when selected.
  overMenu.items.forEach((it, i) => {
    const r = overMenu.rect(i)
    const on = it === overMenu.selected
    if (on) panel(r.x, r.y + 6, r.w, r.h, 20, '#c99a12')
    panel(r.x, r.y, r.w, r.h, 20, on ? GOLD : '#16305a')
    plain(it.label, r.x + r.w / 2, r.y + r.h / 2 + 1, fitFont(rubik, 23 * rs, r.w - 40, it.label), on ? '#0b1a36' : INK)
  })
}

function drawDebug() {
  ctx.save()
  ctx.font = '500 16px monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(8, H - 140, 640, 124)
  ctx.fillStyle = '#9fe'
  const s = seat()
  ctx.fillText(`screen ${state.screen} phase ${state.phase} mode ${state.mode} fps ${fps.toFixed(0)} calls ${view.renderer.info.render.calls} tris ${Math.round(view.renderer.info.render.triangles / 1000)}k${view.light ? " light" : ""}`, 16, H - 132)
  ctx.fillText(`party ${party.status} ${party.code ?? ''} seats ${state.seats.length} turn ${s?.name ?? '-'}`, 16, H - 112)
  const inp = s ? party.inputs[s.id] : null
  ctx.fillText(`seat input ${JSON.stringify(inp ?? {}).slice(0, 70)}`, 16, H - 92)
  const m = s ? motion.of(s.id) : null
  if (m) ctx.fillText(`phone ${m.state} ${m.hz} Hz rtt ${Math.round(m.rtt * 1000)} ms`, 16, H - 72)
  const raw = state.shot?.input?.raw
  if (raw) ctx.fillText(`last swing ${JSON.stringify(raw)}`, 16, H - 52)
  ctx.restore()
}

layout()
fit.onResize(layout)

let last = performance.now()
let fps = 60
function frame(now) {
  const dt = Math.min(1 / 20, (now - last) / 1000)
  last = now
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05
  input.update(dt)
  update(dt)
  publish()
  draw(dt)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
