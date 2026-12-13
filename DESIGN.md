# Big Swing Golf: design brief

*Called Toybox Golf until 0.5.0, then Seaside Swing until 0.10.0. Seaside is now the name of the first course.*

> Your phone is the golf club: pick a club, aim, hold SET and swing for real, and a cartoon golfer smacks the ball down a 3D range. Swing hard for distance; square the club face for a pure, straight shot.

*Status: playable (driving range) · Version: 0.3.0*

## Kickoff
| Topic | Answer |
|---|---|
| Concept / genre | Arcade golf, sports party game. The TV is the course, each phone is a club |
| 2D or 3D | 3D (three.js, `--vite`) |
| Art style | A sunny ocean resort, polished and rounded (concept direction A, "Sunny Resort"). Every golfer is a bean (concept round 3): same body in their own colour, a wardrobe to choose from, and really expressive faces. Beans are chunky jelly-bean capsules on thick stubby limbs (0.13.0), in a vinyl-toy, soft-play look (references: Fall Guys, Stumble Guys; genre conventions only). **Next:** a richer course and grass (concepts M8–M10) |
| Players | Party, 1–4. Each player swings their own phone; local controllers can take a seat; "Play on this screen" is solo with the machine's own controls. Turns rotate after every shot |
| Devices | The shared screen is a Deck or handheld on a TV, a PC, or a tablet; the view fills it (1280×800 grows to 1422×800 on 16:9, 1280×960 on 4:3, no bars); phones are the clubs. Plays on: Handheld & controller, Desktop, Tablet, Party. Not Phone: a phone is the controller, never the screen, so the manifest has no `phone` field |
| Feel | Arcadey, not a simulator: tidy carries, big readable curves, a crack and a whistle on every strike |
| Camera / view | Behind the ball (golfer to one side) while aiming, a chase cam on the ball in flight, then looking down at where it stopped |
| Session and structure | Two places: the **Driving range** (Practice, endless; Target challenge, 10 balls each) and the **Putting green** (Practice, a fresh putt every turn; the Putting challenge, 9 holes on the green, went in 0.21.0). Later: **mini golf** and **full courses** |
| Like which game? | Wii Sports golf and Topgolf (swing the controller, hit targets), but our own toy world |
| Audience and difficulty | Everyone, family couch play. Each player picks their own difficulty, **Easy, Normal or Pro**, so a kid and a grown-up can play the same game. Normal is the default and plays as the game did before levels (see [Difficulty](#difficulty)) |
| Assets | All procedural: three.js primitives, generated textures *(assumed)* |
| Sound and music | Generated SFX (swish, crack, whistle, thump, target fanfares) and a bouncy loop *(assumed)* |
| Progression | Longest drive, best Target challenge score, longest holed putt and best round per course per player name *(assumed)* |

## Fun targets
- **Primary: Sensation.** Your real swing becomes the shot: how hard you swing is how far it goes, the club face you bring back to the ball is whether it flies straight. A crack, a chase cam and a big yardage counter.
- **Secondary: Fellowship.** Pass-the-turn party play: everyone watches every shot, the map shows whose balls went where.
- **Tertiary: Challenge.** The Target challenge: the game calls a green for every ball; judge the power for it and hold your face square.

## Core loop
- **Moment-to-moment:** pick a club → aim → hold SET, swing → the ball flies (curve and distance from your swing) → the readout says why
- **Round:** Practice: one shot each, round and round. Target challenge: 10 balls each, a green called for every ball (five greens worth ×1 to ×3, double on the called one)
- **Meta:** longest drive and best challenge per player; later, mini golf and courses

## The 8 formal elements
| Element | This game |
|---|---|
| Players | 1–4, turn-based, one shared range |
| Objectives | Practice: hit it far and straight. Targets: score the most points in 10 balls. Putting: hole it |
| Procedures | Club (7 clubs), aim (±30°), swing (phone motion, or the meter / flick fallbacks). Putting: the putter only, aim ±25° off the line to the cup, a putting stroke |
| Rules | Distance = club × power (a full swing carries the club's distance, past full goes a little further and wilder). Start direction ≈ face, curve = face − path. Target points: where the ball first lands; ring points (30 / 20 / 10) × green multiplier (×1 at 60 yd to ×3 at 220 yd), × 2 more on the green called for that ball (see [The Target challenge](#the-target-challenge)) |
| Resources | Target challenge: 10 balls. The course: inside 3 ft on the green it's a gimme (in, one more putt; 5 ft on Easy, none on Pro) |
| Conflict | Your own swing: power vs. control. Far greens score more but need a long club and a square face |
| Boundaries | One range, 300 yards, fairway fanning out with rough at the sides. The putting green just in front of the tee: 21 × 18 m, sloped, with a fringe. The course: its own coast, hills and valleys south of the range, about 550 × 450 m |
| Outcome | Practice: none (yardages and the shot map; on the green, holed out of tries). Targets: ranked totals, bests saved. The course and mini golf: a scorecard against par, best rounds saved |

## Motion pipeline
The phone is held like a club grip: both hands, screen up toward your eyes, top pointing at the ball, thumbs on SET. Holding SET arms the swing reader; letting go before a swing cancels it, so waving the phone around never takes a shot.

**Phone (`createSwingReader()` in `public/controller.html`)**, from every sensor sample (60–200 a second, `createPhoneMotion()` from the kit):
- **Address:** while still, learn "up" in the phone's axes.
- **Backswing:** turning starts it (`start`, 90°/s). The phone's orientation is integrated as a quaternion from address, so big swings (a full swing turns the club ~250°) and arms-plus-wrists turning come out right.
- **Downswing:** a hard turn the other way (`reverse`, 140°/s, after at least `minBack` 25° back). Its axis is the swing plane's normal. The wrists rolling the face back square turn the phone about the shaft at the same time, which doesn't move the club head, so that roll is taken out of the axis.
- **Impact:** the moment the swing angle comes back to address, where the ball was (interpolated between samples). If the gyro tops out (some phones read only ±1000 or ±2000°/s) and the angle never comes back, the fastest moment counts instead.
- **What's measured at impact:** club speed (°/s about the swing axis), **face** (where the club face points now vs. at address, levelled; + = right of the target line; a change, so it doesn't depend on the hold), **path** (the swing plane's direction along the ground vs. the screen's left-right edge at address; this one does rely on the hold), backswing size, tempo, and which side of the ball you stand (from where the screen faces).
- Sent as `{ shot: { speed, peak, face, path, back, tempo, hand, ms } }`. While SET is held the phone also sends `a`, the live swing angle `sw` and phase `swp`, so the TV golfer follows your backswing.
- Every reader threshold comes from the TV (`party.public.swing` = `TUNING.swing.reader`).

**TV (`src/shot.js`, `src/flight.js`):** **the backswing sets the power**, the downswing delivers it (`strokePower`). Power = how far back ÷ `TUNING.swing.backFull` (160 / 200 / 240° on Easy / Normal / Pro, the player's [level](#difficulty)), up to 1.2 for an overswing. That's what the phone's bar shows as you take it back, and the bar holds while you come down. The downswing has to commit: reach half (`commit`) of the full club speed for that power (`TUNING.swing.full`: 750 / 1050 / 1400°/s). Then you get all of it, and swinging down harder adds nothing. Slower, the shot is softer in proportion, and the TV and phone say "swing through faster". The bar turns lime once the downswing is fast enough. (Until 0.4.1 power was club speed alone; the bar filled on the backswing and then fell back to the downswing's speed, so a smooth swing tapped the ball.) Face and path pass a 1.5° dead zone and the level's straight-shot help (×0.35 on Easy, ×0.6 on Normal, none on Pro); past full power the face gets wilder. Each club is calibrated so a full, square strike carries its listed distance; the flight has drag, fading backspin lift and a tilted spin axis for the curve, then bounce and roll (less in the rough).

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Address: SET pressed (learn "up" while still)
    Address --> Back: turning > 90°/s
    Back --> Address: stops for 0.45 s (a waggle) or 4 s pass
    Back --> Down: ≥ 25° back, then turning back > 140°/s
    Down --> Address: no impact within 1.5 s
    Down --> Done: swing angle returns to address (or the turn fades, gyro topped out)
    Done --> Idle: SET let go
    Address --> Idle: SET let go
    Back --> Idle: SET let go (no shot)
    note right of Done: sends { shot } at impact
```

**The Line-up, and safety first:** every game starts with the **Line-up** (`phase: 'lineup'`), after *What are we playing?*, Play again or Restart.
- **On the TV** (`drawLineup()`, redrawn in 0.17.0), top to bottom, and no two of these ever overlap (at 1–4 players, any text size; the tests check `window.__game.lineup`):
  - *Line-up*, with what's being played in a cream pill under it.
  - The safety tips (see below).
  - A card per player: their colour disc with their initial and their name, their [level](#difficulty) as a big pill in its colour (with ‹ › on it when this machine changes it), a line saying what it does, and a status bar: **✓ Ready** in lime with a lime ring round the card, *Picking on their phone*, *A when ready* for a local pad, or *Away* (dimmed) for a lost phone.
  - One line on a navy pill saying who the game is waiting for (*Waiting for Bo: pick a level, then tap I'm ready on your phone*; *Everyone's ready!*).
  - One gold **Start now** button on the bottom edge, with the button that presses it in a navy key cap (none with a mouse or touch). While the tips must still be read it is pale and fills up over `TUNING.safetyMin`.
  - Everyone's bean stands at the tee behind, in their outfit, smiling once they're ready.
- **On each phone:** *Get ready*, with everyone else's picks as chips (`party.public.lineup`), then *Difficulty*, your outfit and *Swing*, and a big **I'm ready** pinned to the bottom (`{ ready, safe }`). Until the game starts you can still change anything.
- **The safety tips:** the first game of a party shows them in full, on the TV as three cream cards (an icon, a title, one line each) and on each phone above the outfit: give yourself room; hold on tight with both hands, a grippy case or wrist strap helps; smooth beats hard, never let go. I'm ready also uncovers SET. Every later Line-up in a party with phones keeps them as three slim reminders (icon and title). Without phones there are none.
- **When it starts:** when every phone (and local pad, with its A) is ready. Or the TV starts it with A / Start now: straight away, except while the tips are up, when it waits `TUNING.safetyMin` (2.5 s) so they can be read. A lost phone can't block it.
- **A phone that missed the tips** (the TV started without it, or it joined mid-game) gets them, with I'm ready, before its first swing. The TV says "Read the safety card on your phone first".
- **Playing on this screen:** the Line-up has no tips (nobody swings a phone). ◀ ▶ (or a click or tap on the pill's ‹ ›) changes your level and A (or Start) starts. A local pad's ◀ ▶ changes its own level.
- `{ safe }` (the older phone page's I'm ready) still counts as ready.

```mermaid
stateDiagram-v2
    Pick --> Lineup: a game is picked, Play again, Restart
    Lineup --> Aim: every phone and local pad is ready
    Lineup --> Aim: A / Start now on the TV (after 2.5 s while the tips are up)
    note right of Lineup: levels, outfits and swing can change, shots are ignored, tips on a party's first game
```

**Menus on the phone** (`src/phone-menus.js`): the TV publishes whichever menu is open (`party.public.menu`: title, items, current values) and any phone shows it as buttons (‹ › for values). A tap comes back as `{ menu: { id } }`, `{ menu: { id, step } }` or `{ menu: { back } }` and is fed into that same `menu.js` menu as a press, so Quit to library, onChange and saving behave exactly as on the TV.

**Fallbacks:** a phone without sensors (plain http, permission denied) gets a pad: pull down, flick up; the flick's speed is power, its lean is the face. On the TV: a three-press meter (A starts the backswing, A sets the power, A on the line strikes; early opens the face, late closes it) for controllers and keyboards, and pull-down-and-flick on the screen for mouse and touch.

## The putting green
Here to try putting with the phone before mini golf and courses need it.

- **The green** (`src/putting.js`, drawn by `scenery.js`): a 21 × 18 m green just in front of the tee, shown only in the putting modes. It tilts gently (falling right, rising toward the back) with a ridge, a hollow and a crown, so most putts break. A fringe slopes down to the range around it. A faint 1 m grid follows the surface, with little white arrows pointing downhill (longer where it's steeper) and lighter grass where it's higher, so the break can be read from the couch. The HUD and the phone give the read: distance and how far up or down (`23 ft · uphill 9 in`).
- **The stroke** is the same SET-and-swing, held like a putter grip. The phone's swing reader gets putting settings (`TUNING.putting.reader`, sent as `party.public.swing`): a putt starts at 15°/s and needs only 3° back and 20°/s at impact, because a putting stroke is about 10–25° back and 40–150°/s through the ball. The full swing's settings would ignore it. **The backstroke sets how far it rolls, and the bar is scaled to the putt** (0.9.0): a full backstroke (30°, `TUNING.putting.backFull`, scaled by the level's swing power) rolls twice the putt on the flat, and the distance goes in proportion, so **halfway back is the cup** whether it's 3 ft or 30 (with the help on, at the help's pace, slope included; with it off, the straight distance, so the slope is yours to read). The same stroke for every putt, and a wobble of a degree or two costs the same small share of any of them (2° on a 3-footer is about half a foot). The phone shows how far the stroke will roll, in feet, as you take it back. Before, the ball speed went with the backstroke, so the distance went with its square: a 2° wobble turned a 3-footer into anything from 1.6 to 5 ft. The through-stroke has to commit, more gently than a full swing (30% of the club speed its backstroke asks for, at 0.028 m/s per °/s). The face sets the start line (90% face, 10% path), with a 1° dead zone and the level's straight-shot help. The meter, flick and pad give power instead: power 1 rolls 50 ft on the flat, and the meter marks where the cup is.
- **The roll:** rolling friction 0.62 m/s² (about a 10 on the Stimpmeter); the slope pulls with 5/7 of gravity along it (a rolling ball); the fringe slows it 3× and the range 9×. It stops when slower than 0.04 m/s and the slope can't move it. The cup is 0.15 m across the radius, about 2.5× the ball as drawn, as on a real green.
- **At the cup (forgiving on purpose: easy to pick up):** the cup is 0.19 m across the radius, about 3× the ball. When the ball's centre passes over the hole, it drops if it's slower than 2.3 m/s, scaled by how far off the middle it is. Off the very edge (beyond 55% of the radius) and a bit too fast, it lips out, swung round the rim and out. Much too fast, it hops over and runs on. Near the cup and slow (within 0.45 m, under 1.1 m/s), the cup draws it in, so a ball dying beside the rim drops. These are Normal's numbers: Easy catches firmer putts and pulls from further away, Pro catches only gentler ones, lips out more and never pulls (see [Difficulty](#difficulty)). The cup is drawn the same size at every level.
- **The help** (on for Easy and Normal, the default; off for Pro): the game reads every putt by rolling it (`planPutt`). The aim starts on the line that allows for the break. A dotted guide on the green follows the roll at the help's pace (about 1 ft past the cup) and the current aim. A white mark on the phone's bar (and the TV's) says how far back to take it; the meter's cup tick moves to the same pace. So a new player only has to take it back to the mark and stroke through.
- **Practice:** every turn is a fresh putt to one of the nine cups, cycling short (8–13 ft), middling (13–23 ft) and long (23–36 ft), always putting roughly downrange. Scores show holed out of tries. The longest holed putt is saved per name.
- **The Putting challenge** (nine holes on the green, fewest putts) went in 0.21.0: putting practice stays, and the course's greens are where putts count. A save that last played it starts on putting practice; its bests (`puttBest`) are left in the save.


## The Target challenge
Ten balls each at the range's five ringed greens (60, 95, 135, 175 and 220 yd, worth ×1 to ×3). Since 0.17.0 **the game calls a green for every ball**, so each one is a small challenge (pick the club, judge the power, hold the face square) instead of everyone blasting at the far green.

- **The called order** (`calledOrder()` in `src/targets.js`): each green twice in the ten balls, shuffled from a seed drawn when the game starts, never the same green twice running and never three short (60, 95) or three long (175, 220) in a row. Every player in a game gets the same order, ball for ball, so it's fair; the next game gets a new one. `state.called` holds it.
- **Before each ball** the game aims at the called green and picks the shortest club that reaches it with a full swing (`clubFor(yards + 5)`); the player can still change both. It shows on the TV as a gold beam and a pulsing ring over that green and a glow on its flag (`scenery.js`), a gold tag over its flag (*135 yd ×2*), *Go for the 135 yd · ×2* on the hole card and a gold ring round its dot on the shot map; on the phone whose shot it is, *Go for the 135 yd · ×2 green!* before the how-to, and on everyone else's after the ball count (`party.public.called`, `party.public.ballsLeft`).
- **Scoring** (`scoreLanding(p, T, called)`): where the ball first lands. On the called green: its ring's points × the green's multiplier × `TUNING.targets.calledBonus` (2), and the ribbon says *Called it! +120*. On another green: its points without the bonus (*Wrong green +45*, *The 95 yd, not the 175*), so a near miss isn't zero. Off every green: nothing, and how far it was from the target.
- **Results:** ranked totals, and how many of the ten landed on the called green (*7/10 called*). Bests are saved per name in `calledBest`: they score differently from the free-for-all before 0.17.0, whose bests stay in `targetsBest` and aren't shown.

```mermaid
flowchart LR
    start[Game starts] --> order["calledOrder(seed): each green twice"]
    order --> ball[Ball n: the green called for it]
    ball --> setup[Aim and club picked for it; beam, tag, map ring, phone]
    setup --> swing[Swing]
    swing --> land{Where it lands}
    land -->|the called green| called["rings × green × 2: Called it!"]
    land -->|another green| other["rings × green: Wrong green"]
    land -->|no green| miss[Missed: 0]
    called --> next{Balls left?}
    other --> next
    miss --> next
    next -->|yes, whoever has hit fewest| ball
    next -->|no| results["Results: totals, n/10 called, calledBest"]
```

## Mini golf: the Boardwalk
**Mini golf** in *What are we playing?* (0.19.0) is **the Boardwalk**: nine toy holes on a wooden boardwalk on the range's right, by the beach huts, between the 50- and 100-yard boards (`BOARDWALK` in `src/minigolf-holes.js`). Every hole sits on the same spot and only the one being played is shown; the range keeps its tufts, bushes and flowers off the boardwalk (`MINI_PARK`). Par 26.

| Hole | Par | What's on it |
|---|---|---|
| 1 **Straight Away** | 2 | A straight lane: the warm-up |
| 2 **Bank On It** | 2 | Up a lane into an angled bumper in the corner, and off it along the top to the cup (a dogleg off a bank) |
| 3 **Ramp Up** | 3 | Firm enough up the ramp onto the raised deck, or it rolls back to your feet |
| 4 **Pipe Dream** | 3 | A wall right across: in the pipe on the right, out on the left |
| 5 **Windmill** | 3 | Through the gap under the windmill, between its blades |
| 6 **Fork in the Road** | 3 | A hedge splits it: the short way left squeezes past a pond, the safe way right is longer (sand by the cup) |
| 7 **Gatekeeper** | 3 | A gate slides open and shut across the gap: wait for it |
| 8 **Step Down** | 3 | Two levels: off the end of the top deck and down onto the green below |
| 9 **Lighthouse** | 4 | The finisher: up onto the pier, past the spinning bar and through the lighthouse's door |

- **Every hole can be holed in one:** each keeps its `ace` (a line, a pace a full bar can give, a moment on the hole's clock), and the tests play each one in. **None traps a ball:** a test player (`tests/mini-robot.mjs`) that knows how far every spot is from the cup the way a ball must go (round walls, up ramps but not up a step, down a drop, through a pipe) holes out within the stroke limit from the tee and from wherever random putts stop.
- **A hole in one** is its own moment: *Hole in one!* (*Windmill in one!* under it), a fanfare, a big burst of confetti from the cup in the player's colour, everyone cheering, the camera jolting, a long buzz on the phone, and the moment holds 4.8 s instead of 3.2.
- **The look:** each hole on a boardwalk of planks; a red-and-white lighthouse with a glowing lamp over the last hole's door; a hedge with blossoms in a wooden planter filling Fork in the Road's middle.
- **The rules** are the engine's (below): farthest from the cup putts next, up to 6 strokes a hole (picked up, scoring 7), a penalty for water or off the hole, a scorecard against par, a winner, and the best full round per name (`miniBest`). The toys' clock between putts runs at `TUNING.mini.clockRate` (1; the tests hold it still with 0).

```mermaid
stateDiagram-v2
    [*] --> Tee: the hole announced (Hole n · name · par)
    Tee --> Putt: everyone putts from the tee in seat order
    Putt --> Putt: the farthest from the cup putts next
    Putt --> Holed: in (in one: the hole-in-one moment)
    Putt --> Penalty: in the water or off the hole (+1)
    Penalty --> Putt: again from where it was putted
    Putt --> PickedUp: 6 strokes and not in (scores 7)
    Holed --> Putt: others still out
    PickedUp --> Putt: others still out
    Holed --> NextHole: everyone in
    PickedUp --> NextHole: everyone in
    NextHole --> Tee: holes 2–9
    NextHole --> Scorecard: after hole 9 (winner, bests)
```

## Mini golf: the engine
Mini golf is the putting green's stroke and roll on toy holes (0.18.0). The engine's own four test holes, one or two pieces each, replace the Boardwalk with `?minigolf` in the address.

- **A hole is data** (`src/minigolf-holes.js`, metres from the hole's origin, z up the hole): its `outline` (walls all round) and more `walls` inside, `tee`, `cup`, the line it's aimed up from the tee (`aim`), how far a full bar rolls on the flat (`range`), and its pieces: `ramps`, raised or sunken `levels`, `tunnels`, `movers`, `sand` and `water`. `placeHole()` puts it in the world (on the boardwalk by the beach huts, `MINI_ORIGIN`) and gives it a surface (`height`, `surface`, `reach`) that stands in for a green (`green.js`), so the putting code (the read of feet and slope, the cup, the golfer's stance, the camera) works on it as on any green.
- **The roll** (`miniRoll()` in `src/minigolf.js`) is the green's: the same friction (the felt is as quick as the green), the slope's pull (5/7 g), and the cup (`meetCup()`, now shared with the green): drawn in when slow and near, lip-outs off the very edge, hops when much too fast. On top of it:
  - **Walls:** every hole is walled all round. A ball bounces off at the mirrored angle: 72% of the speed into the wall comes back, 92% of the speed along it is kept. It moves in steps short enough (a third of its radius) that it can't pass through a wall at any speed; walls are 6 cm thick and the ball meets their face.
  - **Ramps and levels:** the surface rises along a ramp and sits flat on a level. The ball slows going up and runs back down if it hasn't the pace. Walls step up with the surface under them (cut into 25 cm pieces, each 12 cm above the highest surface beside it).
  - **The jump:** where the surface falls away faster than the ball can follow (the end of a kicker ramp), it flies, then lands keeping 82% of its pace. A ball flying over a wall clears it; off the hole it's a penalty.
  - **Tunnels:** a ball moving into a tunnel's mouth (within 16 cm of its middle) disappears and comes out of the far end a moment later (the length over its speed), going the far end's way at 90% of its speed (never under 0.8 m/s).
  - **Moving toys** on the hole's clock (`moversAt()`), so the same putt at the same moment always does the same thing: a **windmill** whose blades shut its gap while one hangs down (about a third of the time), a **sliding gate** that opens and shuts a gap in a wall, a **spinning bar**. A ball bounces off a moving toy as off a wall, but against the toy's own movement (a bar sweeping into it knocks it on).
  - **Sand** slows the ball 5× faster. **Water** and **off the hole**: a penalty stroke, played again from where the putt was taken.
- **The rules** (the decisions #9 left open, for now): whoever is farthest from the cup putts next (everyone tees off in seat order), up to 6 strokes a hole (then picked up, scoring 7), a scorecard against par and a best per name for a full round (`miniBest`). No gimmes, no read of the putt (walls and toys), and the aim turns all the way round (±180°, three times as fast as on the green) for bank shots; from the tee it starts on the hole's own line, after that at the cup. The aim line stops at the first wall it meets.
- **Every input:** the phone's putting stroke (its bar scaled to the hole's `range`), the meter on a controller's or the keyboard's A, and the pull-down-and-flick with a mouse or touch.
- **The look** (`src/minigolf-view.js`, built the first time a hole is played): teal felt on a wooden plinth (lighter on ramps, deeper on decks, a soft checker so it reads as a surface), chunky wooden walls with a pale top rail stepping up with the surface, sand, water, round purple pipe mouths, a tee mat, a cream windmill with a coloured roof and blades, a coloured gate and bar on a post. The toys move with the hole's clock, which runs with the ball while it rolls (mini golf plays back at real time).
- **The camera** frames the whole hole from above and behind its tee end (44° down), so the bank angles read from the couch, and stays there while the ball rolls.
- **Light mode:** on the build server's software renderer, the busiest test holes draw 68–76 calls and run as fast as the putting green (7.4–7.9 frames a second there against the green's 6.8, 99 calls).

| Test hole | Par | Pieces |
|---|---|---|
| 1 **Bank Shot** | 2 | Walls: up a lane and round the corner off the far wall; sand by the cup |
| 2 **Up and Over** | 3 | A ramp onto a raised deck, a kicker at its end, a pond to fly over, a lower green beyond |
| 3 **Tunnel Vision** | 3 | A wall right across with a pipe through it on the left; a spinning bar before the cup |
| 4 **Windmill Lane** | 3 | A sliding gate that opens and shuts the gap in one wall; a windmill whose blades shut the next |

```mermaid
flowchart TD
    putt[Putt: speed and line] --> step[Step: a third of the ball's radius at most]
    step --> air{In the air?}
    air -->|no| ground["slope's pull, friction (sand 5×), the cup's draw"]
    ground --> drop{surface falls away<br/>faster than it can follow?}
    drop -->|yes| fly[it flies]
    drop -->|no| follow[it follows the surface]
    air -->|yes| fall[gravity; lands keeping 82%]
    follow --> hit
    fly --> hit
    fall --> hit
    hit["walls and the toys at this moment<br/>(bounce, pushed clear)"] --> where{where is it?}
    where -->|off the hole or in water| penalty[penalty: +1, again from where it was putted]
    where -->|tunnel mouth| tunnel[out of the far end a moment later]
    where -->|over the cup| cup{slow enough?}
    cup -->|yes| holed[in]
    cup -->|no| step
    where -->|stopped| rest[it lies there]
    where -->|rolling| step
    tunnel --> step
```

## Controls
| Input | Action |
|---|---|
| Phone | The club carousel (swipe or ‹ ›; the putter alone on the green), ◀ ▶ aim (hold), SET (hold and swing, or putt), Pause, ? (how to swing), Wardrobe when it isn't your shot (dress your bean, and Swing: right- or left-handed). See *The phone screen*. Before every game, the Line-up: Difficulty, outfit, Swing and I'm ready. No sensors: the pad. Every TV menu (pause, settings, challenge results) shows on every phone as buttons, so nobody needs to touch the TV or the tablet hosting |
| Left stick / d-pad (`x`) | Aim |
| D-pad up/down, `lb` / `rb` | Club |
| `a` | Meter swing (or putt): start, set power, strike |
| `b` | Cancel the meter |
| `menu` (Start / Esc / on-screen button) | Pause |
| Mouse / touch | Pull down on the course and flick up to swing (or putt); on-screen ◀ ▶ aim and − + club |

- **Inputs:** gamepad, keyboard, mouse, touch, plus phones.
- **Difficulty:** each player's level; see [Difficulty](#difficulty).
- **Players:** party seats from `party.players` (phones or local pads). The active seat is shown on the TV and on every phone.
- **Right- or left-handed:** a phone player picks it under *Swing* in the phone's Wardrobe (`{ hand: 'R' | 'L' }`); the bean turns round at once, the pick is remembered by name (`hands` in the save), and until they pick they're right-handed. The phone's own guess from how it was held is never used for the stance: it wobbles, and the bean flipped sides between swings (0.9.0). Playing on this screen, *Swing* in the title rail's Wardrobe sets it (`settings.data.hand`). A left-hander's slice curves left.

## Difficulty
Each player picks **Easy**, **Normal** (the default) or **Pro** for themselves, so a mixed group plays one game with each player getting the help they need. It replaces the *Swing power needed* and *Straight shot help* settings (until 0.14.0, set once for the whole machine). It changes only how forgiving a swing and a putt are. The course, the fairway, the drawn cup and the target rings are the same for everyone, so the shot map and the saved bests mean the same thing at every level.

| | Easy | Normal (default) | Pro |
|---|---|---|---|
| Swing power (a full swing is this far back, at this club speed) | 160°, 750°/s | 200°, 1050°/s | 240°, 1400°/s |
| Straight-shot help (face and path × this) | 0.35 | 0.6 | none |
| Putt read: aim on the break, dotted guide, mark on the bar | on | on | off |
| Cup: fastest drop · lip-outs beyond · pull | 2.8 m/s · 70% · within 0.7 m | 2.3 m/s · 55% · within 0.45 m | 1.8 m/s · 40% · none |
| Meter (controller, keyboard): rise · fall · sweet spot | 1.4 s · 1.2 s · ±9% | 1.1 s · 0.9 s · ±6% | 0.9 s · 0.75 s · ±4% |
| Gimme (the course) | 5 ft | 3 ft | none |

- **The numbers** are in `TUNING.levels` (`src/tuning.js`). Normal has no overrides: it is the rest of `TUNING` as it is, and plays exactly as 0.14.0 did. `levelOf(id)` in `src/levels.js` returns everything a level decides (power and help keys, the read, the meter, the putting numbers with the cup overrides, the gimme), and an unknown id is Normal.
- **Picking it:**
  - **In the Line-up, before every game:** each player picks theirs and sees everyone else's.
    - On a phone it's three buttons, with a line under them saying what the picked level does. A tap sends `{ level }`.
    - A local pad uses ◀ ▶.
    - Playing on this screen, ◀ ▶ on this machine.
    - The TV remembers each pick by name (`levels` in the save); a player with no saved level is on Normal.
  - **Mid-game:** the pause menu has *<name>'s level* for whoever is up, on the TV and every phone. Changing it while a putt is lined up re-reads the putt at once.
- **Saying what it means** (0.21.0), wherever a level is changed. Each level has a line (`sub`), its points in full (`points`) and the meter's (`meterPoint`), in `TUNING.levels`:

  | | Line | Points |
  |---|---|---|
  | Easy | Big help: soft swings go far, putts read and given | A gentle swing hits it full distance · Hooks and slices are mostly straightened · Putts are read for you, the cup catches firmer putts, and on the course anything inside 5 ft is given · (meter) slow, a wide sweet spot |
  | Normal | Some help: straighter shots, putts read for you | A firm swing hits it full distance · Hooks and slices are partly straightened · Putts are read for you, and on the course anything inside 3 ft is given · (meter) its usual speed and sweet spot |
  | Pro | No help: swing hard and square, read greens yourself | Only a big, fast swing hits it full distance · No straightening: the ball goes where the club face points · No putt read, a stricter cup, and no putt is ever given · (meter) fast, a narrow sweet spot |

  - The Line-up's cards on the TV and the phone's level buttons show the line.
  - In the pause menu, *<name>'s level* shows it under the row on every phone (a menu value can carry a `sub`; the phone keeps its ‹ › and puts the line under it), and on the TV, while the row is picked, a card beside the rail gives the level in full: its pill, the line and each point, plus the meter's for anyone who swings with it (not a phone). Both follow ◀ ▶ as they change it.
- **Showing it:** on the Line-up's cards (lime Easy, teal Normal, pink Pro), and during play as a pill on the name tag over the golfer, *Easy* in lime or *Pro* in pink (Normal has none), and after the name on the results card.

```mermaid
flowchart LR
    phone["Line-up on a phone<br/>{ level }"] --> pick[pickLevel]
    pad["Line-up: ◀ ▶ on a pad<br/>or this machine"] --> pick
    pause["Pause menu<br/>&lt;name&gt;'s level"] --> pick
    pick --> save["save.data.levels[name]"]
    pick --> seat["seat.level"]
    save --> seat
    seat --> lvl["levelOf(seat.level)"]
    lvl --> swing["swing: power and help"]
    lvl --> putt["putt: read, cup, help"]
    lvl --> meter["meter: speed, sweet spot"]
    lvl --> gimme[gimme]
```

## Inspirations
| Game | Borrow | Change / avoid |
|---|---|---|
| Wii Sports golf | Swing the controller for real, club speed and a face that slices | The phone is the club; arcade carries; no hold-B-to-set: SET is the phone's one button |
| Topgolf | Ringed targets at set distances, points by ring, a party in bays | Points by where the ball first lands, not where it rolls |
| Arcade golf (Mario Golf, Everybody's Golf) | The three-press meter as the controller fallback, big shot names | Our own toy world and characters |

**Twist:** the club face is measured as a *change* from address, so it doesn't matter exactly how you hold the phone; a square swing is straight on any phone.

## Art direction
- **Target look:** the sunny ocean resort from the concept board (round 1, direction A): saturated, soft and rounded, nothing boxy, seaside hills and an island-dotted sea. The cast is still open (round 2 of the concepts had seven options); real character art comes once the game is proven fun.
- **Now (placeholder pass):**
  - **The bean crew** (roster in `CREW`): Pip (orange), Coral (pink), Finn (teal), Bobo (purple), Sunny (yellow). Since 0.7.0 they're a sculpted, rigged bean (first from the workshop's shared bean kit, `shared/beans`; since 0.13.0 this game's own copy in `src/beans` and `public/beans`, with a new body): a chunky jelly-bean capsule with thick stubby limbs, made with Meshy (image to 3D, then auto-rigging) from a gpt-image-2 reference, its gloves scaled down to fit a club's grip: one model, its orange shifted to each player's colour in the shader (white gloves and shoes stay white), the face a decal, the hats and extras real models, the tops cut from the body. `makeModelBean()` in `src/characters.js` wraps it in the golfer the game uses: the club swings from between the shoulders, and its own two-bone arms (`holdingArms()`, 0.14.0) keep both gloves on the grip with the elbows bent: the bean's arms are short (0.36 m) and its body round, so they grow evenly (a touch chubbier, the gloves kept their size) just enough to reach a grip close in front of the belly with a bend left over. Before, the kit's `reach()` aimed each arm straight at a grip far out in front and stretched it thin up to 1.7×. Waiting beans still hang their arms with the kit's `reach(null)`.
  - **Clubs** (`src/clubs.js`, 0.14.0): chunky toy clubs in the player's colour: a fat grip with a cream cap and rings, a tapered chrome shaft, and a head for each kind, shown as the club changes: a big round driver and 3 wood (navy and glossy, a crown in the player's colour, a chrome face), chunky lofted irons and wedges with grooves and a colour badge, and a mallet putter with a white sight line. The middle of the face meets the ball; a left-hander's heads are mirrored. Before, every club was the same grey stick with a dark capsule for a head. The models load in the background (2.5 MB); until then, or if they can't load, the hand-built beans (`makeBean()`) stand in, the same capsule with the same thick limbs, faces and outfits (waiting, their arms hang; only the golfer up holds a club). Light mode (Graphics: Low, the default with no GPU) keeps the hand-built beans too: skinned models are costly to draw without a GPU, and the build server's checks time out on them (`?models` forces them, for tests). Seats take them in order and play in their colour; the others wait in a line beside the tee (or off the putting green's edge), arms hanging, and hop when a shot is good.
  - **Faces:** on the sculpted beans (0.8.0) the eyes are 3D: white eyeballs with pupils and a shine, lids in the bean's colour that close over them, and soft dark brows that lift and tilt; the mouth is still painted (a decal). Each expression is a row of eye settings (`EXPRESSIONS` in the bean kit): how far the lids are down, the smile's squint from below, pupil size, where they look, brows up or down and tilted. They ease into each other, blinks are instant, shut eyes squeeze to slits, and every bean's eyes follow the ball while it flies. The hand-built beans keep the fully painted face. The expressions: idle (blinks), focus, effort, wince, joy, cheer, sad, shock, nervous, smug. The game picks one for the moment: focus at address (nervous over a putt inside 8 ft on the course or a mini golf hole), effort on the downswing (the phone says it's coming down) and on the meter's strike, and a reaction after the shot (cheer for a pure full strike or a bullseye or a long putt holed, joy for a decent one, wince for a big hook or slice or a lip-out, sad for the sea or a long miss). The waiting beans stay idle, watch the ball, and hop happily for good shots. Reactions (`src/reactions.js`, the same on both builds of the bean): *cheer* (a crouch, a stretched hop with a full spin that finishes into the landing, a squash, a smaller second hop, a springy settle), *happy* (a crouch and one small hop), *wince* (a sharp flinch back with a quick tremble), *sad* (an eased droop forward with one slow sigh). Every reaction follows a real gravity arc, never dips below the ground and ends exactly at rest, so it hands back to the idle breathing without a snap.
  - **The Wardrobe** (`OUTFITS` in `src/tuning.js`): a hat (bucket hat, shark-fin cap, bobble hat, pith helmet), a top (golf polo in a lighter shade of the bean's colour, Hawaiian shirt, woolly scarf) and one extra (flower lei, snorkel mask, earmuffs, explorer goggles), each optional. The winter and explorer gear (0.19.0, made for Frostpine and Ember Isle; the winter gear stayed when Frostpine went) is built in code (`src/outfits3d.js`): a red bobble hat with cream stripes and a pompom, a teal-and-cream scarf with a tail, pink fluffy earmuffs on a purple band, a khaki pith helmet, goggles pushed up on a brown strap. Each is built once and fitted by width and height to the sculpted beans (the kit's `PROPS`, like the loaded models) and to the hand-built ones (their own head); a scarf is a top without sleeves. Every piece is built once per bean and shown or hidden, so changing costs nothing. Each crew bean has a default outfit; a player's choice is saved by name (`outfits` in the save) and worn next time. Players dress their bean on the phone: **Wardrobe** next to Pause, any time it isn't their shot (it closes when their shot comes round). The phone builds its buttons from `party.public.wardrobe` and sends `{ outfit: { slot: id } }`; the TV checks the ids, dresses the bean (it hops), and sends back `mine.outfit`. Playing on this screen, **Wardrobe** on the title rail dresses the bean you'll play (Pip's look, saved under Pip): ◀ ▶ through each slot, and the bean on the title hops in its new clothes.
  - **The resort** (`src/scenery.js`, ground in `src/terrain.js`): a flat range of mown stripes; hills of broadleaf trees rolling up on the left (one in five in coral flower); dunes, palms and a beach sloping into the sea on the right and past the far end; a lighthouse on a rocky point, sailboats, far islands; a rounded tee box with ball markers and a basket; soft raised target greens with striped flags; rounded wooden yardage boards; flower patches and bushes (some with hibiscus dots).
  - **Built as forms, not primitives** (since 0.9.1, `src/flora.js` with the shape builders in `src/forms3d.js`, both from pushplay-kit's model-asset and threejs-models skills): a tree is a trunk that flares at the root and leans, three branches and eight lumpy foliage clusters, each shaded as its own ball (darker underneath and toward the middle, lighter on top); a palm is a curving trunk ringed with leaf scars, nine arching fronds with serrated leaflets folded along a light midrib, a crown and coconuts; a bush is five lumpy clusters. Each has a cheap version for far away (fewer, coarser clusters, no branches, painted rings) and only what's within about 70 m of the camera (45 m for bushes) is drawn in detail and casts shadows.
  - **The sea** (`src/sea.js`): a shader that reads how deep the water is from a depth map baked from the terrain: clear turquoise over the sand near the beach, the style's blue further out, deep blue offshore; white foam that laps up and down the waterline and a line of surf rolling in; small travelling waves that catch the sun as glints.
  - **Life:** one breeze (`wind` in `flora.js`) sways the tree crowns and bushes and flutters the palm fronds, each at its own phase; the flags are cloth (`src/cloth.js`) with a wave that runs from the pole to the tip and grows toward the free edge; the clouds drift and shrink away at the edge of the sky before wrapping round; five gulls wheel over the beach and the far shore, banking into the turn and flapping in bursts between glides (`src/gulls.js`).
  - **Grass** (`src/grass.js`): every grass surface shares one material: a fine blade texture and bump map tiled every 1.6 m in world space (so it's the same scale everywhere), soft lighter and darker patches, and mowing stripes drawn in the shader (10 yards on the fairway, across the tee). Instanced grass tufts (three crossed blade cards, swaying) are thick in the rough by the tee and around the greens and the putting fringe, thinning downrange.
  - **Props** (`shared/resort`, made with Meshy, copied into `public/resort`): a row of beach huts on the dunes in pastel mint, coral, butter, sky and lilac (one model, its hue shifted), and sea-worn rocks along the waterline and by the tee. They load in the background; the resort looks complete without them.
  - **The title** is the clubhouse rail: a navy rail on the left with the logo and rounded tiles (Play with phones, Play on this screen, Wardrobe, Settings; gold when selected, each with an icon), a cream card explaining the selected tile, and the crew beside the clubhouse in the 3D view, in their outfits, each with an expression.
  - **The ground is real:** the ball lands on the hills, rolls back down their slopes, and a ball into the sea stays there ("Splash!").
- **Palette:** sky `#2f86ee` → `#cdeeff`, fairway `#6cc843` / stripe `#5fb93b`, rough `#4aa437`, tee `#78d551`, hills `#4cae3e` → `#99d866`, sand `#f5dfa5`, sea `#1f9fd6`; HUD `#16305a` panels, `#ffd23f` gold, `#b6f04a` lime, `#fff8ec` text. Golfers: `#ff8a3d`, `#ff5c8a`, `#2ab7b0`, `#8f6bff`, `#f2c12e`.
- **Font:** Lilita One (titles) and Rubik (HUD), bundled.
- **Lighting** (`src/lighting.js`, values in `LIGHT`): image-based light from a CC0 midday sky (Poly Haven's *Kloofendal 48d Partly Cloudy (Pure Sky)*, Greg Zaal and Jarod Guest, `public/env/sky.hdr`), a warm sun from the back left with soft shadows that follow the action, a cool hemisphere fill, and a rim light from behind whatever the camera looks at, so the beans stand out against the grass. Neutral tone mapping (it keeps cartoon colours saturated), then a finishing stack: ambient occlusion in the creases (sprites and cut-out cards left out of it), a little bloom on only the brightest things, a warm grade and a soft vignette. Every bean has a soft round shadow under it as well. The sky photo's own sun is taken out as it loads (capped at `LIGHT.skyMax`): it was 60,000 times the sky and half its light, so a glossy bean, hat or beach hut that caught its reflection blew out to white. `STYLE.md` is the look this works to.
- **Rendering:** three.js, fixed 1280×800, every repeated thing instanced (trees, palms, bushes, flowers, clouds, tufts, rocks, gulls, confetti, ball marks) and static props merged into single meshes: about 270 draw calls and 740k triangles at High, about 80 and 180k in light mode. The 0.9.1 trees, palms and bushes cost about a fifth more triangles than the old puffballs (measured every draw, shadow and finishing passes included: the cover view 772k → 933k a frame, a tee shot in light mode 134k → 167k and 37 → 51 draw calls), because only the near ones are detailed.
- **Settings** match the clubhouse rail: a column of rounded navy tiles (gold when selected), each with an icon and its value drawn as what it is (volume as a level bar, on/off as a switch, choices as ‹ value ›), a cream card beside the list saying what the selected setting does, and the button prompts along the bottom. Over the crew from the title, over the course when paused. The runtime menu still handles input; `drawSettings()` only draws it.
- **Choosing a game** (0.9.0): nobody is thrown straight onto the range. Once everyone has joined (Start in the lobby), or for *Play on this screen*, the TV asks **What are we playing?** on the clubhouse rail (Driving range, Target challenge, Putting practice, The course, Mini golf, Back; the card says what each is), and every phone shows the same as big cards, each with an icon and a line about it (`sub` and `icon` on the menu items, sent by `phone-menus.js`). Any phone, or the TV, picks; the last game played is highlighted. *Choose a game* in the pause menu and on the results brings it back, keeping the party. It replaced the title's Mode tile and the pause menu's mode switches.
- **The HUD** (0.9.1, reworked in 0.14.0 toward party golf games like Super Battle Golf) keeps to the corners and the scene, and leaves the middle of the screen to the golf. Everything here is drawn by `drawHud()` and recorded in `window.__game.hud` for the tests.
  - **Top left, the hole card**, only when there's something to count: the hole, par and stroke on the course; the ball in the Target challenge (the ball in the air counts until it's scored), with the called green under it (*Go for the 135 yd · ×2*). A navy card with the number in a gold disc. None on the range or the practice green.
  - **Top middle, the players' chips**, only with two or more players: a chip per player (their colour, initial, name and score), the one up raised and ringed in gold. Points just won in the Target challenge pop up in lime beside their chip. While the ball flies, the yardage sits under the chips.
  - **Bottom right, the shot panel**: the club's short name in a cream square, its name, how far it carries in gold (on the green: the putter, and the feet and slope), the bag as pips (the club in hand gold), the aim when it's off the line, and the **power arc**: a half ring that fills with the phone's live backswing (or the meter's power), lime at full, pink past it, a white tick at full and, putting with the help, a lime tick at the pace mark. It's on the right because the golfer stands on the left. With a mouse or touch it sits above the touch buttons.
  - **In the scene:** a name tag in the player's colour over the golfer's head (`view.headOf()`), and the distance over the flag (`view.flagTop()`): yards on the course, feet on the green, riding the top edge when the flag's top is off screen.
  - **Top right:** the join code, and the pause button only for mouse and touch (controllers and keys have Start / Esc).
  - **How-to text only when it helps** (*Button hints*, in Settings), in a card just above the shot panel, right edges lined up: Auto shows it for the first two turns of each kind of input (each phone, the keys, touch; swing and putt) and again after 7 s stood at the ball; Always; Off. What blocks a shot (the safety card, allowing motion, waiting for sensors) is always said, in the same card. (Until 0.14.0 it was a pill along the bottom middle.)
  - **One result, said once, as a ribbon:** the word (*Straight!*, *Push slice*, *Splash!*, *+30*) on a ribbon in the shot's colour with folded tails, white with a dark outline, that bounces in, with the numbers that matter as chips under it (the carry in gold, then how far off line), fading after about 3 s. A phone player's full numbers (face, path, tempo, club speed) go to their phone, and the TV says so in a line; playing on this screen, practice shows them in one slim strip; the challenges and the course leave it to the ribbon. The shot map and the hole map are smaller and step aside while the ball flies.
  - **Paused:** the clubhouse rail, as on the title (Resume, Restart, Choose a game, Settings, Quit to title, and Quit to library in the launcher), with what's being played under *Paused*, a cream card with the scores so far, and the course blurred and dimmed behind (a CSS filter on the 3D canvas). The ribbon and the HUD aren't drawn under it.

```mermaid
flowchart LR
  A[aim / meter] -->|corners| B[hole card · players' chips · shot panel + power arc]
  A -->|scene| C[name tag · flag distance]
  A -->|hint()| D[how-to card over the shot panel]
  A --> E[flight: yards or feet, top middle]
  E --> F[result: ribbon + chips]
  F -->|phone, practice| G[detail on the phone]
  F -->|this screen, practice| H[one strip]
```
- **Menus fit:** every tile, card and row fits its words to its box: text shrinks (to 60% at most) before it spills, the rail's text grows only a little with the text size, the title card grows to fit its words, and Settings scrolls a whole row at a time to keep the selected row on screen (▲ ▼ beside the list show there's more). The picker's tiles show the short name (*Target challenge*), its card the full one (*Target challenge · 10 balls*).
- **Graphics** (Settings, the runtime's `settings.data.quality` with two steps): *High* (the default on a machine with a GPU that isn't a TV: the full look, drawn at the screen's own sharpness, `fit.scale × devicePixelRatio`, capped at 2560 pixels across, so a 1080p or 4K TV isn't looking at a stretched 1422 × 800 picture) or *Low* (light mode: half the pixels, no shadows, the hand-built beans; the default with no GPU, a software renderer, and wherever the launcher or the app calls the device slow, which is every TV: a TV box has a phone's GPU). The player's own pick is saved and always wins; until they pick, the default follows the device on every start. Until 0.20.1 the choice was saved as `graphics`, written even when nobody had touched it: one that differs from the machine's default carries over as the player's pick, one that matches is dropped so a TV still starts on Low. Until 0.14.0 there was *Auto*, which dropped to light mode for good after a moment of slow frames; a save that says Auto now gets the default.
- **Light mode for slow machines:** with no GPU (a software renderer, like the build server) or frames slower than 30 a second for 1.5 s, the view drops to half resolution, no shadows, no anti-aliasing (software only), no finishing stack, no sky light (a stronger fill instead: on a software renderer the sky light alone cost more than the rest of the frame) and no blade detail on the grass, fewer trees (all of them the cheap version), no bushes or flowers, no tufts, and the hand-built beans instead of the sculpted ones. `?debug` shows draw calls, triangles and `light`.
- **Cover / hero:** rendered by the game's own view at full detail with the sculpted beans (`preview.html?shot=cover|hero`, dev only; `createView({ full: true })` skips light mode even on a software renderer): Pip in a bucket hat and polo finishing a drive with the crew watching, *Big Swing Golf* on top. For render-and-compare rounds the preview takes any camera (`&cam=x,y,z&look=x,y,z&fov=` in three.js space, `&t=` to let the breeze and the sea run first), and `gallery.html` (dev only, in `.pushplayignore`) shows one asset alone on a grey ground in the game's light: `?asset=tree|tree-flowering|palm|bush|bush-flowering|lineup&views=front,34,side,top`, or a bean's reaction as a strip of frames, `?asset=bean&anim=cheer&frames=10`.

## Courses are data
Since 0.18.0 a course is one plain object in `src/courses/` (no code: the tests check it survives `JSON.stringify` unchanged), and the game plays whichever one is picked. `src/courses/index.js` lists them and documents every field. In short:

| Field | What it is |
|---|---|
| `id`, `name` | its save key (bests are kept under it) and its name |
| `icon`, `color`, `blurb` | for the picker: an emoji on the phones' cards, a colour, a line about it |
| `hidden` | left off the picker unless the address has `?testcourse` (a test course) |
| `holes` | in order: `name`, `par`, `tee`, `cup`, `green` (shaped like the practice green), `fairway` (the mown line), `via` (where a tee shot round a bend is aimed), `alt` (0.22.0: a second mown line, a split fairway's other side or a bail-out apron), `sand` and `water` ellipses, `patches`: ellipses of the course's own lies, and `trees`: a stand of its own (scenery only, the ball flies through) |
| `land` | the ground (`links.js`): the `coast` (none: no sea), soft `hills`, how much it `rolls`, `farHills` closing the view, the `beach` width (and a `bay` where it opens out) |
| `lies` | lies of its own (ice, lava…): each with a `name` (what the TV says), a `color` (the hole map and the ground), and how the ball behaves there: `land` (pace kept on landing), `bounce`, `roll` and `rollScale` (rolling drag), `carry` (the next shot's carry, like sand's two-thirds) and `penalty` (a stroke, played again, like water) |
| `dressing` | what stands on it (`scenery.js`): trees down the `valleys` of these holes, `farTrees`, `palms` along the shore, a `lighthouse`, the `clubhouse`, beach `huts` |

- **The course being played** is a live binding in `course.js` (`DEF`, `HOLES`, `LAND`, `COURSE`), swapped by `useCourse(def)`. `links.js`, `terrain.js`, the flight and the game read it from there, so nothing else knows which course it is.
- **Lies** (`lieRule()` in `links.js`): the built-in ones keep their numbers in `TUNING.ball` (fairway, rough, sand and bunker, water); a course's own come from its `lies`. The flight's bounce and roll, the next shot's carry (and the club picked for it) and the penalty all ask `lieRule()`.
- **Only what's played is built:** at start-up the scenery builds Seaside (the title's view looks over it). Another course's land, fairways, traps, tees, greens, tufts and dressing are built into their own group the first time it's picked (`view.setCourse(def)`, about 1.5 s on a software renderer), then shown or hidden. Its beach huts go up as soon as the hut model has loaded.
- **The picker:** *The course* in *What are we playing?* goes on to **Which course?**: a tile per course on the rail (the last one played highlighted), and on every phone a big card each with its icon and holes; picking one starts its round (0.21.0: only 3-hole rounds for now, so the **How many holes?** step that offered *Front 3* or *All 9* since 0.19.0 is gone; a course with more than one way round in its data would still ask). The card is the course (*3 holes · par 11*, its best round). The TV's card shows its name, holes and par, its line, the best round on it and **its picture**, drawn from its data (land and sea, hills, fairways, traps, its own lies, the numbered tees and the flags), so a new course brings its own picture. The last tile, **Random course** (0.20.0), lays out a new one from a code (see *Random courses*).
- **Bests per course** (`save.data.courseBests[id][name]`, fewest strokes over a full round). The bests from before there was more than one course (`roundBest`) became Seaside's and are left in the save as they were.
- **Test Flats** (`src/courses/test-flats.js`, only with `?testcourse`): two flat holes with a strip of ice across the first fairway, written as nothing but data, to prove the pattern. Its ice keeps 1.25× the pace on landing, hops a quarter as high and rolls with a tenth of the grass's drag.
- **Another place** (a course's `world`, 0.19.0): while it's being played the range, its props and the sea are hidden (`range: false`), a far ground disk in its colour runs to the horizon, and it brings its own sky (top and horizon colours), haze, light (`lighting.js setWorld`: the sun's colour, strength and direction, the fill, the rim, the exposure, the sky light), sea (none, or `'open'`: deep water all round with no shore), clouds and music (`sfx.js setMusic`: the chords' roots, tempo, voice). (Frostpine's stars, aurora, falling snow and sleigh bells went with it in 0.22.0.) Back on the range (or any other game) the resort is as it was. Seaside has no `world`.
- **Its own ground and lies:** a `palette` (the volcano's ash bunkers and darker green), holes played downhill or uphill (`lift`: the tee that high above, or the green that high up for a negative lift, the slope easing off 30 m short of the green; the fairways, traps and tee are laid on it), lies that glow and sink the ball (lava), and steam vents (`holes[].vents`).
- **Its dressing:** a volcano with lava running down it and a plume of smoke, a footbridge over the lava, black volcanic boulders, palms and trees scattered about.

### Frostpine (removed in 0.22.0)
The snow course (0.19.0 to 0.21.0) is gone, at the owner's request, with everything only it used: its data, its concept art, the pines, lanterns, lodge and ski lift, falling snow, the starry aurora sky, the sleigh bells and its deep-snow lie. A saved pick of it comes up as Seaside; its bests stay in old saves, unused. The winter wardrobe (bobble hat, scarf, earmuffs) stays: it's everyone's.

### Ember Isle (volcano)
The sunny concept (art/concepts/volcano-a.webp): a tropical island with the open sea all round under a friendly smoking volcano, green fairways edged with black rock, palms and jungle trees. **Lava** is the water hazard: a ball that comes down on it or rolls on to it sinks with a fizz (*Into the lava!*, a penalty, played again from where it was hit). **Steam vents** puff every 4 s for 1.2 s (`TUNING.vents`, each its own phase): a ball rolling within 4 m of one then is pushed away (14 m/s²) and popped up off the ground, on the course's own clock (`state.ventClock`, the ball's own time while it flies), so the same shot at the same moment does the same thing. The bunkers are **black ash**. The beans' explorer gear: pith helmets and goggles. Par 34 (front 3: 11).

| Hole | Par | Yards | |
|---|---|---|---|
| 1 **Jungle Start** | 4 | 311 | Into the island from the beach, where a finger of lava splits the fairway (0.22.0): right is wide but a bunker guards the green from there; left is tight against the lava and opens the green up |
| 2 **Lava Crossing** | 3 | 150 | Over the lava river, which runs right under the green's front edge (0.22.0): go at it, or bail out to the apron on the near bank and chip over; the footbridge is for walking |
| 3 **Steam Vents** | 4 | 350 | Round to the right on the safe fairway, or straight at it down the vents' fairway past a lava pool (0.22.0): a vent where drives finish, two either side of the way onto the green |
| 4 **Black Rock** | 5 | 461 | East along the south shore under the volcano; a lava pool on the way |
| 5 **Fern Gully** | 3 | 140 | Up a gully of ferns and flowers |
| 6 **Ash Bowl** | 4 | 362 | North into a bowl ringed with black ash bunkers |
| 7 **Hot Springs** | 4 | 307 | To a green beside a pool of lava, a vent at its back |
| 8 **Palm Hop** | 3 | 138 | A short hop over the palms |
| 9 **Crater Climb** | 4 | 337 | The finisher: uphill all the way toward the crater (its green 12 m up), lava pools either side |

- **Light mode on the new places** (software renderer, the build server's; 0.20.0, measured on every hole): Seaside 7.8–11.8 fps (mean 9.7), Ember Isle 7.7–11.2 (9.5), a random course 7.9–11.9 (10.0). Until 0.20.0 the places played after start-up ran slower (Frostpine 7.4–11.9, Ember Isle 6.8–11.2, random courses about 6) with the same draw calls and triangles: light mode switched the grass's blade detail and bump texture off only on the grass that existed when it came on, so a course built later kept them, and on a software renderer those texture reads cost more than the rest of the ground. New grass now starts the way light mode says (`grass.js`).

```mermaid
flowchart LR
    pick["What are we playing?<br/>The course"] --> which["Which course?<br/>tiles + picture, cards on phones"]
    which --> use["useCourse(def)<br/>holes, land, lies"]
    use --> built{built before?}
    built -->|no| build["scenery builds it:<br/>land, fairways, traps, tees,<br/>greens, tufts, dressing"]
    built -->|yes| show[show it, hide the others]
    build --> show
    show --> play["Line-up, then hole 1"]
    play --> best["courseBests[id]"]
```

## Random courses
**Random course** (0.20.0) is the last tile in *Which course?*: the game lays out a course nobody has played, 3 or 9 holes on Seaside's coast, and gives it a **code** (four letters and digits without look-alikes, about a million of them: `Course K2W7`). The same code and length always lay out the same course on any machine, so friends share a course by its code. Its bests are its own (saved under `gen-seaside-K2W7-9`). `src/generator.js` lays it out; it is then a course like any other (courses/index.js), played, pictured and dressed the same way.

- **The screens:** the *Random course* tile's card says what it does. Choosing it offers a course (the last one played, or a fresh code): **Play Course K2W7** (its holes and par below; 3 holes, the only length since 0.21.0: *Holes*, 9 or 3, is gone, and a 9-hole course played before comes back as the 3-hole course of its code), **Another course** (a new code), **Enter a code** (four letters, each ◀ ▶ through the code's 32 characters, then *Use this code*; it starts from the code on offer), Back. The card shows the course on offer with its picture; while a code is typed it says what a code is, since laying a course out on every letter would stutter. Phones get each screen as their menu (*Random course*, *Code K2W7*) with the letters as ‹ › rows.
- **Laying it out** (`generateCourse(code, holes)`): the code is the seed (mulberry32), so everything after is plain arithmetic. The pars are Seaside's mix (9 holes: three 3s, five 4s and a 5, par 34; 3 holes: a 3 and two 4s, par 11), in whatever order fits the land. From the clubhouse, each hole is a direction and a length for its par (par 3: 120–180 yd, 4: 270–370, 5: 450–510), straight or bending left or right at drive distance (par 4s 60%, par 5s 85%), its tee a short walk off the last green. A line **fits** if every point is on dry land a fairway's width beyond the beach, inside the map and clear of the clubhouse and lighthouse (a 10 m grid built once), and 38 m from every other hole's line (it may start close to the green just played, but not over it); a par 3's line must also clear the hills, the land under it staying below a low iron's arc. Of a few lines that fit, those whose green leaves the most ways out for the holes still to come are tried first, and the par 5 is tried early, when there is room for it. If the holes after one can't be laid, it backs up and tries the next (up to 3,000 tries a layout; a new layout from the next seed if it runs out). This part is only geometry: tens of thousands of tries take a fraction of a second.
- **Dressing:** each green gets its size, slope and two humps; a cup on it; two greenside bunkers; a fairway bunker where drives land; and on about a third of the holes a pond short of the green to one side. The holes cut deepest through the hills get a line of trees down each side (`dressing.valleys`). Names come from the coast, by par (*Gull Rock*, *Lantern Bend*, *Kingfisher*…).
- **The check:** every hole is played with the game's own physics, the whole course in place: the drive the game sets up (aimed and clubbed at the bend) must stay dry and find the fairway, a par 3's tee shot the green, and the approaches must reach the green in regulation. A hole that fails loses its pond, then its fairway bunker, and is played again; if it still fails, the layout is thrown away and the next one tried. (Playing every candidate as it was laid was ten times slower: the physics is the costly part, so it runs once on the finished course.)
- **Speed:** about 0.25 s for nine holes and 0.03 s for three on the build server (p95 0.4 s, worst 0.7 s over 200 codes). Every code tried (200 of each length) lays out a course; the menu rolls another if one ever didn't.
- **Light mode:** a random course holds Seaside's frame rate (see *Light mode on the new places*).
- **Memory:** a generated course's scenery is built when it's played and let go (its geometry disposed) once another is played, so rolling course after course doesn't pile up.

```mermaid
flowchart TD
    code["code K2W7 + holes"] --> seed[seed: code number × 31 + holes]
    seed --> lay{"lay the next hole<br/>(a par still to come)"}
    lay -->|"a line fits:<br/>dry, in bounds, apart,<br/>par 3 clears the hills"| roomy["roomiest first<br/>(ways out for the next)"]
    roomy --> more{holes left?}
    more -->|yes| lay
    lay -->|none fits| back[back up: next line<br/>for the hole before]
    back --> lay
    back -->|3,000 tries spent| next[next layout from the seed]
    next --> lay
    more -->|no| dress[dress: greens, cups,<br/>bunkers, ponds, names]
    dress --> check{"play every hole:<br/>drive on the fairway,<br/>green in regulation"}
    check -->|a hole fails| strip[drop its pond,<br/>then its fairway bunker]
    strip --> check
    strip -->|still fails| next
    check -->|all play| course["Course K2W7:<br/>a course like any other"]
```

## The course
Seaside: nine holes (`src/courses/seaside.js`), par 34, on the course's own ground south of the driving range (`src/links.js`), played as its **front 3** (par 11, the round it always was, its bests still under `seaside`; 0.21.0: only 3-hole rounds for now, so *All 9*, par 34 with bests under `seaside-all`, is off the picker, its holes kept in the data). The ground is shaped by all nine (`ALL_HOLES`), so the back six's greens are there on the front 3 too. Front 3: a stretch of coast with a bay and a headland to the east, hills inland to the west, the clubhouse at the south-west corner. A loop out from the clubhouse and back; each hole is its own place, with its own tee box (turned to face where it's played) and its own raised green.

| Hole | Par | Yards | The place | Traps |
|---|---|---|---|---|
| 1 **Lighthouse Point** | 4 | 336 | Along the clifftop to the lighthouse, a cove of the sea cut into the corner (0.22.0). Safe: a 3-wood left of the cove and a short iron round it. Bold: a 200 m carry over the water to the headland's own strip of fairway, leaving a wedge | The cove (short of the carry, the beach); a bunker through the corner; bunkers short left of the green and beyond it |
| 2 **Beach Hut Bay** | 3 | 158 | From the headland across the bay to a long green across the beach, three huts behind it (0.22.0). The cup is on its right end behind a bunker: go at it, or play to the open left end and face a long putt | Most of the shot is over water; the beach; a bunker in front of the pin, one behind it, one off the open end |
| 3 **Shady Hill** | 4 | 263 | Back inland to a green by the clubhouse, by two roads with trees between (0.22.0): the low road bends round, wide, then over the pond; the short road goes straight at it between two bunkers, with a dry look at the green | A bunker on the outside of the bend; two either side of the short road; a pond across the right front of the green; bunkers left and behind |
| 4 **Cliff Walk** | 4 | 356 | South along the clifftop from beside the clubhouse, the sea all down the left, then bending right (dogleg right) into the hills to a green above the cove | A bunker on the outside of the bend; bunkers short left and beyond the green |
| 5 **Cove Carry** | 3 | 140 | West across a cove pond to a green tucked under the hills | The forced carry: the pond lies right across the line in; bunkers back right and left |
| 6 **Long Pines** | 5 | 498 | The long one: north up a pine-lined valley between the far hills to a green under the big hill | A bunker right of where drives land; a cross bunker for the second to carry; bunkers short right and left of the green |
| 7 **Hilltop Hop** | 3 | 122 | A short hop east over a hollow to a green in the big hill's shoulder | Bunkers short left and back right |
| 8 **Ridge Run** | 4 | 289 | South along the ridge, bending right past a fairway bunker to a green in a dell | A bunker on the outside of the bend; bunkers short right and beyond |
| 9 **Home Bend** | 4 | 290 | Home: east, then bending left (dogleg left) round a pond on the corner, back up to a green by the clubhouse. The short drive-and-pitch: drive the corner, pitch on | A pond in the corner; a bunker on the outside of it; bunkers short right and back left |

```mermaid
flowchart LR
    C[Clubhouse] --> T1[Tee 1]
    T1 -- "round the cove, or over it" --> G1[Green 1 · the headland]
    G1 --> T2[Tee 2]
    T2 -- "over the bay" --> G2[Green 2 · the beach]
    G2 --> T3[Tee 3]
    T3 -- "down the valley, pond in front" --> G3[Green 3]
    G3 --> C
    C -. "All 9" .-> T4[Tee 4]
    T4 -- "along the cliff, sea left, bends right" --> G4[Green 4 · above the cove]
    G4 --> T5[Tee 5]
    T5 -- "over the cove pond" --> G5[Green 5]
    G5 --> T6[Tee 6]
    T6 -- "up the pine valley, par 5" --> G6[Green 6 · under the big hill]
    G6 --> T7[Tee 7]
    T7 -- "a short hop east" --> G7[Green 7]
    G7 --> T8[Tee 8]
    T8 -- "down the ridge, bends right" --> G8[Green 8]
    G8 --> T9[Tee 9]
    T9 -- "bends left round the pond" --> G9[Green 9 · by the clubhouse]
    G9 --> C
```

- **The back six** (0.19.0) loop out from the clubhouse along the cliff to the south, west round the far hills, north up a valley, and back down the ridge to a ninth green beside the clubhouse. Each was checked by playing it: the drive the game sets up (aimed and clubbed at its `via` on a bend) finds the fairway, the approach from there finds the green, and a par 3's tee shot finds the green (`courses.test.mjs`).
- **Light mode with nine holes:** a course's tees are three merged meshes (not four per tee), and only the green being played shows its read (grid and arrows), so the course costs no more draw calls than the three-hole one did (84 calls on the first tee, 81 on the third, against 91 and 82 before). Trees, palms and bushes more than 45 m behind the camera are left out of their instanced meshes when they're sorted (an instanced mesh is drawn whole if any of it shows), and in light mode so are those beyond 600 m, out in the haze. On the build server's software renderer every tee holds the old frame rate: 10.8 fps on the first, 10.1 on Long Pines looking up the whole resort (363k triangles), against 10.4–10.5 on the three-hole course.

- **The ground** (`links.js`, through `terrain.js`, from Seaside's `land`): `coast` is the shore as a line of points (land to its west); `hills` are soft mounds; everything mown (fairways 32 m wide along each hole's `fairway` line, an apron round each green, tees, traps) is level at height 0 and the land rolls up into the hills away from it, so the holes run through valleys. The range's land is used north of z −55 and the course's south of −80, blended between. The range's own greens are gone from the range: it is only a range again.
- **Sand** (`hole.sand` bunkers, lie `bunker`; the shore's beach, lie `sand`, a narrow strip that opens out in front of the second green: `beachWidth()`). A bunker is an ellipse with a lobed, irregular edge (`trapEdge()`, the same shape for the rules and the drawing), drawn as raked sand at ground level inside a raised grass lip, so it reads as a hollow; the beach is the ground itself, coloured sand, so nothing sits above where a golfer stands. a ball landing in it keeps 12% of its pace and stops almost dead (`sandKeep`, `sandRoll`). A shot out of sand goes two-thirds as far (`sandCarry`), except with the sand wedge; the game picks more club to allow for it, and the club card says so (*160 yd from sand*).
- **Water** (the sea, and `hole.water` ponds): a penalty stroke, played again from where it was hit.
- **Trees and hills** are scenery: the ball flies through trees. A ball can land on a hill and roll back down.
- **Where a tee shot is aimed** (`hole.via`): on the two holes that bend, the tee shot starts aimed at a landing spot, with the club for that distance, not at the pin. On the first that is where a full drive comes down round the bend. On the third it is a lay-up short of the pond, leaving a pitch over it; the pin is a driver away straight over the hill, with the pond and bunkers waiting.

```mermaid
stateDiagram-v2
    [*] --> Tee: hole 1, the hole announced
    Tee --> Play: everyone tees off in seat order
    Play --> Play: the farthest from the pin plays next (putts on the green)
    Play --> Tee: everyone holed out, holes 2 and 3
    Play --> Scorecard: everyone holed out on hole 3
```

Played as real golf:
- **Everyone tees off** in seat order, then **whoever is farthest from the pin plays next** (`nextToPlay()`), putting included, until all have holed out; then everyone moves to the next tee and the hole is announced (*Hole 2 · Beach Hut Bay · par 3 · 153 yd*). Each hole's strokes go on the player's card (`s.card`); fewest strokes over the three wins (`roundTotal()`). A holed shot is named against its hole's par (*Birdie!*, *Par*, *Bogey*…); the scorecard reads each round against the course's par (*2 under*, *Level par*, *3 over*) and keeps a best full round per player (`roundBest` in the save; `courseBest` was the one test hole's). Someone who joins mid-round takes a double bogey on each hole already played and can't set a best.
- **Shots are played from where the ball lies** (`strike(…, { from, cup })`): the camera, the golfer and the aim line go to the ball, the aim starts on the line to the pin, and the game picks the club for the distance (`clubFor()`: the shortest one that gets there). Lies (`lieAt()` in `terrain.js`): fairway, rough, hill, beach, the green and its fringe. The sea is a penalty stroke, played again from where it was hit. A ball rolling slowly over the cup drops in (a chip-in). Picked up at 10. No marker is left where a ball stopped (the range's coloured pins): the next shot is played from right there.
- **On the green** (or its fringe, or just off it) the shot is a putt: the putter, the putting reader on the phone (`party.public.putting`), the help's read, the same scaled bar. Gimmes inside 3 ft.
- **On screen:** the hole number, its par and the stroke top left; on the right the hole from above, painted from the real ground (sea, sand, fairway, green, hills) and turned so it plays up the card, with the pin and everyone's ball; the flag drawn bigger from far away. A ball that stops on another hole's green is *Wrong green!* and is played from there with a full club.
- Every green is drawn like the practice green (grid and downhill arrows) and is part of the ground (`groundHeight()`). No tufts grow on a green, its fringe, a tee box or a trap.
- **Next:** trees that block, wind, walking the crew to the ball.

### The phone screen
0.22.0 (option B of three mock-ups, picked by the owner): one thing at a time, big enough to hit without looking.
- **The bar:** your colour and name, a chip only when something needs saying (*Motion blocked: touch pad*), a round **?** (how to swing, or how to putt on the green) and a round Pause.
- **The head:** your bean's initial, *Your shot* / *Your putt* / *Bo's shot*, and one line from the TV: what's called and where you are (`party.public.where`: *Hole 1 of 3 · par 4 · 336 yd to the pin*). The first two shots add *Tap ? for how to swing*. Someone else's turn turns it into a quiet card.
- **The club carousel:** the club in hand big in the middle (short name and carry), the next club peeking either side, ‹ › and a swipe to change, pips for the bag. On the green it gives way to a putt card (*18 ft*, *Uphill 3 in*).
- **Aim:** a track with a knob (its range is the TV's `party.public.aimMax`) and the aim in words (*Straight*, *15° left*, *At the cup*); hold ◀ ▶.
- **SET:** one wide button with the live meter in it (*hold & swing*, *hold & putt*).
- **The scorecard** (`party.public.scorecard`, on the course and mini golf): holes across, a row per player with their colour, the one up highlighted, totals; between shots and at the end.
- **Wardrobe** only when it isn't your shot.

## Audio
Club swish, impact crack (brighter and with a chime for a pure full strike), ball whistle that follows its speed, landing thump (duller in the rough), target fanfares by ring with a cheer on a bullseye, a long-drive jingle, and a bouncy loop. On the green: a soft putter click, a hollow clunk and rattle with a little fanfare when it drops, and a clink when it lips out.

## Scope
**v1 (this version): the driving range**
- Phone swing reader (club speed, face, path, tempo), phone screen with clubs, aim, SET and a touch pad
- 3D range, a cartoon golfer that follows your swing, ball flight with curve, bounce and roll, chase camera
- Practice with a full shot readout and a shot map; Target challenge (10 balls each, a green called for every ball)
- The putting green: putting practice, with slopes, break, lip-outs and a putting stroke on the phone (the 9-hole Putting challenge went in 0.21.0)
- The course: three holes (par 11), farthest from the pin plays next
- 1–4 seats, meter and flick fallbacks, settings for swing power, straight-shot help, golfer hand, flip hook/slice

**Next**
- **Real character art** for the chosen cast, and the resort taken further toward the concepts
- **Mini golf:** the putting green's stroke and roll on toy holes with obstacles, holes in one sitting
- **Full courses:** from three holes to 9 along the coast; then other places (a volcano…)
- Personal swing calibration (a few practice swings set *full* per player), wind, a longest-drive contest
- **Its own repo** for Discover (see below)

## Definition of done
**Play**
- [x] Onboarding by doing: the TV and phone say how to hold the phone and what to press; the readout says what your swing did
- [x] Clear goals: yardage and the shot map in practice; points and a ranking in the Target challenge; retry in one press
- [x] The course: three holes, real stroke play
- [ ] Mini golf, and a longer course (next versions)

**Feel**
- [x] Feedback for every action: crack, chase cam, yardage counter, shot name, phone buzz; confetti and shake on target hits (shake off with Reduced shake)
- [ ] Tested on real phones (iPhone and Android) on the published https build

**Audio**
- [x] SFX and music through `audio.js`, following the Settings sliders

**Screens and flow**
- [x] Title, the game picker, pause (Resume, the current player's level, Restart, Choose a game, Settings, Quit to title), Target challenge and round results, settings on `menu.js` / `settings.js`
- [x] Auto-pause via `input.onPause`; no quit of its own; Quit to library comes from `menu.js` in the launcher, on the pause rail and (0.14.0) the title rail
- [x] Saves under `big-swing-golf-save-v1`; `state.screen` + `window.__game` exposed

**Accessibility**
- [x] Shot names and arrows, not just colours; no mashing; reduced shake; text scale honoured; prompts from `input.label`

**Scaling and inputs**
- [x] `fitCanvas` for both canvases; manifest `tags` + `inputs`; `pushplay check` passes (controller, keyboard, mouse, touch, party phones)

## Tests
`npm test` (`node --test tests/`; the browser tests use Playwright, a dev dependency, and its Chromium, or `PW_CHROMIUM` for another one):
- `swing.test.mjs`: the swing reader against a simulated golfer (`swing-sim.mjs`): square, open, closed, path, left-handed, a twisted grip, 60 Hz, a gyro that tops out, letting go early, a waggle; a putting stroke with the putting settings (speed, square and open face, longer is faster), which the full swing's settings ignore.
- `putting.test.mjs`: the green: a putt rolls as far as its speed says, drops at the right pace, hops the cup when too firm, lips out off the edge, breaks downhill, comes up short uphill, dies in the fringe; every challenge hole can be holed, and the help's read holes each one; the help aims uphill on a side slope; a firm putt into the side of the cup drops; a ball dying beside the rim is drawn in; practice putts cycle short, middling, long; the backstroke sets the distance in proportion, the bar scaled to the putt (halfway back is the cup, 2° costs under a foot on a 3-footer), a gentle through-stroke comes up softer; help; describing a miss; fewest putts ranks first.
- `levels.test.mjs`: three levels with Normal the default and unchanged from before levels; an unknown level plays as Normal; the same swing goes further on Easy and shorter on Pro; an open face is straightened most on Easy and not at all on Pro; Pro has no putt read; a putt dying beside the cup is pulled in from further away on Easy and never on Pro; a firm putt drops on Easy but needs a softer touch on Pro; the read holes every challenge hole at every level; the meter's pace and sweet spot; the gimme at each level.
- `shot.test.mjs`: distances per club, half swings, curves, aim, shot names, power settings, help, overswing, target scoring, called targets (the bonus on the called green, another green without it, a miss's distance from the target; 500 seeds of the called order: every green twice, no repeats, no three short or long in a row, the same seed the same order); a drive hops twice and trickles out rather than stopping dead.
- `course.test.mjs`: the course (three holes, par 11, on their own ground off the range, each tee on the flat and each pin on its own raised green; every trap lies as sand or water; the sea runs down the right of both legs of the first, whose straight line crosses the cove, and the bay crosses the second; each hole played with the clubs the game picks: the drive round the first's bend, the carry over the bay and a half swing that splashes, the lay-up and the pitch over the pond; sand stops a ball within a few metres; a round scored over its holes and read against par; since 0.22.0 a par 4 runs to 340 yd); a ball onto the hills settles within a few seconds; the hole (par 4, about 290 yards, the pin on a raised green); a good drive finds the fairway and the picked club reaches the green; a slow ball over the cup drops in, a fast one doesn't; farthest plays next (tee in seat order, holed-out and disconnected players skipped); score names and the scoreboard; the club for a distance.
- `courses.test.mjs`: courses as data: Seaside's ground (every height and lie on a 3.7 × 3.3 m grid over the range and the course) and its shots (every club, face and aim from the range and each tee) match fingerprints taken from 0.17.0, before it was data (since 0.22.0, which reworked the front three on purpose, the range only, from 0.21.0); every course survives `JSON.stringify` (only data); playing Test Flats swaps the holes, par and ground (flat, no sea) and its patch is `ice`; a drive onto the ice runs more than twice as far as on its fairway; the picker hides the test course without `?testcourse`.
- `minigolf.test.mjs`: the mini golf engine on its test holes: the holes are only data; over 1,000 putts at every angle and at full pace never pass through a wall (one flying over it off the jump may), and at no moment of any putt does the ball overlap the windmill, the gate or the bar; off a wall at the mirrored angle and slower; up the ramp onto the deck, and a gentle putt rolls back down; off the kicker over the pond with pace, into it without; in the tunnel's mouth and out beyond the wall, while straight up the middle meets the wall; the same putt at the same moment is the same, and timing decides whether it gets past the gate and the windmill (shut about a third of the time) and the bar; sand slows it; water is a penalty.
- `minigolf.test.mjs` also covers the Boardwalk: nine named holes, par 2 to 4 (26), plain data; every hole's ace drops at a pace a full bar can give; and no hole traps a ball (the test player holes out within the stroke limit from the tee and from where random putts stop, and the cup can be reached from every one of those spots).
- `tv.test.mjs` also plays the Boardwalk with two phones: mini golf in the picker for everyone, one player aces all nine (each *Hole in one!* with its moment held longer), the other holes out in two, and the round ends on a scorecard (9 and 18), a winner and bests.
- `tv.test.mjs` also plays mini golf (with `?minigolf`): a phone on the four test holes (aimed up the hole's own line from the tee, a splash and its penalty back on the tee, through the tunnel, a scorecard and a best), and the keyboard's meter, a controller's (a stubbed standard pad) and a mouse flick each taking a putt, with the aim turning past the green's 25°.
- `courses.test.mjs` also covers every course being played as its 3 holes under the bests' key it always had (an old pick of all 9 plays the 3; the ground shaped by all nine) and the back six: laid out like the front (flat tees, raised greens, traps that lie as traps, two par 3s, three par 4s and a par 5 at lengths for their par) and played as golf (the drive the game sets up finds the fairway, the approach the green). The ground fingerprints now cover the range and the front three (the back six reshape the ground beyond them by design), and the shots that finish there: identical to 0.18.0.
- `courses.test.mjs` also covers Ember Isle: nine holes in the data (played as the front 3), plain data, a mix of pars, and every hole played as golf (the drive the game sets up stays dry and finds the fairway, the approach the green); lava (a penalty that sinks a chip where it comes down), a steam vent (the same chip is knocked over a metre off line when a puff meets its roll, untouched between puffs, the same at the same moment), ash bunkers, and Crater Climb's green 12 m up.
- `courses.test.mjs` also covers every hole a choice (0.22.0), each bold way and the hazard that makes it one: on Lighthouse Point the straight line crosses the cove, the safe drive stays dry, a full driver carries onto the headland within wedge range and a 3-wood finds the beach; Beach Hut Bay's long green with a bunker in front of the pin and a long putt from the open end; Shady Hill's low-road approach over the pond and the short road's dry look; Jungle Start's lava between two fairways that both reach the green, a bunker in the way only from the right; Lava Crossing's river within 16 m of the green and a dry bail-out with a chip on; Steam Vents' drive knocked off line during a puff and untouched between; Seaside's front three play as golf; every hole's own trees stand in the rough, clear of its fairways and traps. They fail on the 0.21.0 holes.
- `tv.test.mjs` also checks another place: playing Ember Isle hides the range, the open sea all round, the haze reaching 1500 m; choosing the driving range brings the resort back as it was. A last pick of the removed snow course lands on Seaside. And the wardrobe's winter gear on a bean.
- `tv.test.mjs` also checks that every course starts its 3 holes straight from *Which course?* (an old pick of all 9 included), and covers the course picker (the phones' cards, the TV's card with the picture, holes, par and best round, Back, words that fit at every text size), Test Flats built only once it's picked and played through with its own bests, and old round bests carried over to Seaside.
- `generator.test.mjs`: random courses: codes (32 characters with no 0, 1, I or O; each code its own number; ids round-trip); the same code and length give the same course and another code another; laying one out leaves the course being played as it was; 25 codes of each length all lay out (pars three 3s, five 4s and a 5, or a 3 and two 4s; every hole its own name) quickly on average; and 12 nine-hole courses are fair golf: every hole off the beach, its cup on its green, its traps lying as traps, no fairway over another's green, the drive the game sets up finding the fairway and the green reached in regulation.
- `tv.test.mjs` also plays a random course: a phone picks *Random course*, sees the course on offer (*Play Course …*, 9 holes, par 34, its card), rolls another, switches to 3 holes, enters a friend's code letter by letter, sees that course's card (words that fit at every text size), and plays it as *Course K2W7* under its own save key, its scenery built.
- `phone.test.mjs`: the real phone page with faked sensors: SET and swing sends the shot, live angle, clubs and aim, the touch pad, someone else's turn, the called green in the Target challenge. Since 0.22.0 the club carousel (the clubs either side, a swipe changes club, the ends stop), the aim knob's place on its track, your shot without clutter (one line, no Wardrobe, ? for help, a chip only when needed) and the scorecard table (holes, pars, a row per player, the one up highlighted).
- `terrain.test.mjs`: the range is flat (apart from the course's greens), hills left, sea right and past the end; a big slice splashes and stays in the sea, a hook lands on the hillside, a straight drive stays dry.
- `tv.test.mjs`: the TV with fake phones: each player gets a different golfer (a latecomer the next one), a 7-iron goes 155, an open face curves right, turns and out-of-turn shots, a full called Target challenge with two players (the same greens in the same order for both, every ball aimed and clubbed for its green, the beam, hole card, map ring and phone line on the called green, *Called it!* on every ball, bests in `calledBest` with the old `targetsBest` untouched).
- `phone.test.mjs` also checks the phone shows which golfer you are, in their colour; the Line-up (pick a level and its line follows, everyone else's picks as chips, outfit and Swing taps sent, I'm ready sends `{ ready, safe }` and turns to Ready ✓ while you can still change your mind, it goes when the game starts, the tips on a party's first game); and a phone that missed the tips gets them before its first swing, with SET covered until I'm ready.
- `lighting.test.mjs`: the sky light has the photo's sun taken out and leaves the open sky as it was.
- `reactions.test.mjs`: the beans' reactions by numbers: never below the ground, every one starts and ends at rest, no frame jumps (at 120 frames a second), a cheer crouches before it leaves the ground, stretches going up and squashes on landing, the hops reach their height on a symmetric arc and the cheer spins right round.
- `phone.test.mjs` also checks a menu of games as big cards (a line and an icon each, a tap picks one), Swing in the Wardrobe (right- or left-handed, a tap sends it, the highlight follows the TV), the Wardrobe (the TV's choices as buttons, a tap sent, the highlight follows what you wear, it closes on your shot) and the putting screen (putter chip, the read, Aim at the cup) and that a simulated putting stroke through the real phone engine sends the putt.
- `tv.test.mjs` also covers the results card (centred on the screen, its tiles clickable) and the HUD (how-to text for the first two turns, then quiet, back after standing at the ball, Button hints Always and Off; the scoreboard only with two or more players, the pause button only for a mouse; a phone player's numbers on their phone, this screen's in one strip, a challenge's left to the banner with the carry as a gold chip; the hole badge on the course and none on the range, the club card, the name tag, the flag's distance in yards and on the green in feet; the how-to card over the shot panel with their right edges lined up, and the panel above the touch buttons with a mouse; the meter's cup mark halfway along a putt's own bar), choosing a game (after joining, the phones get *What are we playing?* with a card per game, Back returns to the lobby, any phone picks), the course (two phones tee off in turn, no marker left where a ball stops, the farthest plays next, the green switches the phone to putting, holing out ends the round with a scorecard), a player who never picks staying right-handed whatever each swing guessed, the Wardrobe (a phone dresses its bean, nonsense ignored, remembered by name; and on the sculpted model beans once they load; with no GPU the models are never loaded), faces (focus at address, effort on the downswing, a cheer for a pure drive, idle while waiting), the putting green (the phone gets the putter and the putting reader, a stroke rolls the ball; with the help on, a stroke back to the phone's mark sinks short, middling and long putts) and that the Putting challenge is gone (an old save that last played it starts on putting practice), a phone working the whole pause menu (into Settings, changing a value, back, resume) and the results menu, the title rail's Wardrobe (playing on this screen, the bean wears what you picked, and it's remembered; Swing picks right- or left-handed), a phone picking left-handed (the bean turns round, a swing read as right-handed still plays left-handed, remembered by name), every menu's words inside their boxes at every text size with Settings scrolling to the selected row, Graphics (Low is light mode, High asks for full quality even with no GPU; with a GPU a fresh save and a save that said Auto start on High; High's pixel ratio follows the screen, capped), the title's Quit to library (only in the launcher, and it quits), the pause rail (its tiles in the rail, Quit to library in the launcher, the course blurred behind and clear again on Resume), the shot panel on the right with the how-to card over it and its power arc following the meter, the golfer holding the picked club, and the sculpted golfer's elbows bent on the grip, and the safety screen: it waits for every phone, ignores early shots, the TV can start anyway after a moment, it shows once per party, and solo controller play skips it.
- `tv.test.mjs` also covers difficulty (a phone picks Pro in the Line-up, everyone sees it, and only its own shots play Pro, remembered by name; the pause menu changes whoever is up; on Pro there's no putt read; playing on this screen ◀ ▶ in the Line-up sets the level, and the meter follows it) and the Line-up (it waits for every phone to be ready, shows the tips on a party's first game, ignores early shots, the TV can start anyway after a moment, every new game has it again without the tips and the TV can start it at once, and playing on this screen has no tips and A starts).
- `tv.test.mjs` also covers the Line-up's layout: with 1, 2, 3 and 4 players, the tips in full or short, keys or a mouse, at text sizes 1, 1.25 and 1.5, nothing spills its box, the header, tips, cards, waiting line and Start button never overlap and stay on screen, and each card says its player's level and whether they're ready; the start button fills while the tips are read; playing on this screen a click on the pill's ‹ › changes the level.

## Open questions / assumptions
- **Real phones are untested.** Everything is verified with simulated sensors. On the green: does a real putting stroke read with `TUNING.putting.reader` (is `minHit` 20°/s low enough for a short putt, is `start` 15°/s above a steady hand), and is 0.028 m/s per °/s the right feel for distance. The first real-phone session should check: does a normal swing read (is `minHit` / `reverse` right), what full-swing speeds people reach (set `TUNING.swing.full`), does an open face read as right on both iPhone and Android (if not, *Flip hook and slice*), and whether the gyro tops out on hard swings. `?debug` on the TV shows the raw last swing.
- Path relies on holding the phone with the screen's edge along the target line; it counts for 60% (`pathWeight`) until real swings show how steady it is.
- Motion only works when the phone joins over https (the published build). Over `pushplay dev` on Wi-Fi the phone gets its touch pad.
- The golfer is a simple toy rig; its swing follows the phone's backswing angle, not a real swing animation.

## Its own repo
The game started in the `my-pushplay-games` workshop and was moved into its own repo with its history. That repo is now `Visual-Zone-Development/big-swing-golf` (called `seaside-swing` until 0.10.1), and the launcher follows it.

## Changelog
- 0.22.0: **A new phone screen, every hole a choice, and the snow course gone.** The phone screen is rebuilt round one big club card you swipe (the next club peeking either side), an aim track with a knob, a wide SET with the meter in it, one line saying where you are (*Hole 1 of 3 · par 4 · 336 yd to the pin*), a **?** for how to swing, and a real scorecard; Wardrobe only when it isn't your shot. The six holes of Seaside and Ember Isle each have a safe way and a bold way: a cove to carry on Lighthouse Point, a pin tucked behind a bunker on Beach Hut Bay, two roads on Shady Hill, a lava finger between two fairways on Jungle Start, the river under Lava Crossing's green with a bail-out, and a straight line past the vents on Steam Vents. A hole can have a second fairway (`alt`) and its own trees. Frostpine is removed, with everything only it used. Old bests on the reworked holes carry on. The course fingerprint tests now pin the range only; the first tee now hands you a 3-wood (the safe drive stops short of the cove). Fixed a race in the Wardrobe test (it emptied the seats before pausing, and a frame in between quit to the title on a busy machine).
- 0.21.0: **Three holes a round, the Putting challenge gone, and difficulty that explains itself.** Every course is played as its 3 holes: *How many holes?* and Random course's *Holes* are gone (the back six stay in the data). The Putting challenge is gone; putting practice stays. Changing a level says what it means: a line under *<name>'s level* in the pause menu on every phone, and a card beside the TV's rail with each thing the level does; the levels' lines are plainer everywhere. Fixed: the cup sank into the green while putting (it was drawn 6 mm under the green's surface, so wherever the depth bias was too small, on a green tilted toward the camera or from afar, the grass covered it); the putting camera now also stands higher on long and downhill putts and a little off the golfer's side, so neither the slope nor the golfer's hat hides the cup.
- 0.20.1: **Low graphics on a TV.** The runtime files are on kit v46 (runtime v26: on a TV the HUD draws one pixel per screen pixel), and Graphics is now the runtime's quality setting: it starts on Low on every TV and wherever the launcher or the app calls the device slow, High elsewhere as before, and the player's own pick still wins.
- 0.20.0: **Random courses.** *Which course?* has a new tile: the game lays out a course nobody has played, 3 or 9 holes on Seaside's coast, every hole played through first to be sure it's fair (the drive finds the fairway, the green can be reached in regulation). Each course has a four-letter code: share it and anyone can play the same one, or roll another. Its bests are its own. Light mode is faster on Frostpine and Ember Isle: their grass kept its blade detail, which light mode turns off.
- 0.19.0: **Seaside grows to nine holes**, played as the front 3 or all 9 (bests kept apart): out along the cliff, round the far hills and home by the clubhouse, par 34. **Mini golf for everyone: the Boardwalk**, nine toy holes by the beach huts, from a straight putt to the lighthouse, every one able to be holed in one (and a hole in one gets its own big moment). **Two new places: Frostpine**, an evening round in the snow under the aurora, with deep snow off the fairways, a frozen lake and a hole straight down the ski slope; and **Ember Isle**, a volcano island where lava swallows your ball, steam vents knock it about, and the last hole climbs to the crater. Each place has its own sky, light, haze, music and dressing, and the beans have winter and explorer gear (bobble hats, scarves, earmuffs, pith helmets, goggles). The course picker asks which course, then how many holes. Light mode holds its frame rate on all nine of Seaside's holes (merged tees, the read only on the green being played, trees behind the camera or far in the haze left out).
- 0.18.0: **Courses are data, with a course picker.** A course is one plain-data file (`src/courses/`): its holes, its ground, its own lies and what stands on it. *The course* now asks **Which course?**, with each course's picture drawn from its data, and bests are kept per course (your old round bests are Seaside's). Seaside plays and looks exactly as before. A hidden test course (`?testcourse`) proves it with two flat holes and a strip of ice. **The mini golf engine:** walls the ball bounces off and never passes through, ramps and raised decks, a jump over a pond, tunnels, a windmill, a sliding gate and a spinning bar on the hole's own clock, sand and water; four test holes to try them (`?minigolf`), with the phone, a controller, the keyboard, a mouse or touch.
- 0.17.0: **The Target challenge calls your target.** Every ball, the game calls one of the five greens (each twice in ten balls, a mixed order that's the same for everyone), aims at it and picks the club; a gold beam and ring mark it on the range, a tag over its flag and a ring on the shot map say which, and the phone says *Go for the 135 yd green!*. Landing on it scores double (*Called it!*); another green still scores, without the bonus (*Wrong green*). Results count how many landed on the called green. Bests start afresh for the new scoring (the old free-for-all bests are kept in the save, not shown). **A clearer Line-up**: the safety tips as three cream cards the first time in a party and three slim reminders after; a card per player with their level, a ✓ Ready bar and a lime ring; one line saying who it's waiting for; and one gold Start button that fills while the tips are read and never covers anything (it used to cover the instruction). Playing on this screen with a mouse or touch, the level pill's ‹ › change it.
- 0.16.0: **Your phone remote follows you into the game.** The runtime files are on kit v24: a phone that is already the launcher's remote joins the party without a second room code, and goes back to being the remote when you quit. The phone pad can use the kit's shared controller layouts.
- 0.15.0: **Difficulty for each player: Easy, Normal or Pro.** Pick it in the new **Line-up** before every game: everyone's card on the TV shows their level and whether they're ready, and each phone picks its level, outfit and swing there, sees everyone else's picks, and taps I'm ready. The safety tips are part of it on a party's first game (it replaces the safety screen). Controllers and play on this screen use ◀ ▶. The pause menu also changes it for whoever is up. It's remembered by name. Easy needs a gentler swing, straightens shots more, has a slower meter with a wider sweet spot, a cup that catches firmer putts and pulls in near misses, and 5 ft gimmes. Pro needs a bigger swing, gives no straight-shot help and no putt read, has a faster meter with a narrower sweet spot, a cup that only takes gentle putts, and no gimmes. Normal plays as before. It replaces the *Swing power needed* and *Straight shot help* settings, which were for the whole machine: anyone who had changed them starts on Normal. The TV shows *Easy* or *Pro* on the player's name tag over the golfer and on the results card.
- 0.14.0: **Quit on the title**: inside the launcher the title rail ends with *Quit to library*. **Graphics High by default** wherever there's a GPU, at the screen's own sharpness (it was 1422 × 800 stretched to the TV); *Auto* is gone, because it dropped to light mode for good after a moment of slow frames, which is when the game looked cheapest. **Real clubs**: a chunky toy club per kind in the player's colour (driver and 3 wood, irons, wedges, putter) instead of one grey stick. **Bent arms**: the golfer holds the grip close in front with the elbows bent, instead of arms stretched thin and straight out to it. **A new HUD**, closer to party golf games: the players' chips along the top (the one up raised), a hole card top left, the shot panel bottom right with a power arc that fills with your backswing, the how-to in a card above it (no longer along the bottom), results on a ribbon that bounces in, and points popping onto your chip. **Pause on the clubhouse rail**, like the title, with the scores so far and the course blurred behind. New cover and hero.
- 0.13.0: **Chunkier beans, not eggs.** A new sculpted bean: a plump jelly-bean capsule (12% wider, sides straight up to a round dome), short thick legs, chubby arms, and gloves sized to the club (they were swallowing it). The stand-in beans, shown while the models load and in light mode, were egg-shaped with stick arms and legs; they're now the same capsule with the same thick limbs, and waiting beans let their arms hang instead of all holding clubs. The polo and Hawaiian shirt are sleeveless on the sculpted bean (a sleeve tore where the arm bends). The club is a little chunkier. **The resort looks alive** (merged from the flora pass): trees with flared trunks, branches and lumpy crowns, one in five in flower; palms with ringed trunks and serrated fronds; rounder bushes; all swaying in one breeze, detailed near the camera and cheap far away, on the course as well as the range; a sea with shallows, foam and glinting waves; cloth flags; gulls; springier reactions. **Softer sky and dressing:** smooth clouds heaped in two rows with lavender undersides, beds of five-petal blossoms by the tee and along the rough, candy-striped posts beside the yardage boards. New cover and hero.
- 0.12.1: **Proper bunkers.** Each has its own irregular shape (no more ovals), raked sand and a raised grass lip with a sandy face; the pond has a natural edge and a bank. **No more standing neck-deep in the beach**: the beach in front of the second green was a flat sheet floating above ground that slopes to the water; it is now the ground itself. A second pot bunker short left of that green.
- 0.12.0: **The course is its own place.** The three holes leave the driving range for new ground south of it: *Lighthouse Point* along a clifftop to the headland, *Beach Hut Bay* across the bay to a green on the beach, *Shady Hill* down a tree-lined valley to a green behind a pond, with a clubhouse where the loop starts and ends. **Sand and water traps:** bunkers on every hole and a beach on the second (the ball stops dead; a shot out goes two-thirds as far unless it's the sand wedge), the sea and the bay, and a pond on the third (a penalty stroke). Tee shots on the two bending holes start aimed at a landing spot. The hole map shows the real ground, turned to each hole. The range has its yardage boards back on every mode and no course greens on it.
- 0.11.0: **Three holes.** The course is now a round of three, par 11: *Lighthouse Point* (par 4, 288 yd), then *Beach Hut Bay* (par 3, 169 yd, across to a green by the dunes) and *Shady Hill* (par 4, 249 yd, to a shelf under the hills), each from its own tee box. When everyone has holed out the next hole is announced and all move to its tee; the scorecard adds the three up and reads them against par, and the best full round is saved per name (a new best: the old one was for a single hole). On the course the range's yardage boards are hidden.
- 0.10.2: **A proper scorecard at the end.** The results are one navy card in the clubhouse rail's style, centred whatever the number of players: the hole or challenge name, a row per player (the winner ringed in gold, *Birdie!* and *Par* as lime labels, *New best!* as a teal label beside the name) and the rail's tiles for Play again, Choose a game and Quit to title. Before, the rows and the buttons floated apart over the scene. **The hole is whole**: the cup and its white liner now lie on the green's slope; laid flat, the uphill half sank into a sloping green.
- 0.10.1: **New id `big-swing-golf`** (was `seaside-swing`): saves start fresh under `big-swing-golf-save-v1`, and the launcher lists it as a new game. The repo is renamed to match, `Visual-Zone-Development/big-swing-golf`.
- 0.10.0: **Renamed Big Swing Golf** (was Seaside Swing), because more courses are planned beyond the seaside (snow, a volcano and others); Seaside becomes the first course's name.
- 0.9.1: **A quieter HUD, in the corners.** A hole badge top left (only when there's a hole, putt or ball to count), the club card bottom left, a name tag over the golfer and the distance over the flag; the scoreboard bottom right only with two or more players; the pause button only for mouse and touch. How-to text in one pill at the bottom middle, for your first turns and when you're stuck (*Button hints* in Settings: Auto, Always, Off). One banner per shot with its numbers as chips; a phone player's full numbers go to their phone. **Fix:** putting with the keyboard or a controller, the meter's cup mark was still on the old 50 ft scale, not the putt's own bar. Now in its own repo, with `npm test`.
- 0.9.0: **Choose what to play**: after everyone joins (and for play on this screen) the TV and every phone ask *What are we playing?*, with a big card per game on the phones; *Choose a game* in the pause menu and the results. Before, joining dropped everyone onto the driving range (or whatever the title's Mode tile said), and the phones could only toggle between two modes. **The course: one test hole**, Lighthouse Point, a par 4 down to a green by the sea. Everyone tees off, then whoever is farthest from the pin plays next; shots from where the ball lies, putting on its green, chip-ins, a hole map and a scorecard. **Putting is easier to control**: the bar is scaled to each putt, so halfway back is the cup for any length, the distance goes in proportion to the backstroke (it went with its square), the through-stroke can be gentler, and the phone shows how far your stroke will roll as you take it back. **The bean stays the hand you picked** (right-handed until you pick): it no longer flips sides when a swing was held oddly. **The ball runs out naturally**: the bounces and roll play at the flight's pace (they were fast-forwarded 2.6×), and it eases to a stop instead of stopping dead. A ball that runs up onto the hills or dunes settles once the slope can't beat the grass's grip, and never rolls more than 7 s (it could rock in a dip for a minute, which froze the game).
- 0.8.1: **Right- or left-handed**: pick it under *Swing* in the Wardrobe (on the phone, or on the title rail when playing on this screen); remembered by name. **No more white beans**: the sky photo's sun, reflected off anything a little glossy, blew beans, hats and beach huts out to white at some angles; it's taken out of the sky light now. **A new Settings screen** in the clubhouse look, with a card explaining each setting. **Menus fit**: long mode names, big text sizes and the Settings list (which ran off the bottom of the screen) all stay inside their boxes; Settings scrolls.
- 0.8.0: **The resort comes to life.** New lighting: light from a real sky, a warm sun with soft shadows, a rim light that makes the beans pop, soft shadows in the creases and a warm finish. Real grass: blade texture, mowing stripes, soft patches and swaying tufts. Beach huts on the dunes and rocks along the shore. **Expressive 3D eyes** on the beans, with lids, brows and pupils that follow the ball. **A new title screen**, the clubhouse rail, with the crew beside it and a **Wardrobe** for playing on this screen. **Graphics** setting (Auto, Low, High). New cover and hero.
- 0.7.0: **Sculpted beans.** The golfers are now a sculpted, rigged bean made with Meshy (the start of a shared bean kit other games can use): soft velvety bodies, chunky gloves holding the club through the swing, real sneakers, and modelled hats (bucket hat, shark-fin cap), a flower lei and a snorkel mask; tops cut from the body so they fit. One model in every player colour. Faces stay ours, as a decal. New cover and hero.
- 0.6.0: **The beans.** Every golfer is a bean in their colour, with a face painted on that changes with the moment: focused at address, straining on the downswing, sparkly-eyed cheering, wincing at a slice, sad in the sea, nervous over a short putt. **The Wardrobe** on the phone: a bucket hat or shark-fin cap, a golf polo or Hawaiian shirt, a flower lei or snorkel mask; remembered by name. The crew is now Pip, Coral, Finn, Bobo and Sunny. New cover and hero with the beans and the new name.
- 0.5.0: **Renamed Seaside Swing** (was Toybox Golf), after the resort rather than the characters: id `seaside-swing`, so saves start fresh under `seaside-swing-save-v1`. The cast is going all beans with outfits and expressive faces (concepts in progress).
- 0.4.2: **Putting is forgiving.** A bigger cup (about 3× the ball), firm putts still drop, lip-outs only off the very edge, and a ball dying beside the rim is drawn in. With *Straight shot help* on (the default) the game reads the putt for you: the aim starts on the line that allows for the break, a dotted guide on the green shows the roll, and a white mark on the phone's bar says how far back to take it. Gimmes inside 3 ft in the Putting challenge.
- 0.4.1: **The backswing sets the power.** The phone's bar fills as you take it back and holds while you come down; that's the shot you get, as long as the downswing commits to it (half the full club speed for that power). The bar turns lime when it does. A lazy downswing is softer in proportion, and the TV and phone say so. Before, power was the downswing's speed alone, so the bar charged and then dropped, and a smooth swing just tapped the ball. Putting works the same way: the backstroke sets how far it rolls.
- 0.4.0: **The putting green**, to try putting with the phone. A sloped green in front of the tee with a cup and flag, a grid and downhill arrows to read the break, and the distance and rise on the TV and phone. The phone's swing reader switches to putting settings, so a short pendulum stroke reads, and its speed rolls the ball. Balls break with the slope, drop at the right pace, lip out or hop the cup when too firm. Two modes: **Putting green: practice** (a fresh putt every turn, short, middling, long) and **Putting challenge** (nine holes, farthest from the cup putts first, gimmes inside 2 ft, fewest putts wins). Pause has *Go to the putting green / driving range*. Putting sounds.
- 0.3.1: **Gyro fix**: the phone read its turn rates in the wrong order (the browser gives them about x, y, z, not z, x, y), which a real-phone test in Motion Lab found scrambles every swing feature. The swing reader now also works in the phone's own axes, so the screen rotating mid-swing can't change the reading.
- 0.3.0: **Before you swing**: a safety screen on the TV and a card on every phone before the first swing of a party (room to swing, hold on tight, smooth beats hard). The game waits for everyone's I'm ready, or the TV starts it after a moment. **Menus on the phone**: pause (with Settings and Quit to library), settings and the results menu all show on every phone. **Fills every screen**: no bars on a 16:9 TV or a tablet. Runtime files updated to kit v20.
- 0.2.1: Light mode for slow machines and merged static props (174 → 89 draw calls), so the build server's software renderer keeps up; the Deck keeps full detail.
- 0.2.0: The ocean resort and the Shape crew. The boxy prototype look is gone: rolling hills of puffy trees, palms, a beach and the sea with a lighthouse and sailboats, a rounded tee box, soft target greens and wooden yardage boards. Each player is a Shape crew golfer (Pip, Twirl, Brick, Bobo, Slim) in their colour, shown on their phone too; the others wait beside the tee and react to every shot. The ball now lands on the hills, rolls down slopes and can splash into the sea. Cover and hero re-rendered.
- 0.1.0: First playable: the driving range. Phone swing reader, Practice and Target challenge, 1–4 players, meter and flick fallbacks.
