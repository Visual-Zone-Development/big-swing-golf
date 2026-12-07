// The TV side with phones: a fake relay hands the TV a room and lets the test play the phones,
// joining and sending what controller.html sends ({ club }, { shot }). The game is built with
// vite (as the build does) into a temp folder and served from there.
// Run: node --test games/big-swing-golf/tests/
import { distToLine, FAIRWAY_HALF, HOLES } from '../src/course.js'
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { chromium } from 'playwright'
import { build } from 'vite'

const GAME = join(import.meta.dirname, '..')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
let ROOT
let server
let browser
let base

before(async () => {
  ROOT = await mkdtemp(join(tmpdir(), 'big-swing-golf-'))
  await build({ root: GAME, logLevel: 'error', build: { outDir: ROOT, emptyOutDir: true } })
  server = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
    if (path.endsWith('/')) path += 'index.html'
    try {
      const body = await readFile(join(ROOT, path))
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}) })
})

after(async () => {
  await browser?.close()
  server?.close()
  if (ROOT) await rm(ROOT, { recursive: true, force: true })
})

/** The TV, with a relay the test controls: tv.phone(id, name) joins, tv.say(id, data) sends a message from it. */
async function tv({ query = '', launcher = false, pad = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  // A controller plugged into this machine (a standard pad at index 0): window.__padButtons[i] = true holds button i.
  if (pad) {
    await page.addInitScript(() => {
      window.__padButtons = new Array(17).fill(false)
      navigator.getGamepads = () => [{ id: 'Test pad', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(), axes: [0, 0, 0, 0], buttons: window.__padButtons.map((p) => ({ pressed: p, touched: p, value: p ? 1 : 0 })) }]
    })
  }
  // Inside the PushPlay launcher: window.pushplay.quit() goes back to the library (counted here).
  if (launcher) await page.addInitScript(() => (window.pushplay = { quit: () => (window.__quits = (window.__quits ?? 0) + 1) }))
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  let socket
  await page.routeWebSocket(/:5174\//, (ws) => {
    socket = ws
    ws.onMessage((raw) => {
      const msg = JSON.parse(String(raw))
      if (msg.t === 'party-host') ws.send(JSON.stringify({ t: 'party', room: 'TEST', join: 'http://127.0.0.1:5174/j/TEST', resume: 'r', players: [] }))
    })
  })
  await page.goto(base + query)
  await page.waitForFunction(() => window.__game?.state?.screen === 'title')
  // Arcade speed for tests: the ball flies in a blink, and the 3D frame isn't drawn (a software
  // GPU takes a third of a second per frame; the game's own timers run on frame time).
  await page.evaluate(() => {
    window.__game.TUNING.flightSpeed = 40
    window.__game.TUNING.putting.rollSpeed = 40
    window.__game.view.renderer.render = () => {}
  })
  return {
    page,
    errors,
    phone: (id, name) => socket.send(JSON.stringify({ t: 'peer-join', id, name, color: '#ffd23f' })),
    say: (id, data) => socket.send(JSON.stringify({ t: 'msg', from: id, d: { k: 'm', d: data } })),
    input: (id, i) => socket.send(JSON.stringify({ t: 'msg', from: id, d: { k: 'i', i } })),
    state: (fn) => page.evaluate(fn)
  }
}

/**
 * Open a party, let the phones join, start, and the first phone picks the game (t.mode, set by
 * chooseMode; the driving range by default); every phone then taps I'm ready in the Line-up
 * ({ safe } is the older phone page's I'm ready, still understood), unless { ready: false }.
 */
async function startParty(t, phones, { ready = true, ...opts } = {}) {
  await key(t.page, 'Enter') // Play with phones
  await t.page.waitForFunction(() => window.__game.state.screen === 'lobby' && window.__game.party.status === 'open')
  for (const [id, name] of phones) t.phone(id, name)
  await t.page.waitForFunction((n) => window.__game.party.players.length === n, phones.length)
  await key(t.page, 'Enter') // Start
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick' && window.__game.party.public.menu?.title === 'What are we playing?')
  t.say(phones[0][0], { menu: { id: t.mode ?? 'practice' } })
  // The course: then which course (Seaside, unless the test says).
  if (t.mode === 'course') {
    await t.page.waitForFunction(() => window.__game.state.screen === 'coursePick' && window.__game.party.public.menu?.title === 'Which course?')
    // A course, then (when it has more than one way round) how many holes.
    const [course, route] = (t.course ?? 'seaside:front').split(':')
    t.say(phones[0][0], { menu: { id: course } })
    if (course === 'random') await opts.random()
    else if (course !== 'test-flats') {
      await t.page.waitForFunction(() => window.__game.state.screen === 'routePick' && window.__game.party.public.menu?.title === 'How many holes?')
      t.say(phones[0][0], { menu: { id: `${course}:${route}` } })
    }
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing')
  if (!ready) return
  for (const [id] of phones) t.say(id, { safe: true })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
}

/** A controller button (standard mapping: 0 is A) held for a few frames. */
async function padPress(page, i) {
  await page.evaluate((i) => (window.__padButtons[i] = true), i)
  await page.waitForTimeout(80)
  await page.evaluate((i) => (window.__padButtons[i] = false), i)
  await page.waitForTimeout(80)
}

/** A key held for a few frames, as a person presses it. */
async function key(page, k) {
  await page.keyboard.down(k)
  await page.waitForTimeout(60)
  await page.keyboard.up(k)
  await page.waitForTimeout(60)
}

// A full swing: a full backswing (TUNING.swing.backFull.normal, 200°) and a downswing that delivers it.
const SQUARE = { speed: 1050, peak: 1100, face: 0, path: 0, back: 200, tempo: 3, hand: 'R', ms: 0 }

test('a phone picks a club and swings: the ball flies that club’s distance and the phone hears how it went', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']])
  assert.equal(await t.state(() => window.__game.party.views.p1.active), true)
  t.say('p1', { club: 3 }) // 7 iron
  await t.page.waitForFunction(() => window.__game.state.seats[0].club === 3)
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  const shot = await t.state(() => ({ carry: window.__game.state.shot.result.carry, shape: window.__game.state.shot.result.shape, last: window.__game.party.views.p1.last }))
  assert.ok(Math.abs(shot.carry - 155) <= 3, `carried ${shot.carry}`)
  assert.equal(shot.shape, 'Straight!')
  assert.match(shot.last, /yd carry · Straight!/)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('a game starts with the Line-up: the safety tips on a party’s first game, and swinging waits until every phone is ready', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']], { ready: false })
  assert.equal(await t.state(() => window.__game.state.phase), 'lineup')
  assert.equal(await t.state(() => window.__game.party.public.phase), 'lineup')
  assert.equal(await t.state(() => window.__game.party.views.p1.safe), false)
  assert.equal(await t.state(() => window.__game.party.views.p1.tips), true)
  assert.deepEqual(await t.state(() => window.__game.party.public.lineup), [
    { name: 'Ada', color: '#ff8a3d', level: 'normal', ready: false },
    { name: 'Bo', color: '#ff5c8a', level: 'normal', ready: false }
  ])
  t.say('p1', { shot: SQUARE }) // too soon: ignored
  t.say('p1', { ready: true })
  await t.page.waitForFunction(() => window.__game.party.views.p1.ready === true)
  assert.equal(await t.state(() => window.__game.party.views.p1.safe), true, 'I’m ready means the tips were read')
  assert.equal(await t.state(() => window.__game.state.phase), 'lineup', 'started before Bo was ready')
  t.say('p2', { ready: true })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  assert.equal(await t.state(() => window.__game.state.shot), null)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the TV can start anyway once the tips have been up a moment; every new game has the Line-up again, without the tips, and the TV can start it at once', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']], { ready: false })
  await key(t.page, 'Enter') // straight away: too soon to skip
  assert.equal(await t.state(() => window.__game.state.phase), 'lineup')
  await t.page.waitForFunction(() => window.__game.state.lineupTime > window.__game.TUNING.safetyMin)
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  // Ada still sees the tips on her phone until she taps I'm ready.
  assert.equal(await t.state(() => window.__game.party.views.p1.safe), false)
  t.say('p1', { safe: true })
  await t.page.waitForFunction(() => window.__game.party.views.p1.safe === true)
  // Choosing another game starts a new game in the same party: the Line-up again, but no tips.
  await key(t.page, 'Escape')
  await t.page.waitForFunction(() => window.__game.state.screen === 'paused')
  await t.page.evaluate(() => window.__game.pauseMenu.select('pick'))
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  t.say('p1', { menu: { id: 'targets' } })
  await t.page.waitForFunction(() => window.__game.state.mode === 'targets' && window.__game.state.screen === 'playing')
  assert.equal(await t.state(() => window.__game.state.phase), 'lineup')
  assert.equal(await t.state(() => window.__game.party.views.p1.tips), false)
  assert.equal(await t.state(() => window.__game.party.views.p1.ready), false)
  await key(t.page, 'Enter') // the TV starts it at once
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  await t.page.close()
})

test('playing on this screen: the Line-up has no safety tips (nobody swings a phone), and A starts', async () => {
  const t = await tv()
  await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter') // Play on this screen
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await key(t.page, 'Enter') // the driving range
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing')
  assert.equal(await t.state(() => window.__game.state.phase), 'lineup')
  assert.equal(await t.state(() => window.__game.state.tipsGame), false)
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  await t.page.close()
})

/** The Line-up's blocks (header, tips, cards, the waiting line, the button) as drawn, and any text that didn't fit. */
async function lineupBlocks(page) {
  await frames(page)
  return page.evaluate(() => {
    const L = window.__game.lineup
    const blocks = [['header', L.header], ['tips', L.tips], ...L.cards.map((c, i) => [`card ${i + 1}`, c]), ['waiting line', L.say], ['button', L.start]].filter(([, b]) => b)
    return { L, blocks, overflow: window.__game.overflow, W: innerWidth, H: innerHeight }
  })
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('the Line-up never covers its own words: 1 to 4 players, tips in full or short, keys or a mouse, every text size', async () => {
  for (const n of [1, 2, 3, 4]) {
    const t = await tv()
    const phones = [['p1', 'Ada'], ['p2', 'Bo'], ['p3', 'Cass'], ['p4', 'Dmitri']].slice(0, n)
    await startParty(t, phones, { ready: false })
    // Ada says she's ready (alone she'd start the game, so not then).
    const readyOne = n > 1 ? 0 : -1
    if (n > 1) {
      t.say('p1', { ready: true })
      await t.page.waitForFunction(() => window.__game.party.views.p1.ready === true)
    }
    for (const tips of [true, false]) {
      await t.page.evaluate((tips) => (window.__game.state.tipsGame = tips), tips)
      for (const device of ['keys', 'mouse']) {
        if (device === 'mouse') await t.page.mouse.move(200, 300), await t.page.mouse.move(220 + n, 320)
        else await key(t.page, 'ArrowDown')
        for (const size of [1, 1.25, 1.5]) {
          await t.page.evaluate((size) => (window.__game.settings.data.textScale = size), size)
          const { L, blocks, overflow, W, H } = await lineupBlocks(t.page)
          const where = `${n} players, tips ${tips ? 'in full' : 'short'}, ${device}, text ${size}`
          assert.deepEqual(overflow, [], where)
          assert.equal(L.tips.full, tips, where)
          for (const [name, b] of blocks) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, `${name} on screen: ${where}`)
          for (let i = 0; i < blocks.length; i++)
            for (let j = i + 1; j < blocks.length; j++) assert.ok(!overlaps(blocks[i][1], blocks[j][1]), `${blocks[i][0]} overlaps ${blocks[j][0]}: ${where}`)
          // Every card says the player's level and whether they're ready.
          assert.deepEqual(L.cards.map((c) => [c.name, c.level, c.ready, c.status]), phones.map(([, name], i) => [name, 'normal', i === readyOne, i === readyOne ? '✓ Ready' : 'Picking on their phone']), where)
          assert.equal(L.say.text, n === 1 ? 'Waiting for Ada: pick a level, then tap I’m ready on your phone' : n === 2 ? 'Waiting for Bo: pick a level, then tap I’m ready on your phone' : n === 3 ? 'Waiting for Bo and Cass: pick a level, then tap I’m ready on your phone' : 'Waiting for 3 players: pick a level, then tap I’m ready on your phone', where)
          assert.equal(L.start.label, device === 'mouse' ? 'Start now' : 'Space Start now', where)
        }
      }
    }
    assert.deepEqual(t.errors, [])
    await t.page.close()
  }
})

