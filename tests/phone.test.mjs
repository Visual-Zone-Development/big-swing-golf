// The phone screen (public/controller.html) in a headless browser, with a stub `controller` in
// place of the party connection and the join page's sensor messages faked from a simulated
// golfer (swing-sim.mjs). Holds SET with the mouse, swings, and checks what goes to the TV.
// Run: node --test games/big-swing-golf/tests/
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { simulateSwing } from './swing-sim.mjs'
import { TUNING } from '../src/tuning.js'

const PAGE = 'file://' + join(import.meta.dirname, '../public/controller.html')
const D = 180 / Math.PI
let browser
let page

before(async () => {
  browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
})
after(() => browser?.close())

async function open(pub = {}) {
  page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: false })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((pub) => {
    window.__sent = []
    const listeners = {}
    window.controller = {
      public: { phase: 'aim', clubs: [{ short: 'DR', carry: 240 }, { short: '7i', carry: 155 }], swing: {}, ...pub },
      mine: { active: true, club: 0, aim: 0, safe: true },
      me: { name: 'Ada', color: '#ffd23f' },
      players: [],
      on(type, fn) {
        ;(listeners[type] ??= []).push(fn)
      },
      emit(type, v) {
        for (const fn of listeners[type] ?? []) fn(v)
      },
      input(d) {
        window.__input = d
      },
      send(d) {
        window.__sent.push(d)
      },
      vibrate() {}
    }
  }, pub)
  await page.goto(PAGE)
  return errors
}

/** The join page's message: every sample, with its age and the phone's orientation. */
function toJoinPage(samples) {
  const end = samples[samples.length - 1].t
  return samples.map((s) => {
    const [ux, uy, uz] = s.up
    const beta = Math.asin(Math.max(-1, Math.min(1, uy))) * D
    const gamma = Math.atan2(-ux, uz) * D
    // rotationRate is alpha (about x), beta (about y), gamma (about z): the spec's order.
    return { age: end - s.t, a: [0, 0, 0], g: [0, 0, 9.8], w: [s.w[0], s.w[1], s.w[2]], o: [beta, gamma, 0] }
  })
}

async function holdSet() {
  const box = await page.locator('#set').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
}

test('holding SET and swinging sends the shot with its face and club speed', async () => {
  const errors = await open()
  await page.evaluate(() => window.postMessage({ type: 'motion', state: 'on' }, '*'))
  await holdSet()
  const { samples, truth } = simulateSwing({ face: 6, hz: 100 })
  await page.evaluate((s) => window.postMessage({ type: 'motion', s }, '*'), toJoinPage(samples))
  await page.waitForFunction(() => window.__sent.some((d) => d.shot), null, { timeout: 3000 })
  const shot = (await page.evaluate(() => window.__sent)).find((d) => d.shot).shot
  assert.ok(Math.abs(shot.face - truth.face) < 2, `face ${shot.face} vs ${truth.face}`)
  assert.ok(Math.abs(shot.speed - truth.speed) < truth.speed * 0.08, `speed ${shot.speed} vs ${truth.speed}`)
  assert.equal(shot.hand, 'R')
  assert.match(await page.locator('#readout').textContent(), /face 6° right|face 5° right|face 7° right/)
  await page.mouse.up()
  assert.deepEqual(errors, [])
  await page.close()
})

test('while SET is held the TV sees it, and the live swing angle', async () => {
  await open()
  await page.evaluate(() => window.postMessage({ type: 'motion', state: 'on' }, '*'))
  await holdSet()
  // Only the backswing so far.
  const { samples } = simulateSwing({ back: 200 })
  const back = samples.filter((s) => s.t < 1150)
  await page.evaluate((s) => window.postMessage({ type: 'motion', s }, '*'), toJoinPage(back))
  await page.waitForTimeout(100)
  const inp = await page.evaluate(() => window.__input)
  assert.equal(inp.a, true)
  assert.equal(inp.swp, 'back')
  assert.ok(inp.sw > 120, `swing angle ${inp.sw}`)
  await page.mouse.up()
  await page.waitForTimeout(50)
  assert.equal((await page.evaluate(() => window.__input)).a, false)
  assert.equal((await page.evaluate(() => window.__sent)).filter((d) => d.shot).length, 0)
  assert.match(await page.locator('#readout').textContent(), /No swing read/)
  await page.close()
})