test('the Line-up: the safety tips in full on a party’s first game, as three short reminders after, and the start button fills while they’re read', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']], { ready: false })
  let { L } = await lineupBlocks(t.page)
  assert.equal(L.tips.full, true)
  assert.ok(L.tips.h > 100, 'the full tips have room for a line each')
  assert.equal(L.start.ready, false, 'too soon to start')
  await t.page.waitForFunction(() => window.__game.state.lineupTime > window.__game.TUNING.safetyMin)
  ;({ L } = await lineupBlocks(t.page))
  assert.equal(L.start.ready, true)
  t.say('p1', { ready: true })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  // The next game in the same party: the tips as short reminders, and the button ready at once.
  await key(t.page, 'Escape')
  await t.page.waitForFunction(() => window.__game.state.screen === 'paused')
  await t.page.evaluate(() => window.__game.pauseMenu.select('restart'))
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'lineup')
  ;({ L } = await lineupBlocks(t.page))
  assert.equal(L.tips.full, false)
  assert.ok(L.tips.h < 70, 'short reminders take one slim row')
  assert.equal(L.start.ready, true)
  await t.page.close()
})

test('playing on this screen with a mouse, a click on the level pill’s › or ‹ changes your level, and the Line-up shows no tips', async () => {
  const t = await tv()
  await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter') // Play on this screen
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'lineup')
  await t.page.mouse.move(100, 100)
  await t.page.mouse.move(120, 130)
  let { L } = await lineupBlocks(t.page)
  assert.equal(L.tips, null)
  assert.equal(L.cards[0].status, '‹ › to change')
  const [less, more] = L.arrows
  await t.page.mouse.click(more.x + more.w / 2, more.y + more.h / 2)
  await t.page.waitForFunction(() => window.__game.state.seats[0].level === 'pro')
  await t.page.mouse.click(less.x + less.w / 2, less.y + less.h / 2)
  await t.page.waitForFunction(() => window.__game.state.seats[0].level === 'normal')
  ;({ L } = await lineupBlocks(t.page))
  await t.page.mouse.click(L.start.x + L.start.w / 2, L.start.y + L.start.h / 2)
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  await t.page.close()
})

test('a phone can work the whole pause menu, settings included, without touching the TV', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  t.say('p2', { pause: true }) // anyone's phone, not just whoever is up
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Paused')
  const menu = await t.state(() => window.__game.party.public.menu)
  assert.equal(menu.title, 'Paused')
  assert.deepEqual(menu.items.map((i) => i.id), ['resume', 'level', 'restart', 'pick', 'settings', 'title'])
  // Into Settings, change a value, back out, resume.
  t.say('p2', { menu: { id: 'settings' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'settings')
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Settings')
  const before = await t.state(() => window.__game.settings.data.flipFace)
  t.say('p2', { menu: { id: 'flipFace', step: 1 } })
  await t.page.waitForFunction((b) => window.__game.settings.data.flipFace !== b, before)
  const shown = await t.state(() => window.__game.party.public.menu.items.find((i) => i.id === 'flipFace').value)
  assert.ok(typeof shown === 'string' && shown.length > 0, `shown ${shown}`)
  t.say('p2', { menu: { back: true } })
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Paused')
  t.say('p1', { menu: { id: 'resume' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.party.public.menu === null)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('each player plays as a different bean of the crew, in that bean\u2019s colour, and their phone says which', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo'], ['p3', 'Cy']])
  const seats = await t.state(() => window.__game.state.seats.map((s) => ({ golfer: s.crew.name, color: s.color })))
  assert.deepEqual(seats.map((s) => s.golfer), ['Pip', 'Coral', 'Finn'])
  assert.equal(new Set(seats.map((s) => s.color)).size, 3)
  assert.deepEqual(await t.state(() => window.__game.party.views.p2.golfer), { name: 'Coral', color: seats[1].color })
  // Someone joining mid-game takes the next golfer.
  t.phone('p4', 'Di')
  await t.page.waitForFunction(() => window.__game.state.seats.length === 4)
  assert.equal(await t.state(() => window.__game.state.seats[3].crew.name), 'Bobo')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('an open club face curves the ball right of the aim line', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']])
  t.say('p1', { shot: { ...SQUARE, face: 12 } })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  const r = await t.state(() => window.__game.state.shot.result)
  assert.ok(r.offline > 10, `finished ${r.offline} yd offline`)
  assert.match(r.shape, /fade|slice/i)
  await t.page.close()
})

test('turns pass between phones, and a shot out of turn is ignored', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  t.say('p2', { shot: SQUARE }) // not Bo's turn
  await t.page.waitForTimeout(200)
  assert.equal(await t.state(() => window.__game.state.phase), 'aim')
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  await t.page.waitForTimeout(700)
  await key(t.page, 'Enter') // skip the readout
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  assert.equal(await t.state(() => window.__game.party.public.turnName), 'Bo')
  assert.equal(await t.state(() => window.__game.party.views.p2.active), true)
  assert.equal(await t.state(() => window.__game.party.views.p1.active), false)
  await t.page.close()
})

test('the Target challenge calls a green for every ball: the game picks the club and aims at it, the TV and phones show it, and landing on it scores double', async () => {
  const t = await tv()
  await chooseMode(t, 1)
  // An old free-for-all best stays as it was: called targets keep their own bests.
  await t.page.evaluate(() => (window.__game.save.data.targetsBest.Ada = 999))
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  assert.equal(await t.state(() => window.__game.state.mode), 'targets')
  const order = await t.state(() => window.__game.state.called)
  assert.equal(order.length, 10)
  assert.deepEqual([...new Set(order)].sort(), [0, 1, 2, 3, 4], 'every green is called')
  const seen = { p1: [], p2: [] }
  for (let i = 0; i < 20; i++) {
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
    // What's called, everywhere: the scene's beacon, the hole card, the map, every phone.
    const at = await t.state(() => {
      const g = window.__game
      const s = g.state.seats[g.state.turn]
      const green = g.TUNING.targets.greens[g.state.called[s.shots.length]]
      return { id: s.id, green, ball: s.shots.length, club: g.CLUBS[s.club], aim: s.aim, called: g.party.public.called, line: g.party.public.ballsLeft, hud: g.hud, beacon: g.view.beaconOn() }
    })
    seen[at.id][at.ball] = at.green.yards
    assert.equal(at.called.text, `Go for the ${at.green.yards} yd · ×${at.green.mult} green`)
    assert.ok(at.line.endsWith(`the ${at.green.yards} yd · ×${at.green.mult}`), at.line)
    assert.equal(at.hud.called, `${at.green.yards} yd · ×${at.green.mult}`)
    assert.equal(at.hud.mapCalled, order[at.ball])
    assert.equal(at.beacon, order[at.ball], 'the beacon is over the called green')
    assert.ok(Math.abs(at.aim - (Math.atan2(at.green.side, at.green.yards) * 180) / Math.PI) < 0.01, 'aimed at the called green')
    assert.ok(at.club.carry >= at.green.yards, `${at.club.name} reaches ${at.green.yards}`)
    // A swing with just enough backswing for the distance, square.
    t.say(at.id, { shot: { ...SQUARE, back: Math.round((200 * at.green.yards) / at.club.carry) } })
    await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
    const banner = await t.state(() => window.__game.state.banner.text)
    assert.match(banner, /^Called it! \+\d+$/)
    await t.page.waitForTimeout(650)
    await key(t.page, 'Enter')
    await t.page.waitForFunction(() => window.__game.state.phase !== 'result' || window.__game.state.screen === 'gameover')
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  // Both players were called the same greens, in the same order.
  assert.deepEqual(seen.p1, seen.p2)
  const seats = await t.state(() => window.__game.state.seats)
  for (const seat of seats) {
    assert.equal(seat.shots.length, 10)
    assert.ok(seat.shots.every((s) => s.called && s.points >= 20), JSON.stringify(seat.shots.map((s) => [s.carry, s.offline, s.target, s.points])))
  }
  const save = await t.state(() => window.__game.save.data)
  assert.equal(save.targetsBest.Ada, 999, 'the old free-for-all best is kept as it was')
  assert.equal(save.calledBest.Ada, seats[0].shots.reduce((a, s) => a + s.points, 0))
  assert.equal(await t.state(() => window.__game.party.public.phase), 'over')
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Challenge over')
  assert.deepEqual((await t.state(() => window.__game.party.public.menu)).items.map((i) => i.id), ['again', 'pick', 'title'])
  // The scorecard: one card in the middle of the screen, its buttons under the player's row.
  await t.page.waitForTimeout(100)
  const tiles = await t.state(() => window.__game.overMenu.items.map((_, i) => window.__game.overMenu.rect(i)))
  const cardTop = tiles[0].y - 28 - (2 * 78 - 10) - 122 // the gap, two players' rows, the heading
  const cardBottom = tiles.at(-1).y + tiles.at(-1).h + 30
  assert.ok(cardTop > 0 && cardBottom < 800, `the card fits the screen: ${cardTop} to ${cardBottom}`)
  assert.ok(Math.abs((cardTop + cardBottom) / 2 - 400) <= 1, `the card is centred: ${cardTop} to ${cardBottom}`)
  // A click on its second tile opens the game picker; Back returns to the results.
  await t.page.mouse.click(tiles[1].x + tiles[1].w / 2, tiles[1].y + tiles[1].h / 2)
  await t.page.waitForFunction(() => window.__game.state.screen !== 'gameover')
  await key(t.page, 'Backspace')
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  t.say('p1', { menu: { id: 'again' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.state.seats[0].shots.length === 0)
  await t.page.close()
})

/** The game startParty's first phone picks: practice → targets → putting → putts → course, by index. */
async function chooseMode(t, steps) {
  t.mode = ['practice', 'targets', 'putting', 'putts', 'course', 'mini'][steps]
}
/** A phone putt: its stroke speed at impact (deg/s), square. */
const putt = (speed) => ({ speed, peak: speed, face: 0, path: 0, back: 12, tempo: 1.6, hand: 'R', ms: 0 })
/** Send a putt, wait for it to finish, skip the readout and wait for whatever comes next. */
async function puttAndWait(t, id, speed) {
  t.say(id, { shot: putt(speed) })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  await t.page.waitForTimeout(650)
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim' || window.__game.state.screen === 'gameover')
}

test('on the putting green a phone gets the putter and the putting reader, and its stroke rolls the ball', async () => {
  const t = await tv()
  await chooseMode(t, 2)
  await startParty(t, [['p1', 'Ada']])
  assert.equal(await t.state(() => window.__game.state.mode), 'putting')
  const pub = await t.state(() => window.__game.party.public)
  assert.deepEqual(pub.clubs, [{ short: 'PT', sub: 'putter' }])
  assert.equal(pub.swing.minHit, 20) // the putting stroke's reader, not the full swing's
  assert.match(await t.state(() => window.__game.party.views.p1.putt), /^[\d.]+ ft · (flat|uphill|downhill)/)
  t.say('p1', { club: 3 }) // there's only the putter
  await t.page.waitForTimeout(150)
  assert.equal(await t.state(() => window.__game.state.seats[0].club), 0)
  const start = await t.state(() => window.__game.state.seats[0].ball)
  t.say('p1', { shot: putt(60) })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  const sh = await t.state(() => ({ rest: window.__game.state.shot.roll.rest, from: window.__game.state.shot.from, last: window.__game.party.views.p1.last, shots: window.__game.state.seats[0].shots }))
  assert.deepEqual(sh.from, start)
  const rolled = Math.hypot(sh.rest.x - start.x, sh.rest.z - start.z)
  // 60°/s ≈ 1.7 m/s ≈ 2.3 m on the flat; practice putts come from random spots, up or down the slope.
  assert.ok(rolled > 0.8 && rolled < 5, `rolled ${rolled} m`)
  assert.equal(sh.shots.length, 1)
  assert.match(sh.last, /ft/)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the Putting challenge: farthest from the cup putts next, putts are counted per hole, fewest wins', async () => {
  const t = await tv()
  await chooseMode(t, 3)
  await t.page.evaluate(() => (window.__game.TUNING.putting.holes = 2)) // two holes keep the test short
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  assert.equal(await t.state(() => window.__game.state.mode), 'putts')
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 1 of 2/)
  assert.equal(await t.state(() => window.__game.party.public.turnName), 'Ada')
  await puttAndWait(t, 'p1', 50) // Ada rolls it up, but not in: Bo is now farther
  assert.equal(await t.state(() => window.__game.party.public.turnName), 'Bo')
  await puttAndWait(t, 'p2', 1) // Bo barely moves it: still farthest, Bo again
  assert.equal(await t.state(() => window.__game.party.public.turnName), 'Bo')
  await puttAndWait(t, 'p2', 1)
  // From here every putt is a gimme (in, one more putt): Bo 4 on hole 1, Ada 3.
  await t.page.evaluate(() => (window.__game.TUNING.putting.gimme = 1000))
  await puttAndWait(t, 'p2', 1)
  await puttAndWait(t, 'p1', 1)
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 2 of 2/)
  const cards = await t.state(() => window.__game.state.seats.map((s) => s.card))
  assert.deepEqual(cards, [[3], [4]])
  await puttAndWait(t, 'p1', 1)
  await puttAndWait(t, 'p2', 1)
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  assert.deepEqual(await t.state(() => window.__game.state.seats.map((s) => s.card)), [[3, 2], [4, 2]])
  assert.equal(await t.state(() => window.__game.party.public.cards.map((c) => `${c.name} ${c.score}`).join(', ')), 'Ada 5, Bo 6')
  // Results on the phones; Choose a game opens the picker, and putting practice starts.
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Challenge over')
  t.say('p2', { menu: { id: 'pick' } })
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'What are we playing?')
  t.say('p2', { menu: { id: 'putting' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.state.mode === 'putting')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('with the help on, the aim allows for the break and a stroke back to the phone’s mark sinks the putt', async () => {
  const t = await tv()
  await chooseMode(t, 2)
  await startParty(t, [['p1', 'Ada']])
  for (let i = 0; i < 3; i++) {
    // Each practice putt (short, middling, long): the help has read it.
    const read = await t.state(() => ({ plan: window.__game.state.seats[0].plan, paim: window.__game.state.seats[0].paim, mark: window.__game.party.views.p1.puttMark, backFull: window.__game.party.public.swing.backFull }))
    assert.equal(read.paim, read.plan.aim)
    assert.ok(read.mark > 0 && read.mark < 1.2, `mark ${read.mark}`)
    t.say('p1', { shot: { ...putt(400), back: read.mark * read.backFull } })
    await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
    assert.equal(await t.state(() => window.__game.state.shot.roll.holed), true, `putt ${i + 1} missed`)
    await t.page.waitForTimeout(650)
    await key(t.page, 'Enter')
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  }
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the Wardrobe: a phone dresses its bean, the TV shows it and remembers it by name', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  const pub = await t.state(() => window.__game.party.public.wardrobe)
  assert.deepEqual(Object.keys(pub), ['hat', 'top', 'acc'])
  assert.deepEqual(pub.hat.map((o) => o.id), ['none', 'bucket', 'shark', 'bobble', 'pith'])
  assert.deepEqual(pub.top.map((o) => o.id), ['none', 'polo', 'hawaiian', 'scarf'])
  assert.deepEqual(pub.acc.map((o) => o.id), ['none', 'lei', 'snorkel', 'earmuffs', 'goggles'])
  // Bo (not up) changes hat and extra; the bean on screen wears them.
  t.say('p2', { outfit: { hat: 'shark', acc: 'snorkel' } })
  await t.page.waitForFunction(() => window.__game.state.seats[1].look.outfit.hat === 'shark')
  const seat = await t.state(() => window.__game.state.seats[1])
  assert.deepEqual(seat.look.outfit, { hat: 'shark', top: 'hawaiian', acc: 'snorkel' })
  assert.deepEqual(await t.state(() => window.__game.party.views.p2.outfit), seat.look.outfit)
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.hat === 'shark' && window.__game.view.lookOf(id)?.acc === 'snorkel', seat.look.id)
  // Winter gear (0.19.0, built in code): a bobble hat, a scarf and earmuffs, on the bean too.
  t.say('p2', { outfit: { hat: 'bobble', top: 'scarf', acc: 'earmuffs' } })
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.hat === 'bobble' && window.__game.view.lookOf(id)?.top === 'scarf' && window.__game.view.lookOf(id)?.acc === 'earmuffs', seat.look.id)
  t.say('p2', { outfit: { hat: 'shark', top: 'hawaiian', acc: 'snorkel' } })
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.hat === 'shark', seat.look.id)
  // Nonsense is ignored.
  t.say('p2', { outfit: { hat: 'crown', top: 42 } })
  await t.page.waitForTimeout(150)
  assert.deepEqual(await t.state(() => window.__game.state.seats[1].look.outfit), seat.look.outfit)
  // Remembered by name: Bo plays again in the same outfit.
  assert.deepEqual(await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).outfits.Bo), seat.look.outfit)
  await t.page.evaluate(() => window.__game.state.seats.length = 0)
  t.say('p1', { pause: true })
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Paused')
  t.say('p1', { menu: { id: 'restart' } })
  await t.page.waitForFunction(() => window.__game.state.seats.length === 2)
  assert.deepEqual(await t.state(() => window.__game.state.seats[1].look.outfit), seat.look.outfit)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('faces follow the moment: focused at address, a cheer for a pure drive, idle while waiting', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  const ids = await t.state(() => window.__game.state.seats.map((s) => s.look.id))
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.face === 'focus', ids[0])
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.face === 'idle', ids[1])
  // Ada strains on the downswing (the phone says it's coming down).
  t.input('p1', { a: true, swp: 'down', sw: -20 })
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.face === 'effort', ids[0])
  t.input('p1', {})
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.face === 'cheer', ids[0])
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the sculpted bean models load, and the wardrobe and faces work on them too', async () => {
  const t = await tv({ query: '?models' }) // no GPU here: light mode would keep the simple beans
  await t.page.waitForFunction(() => window.__game.view.modelBeans, null, { timeout: 30000 })
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  const ids = await t.state(() => window.__game.state.seats.map((s) => s.look.id))
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.face === 'focus', ids[0])
  t.say('p2', { outfit: { hat: 'bucket', top: 'polo', acc: 'lei' } })
  await t.page.waitForFunction((id) => {
    const l = window.__game.view.lookOf(id)
    return l?.hat === 'bucket' && l.top === 'polo' && l.acc === 'lei'
  }, ids[1])
  t.say('p2', { outfit: { hat: 'none', acc: 'none' } })
  await t.page.waitForFunction((id) => window.__game.view.lookOf(id)?.hat === 'none' && window.__game.view.lookOf(id)?.acc === 'none', ids[1])
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('with no GPU (light mode) the game keeps the simple beans and never loads the models', async () => {
  const t = await tv()
  await t.page.waitForTimeout(1500)
  assert.equal(await t.state(() => window.__game.view.light), true)
  assert.equal(await t.state(() => window.__game.view.modelBeans), false)
  await t.page.close()
})

test('the title rail has a Wardrobe: playing on this screen, the bean wears what you picked, and it is remembered', async () => {
  const t = await tv()
  assert.deepEqual(await t.state(() => window.__game.titleMenu.items.map((i) => i.id)), ['party', 'solo', 'wardrobe', 'settings'])
  for (let i = 0; i < 2; i++) await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter') // Wardrobe
  await t.page.waitForFunction(() => window.__game.state.screen === 'wardrobe')
  await key(t.page, 'ArrowRight') // Hat: from Pip's bucket hat to the next one, the shark-fin cap
  const hat = await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).outfits.Pip.hat)
  assert.equal(hat, 'shark')
  await key(t.page, 'Escape') // back to the rail
  await t.page.waitForFunction(() => window.__game.state.screen === 'title')
  await key(t.page, 'ArrowUp') // from Wardrobe up to Play on this screen
  await key(t.page, 'Enter') // Play on this screen
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await key(t.page, 'Enter') // the driving range
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing')
  assert.equal(await t.state(() => window.__game.state.seats[0].look.outfit.hat), 'shark')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the sculpted golfer holds the grip with bent elbows, not arms stretched straight out', async () => {
  const t = await tv({ query: '?models' })
  await t.page.waitForFunction(() => window.__game.view.modelBeans, null, { timeout: 60000 })
  await startParty(t, [['p1', 'Ada']])
  await t.page.waitForFunction(() => window.__game.view.armsOf(window.__game.state.seats[0].look.id)?.[0])
  const arms = await t.state(() => window.__game.view.armsOf(window.__game.state.seats[0].look.id))
  for (const arm of arms) {
    assert.ok(arm.elbow >= 15 && arm.elbow <= 120, `elbow bent ${arm.elbow}° (${JSON.stringify(arms)})`)
    assert.ok(arm.grow <= 2.2, `arms grown ${arm.grow}×`)
  }
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the golfer holds the club that is picked: the driver, then a wedge from the phone', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']])
  const held = () => t.state(() => window.__game.view.clubOf(window.__game.state.seats[0].look.id))
  await t.page.waitForFunction(() => window.__game.view.clubOf(window.__game.state.seats[0].look.id) === 'dr')
  t.say('p1', { club: 6 }) // the sand wedge
  await t.page.waitForFunction(() => window.__game.view.clubOf(window.__game.state.seats[0].look.id) === 'sw')
  assert.equal(await held(), 'sw')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('inside the launcher the title rail ends with Quit to library, and choosing it goes back to the games', async () => {
  const t = await tv({ launcher: true })
  assert.deepEqual(await t.state(() => window.__game.titleMenu.items.map((i) => i.id)), ['party', 'solo', 'wardrobe', 'settings', 'quit-to-library'])
  // The rail keeps its first tile under the logo, and the last one clear of the prompts.
  const [first, last] = await t.state(() => [window.__game.titleMenu.rect(0), window.__game.titleMenu.rect(4)])
  assert.ok(first.y >= 230, `first tile at ${first.y}`)
  assert.ok(last.y + last.h <= 740, `last tile ends at ${last.y + last.h}`)
  for (let i = 0; i < 4; i++) await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter')
  assert.equal(await t.state(() => window.__quits), 1)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('paused, the menu is the clubhouse rail down the left (Quit to library in the launcher), and the course goes soft behind it', async () => {
  const t = await tv({ launcher: true })
  await soloGame(t)
  await key(t.page, 'Escape')
  await t.page.waitForFunction(() => window.__game.state.screen === 'paused')
  await frames(t.page)
  const ids = await t.state(() => window.__game.pauseMenu.items.map((i) => i.id))
  assert.deepEqual(ids, ['resume', 'level', 'restart', 'pick', 'settings', 'title', 'quit-to-library'])
  const rects = await t.state(() => window.__game.pauseMenu.items.map((_, i) => window.__game.pauseMenu.rect(i)))
  for (const r of rects) assert.ok(r.x >= 0 && r.x + r.w <= 400, `tile inside the rail: ${r.x}..${r.x + r.w}`)
  assert.ok(rects.at(-1).y + rects.at(-1).h <= 740, 'clear of the prompts')
  assert.equal(await t.state(() => window.__game.hud.pauseRail), true)
  assert.match(await t.page.evaluate(() => document.getElementById('gl').style.filter), /blur/)
  await key(t.page, 'Enter') // Resume
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing')
  assert.equal(await t.page.evaluate(() => document.getElementById('gl').style.filter), '')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('outside the launcher the title has no Quit tile: a browser tab can’t close itself', async () => {
  const t = await tv()
  assert.ok(!(await t.state(() => window.__game.titleMenu.items.some((i) => i.id === 'quit-to-library'))))
  await t.page.close()
})

test('Graphics: Low is light mode, and High asks for full quality even on a machine with no GPU', async () => {
  const t = await tv()
  assert.equal(await t.state(() => window.__game.settings.data.quality), 'low') // no GPU here: Low by default
  assert.equal(await t.state(() => window.__game.view.light), true)
  await t.page.evaluate(() => window.__game.view.setGraphics('high'))
  assert.equal(await t.state(() => window.__game.view.light), false)
  assert.equal(await t.state(() => window.__game.view.lighting.low), false)
  await t.page.evaluate(() => window.__game.view.setGraphics('low'))
  assert.equal(await t.state(() => window.__game.view.light), true)
  assert.equal(await t.state(() => window.__game.view.lighting.low), true)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

/** Make the browser's software renderer report a real GPU, so the game sees one. */
const realGpu = () => {
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
    const get = C.prototype.getParameter
    C.prototype.getParameter = function (p) {
      return p === 0x9246 || p === this.RENDERER ? 'ANGLE (NVIDIA GeForce RTX 3060)' : get.call(this, p)
    }
  }
}

/** A page on a machine with a GPU: `stored` is what the settings key holds, `slow` the launcher's or the app's hint. */
async function gpuPage({ stored = null, slow = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.addInitScript(realGpu)
  if (slow) await page.addInitScript(() => (window.pushplay = { device: { kind: 'tv', performance: 'low' } }))
  if (stored) await page.addInitScript((s) => localStorage.getItem('big-swing-golf-test-seeded') || (localStorage.setItem('big-swing-golf-settings-v1', s), localStorage.setItem('big-swing-golf-test-seeded', '1')), JSON.stringify(stored))
  await page.goto(base)
  await page.waitForFunction(() => window.__game?.state?.screen === 'title')
  await page.evaluate(() => (window.__game.view.renderer.render = () => {}))
  return page
}

test('on a machine with a GPU, Graphics starts on High, and an old save that said Auto or High (the old default) moves to High', async () => {
  for (const graphics of [null, 'auto', 'high']) {
    const page = await gpuPage({ stored: graphics ? { graphics } : null })
    assert.equal(await page.evaluate(() => window.__game.settings.data.quality), 'high', `saved: ${graphics}`)
    assert.equal(await page.evaluate(() => window.__game.view.light), false)
    assert.deepEqual(await page.evaluate(() => window.__game.settingsMenu.items.filter((i) => i.label === 'Graphics').map((i) => i.id)), ['quality'])
    assert.deepEqual(await page.evaluate(() => window.__game.settingsMenu.items.find((i) => i.id === 'quality').options.map((o) => o.value)), ['high', 'low'])
    assert.equal(await page.evaluate(() => 'graphics' in JSON.parse(localStorage.getItem('big-swing-golf-settings-v1') ?? '{}')), false)
    await page.close()
  }
})

test('on a TV (the device hint says slow) Graphics starts on Low even with a GPU, an old untouched High included', async () => {
  for (const graphics of [null, 'high']) {
    const page = await gpuPage({ slow: true, stored: graphics ? { graphics } : null })
    assert.equal(await page.evaluate(() => window.__game.settings.data.quality), 'low', `saved: ${graphics}`)
    assert.equal(await page.evaluate(() => window.__game.view.light), true)
    assert.equal(await page.evaluate(() => window.__game.view.lighting.low), true)
    await page.close()
  }
})

test('the player\u2019s own Graphics pick wins over the device: an old Low on a PC, and High chosen on a TV', async () => {
  const pc = await gpuPage({ stored: { graphics: 'low' } })
  assert.equal(await pc.evaluate(() => window.__game.settings.data.quality), 'low')
  assert.equal(await pc.evaluate(() => window.__game.view.light), true)
  await pc.reload()
  await pc.waitForFunction(() => window.__game?.state?.screen === 'title')
  assert.equal(await pc.evaluate(() => window.__game.settings.data.quality), 'low', 'still Low after the old key is gone')
  await pc.close()

  const tv = await gpuPage({ slow: true })
  await tv.evaluate(() => {
    const g = window.__game
    g.settings.data.quality = 'high' // what the Graphics row does, then leaving Settings saves
    g.view.setGraphics('high')
    g.settings.save()
  })
  await tv.reload()
  await tv.waitForFunction(() => window.__game?.state?.screen === 'title')
  assert.equal(await tv.evaluate(() => window.__game.settings.data.quality), 'high')
  assert.equal(await tv.evaluate(() => window.__game.view.light), false)
  await tv.close()
})

test('High draws at the screen\u2019s own sharpness (a 2× screen gets twice the pixels, a 4K TV is capped), Low at half', async () => {
  const t = await tv()
  await t.page.evaluate(() => window.__game.view.setGraphics('high'))
  await t.page.evaluate(() => window.__game.view.setSharpness(2))
  assert.equal(await t.state(() => window.__game.view.renderer.getPixelRatio()), 2)
  await t.page.evaluate(() => window.__game.view.setSharpness(3)) // 4K: no more than 2560 pixels across
  assert.equal(await t.state(() => window.__game.view.renderer.getPixelRatio()), 2560 / 1280)
  await t.page.evaluate(() => window.__game.view.setGraphics('low'))
  assert.equal(await t.state(() => window.__game.view.renderer.getPixelRatio()), 0.5)
  await t.page.close()
})

const frames = (page, n = 2) => page.evaluate((n) => new Promise((ok) => { const step = (k) => (k ? requestAnimationFrame(() => step(k - 1)) : ok()); step(n) }), n)

test('a phone picks left-handed: the bean turns round, swings play left-handed however the phone was held, and it is remembered by name', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  assert.equal(await t.state(() => window.__game.party.views.p1.hand), 'R') // until you pick: right-handed
  t.say('p1', { hand: 'L' })
  await t.page.waitForFunction(() => window.__game.state.seats[0].hand === 'L')
  assert.equal(await t.state(() => window.__game.party.views.p1.hand), 'L')
  assert.equal(await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).hands.Ada), 'L')
  // Restarting builds the seats afresh from the players: Ada is still left-handed.
  await t.page.evaluate(() => (window.__game.state.seats[0].hand = null))
  t.say('p1', { pause: true })
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Paused')
  t.say('p1', { menu: { id: 'restart' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.state.seats[0]?.hand === 'L')
  // The new game's Line-up: both ready.
  t.say('p1', { ready: true })
  t.say('p2', { ready: true })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  // A swing the phone reads as right-handed still plays left-handed: the pick wins.
  t.say('p1', { shot: { ...SQUARE, hand: 'R' } })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  assert.equal(await t.state(() => window.__game.state.seats[0].hand), 'L')

  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('a player who never picks stays right-handed, however each swing was held: the bean never flips sides', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']])
  for (const hand of ['L', 'R', 'L']) {
    t.say('p1', { shot: { ...SQUARE, hand } })
    await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
    assert.equal(await t.state(() => window.__game.state.seats[0].hand), 'R')
    await t.page.evaluate(() => window.__game.state.phase === 'result' && (window.__game.state.resultTime = 99))
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  }
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('playing on this screen, Swing in the title Wardrobe picks right- or left-handed', async () => {
  const t = await tv()
  for (let i = 0; i < 2; i++) await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter') // Wardrobe
  await t.page.waitForFunction(() => window.__game.state.screen === 'wardrobe')
  assert.deepEqual(await t.state(() => window.__game.wardrobeMenu.items.map((i) => i.id)), ['hat', 'top', 'acc', 'hand', 'done'])
  for (let i = 0; i < 3; i++) await key(t.page, 'ArrowDown')
  await key(t.page, 'ArrowRight') // Swing: Left-handed
  assert.equal(await t.state(() => window.__game.settings.data.hand), 'L')
  await key(t.page, 'Escape')
  await t.page.waitForFunction(() => window.__game.state.screen === 'title')
  await key(t.page, 'ArrowUp')
  await key(t.page, 'Enter') // Play on this screen
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await key(t.page, 'Enter') // the driving range
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing')
  assert.equal(await t.state(() => window.__game.state.seats[0].hand), 'L')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('every menu’s words stay inside their boxes at every text size, and the Settings list scrolls to keep the selected row on screen', async () => {
  const t = await tv()
  const H = 800
  for (const size of [1, 1.25, 1.5]) {
    await t.page.evaluate((size) => (window.__game.settings.data.textScale = size), size)
    // The title rail and its card: every tile.
    for (const id of ['party', 'solo', 'wardrobe', 'settings']) {
      await t.page.evaluate((id) => window.__game.titleMenu.select(id), id)
      await frames(t.page)
      assert.deepEqual(await t.state(() => window.__game.overflow), [], `title, ${id}, text ${size}`)
    }
    // The game picker: every game, and its card.
    await t.page.evaluate(() => (window.__game.state.screen = 'pick'))
    for (const id of ['practice', 'targets', 'putting', 'putts', 'course', 'mini', 'back']) {
      await t.page.evaluate((id) => window.__game.pickMenu.select(id), id)
      await frames(t.page)
      assert.deepEqual(await t.state(() => window.__game.overflow), [], `picker, ${id}, text ${size}`)
    }
    // The Wardrobe with its longest choices.
    await t.page.evaluate(() => {
      const g = window.__game
      for (const it of g.wardrobeMenu.items) if (it.type) it.value = it.options.reduce((a, b) => (b.label.length > a.label.length ? b : a)).value
      g.state.screen = 'wardrobe'
    })
    await frames(t.page)
    assert.deepEqual(await t.state(() => window.__game.overflow), [], `wardrobe, text ${size}`)
    // Settings: each row in turn is on screen, and nothing spills.
    await t.page.evaluate(() => (window.__game.state.from = 'title') && (window.__game.state.screen = 'settings'))
    const ids = await t.state(() => window.__game.settingsMenu.items.map((i) => i.id))
    for (const id of ids) {
      await t.page.evaluate((id) => window.__game.settingsMenu.select(id), id)
      await frames(t.page)
      const r = await t.page.evaluate(() => {
        const m = window.__game.settingsMenu
        return m.rect(m.items.indexOf(m.selected))
      })
      assert.ok(r.y >= 0 && r.y + r.h <= H, `${id} at y ${r.y} (text ${size})`)
      assert.deepEqual(await t.state(() => window.__game.overflow), [], `settings, ${id}, text ${size}`)
    }
    await t.page.evaluate(() => (window.__game.state.screen = 'title'))
  }
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the course: two phones tee off in turn, the farthest from the pin plays next, the green switches to putting, holing out moves everyone to the next tee, and the third hole ends the round with a scorecard', async () => {
  const t = await tv()
  await chooseMode(t, 4) // the course
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  assert.equal(await t.state(() => window.__game.state.mode), 'course')
  assert.equal(await t.state(() => window.__game.party.public.putting), false)
  // The driver to start (the game picks the club for the distance).
  assert.equal(await t.state(() => window.__game.state.seats[0].club), 0)
  const next = async () => {
    await t.page.evaluate(() => (window.__game.state.resultTime = 99))
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  }
  // Ada drives; then Bo, still on the tee, is the farthest away.
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 15000 })
  const ada = await t.state(() => window.__game.state.seats[0])
  assert.equal(ada.strokes, 1)
  // Aimed down the fairway round the bend (not at the pin): a full square drive finds it.
  const out = Math.hypot(ada.ball.x - HOLES[0].tee.x, ada.ball.z - HOLES[0].tee.z)
  assert.ok(out > 150, `Ada's drive stopped ${Math.round(out)} m from the tee`)
  assert.ok(distToLine(ada.ball.x, ada.ball.z, HOLES[0].fairway) < FAIRWAY_HALF, `on the fairway: ${Math.round(ada.ball.x)}, ${Math.round(ada.ball.z)}`)
  // No marker left where it stopped: the next shot is played from there, the camera right beside it.
  assert.equal(await t.state(() => window.__game.view.markCount), 0)
  await next()
  assert.equal(await t.state(() => window.__game.party.public.turn), 'p2')
  // Bo tops it: a gentle swing. Then he's still the farthest out, so he plays again.
  t.say('p2', { shot: { ...SQUARE, back: 50, speed: 300 } })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 15000 })
  await next()
  assert.equal(await t.state(() => window.__game.party.public.turn), 'p2')
  // Both on the green (placed there): Bo is farther, so he putts, with the putter.
  await t.page.evaluate(() => {
    const g = window.__game
    const cup = g.state.seats[0].cup
    g.state.seats[0].ball = { x: cup.x, z: cup.z - 0.5 }
    g.state.seats[1].ball = { x: cup.x - 0.6, z: cup.z - 0.6 }
    g.state.resultTime = 99
    g.state.phase = 'result'
  })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.party.public.putting === true)
  assert.equal(await t.state(() => window.__game.party.public.turn), 'p2')
  assert.deepEqual(await t.state(() => window.__game.party.public.clubs.map((c) => c.short)), ['PT'])
  // Inside the gimme: any decent stroke finishes it.
  const back = await t.state(() => window.__game.party.views.p2.puttMark * window.__game.party.public.swing.backFull)
  t.say('p2', { shot: { ...putt(400), back } })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  assert.equal(await t.state(() => window.__game.state.seats[1].done), true)
  await next()
  assert.equal(await t.state(() => window.__game.party.public.turn), 'p1')
  const back1 = await t.state(() => window.__game.party.views.p1.puttMark * window.__game.party.public.swing.backFull)
  t.say('p1', { shot: { ...putt(400), back: back1 } })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  // Everyone is in: on to the second tee, the first hole on each card, the hole announced.
  await next()
  assert.equal(await t.state(() => window.__game.state.hole), 1)
  assert.equal(await t.state(() => window.__game.state.banner?.text), 'Hole 2')
  assert.match(await t.state(() => window.__game.state.banner?.sub), /^Beach Hut Bay · par 3 · \d+ yd$/)
  let seats = await t.state(() => window.__game.state.seats.map((s) => ({ strokes: s.strokes, done: s.done, card: s.card, ball: s.ball, cup: s.cup })))
  seats = seats.map((s) => ({ ...s }))
  assert.equal(seats[0].card[0], 2) // a drive and a putt
  assert.ok(seats.every((s) => s.strokes === 0 && !s.done && s.ball.x === HOLES[1].tee.x && s.cup.x === HOLES[1].cup.x), 'both on the second tee, playing to its pin')
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 2 of 3 · Beach Hut Bay · par 3/)
  assert.equal(await t.state(() => window.__game.party.public.turn), 'p1')
  // Holes two and three: both placed by the pin, each holes out with one putt.
  for (const n of [1, 2]) {
    await t.page.evaluate(() => {
      const g = window.__game
      const cup = g.state.seats[0].cup
      g.state.seats[0].ball = { x: cup.x, z: cup.z - 0.5 }
      g.state.seats[1].ball = { x: cup.x - 0.6, z: cup.z - 0.6 }
      g.state.resultTime = 99
      g.state.phase = 'result'
    })
    for (const id of ['p2', 'p1']) {
      await t.page.waitForFunction((id) => window.__game.state.phase === 'aim' && window.__game.party.public.putting === true && window.__game.party.public.turn === id, id)
      const b = await t.page.evaluate((id) => window.__game.party.views[id].puttMark * window.__game.party.public.swing.backFull, id)
      t.say(id, { shot: { ...putt(400), back: b } })
      await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
      await t.page.evaluate(() => (window.__game.state.resultTime = 99))
    }
    if (n === 1) await t.page.waitForFunction(() => window.__game.state.hole === 2 && window.__game.state.phase === 'aim')
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  seats = await t.state(() => window.__game.state.seats.map((s) => ({ done: s.done, card: s.card, newBest: s.newBest })))
  assert.ok(seats.every((s) => s.done))
  assert.deepEqual(seats[0].card, [2, 1, 1]) // a drive and a putt, then a putt on each of the others
  assert.equal(seats[0].newBest, true)
  assert.equal(await t.state(() => window.__game.party.public.cards[0].score), '4 ✓')
  // Bests are per course now (0.18.0): Seaside's under courseBests.seaside; roundBest (the old,
  // single-course bests, carried over into Seaside's) is left as it was.
  const saved = await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')))
  assert.equal(saved.courseBests.seaside.Ada, 4)
  assert.equal(saved.roundBest.Ada, undefined)
  assert.equal(await t.state(() => window.__game.party.public.menu?.title), 'Round over')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('courses are data: with ?testcourse the picker offers Test Flats, it is built only once it is picked, and plays its own two holes with its own bests', async () => {
  const t = await tv({ query: '?testcourse' })
  // At start-up only Seaside is built: a course's scenery waits until it's played.
  assert.deepEqual(await t.state(() => window.__game.view.builtCourses()), ['seaside'])
  assert.deepEqual(await t.state(() => window.__game.coursePickMenu.items.map((i) => i.id)), ['seaside', 'snow', 'volcano', 'test-flats', 'random', 'back'])
  t.mode = 'course'
  t.course = 'test-flats:all'
  await startParty(t, [['p1', 'Ada']])
  assert.deepEqual(await t.state(() => window.__game.view.builtCourses()), ['seaside', 'test-flats'])
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 1 of 2 · Ice Strip · par 4 · Ada is away/)
  assert.deepEqual(await t.state(() => window.__game.state.seats[0].ball), { x: -40, z: -140 })
  // Both holes: placed by the pin, one putt each.
  for (const n of [0, 1]) {
    await t.page.waitForFunction((n) => window.__game.state.hole === n && window.__game.state.phase === 'aim', n)
    await t.page.evaluate(() => {
      const g = window.__game
      const cup = g.state.seats[0].cup
      g.state.seats[0].ball = { x: cup.x, z: cup.z - 0.5 }
      g.state.resultTime = 99
      g.state.phase = 'result'
    })
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.party.public.putting === true)
    const b = await t.state(() => window.__game.party.views.p1.puttMark * window.__game.party.public.swing.backFull)
    t.say('p1', { shot: { ...putt(400), back: b } })
    await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
    await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  const saved = await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).courseBests)
  assert.deepEqual(saved['test-flats'], { Ada: 2 })
  assert.equal(saved.seaside.Ada, undefined, 'a best on one course is not a best on another')
  assert.equal(await t.state(() => window.__game.party.public.menu?.title), 'Round over')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the course picker shows each course’s picture, holes and best round; bests from before there were courses are Seaside’s', async () => {
  const t = await tv({ query: '?testcourse' })
  // A save from before there were courses: round bests in roundBest, no courseBests.
  await t.page.evaluate(() => {
    const d = window.__game.save.data
    d.roundBest = { Ada: 13, Bo: 15 }
    delete d.courseBests
    window.__game.save.save() // (it saves again as the page goes, with this same data)
  })
  await t.page.reload()
  await t.page.waitForFunction(() => window.__game?.state?.screen === 'title')
  assert.deepEqual(await t.state(() => window.__game.save.data.courseBests.seaside), { Ada: 13, Bo: 15 })
  await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter') // Play on this screen
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await t.page.evaluate(() => window.__game.pickMenu.select('course'))
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.screen === 'coursePick')
  await frames(t.page)
  // Which course?: a card per course, all of it, and a best from either way round.
  assert.deepEqual(await t.state(() => window.__game.hud.courseCard), { id: 'seaside', title: 'Seaside', sub: '3 or 9 holes · par 11 or 34', best: 'Best round: 13 (Ada) · Front 3' })
  await t.page.evaluate(() => window.__game.coursePickMenu.select('snow'))
  await frames(t.page)
  assert.deepEqual(await t.state(() => window.__game.hud.courseCard), { id: 'snow', title: 'Frostpine', sub: '3 or 9 holes · par 12 or 34', best: '' })
  await t.page.evaluate(() => window.__game.coursePickMenu.select('test-flats'))
  await frames(t.page)
  assert.deepEqual(await t.state(() => window.__game.hud.courseCard), { id: 'test-flats', title: 'Test Flats', sub: '2 holes · par 7', best: '' })
  // Seaside, then How many holes?: each way round with its own best.
  await t.page.evaluate(() => window.__game.coursePickMenu.select('seaside'))
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.screen === 'routePick')
  await frames(t.page)
  assert.deepEqual(await t.state(() => window.__game.hud.courseCard), { id: 'seaside', title: 'Seaside · Front 3', sub: '3 holes · par 11', best: 'Best round: 13 (Ada)' })
  await key(t.page, 'ArrowDown')
  await frames(t.page)
  assert.deepEqual(await t.state(() => window.__game.hud.courseCard), { id: 'seaside', title: 'Seaside · All 9', sub: '9 holes · par 34', best: '' }, 'all nine have their own bests')
  for (const size of [1, 1.5]) {
    await t.page.evaluate((size) => (window.__game.settings.data.textScale = size), size)
    await frames(t.page)
    assert.deepEqual(await t.state(() => window.__game.overflow), [], `text ${size}`)
  }
  // Back goes to the course picker, then the game picker.
  await key(t.page, 'Backspace')
  await t.page.waitForFunction(() => window.__game.state.screen === 'coursePick')
  await key(t.page, 'Backspace')
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('Random course: a phone rolls a course, picks 3 holes, enters a friend’s code, sees that course and plays it under its own name and bests', async () => {
  const t = await tv()
  t.mode = 'course'
  t.course = 'random'
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']], { random: async () => {
    // The course on offer: its code on the Play tile and the card, 9 holes to start.
    await t.page.waitForFunction(() => window.__game.state.screen === 'randomPick' && window.__game.party.public.menu?.title === 'Random course')
    const first = await t.state(() => window.__game.gen.code)
    const menu = () => t.state(() => window.__game.party.public.menu)
    assert.deepEqual((await menu()).items.map((i) => i.id), ['play', 'holes', 'another', 'code', 'back'])
    assert.match((await menu()).items[0].label, new RegExp(`^Play Course ${first}$`))
    assert.match((await menu()).items[0].sub, /^9 holes · par 34$/)
    await frames(t.page)
    assert.equal((await t.state(() => window.__game.hud.courseCard)).title, `Course ${first}`)
    // Another course: a new code. Then 3 holes.
    t.say('p1', { menu: { id: 'another' } })
    await t.page.waitForFunction((first) => window.__game.gen.code !== first, first)
    t.say('p1', { menu: { id: 'holes', step: 1 } })
    await t.page.waitForFunction(() => window.__game.party.public.menu?.items[0].sub === '3 holes · par 11')
    // Enter a code: a friend's, letter by letter from the phone (it starts from the one on offer).
    t.say('p1', { menu: { id: 'code' } })
    await t.page.waitForFunction(() => window.__game.state.screen === 'codePick')
    const target = 'K2W7'
    for (let k = 0; k < 4; k++) {
      const now = await t.page.evaluate((k) => window.__game.codeMenu.value(`letter${k}`), k)
      const L = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
      const steps = (L.indexOf(target[k]) - L.indexOf(now) + L.length) % L.length
      for (let n = 0; n < steps; n++) {
        t.say('p1', { menu: { id: `letter${k}`, step: 1 } })
        await t.page.waitForFunction(([k, n, from]) => window.__game.codeMenu.value(`letter${k}`) === '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[(from + n + 1) % 32], [k, n, L.indexOf(now)])
      }
    }
    await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Code K2W7')
    t.say('p1', { menu: { id: 'use' } })
    await t.page.waitForFunction(() => window.__game.state.screen === 'randomPick' && window.__game.gen.code === 'K2W7')
    await frames(t.page)
    assert.deepEqual(await t.state(() => window.__game.hud.courseCard), { id: 'gen-seaside-K2W7-3', title: 'Course K2W7', sub: '3 holes · par 11', best: '' })
    for (const size of [1, 1.5]) {
      await t.page.evaluate((size) => (window.__game.settings.data.textScale = size), size)
      await frames(t.page)
      assert.deepEqual(await t.state(() => window.__game.overflow), [], `text ${size}`)
    }
    t.say('p1', { menu: { id: 'play' } })
  } })
  // Played under its own name and save key, with its own scenery built.
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 1 of 3 · /)
  assert.deepEqual(await t.state(() => {
    const { name, key, par } = window.__game.course
    return { name, key, par }
  }), { name: 'Course K2W7', key: 'gen-seaside-K2W7-3', par: 11 })
  assert.ok((await t.state(() => window.__game.view.builtCourses())).includes('gen-seaside-K2W7-3'))
  assert.equal(await t.state(() => window.__game.settings.data.course), 'gen-seaside-K2W7-3:all')
  // Light mode (no GPU here) left out the grass's blade detail on the course built just now too.
  const grass = await t.page.evaluate(() => new Promise((ok) => {
    const r = window.__game.view.renderer
    const render = r.render.bind(r)
    r.render = (scene, cam) => {
      r.render = render
      render(scene, cam)
      const mats = new Set()
      scene.traverseVisible((o) => o.material?.customProgramCacheKey?.().startsWith?.('grass-') && mats.add(o.material))
      ok({ light: window.__game.view.software, grass: mats.size, detailed: [...mats].filter((m) => m.map || m.bumpMap).length })
    }
  }))
  assert.equal(grass.light, true)
  assert.ok(grass.grass > 0)
  assert.equal(grass.detailed, 0, 'no grass with the blade detail in light mode')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('Seaside’s all 9: two phones play all nine holes in turn, the card reads par 34, and the best is kept apart from the front 3’s', async () => {
  const t = await tv()
  t.mode = 'course'
  t.course = 'seaside:all'
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 1 of 9 · Lighthouse Point · par 4/)
  const names = []
  for (let n = 0; n < 9; n++) {
    await t.page.waitForFunction((n) => window.__game.state.hole === n && window.__game.state.phase === 'aim', n)
    names.push(await t.state(() => window.__game.party.public.ballsLeft.split(' · ')[1]))
    // Both by the pin: one putt each.
    await t.page.evaluate(() => {
      const g = window.__game
      for (const [i, d] of [[0, 0.5], [1, 0.8]]) g.state.seats[i].ball = { x: g.state.seats[i].cup.x, z: g.state.seats[i].cup.z - d }
      g.state.resultTime = 99
      g.state.phase = 'result'
    })
    for (let k = 0; k < 2; k++) {
      await t.page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.party.public.putting === true)
      const id = await t.state(() => window.__game.party.public.turn)
      const b = await t.page.evaluate((id) => window.__game.party.views[id].puttMark * window.__game.party.public.swing.backFull, id)
      t.say(id, { shot: { ...putt(400), back: b } })
      await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
      await t.page.evaluate(() => (window.__game.state.resultTime = 99))
    }
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  assert.deepEqual(names, ['Lighthouse Point', 'Beach Hut Bay', 'Shady Hill', 'Cliff Walk', 'Cove Carry', 'Long Pines', 'Hilltop Hop', 'Ridge Run', 'Home Bend'])
  const cards = await t.state(() => window.__game.state.seats.map((s) => s.card))
  assert.deepEqual(cards, [Array(9).fill(1), Array(9).fill(1)])
  const bests = await t.state(() => window.__game.save.data.courseBests)
  assert.deepEqual(bests['seaside-all'], { Ada: 9, Bo: 9 })
  assert.equal(bests.seaside?.Ada, undefined, 'the front 3’s bests are their own')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('Frostpine is another place: the range and the sea go, the evening sky has stars, snow falls; back on the range the resort is as it was', async () => {
  const t = await tv()
  t.mode = 'course'
  t.course = 'snow:front'
  await startParty(t, [['p1', 'Ada']])
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 1 of 3 · Lantern Lane · par 4/)
  await frames(t.page)
  assert.deepEqual(await t.state(() => window.__game.view.worldState), { range: false, sea: false, snow: true, stars: 1, fogFar: 720 })
  assert.deepEqual(await t.state(() => window.__game.view.builtCourses()), ['seaside', 'snow'])
  // Choose a game: the driving range, back in the resort.
  await key(t.page, 'Escape')
  await t.page.waitForFunction(() => window.__game.state.screen === 'paused')
  await t.page.evaluate(() => window.__game.pauseMenu.select('pick'))
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  t.say('p1', { menu: { id: 'practice' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.state.mode === 'practice')
  await frames(t.page)
  assert.deepEqual(await t.state(() => window.__game.view.worldState), { range: true, sea: true, snow: false, stars: 0, fogFar: 950 })
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the course: from a bunker the game takes more club and a full swing goes about two-thirds as far', async () => {
  const t = await tv()
  await chooseMode(t, 4) // the course
  await startParty(t, [['p1', 'Ada']])
  const place = (ball, hole = 0) =>
    t.page.evaluate(
      ([ball, cup, hole]) => {
        const g = window.__game.state
        g.hole = hole
        Object.assign(g.seats[0], { ball, cup, strokes: 1, done: false })
        g.resultTime = 99
        g.phase = 'result'
      },
      [ball, HOLES[hole].cup, hole]
    )
  // In the first hole's fairway bunker, about 165 yards out: more club than the 5 iron it would be from grass.
  const trap = HOLES[0].sand[0]
  await place({ x: trap.x, z: trap.z })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.state.seats[0].strokes === 1)
  const club = await t.state(() => window.__game.state.seats[0].club)
  assert.ok(club <= 1, `club ${club}: a wood out of the sand`)
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.shot?.result, null, { timeout: 5000 })
  const shot = await t.state(() => ({ carry: window.__game.state.shot.result.carry, club: window.__game.state.shot.club.carry }))
  assert.ok(shot.carry > shot.club * 0.55 && shot.carry < shot.club * 0.78, `carried ${shot.carry} yd with a ${shot.club} yd club`)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('after everyone joins, nobody is thrown onto the range: the phones get “What are we playing?” and any phone picks', async () => {
  const t = await tv()
  await key(t.page, 'Enter') // Play with phones
  await t.page.waitForFunction(() => window.__game.state.screen === 'lobby' && window.__game.party.status === 'open')
  t.phone('p1', 'Ada')
  t.phone('p2', 'Bo')
  await t.page.waitForFunction(() => window.__game.party.players.length === 2)
  await key(t.page, 'Enter') // Start
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  const menu = await t.state(() => window.__game.party.public.menu)
  assert.equal(menu.title, 'What are we playing?')
  assert.deepEqual(menu.items.map((i) => i.id), ['practice', 'targets', 'putting', 'putts', 'course', 'mini', 'back'])
  assert.ok(menu.items.slice(0, 5).every((i) => i.sub && i.icon), 'each game has a line and an icon for its card')
  // Back to the lobby, and in again; then Bo (not the first to join) picks the course.
  t.say('p2', { menu: { id: 'back' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'lobby')
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  t.say('p2', { menu: { id: 'course' } })
  // …and which course: every phone gets the course picker as big cards.
  await t.page.waitForFunction(() => window.__game.state.screen === 'coursePick' && window.__game.party.public.menu?.title === 'Which course?')
  const courses = await t.state(() => window.__game.party.public.menu)
  assert.deepEqual(courses.items.map((i) => i.id), ['seaside', 'snow', 'volcano', 'random', 'back'], 'the test course is only there with ?testcourse')
  assert.deepEqual(courses.items.map((i) => [i.label, i.sub, i.icon]).slice(0, 3), [['Seaside', '3 or 9 holes', '🌊'], ['Frostpine', '3 or 9 holes', '❄️'], ['Ember Isle', '3 or 9 holes', '🌋']])
  t.say('p2', { menu: { id: 'seaside' } })
  // …and how many holes.
  await t.page.waitForFunction(() => window.__game.state.screen === 'routePick' && window.__game.party.public.menu?.title === 'How many holes?')
  const routes = await t.state(() => window.__game.party.public.menu)
  assert.deepEqual(routes.items.map((i) => [i.id, i.label, i.sub]), [['seaside:front', 'Front 3', '3 holes · par 11'], ['seaside:all', 'All 9', '9 holes · par 34'], ['back', 'Back', undefined]])
  t.say('p2', { menu: { id: 'seaside:front' } })
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.state.mode === 'course')
  assert.equal(await t.state(() => window.__game.state.seats.length), 2)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

/** Play on this screen: Enter on the title's second tile, then this game in the picker, then start it from the Line-up. */
async function soloGame(t, mode = 'practice') {
  await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await t.page.evaluate((m) => window.__game.pickMenu.select(m), mode)
  await key(t.page, 'Enter')
  if (mode === 'course') {
    // Which course: Seaside is highlighted first, then its front 3; Enter, Enter plays it.
    await t.page.waitForFunction(() => window.__game.state.screen === 'coursePick')
    await key(t.page, 'Enter')
    await t.page.waitForFunction(() => window.__game.state.screen === 'routePick')
    await key(t.page, 'Enter')
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'playing' && window.__game.state.phase === 'lineup')
  await key(t.page, 'Enter') // the Line-up: A starts
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
}
/** End this turn (as if its readout were skipped) and wait for the next one. */
async function nextTurn(t) {
  await t.page.evaluate(() => Object.assign(window.__game.state, { phase: 'result', resultTime: 99 }))
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
}

test('the how-to text shows for the first two turns, then goes quiet; it comes back for someone stood at the ball, and Button hints can force it on or off', async () => {
  const t = await tv()
  await soloGame(t)
  await frames(t.page)
  assert.equal(await t.state(() => window.__game.hud.hint), true, 'first turn')
  await nextTurn(t)
  await frames(t.page)
  assert.equal(await t.state(() => window.__game.hud.hint), true, 'second turn')
  await nextTurn(t)
  await frames(t.page)
  assert.ok(!(await t.state(() => window.__game.hud.hint)), 'third turn: quiet')
  await t.page.evaluate(() => (window.__game.state.aimFor = 8))
  await frames(t.page)
  assert.equal(await t.state(() => window.__game.hud.hint), true, 'stood at the ball a while')
  await t.page.evaluate(() => (window.__game.settings.data.hints = 'off'))
  await frames(t.page)
  assert.ok(!(await t.state(() => window.__game.hud.hint)), 'Off: never')
  await t.page.evaluate(() => Object.assign(window.__game.settings.data, { hints: 'always' }) && (window.__game.state.aimFor = 0))
  await frames(t.page)
  assert.equal(await t.state(() => window.__game.hud.hint), true, 'Always: every turn')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the scoreboard shows only with two or more players, and the pause button only for mouse and touch', async () => {
  const t = await tv()
  await soloGame(t)
  await frames(t.page)
  let hud = await t.state(() => window.__game.hud)
  assert.ok(!hud.scoreboard, 'one player: no scoreboard')
  assert.ok(!hud.pause, 'keys: Esc pauses, no button')
  await t.page.mouse.move(640, 400)
  await t.page.mouse.move(660, 420)
  await frames(t.page, 3)
  assert.equal(await t.state(() => window.__game.hud.pause), true, 'a mouse: the button')
  await t.page.close()
  const t2 = await tv()
  await startParty(t2, [['p1', 'Ada'], ['p2', 'Bo']])
  await frames(t2.page)
  assert.equal(await t2.state(() => window.__game.hud.scoreboard), true, 'two players: the scoreboard')
  assert.deepEqual(t2.errors, [])
  await t2.page.close()
})

test('after a shot: a phone player’s numbers go to their phone, this screen’s go in one strip, a challenge leaves it to the banner', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada']])
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  await frames(t.page)
  assert.equal(await t.state(() => window.__game.hud.readout), 'phone', 'a pointer to the phone, no table on the TV')
  const banner = await t.state(() => window.__game.state.banner)
  assert.match(banner.chips[0].text, /^\d+ yd$/, 'the carry, first')
  assert.equal(banner.chips[0].gold, true, 'in gold')
  await t.page.close()
  const t1 = await tv()
  await soloGame(t1)
  await key(t1.page, 'Space') // start the meter
  await t1.page.waitForFunction(() => window.__game.state.phase === 'meter')
  await key(t1.page, 'Space')
  await t1.page.waitForTimeout(400)
  await key(t1.page, 'Space')
  await t1.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 60000 })
  await frames(t1.page)
  assert.equal(await t1.state(() => window.__game.hud.readout), 'strip', 'playing on this screen: one strip')
  await t1.page.close()
  const t2 = await tv()
  await chooseMode(t2, 1) // Target challenge
  await startParty(t2, [['p1', 'Ada']])
  t2.say('p1', { shot: SQUARE })
  await t2.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  await frames(t2.page)
  assert.ok(!(await t2.state(() => window.__game.hud.readout)), 'no table under the banner')
  assert.ok(await t2.state(() => window.__game.state.banner?.text), 'the banner says it')
  await t2.page.close()
})

test('at the ball the HUD is in the corners and the scene: a hole badge on the course (none on the range), the club card, a name tag and the distance over the flag', async () => {
  const t = await tv()
  await soloGame(t, 'course')
  await frames(t.page)
  let hud = await t.state(() => window.__game.hud)
  assert.equal(hud.badge, 'Par 4')
  assert.equal(hud.club, 'DR Driver')
  assert.equal(hud.nameTag, await t.state(() => window.__game.state.seats[0].name))
  assert.match(hud.pinTag, /^\d+ yd$/)
  await t.page.close()
  const t2 = await tv()
  await soloGame(t2)
  await frames(t2.page)
  hud = await t2.state(() => window.__game.hud)
  assert.ok(!hud.badge, 'the range has no hole to count')
  assert.ok(hud.club && hud.nameTag, 'the club card and name tag still show')
  assert.deepEqual(t2.errors, [])
  await t2.page.close()
})

test('on the putting green the club card is the putter and the flag tag is in feet', async () => {
  const t = await tv()
  await soloGame(t, 'putting')
  await frames(t.page)
  const hud = await t.state(() => window.__game.hud)
  assert.equal(hud.club, 'PT Putter')
  assert.match(hud.pinTag, /^\d+(\.\d)? ft$/)
  await t.page.close()
})

test('the shot panel sits bottom right with the how-to in a card just above it, and with a mouse it moves up clear of the touch buttons', async () => {
  const t = await tv()
  await soloGame(t)
  await frames(t.page)
  let hud = await t.state(() => window.__game.hud)
  const [W, H] = await t.page.evaluate(() => [innerWidth, innerHeight])
  assert.ok(hud.hintPill, 'the how-to shows on the first turn')
  assert.ok(hud.clubCard.x > W / 2, 'the shot panel is on the right, clear of the golfer')
  assert.ok(hud.hintPill.y + hud.hintPill.h <= hud.clubCard.y, 'the how-to is above the shot panel, not on it')
  assert.equal(Math.round(hud.hintPill.x + hud.hintPill.w), Math.round(hud.clubCard.x + hud.clubCard.w), 'their right edges line up')
  assert.ok(hud.clubCard.y + hud.clubCard.h <= H - 20, 'on the bottom edge with keys')
  await t.page.mouse.move(640, 400)
  await t.page.mouse.move(660, 420)
  await frames(t.page, 3)
  hud = await t.state(() => window.__game.hud)
  assert.ok(hud.clubCard.y + hud.clubCard.h < H - 110, 'above the aim buttons')
  await t.page.close()
})

test('the shot panel\u2019s power arc follows the meter as it builds power', async () => {
  const t = await tv()
  await soloGame(t)
  await frames(t.page)
  assert.equal(await t.state(() => window.__game.hud.power), 0, 'empty before the swing')
  await key(t.page, 'Space') // start the meter
  await t.page.waitForFunction(() => window.__game.state.phase === 'meter' && window.__game.state.meter.v > 0.2)
  await frames(t.page)
  const [power, v] = await t.state(() => [window.__game.hud.power, window.__game.state.meter.v])
  assert.ok(power > 0.15 && Math.abs(power - v) < 0.25, `arc at ${power}, meter at ${v}`)
  await t.page.close()
})

test('putting with the meter, its cup mark sits halfway: where the putt’s own bar reaches the cup', async () => {
  const t = await tv()
  await soloGame(t, 'putting')
  await key(t.page, 'Space') // start the meter
  await t.page.waitForFunction(() => window.__game.state.phase === 'meter')
  await frames(t.page)
  const k = await t.state(() => window.__game.hud.meterCup)
  assert.ok(Math.abs(k - 0.5) < 0.02, `cup mark at ${k}`)
  await t.page.close()
})

test('each phone picks its own difficulty in the Line-up, everyone sees it, and the TV plays it for that player only and remembers it by name', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']], { ready: false })
  t.say('p2', { level: 'pro' })
  await t.page.waitForFunction(() => window.__game.party.public.lineup?.[1].level === 'pro')
  assert.equal(await t.state(() => window.__game.state.phase), 'lineup')
  for (const id of ['p1', 'p2']) t.say(id, { ready: true })
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  assert.equal(await t.state(() => window.__game.party.public.lineup), null) // gone once the game starts
  assert.deepEqual(await t.state(() => window.__game.party.public.levels.map((l) => l.id)), ['easy', 'normal', 'pro'])
  assert.equal(await t.state(() => window.__game.party.views.p1.level), 'normal') // the default
  t.say('p2', { level: 'pro' })
  t.say('p2', { level: 'impossible' }) // not a level: ignored
  await t.page.waitForFunction(() => window.__game.state.seats[1].level === 'pro')
  await t.page.waitForTimeout(100)
  assert.equal(await t.state(() => window.__game.party.views.p2.level), 'pro')
  assert.equal(await t.state(() => window.__game.state.seats[0].level), 'normal')
  assert.equal(await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).levels.Bo), 'pro')
  // The same full swing: Ada (Normal) carries the driver its distance, Bo (Pro) needed a bigger one.
  t.say('p1', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  const ada = await t.state(() => window.__game.state.shot.result.carry)
  await t.page.waitForTimeout(650)
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.party.public.turnName === 'Bo')
  assert.equal(await t.state(() => window.__game.party.public.swing.backFull), 240) // Bo's phone bar: Pro's full swing
  t.say('p2', { shot: SQUARE })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 10000 })
  const bo = await t.state(() => window.__game.state.shot.result.carry)
  assert.ok(Math.abs(ada - 240) <= 3, `Ada carried ${ada}`)
  assert.ok(bo < ada - 30, `Bo carried ${bo}, Ada ${ada}`)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('whoever is up can change their difficulty from the pause menu, on any phone or the TV', async () => {
  const t = await tv()
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  t.say('p2', { pause: true })
  await t.page.waitForFunction(() => window.__game.party.public.menu?.title === 'Paused')
  const item = await t.state(() => window.__game.party.public.menu.items.find((i) => i.id === 'level'))
  assert.deepEqual([item.label, item.value], ["Ada's level", 'Normal'])
  t.say('p2', { menu: { id: 'level', step: -1 } })
  await t.page.waitForFunction(() => window.__game.state.seats[0].level === 'easy')
  assert.equal(await t.state(() => window.__game.party.public.menu.items.find((i) => i.id === 'level').value), 'Easy')
  assert.equal(await t.state(() => window.__game.state.seats[1].level), 'normal')
  assert.equal(await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).levels.Ada), 'easy')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('on Pro the game leaves the green to you: no read of the putt, no mark on the bar, aimed at the cup', async () => {
  const t = await tv()
  await chooseMode(t, 2)
  await startParty(t, [['p1', 'Ada']])
  // Normal reads it: a mark on the phone's bar, the aim on the break.
  const normal = await t.state(() => ({ mark: window.__game.party.views.p1.puttMark, aim: window.__game.state.seats[0].paim }))
  assert.equal(typeof normal.mark, 'number')
  assert.notEqual(normal.aim, 0, 'practice putts break, so the read aims off the line')
  t.say('p1', { level: 'pro' })
  await t.page.waitForFunction(() => window.__game.state.seats[0].level === 'pro')
  const pro = await t.state(() => ({ mark: window.__game.party.views.p1.puttMark, aim: window.__game.state.seats[0].paim }))
  assert.deepEqual(pro, { mark: null, aim: 0 })
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('playing on this screen, ◀ ▶ in the Line-up sets your level, remembered by name, and the meter follows it', async () => {
  const t = await tv()
  await key(t.page, 'ArrowDown')
  await key(t.page, 'Enter') // Play on this screen
  await t.page.waitForFunction(() => window.__game.state.screen === 'pick')
  await key(t.page, 'Enter') // the driving range
  await t.page.waitForFunction(() => window.__game.state.phase === 'lineup')
  await key(t.page, 'ArrowLeft') // Normal → Easy
  await key(t.page, 'ArrowLeft') // already the easiest: stays Easy
  assert.equal(await t.state(() => window.__game.state.seats[0].level), 'easy')
  assert.equal(await t.state(() => JSON.parse(localStorage.getItem('big-swing-golf-save-v1')).levels.Pip), 'easy')
  await key(t.page, 'Enter') // start
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  // The meter rises at Easy's pace: after a second it hasn't reached full (Normal's takes 1.1 s).
  await key(t.page, 'Enter')
  await t.page.waitForFunction(() => window.__game.state.phase === 'meter')
  await t.page.waitForTimeout(1000)
  const v = await t.state(() => window.__game.state.meter.v)
  assert.ok(v > 0.4 && v < 0.85, `meter at ${v}`)
  assert.deepEqual(await t.state(() => window.__game.overflow), [])
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

/** A phone putting stroke for mini golf that rolls the ball off at `speed` m/s on this hole (its full bar is the hole's range). */
async function miniPutt(t, id, speed) {
  const back = await t.page.evaluate((v) => {
    const g = window.__game
    const range = g.miniHole.range
    const vFull = Math.sqrt(2 * g.TUNING.putting.roll * range)
    return g.TUNING.putting.backFull * (v / vFull) ** 2
  }, speed)
  t.say(id, { shot: { ...putt(400), back } })
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 20000 })
}

test('mini golf (with ?minigolf): the test holes in the game picker; a phone putts up the ramp into the pond and takes a penalty, goes through the tunnel, and a round ends on a scorecard with a best', async () => {
  const t = await tv({ query: '?minigolf' })
  await t.page.evaluate(() => (window.__game.TUNING.mini.rollSpeed = 40))
  t.mode = 'mini'
  await startParty(t, [['p1', 'Ada']])
  assert.equal(await t.state(() => window.__game.state.mode), 'mini')
  assert.equal(await t.state(() => window.__game.party.public.putting), true, 'the putter and the putting reader on the phone')
  assert.match(await t.state(() => window.__game.party.public.ballsLeft), /^Hole 1 of 4 · Bank Shot · par 2 · Ada is away/)
  assert.equal(await t.state(() => window.__game.hud.badge), 'Bank Shot · par 2')
  // From the tee it's aimed up the hole's own line, not at the cup round the corner.
  const aim = await t.state(() => {
    const s = window.__game.state.seats[0]
    return Math.round((Math.atan2(s.cup.x - s.ball.x, s.cup.z - s.ball.z) * 180) / Math.PI + s.paim)
  })
  assert.ok(Math.abs(aim) < 0.5, `aimed ${aim}°`)
  const finishHole = async (n) => {
    await t.page.waitForFunction((n) => window.__game.state.hole === n && window.__game.state.phase === 'aim', n)
    await t.page.evaluate(() => {
      const g = window.__game
      const cup = g.state.seats[0].cup
      g.state.seats[0].ball = { x: cup.x, z: cup.z - 0.4 }
      g.state.resultTime = 99
      g.state.phase = 'result'
    })
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
    await miniPutt(t, 'p1', 1.1)
    assert.equal(await t.state(() => window.__game.state.seats[0].done), true, `holed out on hole ${n + 1}`)
    await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  }
  await finishHole(0)
  // Hole 2: too soft to clear the pond off the kicker: in the water, a penalty, back to the tee.
  await t.page.waitForFunction(() => window.__game.state.hole === 1 && window.__game.state.phase === 'aim')
  const tee = await t.state(() => window.__game.state.seats[0].ball)
  await miniPutt(t, 'p1', 3.9)
  assert.equal(await t.state(() => window.__game.state.banner.text), 'Splash!')
  assert.equal(await t.state(() => window.__game.state.seats[0].strokes), 2, 'the putt and a penalty')
  assert.deepEqual(await t.state(() => window.__game.state.seats[0].ball), tee, 'played again from where it was putted')
  await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  await finishHole(1)
  // Hole 3: up the hole's own line into the pipe, out beyond the wall (the bar parked out of the way).
  await t.page.waitForFunction(() => window.__game.state.hole === 2 && window.__game.state.phase === 'aim')
  await t.page.evaluate(() => (window.__game.state.miniClock = 1))
  await miniPutt(t, 'p1', 2.6)
  const through = await t.state(() => ({ hidden: window.__game.state.shot.roll.points.some((p) => p.hidden), z: window.__game.state.seats[0].ball.z - window.__game.miniHole.origin.z }))
  assert.equal(through.hidden, true, 'it went into the tunnel')
  assert.ok(through.z > 4, `and came out beyond the wall: ${through.z.toFixed(2)}`)
  await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  await t.page.evaluate(() => {
    const g = window.__game
    g.state.seats[0].done = true
    g.state.seats[0].card[2] = 3
    g.state.resultTime = 99
    g.state.phase = 'result'
  })
  await finishHole(3)
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  assert.equal(await t.state(() => window.__game.party.public.menu?.title), 'Round over')
  const card = await t.state(() => window.__game.state.seats[0].card)
  assert.deepEqual(card, [1, 3, 3, 1])
  assert.equal(await t.state(() => window.__game.save.data.miniBest.Ada), 8)
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('the Boardwalk: mini golf in the game picker for everyone; two phones play all nine, every ace is a hole in one with its own moment, and the round ends on a scorecard with a winner and bests', async () => {
  const t = await tv()
  await t.page.evaluate(() => {
    window.__game.TUNING.mini.rollSpeed = 40
    window.__game.TUNING.mini.clockRate = 0 // the toys hold still between putts, so each ace's moment is exact
  })
  t.mode = 'mini'
  await startParty(t, [['p1', 'Ada'], ['p2', 'Bo']])
  const holes = await t.state(() => window.__game.party.public.ballsLeft)
  assert.match(holes, /^Hole 1 of 9 · Straight Away · par 2/)
  const { BOARDWALK } = await import('../src/minigolf-holes.js')
  for (const [n, def] of BOARDWALK.entries()) {
    await t.page.waitForFunction((n) => window.__game.state.hole === n && window.__game.state.phase === 'aim' && window.__game.party.public.turn === 'p1', n)
    // Ada plays the hole's ace: its line, its moment, its pace.
    await t.page.evaluate((ace) => {
      const g = window.__game
      const s = g.state.seats[0]
      s.paim = ace.aim - (Math.atan2(s.cup.x - s.ball.x, s.cup.z - s.ball.z) * 180) / Math.PI
      g.state.miniClock = ace.clock
    }, def.ace)
    await miniPutt(t, 'p1', def.ace.speed)
    assert.equal(await t.state(() => window.__game.state.banner?.text), 'Hole in one!', `${def.name}: Ada's ace`)
    assert.equal(await t.state(() => window.__game.state.banner?.sub), `${def.name} in one!`)
    assert.equal(await t.state(() => window.__game.state.resultHold), 4.8, 'the moment holds longer')
    // Bo has had a putt already, and is by the cup: he holes this one for two.
    await t.page.evaluate(() => {
      const g = window.__game
      const bo = g.state.seats[1]
      bo.ball = { x: bo.cup.x, z: bo.cup.z - 0.4 }
      bo.strokes = 1
      g.state.resultTime = 99
    })
    await t.page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.party.public.turn === 'p2')
    await miniPutt(t, 'p2', 1.1)
    assert.equal(await t.state(() => window.__game.state.seats[1].done), true, `${def.name}: Bo holed out`)
    await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  }
  await t.page.waitForFunction(() => window.__game.state.screen === 'gameover')
  assert.equal(await t.state(() => window.__game.party.public.menu?.title), 'Round over')
  assert.deepEqual(await t.state(() => window.__game.state.seats.map((s) => s.card)), [Array(9).fill(1), Array(9).fill(2)])
  assert.equal(await t.state(() => window.__game.state.aces), 9)
  const best = await t.state(() => window.__game.save.data.miniBest)
  assert.deepEqual(best, { Ada: 9, Bo: 18 })
  assert.equal(await t.state(() => window.__game.party.public.cards[0].score), '9 ✓')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})

test('mini golf plays with the keyboard’s meter, a controller’s, and a mouse or touch flick; the aim turns all the way round for bank shots', async () => {
  const t = await tv({ query: '?minigolf', pad: true })
  await t.page.evaluate(() => (window.__game.TUNING.mini.rollSpeed = 40))
  await soloGame(t, 'mini')
  // Aim: held right well past the green's 25°, for a bank shot.
  await t.page.keyboard.down('ArrowRight')
  await t.page.waitForFunction(() => window.__game.state.seats[0].paim > 40)
  await t.page.keyboard.up('ArrowRight')
  await t.page.evaluate(() => (window.__game.state.seats[0].paim = 0))
  // The keyboard's meter: start, power, strike.
  const from = await t.state(() => ({ ...window.__game.state.seats[0].ball }))
  await key(t.page, 'Space')
  await t.page.waitForFunction(() => window.__game.state.meter?.v > 0.4)
  await key(t.page, 'Space')
  await t.page.waitForFunction(() => window.__game.state.meter?.stage === 'accuracy' && window.__game.state.meter.v < 0.02)
  await key(t.page, 'Space')
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 20000 })
  assert.equal(await t.state(() => window.__game.state.shot.input.how), 'meter')
  assert.ok(await t.state(() => window.__game.state.shot.roll.length > 1), 'the ball rolled')
  assert.notDeepEqual(await t.state(() => window.__game.state.seats[0].ball), from)
  await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  // A controller: the same meter on its A.
  await padPress(t.page, 0)
  await t.page.waitForFunction(() => window.__game.state.meter?.v > 0.4)
  await padPress(t.page, 0)
  await t.page.waitForFunction(() => window.__game.state.meter?.stage === 'accuracy' && window.__game.state.meter.v < 0.02)
  await padPress(t.page, 0)
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 20000 })
  assert.equal(await t.state(() => window.__game.state.shot.input.how), 'meter')
  assert.equal(await t.state(() => window.__game.state.seats[0].strokes), 2)
  await t.page.evaluate(() => (window.__game.state.resultTime = 99))
  await t.page.waitForFunction(() => window.__game.state.phase === 'aim')
  // A mouse (touch goes the same way): pull down on the hole, flick up.
  await t.page.mouse.move(640, 420)
  await t.page.mouse.down()
  for (let y = 430; y <= 560; y += 26) await t.page.mouse.move(640, y)
  await t.page.waitForTimeout(80)
  await t.page.mouse.move(640, 470)
  await t.page.mouse.move(640, 380)
  await t.page.mouse.up()
  await t.page.waitForFunction(() => window.__game.state.phase === 'result', null, { timeout: 20000 })
  assert.equal(await t.state(() => window.__game.state.shot.input.how), 'flick')
  assert.deepEqual(t.errors, [])
  await t.page.close()
})