test('choosing a club and aiming reach the TV', async () => {
  await open()
  await page.locator('#club-next').click()
  assert.ok((await page.evaluate(() => window.__sent)).some((d) => d.club === 1))
  const right = page.locator('[data-aim="1"]')
  const box = await right.boundingBox()
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await page.waitForTimeout(60)
  assert.equal((await page.evaluate(() => window.__input)).ax, 1)
  await page.mouse.up()
  await page.waitForTimeout(60)
  assert.equal((await page.evaluate(() => window.__input)).ax, 0)
  await page.close()
})

test('a phone without motion sensors swings with the pad: pull down, flick up', async () => {
  await open()
  await page.evaluate(() => window.postMessage({ type: 'motion', state: 'unsupported' }, '*'))
  await page.waitForTimeout(50)
  assert.equal(await page.locator('#set').isVisible(), false)
  const box = await page.locator('#pad').boundingBox()
  const x = box.x + box.width / 2
  await page.mouse.move(x, box.y + box.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(x, box.y + box.height * 0.9, { steps: 5 })
  await page.mouse.move(x + 8, box.y + box.height * 0.1, { steps: 3 })
  await page.mouse.up()
  const flick = (await page.evaluate(() => window.__sent)).find((d) => d.flick)?.flick
  assert.ok(flick, 'no flick sent')
  assert.ok(flick.power > 0.3, `power ${flick.power}`)
  assert.ok(Math.abs(flick.face) < 10, `face ${flick.face}`)
  await page.close()
})

test('a phone that hasn\u2019t read the safety tips gets them before its first swing (even if the TV started without it); I\u2019m ready sends it and shows SET', async () => {
  await open()
  await page.evaluate(() => {
    window.controller.mine.safe = false
    window.controller.emit('update', window.controller)
  })
  assert.equal(await page.locator('#lineup').isVisible(), true)
  assert.match(await page.locator('#tips').textContent(), /Give yourself room.*Hold on tight.*Smooth beats hard/s)
  assert.equal(await page.locator('#set').isVisible(), false)
  await page.locator('#ready').click()
  assert.ok((await page.evaluate(() => window.__sent)).some((d) => d.safe === true && d.ready === true))
  assert.equal(await page.locator('#lineup').isVisible(), false)
  assert.equal(await page.locator('#set').isVisible(), true)
  await page.close()
})

test('the TV\u2019s menu shows on the phone as buttons, and taps go back to the TV', async () => {
  await open()
  await page.evaluate(() => {
    Object.assign(window.controller.public, {
      paused: true,
      menu: { title: 'Settings', sel: 'music', items: [{ id: 'music', label: 'Music volume', value: '80%' }, { id: 'back', label: 'Back', value: null }] }
    })
    window.controller.emit('update', window.controller)
  })
  assert.equal(await page.locator('#menu').isVisible(), true)
  assert.equal(await page.locator('#menu-title').textContent(), 'Settings')
  assert.equal(await page.locator('#playrow').isVisible(), false)
  await page.getByRole('button', { name: 'Music volume: more' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  const sent = (await page.evaluate(() => window.__sent)).filter((d) => d.menu).map((d) => d.menu)
  assert.deepEqual(sent, [{ id: 'music', step: 1 }, { id: 'back' }])
  await page.evaluate(() => {
    window.controller.public.menu = null
    window.controller.emit('update', window.controller)
  })
  assert.equal(await page.locator('#menu').isVisible(), false)
  await page.close()
})

test('a value with a line about it (a level in the pause menu) keeps its ‹ › and shows the line under it, following the value', async () => {
  await open()
  const show = (value, sub) =>
    page.evaluate(([value, sub]) => {
      Object.assign(window.controller.public, { paused: true, menu: { title: 'Paused', sel: 'level', items: [{ id: 'resume', label: 'Resume', value: null }, { id: 'level', label: "Ada's level", value, sub }] } })
      window.controller.emit('update', window.controller)
    }, [value, sub])
  await show('Normal', 'Some help: straighter shots, putts read for you')
  assert.equal(await page.locator('#menu-items .value-note').textContent(), 'Some help: straighter shots, putts read for you')
  await page.getByRole('button', { name: "Ada's level: less" }).click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).filter((d) => d.menu).map((d) => d.menu), [{ id: 'level', step: -1 }])
  await show('Easy', 'Big help: soft swings go far, putts read and given')
  assert.equal(await page.locator('#menu-items .value-note').textContent(), 'Big help: soft swings go far, putts read and given')
  await page.screenshot({ path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/phone-pause-level.png` : undefined })
  await page.close()
})

test('the phone shows which golfer you are, in their colour', async () => {
  await open()
  await page.evaluate(() => {
    window.controller.mine.golfer = { name: 'Twirl', color: '#ff5c8a' }
    window.controller.emit('update', window.controller)
  })
  assert.equal(await page.locator('#name').textContent(), 'Ada · Twirl')
  assert.equal(await page.locator('#title').textContent(), 'Your shot, Twirl!')
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.dot')).backgroundColor), 'rgb(255, 92, 138)')
  await page.close()
})

test('when it is someone else’s shot the phone shows who is up, not the club', async () => {
  await open({ turnName: 'Bo', cards: [{ id: 'b', name: 'Bo', color: '#2ad1c9', score: '212 yd' }], turn: 'b' })
  await page.evaluate(() => {
    window.controller.mine.active = false
    window.controller.emit('update', window.controller)
  })
  assert.equal(await page.locator('#title').textContent(), 'Bo is up')
  assert.equal(await page.locator('#stage').isVisible(), false)
  assert.match(await page.locator('#scores').textContent(), /Bo212 yd/)
  await page.close()
})

test('in the Target challenge the phone says which green is called: on your shot, and while someone else is up', async () => {
  const called = { yards: 135, mult: 2, color: '#ffd23f', text: 'Go for the 135 yd · ×2 green' }
  const errors = await open({ mode: 'targets', called, ballsLeft: 'Bo: ball 3 of 10 · the 175 yd · ×2.5' })
  await page.evaluate(() => window.controller.emit('update', window.controller))
  assert.match(await page.locator('#hint').textContent(), /^Go for the 135 yd · ×2 green!\n/)
  await page.evaluate(() => {
    window.controller.mine.active = false
    window.controller.emit('update', window.controller)
  })
  assert.equal(await page.locator('#hint').textContent(), 'Bo: ball 3 of 10 · the 175 yd · ×2.5')
  assert.deepEqual(errors, [])
  await page.close()
})

test('on the putting green the phone shows the putter and the read, and a putting stroke sends the putt', async () => {
  const errors = await open({ mode: 'putting', clubs: [{ short: 'PT', sub: 'putter' }], swing: TUNING.putting.reader })
  await page.evaluate(() => {
    window.controller.mine.putt = '18 ft · uphill 3 in'
    window.controller.emit('update')
  })
  // The putter has no carousel: the putt's read takes its place, and the how-to is behind the ?.
  assert.equal(await page.locator('#carousel').isVisible(), false)
  assert.equal(await page.locator('#title').textContent(), 'Your putt')
  assert.equal(await page.locator('#putt-ft').textContent(), '18 ft')
  assert.equal(await page.locator('#putt-line').textContent(), 'Uphill 3 in')
  assert.equal(await page.locator('#set-sub').textContent(), 'hold & putt')
  assert.equal(await page.locator('#aim').textContent(), 'At the cup')
  await page.locator('#help').click()
  assert.equal(await page.locator('#howto-title').textContent(), 'How to putt')
  assert.match(await page.locator('#howto-text').textContent(), /^Grip it like a putter/)
  await page.locator('#howto-done').click()
  assert.equal(await page.locator('#howto').isVisible(), false)
  await page.evaluate(() => window.postMessage({ type: 'motion', state: 'on' }, '*'))
  await holdSet()
  const { samples, truth } = simulateSwing({ back: 12, backTime: 0.55, downTime: 0.36, follow: 18, roll: 3, noise: 1, hz: 100 })
  await page.evaluate((s) => window.postMessage({ type: 'motion', s }, '*'), toJoinPage(samples))
  await page.waitForFunction(() => window.__sent.some((d) => d.shot), null, { timeout: 3000 })
  const shot = (await page.evaluate(() => window.__sent)).find((d) => d.shot).shot
  assert.ok(Math.abs(shot.speed - truth.speed) < truth.speed * 0.1, `speed ${shot.speed} vs ${truth.speed}`)
  assert.ok(Math.abs(shot.face) < 1.5, `face ${shot.face}`)
  assert.match(await page.locator('#readout').textContent(), /^Stroke \d+°\/s · square face/)
  await page.mouse.up()
  assert.deepEqual(errors, [])
  await page.close()
})

/** Swing (simulated, sent like the join page) with SET held; returns the bar and what the TV got. */
async function swingBar(o) {
  await open({ swing: { ...TUNING.swing.reader, backFull: 200, full: 1050, commit: 0.5, maxBack: 1.2 } })
  await page.evaluate(() => window.postMessage({ type: 'motion', state: 'on' }, '*'))
  await holdSet()
  const { samples } = simulateSwing(o)
  await page.evaluate((s) => window.postMessage({ type: 'motion', s }, '*'), toJoinPage(samples))
  await page.waitForFunction(() => window.__sent.some((d) => d.shot), null, { timeout: 3000 })
  await page.waitForTimeout(100) // a frame for the bar
  const bar = await page.evaluate(() => ({ width: parseFloat(document.getElementById('fill').style.width), color: getComputedStyle(document.getElementById('fill')).backgroundColor, bk: window.__input.bk }))
  await page.mouse.up()
  await page.close()
  return bar
}

test('the bar is the power the backswing set: it holds through a committed downswing and turns lime', async () => {
  const bar = await swingBar({ back: 200 })
  assert.ok(bar.width > 90, `bar ${bar.width}%`)
  assert.equal(bar.color, 'rgb(182, 240, 74)')
  assert.ok(bar.bk > 180, `the TV hears the backswing: ${bar.bk}°`)
})

test('a lazy downswing keeps the bar where the backswing put it, but not lime', async () => {
  const bar = await swingBar({ back: 200, downTime: 1.2 }) // ~330°/s at impact; a full bar needs 525
  assert.ok(bar.width > 90, `bar ${bar.width}%`)
  assert.equal(bar.color, 'rgb(255, 210, 63)')
})

test('the Wardrobe shows the TV’s choices, sends a tap, highlights what you wear, and closes on your shot', async () => {
  const wardrobe = { hat: [{ id: 'none', label: 'No hat' }, { id: 'bucket', label: 'Bucket hat' }, { id: 'shark', label: 'Shark-fin cap' }], top: [{ id: 'none', label: 'No top' }, { id: 'polo', label: 'Golf polo' }], acc: [{ id: 'none', label: 'Nothing' }, { id: 'lei', label: 'Flower lei' }] }
  const errors = await open({ wardrobe })
  await page.evaluate(() => {
    window.controller.mine.active = false
    window.controller.mine.outfit = { hat: 'bucket', top: 'none', acc: 'none' }
    window.controller.emit('update')
  })
  await page.locator('#dress').click()
  assert.equal(await page.locator('#wardrobe').isVisible(), true)
  assert.equal(await page.locator('#wardrobe button[data-slot].on').count(), 3) // one per slot (Swing has its own row)
  assert.match(await page.locator('#wardrobe button.on').first().textContent(), /Bucket hat/)
  await page.locator('#wardrobe button', { hasText: 'Shark-fin cap' }).click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { outfit: { hat: 'shark' } })
  // The TV confirms: the highlight moves.
  await page.evaluate(() => {
    window.controller.mine.outfit = { hat: 'shark', top: 'none', acc: 'none' }
    window.controller.emit('update')
  })
  assert.match(await page.locator('#wardrobe button.on').first().textContent(), /Shark-fin cap/)
  // Your shot comes round: back to the club.
  await page.evaluate(() => {
    window.controller.mine.active = true
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#wardrobe').isVisible(), false)
  assert.equal(await page.locator('#set').isVisible(), true)
  assert.deepEqual(errors, [])
  await page.close()
})

test('the Wardrobe has Swing: right- or left-handed, a tap tells the TV, and the highlight follows what the TV says', async () => {
  const wardrobe = { hat: [{ id: 'none', label: 'No hat' }], top: [{ id: 'none', label: 'No top' }], acc: [{ id: 'none', label: 'Nothing' }] }
  const errors = await open({ wardrobe })
  await page.evaluate(() => {
    window.controller.mine.active = false
    window.controller.mine.outfit = { hat: 'none', top: 'none', acc: 'none' }
    window.controller.mine.hand = 'R'
    window.controller.emit('update')
  })
  await page.locator('#dress').click()
  const swing = page.locator('#wardrobe button[data-hand]')
  assert.deepEqual(await swing.allTextContents(), ['RRight-handed', 'LLeft-handed'])
  assert.equal(await page.locator('#wardrobe button[data-hand].on').getAttribute('data-hand'), 'R')
  await page.locator('#wardrobe button[data-hand="L"]').click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { hand: 'L' })
  await page.evaluate(() => {
    window.controller.mine.hand = 'L'
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#wardrobe button[data-hand].on').getAttribute('data-hand'), 'L')
  assert.deepEqual(errors, [])
  await page.close()
})

test('the Line-up: pick your level (it says what it does), see everyone else\u2019s, dress your bean, then I\u2019m ready', async () => {
  const wardrobe = { hat: [{ id: 'none', label: 'No hat' }, { id: 'bucket', label: 'Bucket hat' }], top: [{ id: 'none', label: 'No top' }], acc: [{ id: 'none', label: 'Nothing' }] }
  const levels = [
    { id: 'easy', label: 'Easy', sub: 'More help', icon: 'E' },
    { id: 'normal', label: 'Normal', sub: 'Some help', icon: 'N' },
    { id: 'pro', label: 'Pro', sub: 'No help', icon: 'P' }
  ]
  const lineup = [
    { name: 'Ada', color: '#ffd23f', level: 'normal', ready: false },
    { name: 'Bo', color: '#ff5c8a', level: 'pro', ready: true }
  ]
  const errors = await open({ phase: 'lineup', wardrobe, levels, lineup })
  await page.evaluate(() => {
    Object.assign(window.controller.mine, { active: false, seated: true, safe: true, tips: false, ready: false, level: 'normal', hand: 'R', outfit: { hat: 'none', top: 'none', acc: 'none' } })
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#lineup').isVisible(), true)
  assert.equal(await page.locator('#tips').isVisible(), false) // not the party's first game
  assert.deepEqual(await page.locator('#others .who').allTextContents(), ['BoPro ✓']) // everyone but you
  assert.deepEqual(await page.locator('#lineup button[data-level]').allTextContents(), ['EEasy', 'NNormal', 'PPro'])
  assert.equal(await page.locator('#lineup button[data-level].on').getAttribute('data-level'), 'normal')
  assert.equal(await page.locator('#lineup .level-sub').textContent(), 'Some help')
  await page.locator('#lineup button[data-level="easy"]').click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { level: 'easy' })
  await page.evaluate(() => {
    window.controller.mine.level = 'easy'
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#lineup button[data-level].on').getAttribute('data-level'), 'easy')
  assert.equal(await page.locator('#lineup .level-sub').textContent(), 'More help')
  // Your bean and your swing are here too.
  await page.locator('#lineup button', { hasText: 'Bucket hat' }).click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { outfit: { hat: 'bucket' } })
  await page.locator('#lineup button[data-hand="L"]').click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { hand: 'L' })
  // I'm ready: the TV confirms, and you can still change your mind until it starts.
  await page.locator('#ready').click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { ready: true, safe: true })
  await page.evaluate(() => {
    window.controller.mine.ready = true
    window.controller.emit('update')
  })
  assert.match(await page.locator('#ready').textContent(), /Ready ✓/)
  assert.equal(await page.locator('#lineup button[data-level="pro"]').isEnabled(), true)
  // The game starts: the Line-up goes.
  await page.evaluate(() => {
    window.controller.public.phase = 'aim'
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#lineup').isVisible(), false)
  assert.deepEqual(errors, [])
  await page.close()
})

test('the first game of a party shows the safety tips in the Line-up', async () => {
  const errors = await open({ phase: 'lineup', levels: [{ id: 'normal', label: 'Normal', sub: '', icon: 'N' }], lineup: [] })
  await page.evaluate(() => {
    Object.assign(window.controller.mine, { active: false, seated: true, safe: false, tips: true, ready: false })
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#tips').isVisible(), true)
  assert.deepEqual(errors, [])
  await page.close()
})

test('a menu of games shows as big cards with a line and an icon each, and a tap picks one', async () => {
  const items = [
    { id: 'practice', label: 'Driving range', sub: 'Hit away and see every number', icon: '🏌️', value: null },
    { id: 'course', label: 'The course', sub: 'One hole by the sea, par 4', icon: '🌊', value: null },
    { id: 'back', label: 'Back', value: null }
  ]
  const errors = await open({ phase: 'menu', menu: { title: 'What are we playing?', sel: 'practice', items } })
  assert.equal(await page.locator('#menu-title').textContent(), 'What are we playing?')
  assert.equal(await page.locator('#menu-items button.card').count(), 2)
  assert.match(await page.locator('#menu-items button.card').nth(1).textContent(), /The course.*One hole by the sea/)
  const box = await page.locator('#menu-items button.card').first().boundingBox()
  assert.ok(box.height >= 80, `cards are big enough to hit: ${box.height}px`)
  await page.locator('#menu-items button.card', { hasText: 'The course' }).click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { menu: { id: 'course' } })
  assert.deepEqual(errors, [])
  await page.close()
})

test('the club carousel: one big card with its neighbours peeking, ‹ › and a swipe change club, and the ends stop', async () => {
  const clubs = [['DR', 240], ['3W', 215], ['5i', 175], ['7i', 155]].map(([short, carry]) => ({ short, carry }))
  const errors = await open({ clubs })
  const card = async () => [await page.locator('#club-short').textContent(), await page.locator('#club-sub').textContent(), await page.locator('#peek-prev').textContent(), await page.locator('#peek-next').textContent()]
  assert.deepEqual(await card(), ['DR', '240 yd', '', '3W'])
  assert.equal(await page.locator('#club-prev').isDisabled(), true) // the driver is the longest
  assert.equal(await page.locator('.pips i.on').count(), 1)
  // A swipe left across the card: the next (shorter) club.
  const box = await page.locator('#club-card').boundingBox()
  await page.mouse.move(box.x + box.width - 10, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 10, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { club: 1 })
  // The TV says which club: the card follows.
  await page.evaluate(() => {
    window.controller.mine.club = 3
    window.controller.emit('update')
  })
  assert.deepEqual(await card(), ['7i', '155 yd', '5i', ''])
  assert.equal(await page.locator('#club-next').isDisabled(), true)
  await page.locator('#club-prev').click()
  assert.deepEqual((await page.evaluate(() => window.__sent)).at(-1), { club: 2 })
  assert.deepEqual(errors, [])
  await page.close()
})

test('aim shows in words and as a knob between full left and full right', async () => {
  const errors = await open({ aimMax: 30 })
  const knob = async () => {
    const t = await page.locator('.aim-track').boundingBox()
    const k = await page.locator('#aim-knob').boundingBox()
    return (k.x + k.width / 2 - t.x) / t.width
  }
  assert.equal(await page.locator('#aim').textContent(), 'Straight')
  assert.ok(Math.abs((await knob()) - 0.5) < 0.02)
  await page.evaluate(() => {
    window.controller.mine.aim = -15
    window.controller.emit('update')
  })
  await page.waitForTimeout(150) // the knob slides
  assert.equal(await page.locator('#aim').textContent(), '15° left')
  assert.ok(Math.abs((await knob()) - 0.25) < 0.02)
  assert.deepEqual(errors, [])
  await page.close()
})

test('your shot is uncluttered: where you are under the heading, the how-to behind ?, no Wardrobe, and the motion chip only when something needs doing', async () => {
  const errors = await open({ where: 'Hole 1 of 3 · par 4 · 301 yd to the pin' })
  await page.evaluate(() => {
    window.controller.mine.outfit = { hat: 'none', top: 'none', acc: 'none' }
    window.postMessage({ type: 'motion', state: 'on' }, '*')
  })
  await page.waitForTimeout(50)
  await page.evaluate(() => window.controller.emit('update'))
  assert.equal(await page.locator('#hint').textContent(), 'Hole 1 of 3 · par 4 · 301 yd to the pin\nTap ? for how to swing.')
  assert.equal(await page.locator('#dress').isVisible(), false)
  assert.equal(await page.locator('#howto').isVisible(), false)
  await page.locator('#help').click()
  assert.match(await page.locator('#howto-text').textContent(), /^Grip it like a club/)
  await page.locator('#howto-done').click()
  // No sensors: the chip says so.
  await page.evaluate(() => window.postMessage({ type: 'motion', state: 'denied' }, '*'))
  await page.waitForTimeout(50)
  assert.equal(await page.locator('#state').isVisible(), true)
  assert.equal(await page.locator('#state').textContent(), 'Motion blocked: touch pad')
  assert.deepEqual(errors, [])
  await page.close()
})

test('while someone else is up, a round shows its scorecard: par along the top, strokes per hole, whoever is up outlined, and the Wardrobe', async () => {
  const scorecard = { name: 'Seaside', pars: [4, 3, 4], hole: 1, rows: [{ id: 'a', name: 'Ada', color: '#ff8a3d', holes: [5, null, null], total: '5' }, { id: 'b', name: 'Bo', color: '#ff5c8a', holes: [4, null, null], total: '4' }] }
  const errors = await open({ turn: 'b', turnName: 'Bo', scorecard, cards: [{ id: 'b', name: 'Bo', color: '#ff5c8a', score: '4' }], ballsLeft: 'Hole 2 of 3 · Beach Hut Bay · par 3 · Bo is away, 153 yd out' })
  await page.evaluate(() => {
    window.controller.mine.active = false
    window.controller.mine.outfit = { hat: 'none', top: 'none', acc: 'none' }
    window.controller.emit('update')
  })
  assert.equal(await page.locator('#title').textContent(), 'Bo is up')
  assert.equal(await page.locator('#avatar').textContent(), 'B')
  assert.equal(await page.locator('.card-name').textContent(), 'Scorecard · Seaside')
  const rows = await page.locator('.card-table tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent)))
  assert.deepEqual(rows, [['Hole', '1', '2', '3', 'Tot'], ['Par', '4', '3', '4', '11'], ['Ada', '5', '–', '–', '5'], ['Bo', '4', '–', '–', '4']])
  assert.equal(await page.locator('.card-table tr.turn').textContent(), 'Bo4––4')
  assert.equal(await page.locator('#dress').isVisible(), true)
  assert.deepEqual(errors, [])
  await page.close()
})
