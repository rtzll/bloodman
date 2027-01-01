# Bloodman field guide

[Back to Bloodman](../README.md) · [Controls](#controls) · [Arenas](#clear-all-four-arenas) · [Replays](#replays) · [Testing](#testing-and-capture)

## Try a chain reaction

From the project root, run `node serve.ts` and open [the demo board](http://127.0.0.1:5192/?seed=1&arena=pulse). Move two squares right and plant a drop. Move two down and plant another. Go two left and one up to hide behind the gray block. The first drop will set off the second, opening three crates. Each link gets a rising note and up to 100 ms before it bursts. A shorter fuse always wins. Once the bright blast fades, walk back up and collect the double chevron in the top row. Plant a fresh drop, step left and walk right into it to kick it down the lane.

Bright plus signs mark the blast path up to 300 ms in advance. The [Blood forecast](../engine/warning.blood) follows rolling drops, currents and chain reactions. A kick can change the path at the last moment. The warning itself is harmless.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Arrows or WASD | Drag the stick or tap an arrow |
| Plant a drop | Space | Plant |
| Start, continue or resume | Enter | Play |
| Pause | P or Esc | Pause |
| Back to start after a result | Esc | House beside the speaker |
| Restart arena | R | Pause → Restart arena |
| Sound | M | Speaker |
| Watch last replay | V | Arena result → Watch replay |
| Rules | ? | Question mark |

Hold a direction and press the next one just before a turn. You’ll keep moving around the pillar until the turn opens. A gap of up to three ticks (50 ms) between directions during a step still counts as a turn. On touchscreens, slide the stick around a corner for the same one-step assist.

Rest your thumb on the center, then drag to run. The stick holds your direction through small sideways movements. A quick sideways stroke can turn early, even after a long drag. Return to center or lift to stop at the next tile. Tap an arrow for a single step. Your other thumb can tap **Plant** as you move.

Each new arena opens with a 1.5-second face-off. Press Enter or tap the board to skip. Move or plant to start immediately with that input. Retries, replays and reduced motion skip the entrance.

## Pickups and scoring

A bright blast takes your only heart. Dark stains are safe. If both players get hit on the same tick, the duel ends in a draw.

You start with two drops. Plant one and its icon below the board dims. As soon as it explodes, the icon lights up and you can plant again. The shrinking ring gives you 2.2 seconds to get away, unless another blast reaches your drop first.

The three crates around each starting loop hide one of each pickup. Each is worth 25 points.

| Mark | Effect |
| --- | --- |
| Double chevron | Walk into either player’s planted drop to kick it. It slides until it meets a wall, crate, player or another drop. The fuse keeps ticking. Meet an incoming drop head-on to volley it back at twice the normal kick speed. |
| Plus | Plant up to three drops at once, up from two. |
| ×2 | Your next blast reaches four tiles in each direction instead of two. |

With Kick, hold the direction **toward** an approaching drop as it reaches the next square. A white streak marks a volley. Both sides can return the same drop, including one drifting on a current. Its owner still spends the slot and the last kicker gets credit for the blast. A chain already ignited cannot be kicked.

Kick and the third slot last for the duel. A duplicate charges your next blast. Red crates are worth 10 points. Gray blocks always stop a blast. Hitting the rival with your own blast earns 250 points. The best score and sound setting stay in the browser when storage is available.

Each of these bonuses pays once per round.

| Play | Points |
| --- | --- |
| Return | +100 on top of the 250 for knocking out the rival with its own drop |
| Chain ×3 | +75 for starting a chain three drops deep |
| Close call | +25 for escaping a rival blast by at most four ticks |

After the last crate breaks or one minute passes, the outer lanes pulse red. Move toward the center. Every five seconds the pulsing lanes turn lethal and the next ring lights up.

## Clear all four arenas

Win once in each arena to finish the run. **Next arena** takes your score with you. If you lose, draw or restart, you retry the same arena with the points you had when you entered. Every attempt starts with a fresh board and fresh powers.

The browser saves your next arena and score after each win when local storage is available. Clearing Systole shows your final score. **Play again** starts at zero in Pulse.

1. **Pulse** is the original duel.
2. **Vein** carries planted drops along two opposing currents. Follow the glowing chevrons. Crates and players can stop the flow.
3. **Clot** restores broken crates after six seconds. Red fibres grow into the gap and an outline forms in the final two seconds. Regrowth waits for nearby players, pickups, fire and planted drops to clear. Only the first break earns points. Regrowth stops in overtime.
4. **Systole** pulses every twelve seconds. The faint wave on the floor follows the heartbeat. Bright brackets mark the lanes that will close. Move inward during the four-second warning. The outside lane is lethal for two seconds, then opens again. Permanent overtime takes priority.

For practice, open `?arena=pulse`, `?arena=vein`, `?arena=clot` or `?arena=systole`. Practice runs leave your saved arena and score alone. Use `just simulate 256 3` for Systole. Simulation IDs start at 0 for Pulse.

## Boards and CPU tactics

[The generator](../engine/arena.blood) keeps a fixed set of pillars and places 24, 26 or 28 crates. Every crate and hidden pickup has a partner across the center. Each player gets a loop around the nearest pillar and three closed exits out of four. A flood fill rejects starts with fewer than nine or more than 22 reachable tiles. Both sides can reach the ×2 pickup in the center by breaking one or two crates. The symmetry and route checks draw on [Pommerman's board generator](https://github.com/MultiAgentLearning/playground/blob/master/pommerman/utility.py).

[The CPU](../engine/rival.blood) searches for cover, pickups and firing positions. Before planting, it predicts chain reactions and checks that it can escape. It commits to a step and only reacts to your drops late in the countdown. Its tactics change with the arena.

- In **Pulse**, the CPU keeps its distance and leaves time between plants.
- In **Vein**, it pursues Kick and aims from upstream.
- In **Clot**, it tries to cut off your next step. A quick reversal can fool it.
- In **Systole**, it can plant on consecutive steps to send a chain around a corner.

Use two drops to cut off a retreat. Once the CPU picks up Kick, it can send a drop back down an open lane. The kick mechanic also appears in [BomberPengu](https://bomberpengu.online/) and the [Bomberman Online manual](https://www.digitpress.com/library/manuals/dreamcast/bomberman_online.pdf#page=4).

To practice on the same board, use `?seed=0` through `?seed=65535`. Replays always use the original layout.

## Picture and sound

Blood shades them on a 60 × 50 character grid. The same image drives the small player and the large portrait. The keycaps and buttons use the same glyph sheet as the arena.

The [nine synthesized voices](../engine/sound.blood) include the bubble, wick, double thump, glass fragments and splash. [The mixer](../web/audio.ts) adds eight dry transients. Try toggling pause several times. Fast presses get quieter and climb in pitch. Each foot alternates, turns get a sharper accent and stained tiles add a wet sound. Kicks layer a sharp tap with a wet slide. Listen for the heartbeat to speed up in danger. The closing lanes and the floor in Systole keep the double beat in time. The CPU answers your two-note entrance with a different call in each arena. All four calls return when you clear Systole. Charged blasts and long chains briefly muffle the splash while leaving fuse ticks clear. A drop's location sets its stereo position. The fuse always speeds up at the same intervals.

## Replays

Use **Watch replay** at the end or press **V** at the start. A shared link opens with **Watch replay** as the main action. Playback respects pause and mute. Pause and choose **Exit replay** to return to your own run. The browser keeps your most recent duel when storage is available. When the game runs over HTTP or HTTPS, **Copy link** puts the inputs in the URL fragment. The recipient needs access to the same build at that address. Localhost links work on the machine serving the game. When you open the HTML file directly, you can still watch your replay. The game hides **Copy link** to keep your local file path private. Recordings from the previous one-win and first-to-three builds use the original rival and timing. Other incompatible recordings show **Replay unavailable**.

## Testing with a phone

1. Connect both devices to the same trusted Wi-Fi and run `npm run dev:lan`. This makes the game available on the local network until you stop it with Ctrl+C.
2. On the computer, open the printed address, for example `http://192.168.1.23:5193/`. Choose **Challenge a friend** there to make a fresh invitation.
3. Scan the QR code with the phone and tap **Play**. Keep both game windows visible.

The default `npm run dev` listens on this computer only. If the computer has several private addresses, select the Wi-Fi address explicitly, for example `HOST=192.168.1.23 npm run dev`. If the phone cannot load even the printed address, check that the network allows devices to reach each other.

The invitation uses the address you opened. A loopback link points back to the device scanning it. This development server uses plain HTTP, so browser sharing options can be limited. Use HTTPS for a public host. Only the host downloads the QR encoder, while the private link is being created. You can copy the link even if the encoder fails to load. The QR code is generated on your device.

### What the relay does

One [Durable Object](../relay/worker.ts) coordinates a pair of WebSockets. The invitation expires after five minutes. Its first guest claims white by tapping Play. A preview of the link never claims a seat. Each browser holds a separate seat key in memory. Treat the invitation like a private link.

The [Blood engine](../engine/pair.blood) runs on the two devices. The Worker assigns a seed and relays ordered commands. It checks the origin, rules version, seat, message format, sequence and traffic limits. It stores short-lived invitation and match metadata. The complete input tracks stay in the browsers. A final checksum helps catch an accidental mismatch. This is friendly play, and a modified client can still automate its moves.

The relay times three quick round trips during the intro. The closer device waits up to 100 ms at the start to line up the first tick. Each player finishes the intro before that tick. If one device is slower, the other shows **Waiting for white** or **Waiting for red**. Keep the game visible on both devices. A fresh round allows up to 30 seconds for both players to get ready.

Your controls use the same 60 Hz clock as solo play. The [browser](../web/pair.ts) predicts up to 12 ticks (200 ms) of movement while waiting for the other player. The browser estimates how old incoming commands are and how much that varies. It sends smaller batches on slow links and stops extending a stale direction once the usual delivery window passes. You hear your footsteps and the first Plant click on that local timing. The drop sound, rival actions, hits and results wait for both inputs. A late command can correct a predicted move, and a longer gap can briefly pause movement.

If the prediction window is full for another 200 ms, the relay briefly holds both clocks. The players keep their shared inputs, drop any remaining guesses and resume on the same connection. A short “Syncing…” label appears while they wait.

If a socket drops, keep the page open. The players have 15 seconds to reconnect, then both replay their inputs up to the last tick they agreed on. Reloading discards the seat key. Duels run continuously without a pause button.

**Copy replay** shares both input tracks in the URL fragment. It contains no seat keys. Watching a duel works offline with a compatible build. **V** at the start plays the last saved match. Anyone with a replay link can watch it.

### Multiplayer checks

Run [the full setup](../README.md#build-and-test) with `just setup`. For web checks alone, use Node 26, `npm ci` and `npm run setup:browsers`.

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Strict TypeScript checks for browser code, development tools, Worker and tests |
| `npm run test:session` | Virtual-clock checks and 256 generated sequences of socket changes, retries, delayed events and rematches |
| `just network 256` | 1,536 simulated matches with ordered packet delivery, unequal paths, jitter and blackouts |
| `just test` | Native Blood cases and `npm run test:web`: offline packaging, solo replays, sessions, 128 paired duels, 256 boards per network profile and local Worker tests |
| `just check` | Native Blood checks and `npm run check`: verify TypeScript formatting, run type-aware lint, check strict types and run `npm run test:web` |
| `just stress 42` | 2,048 session sequences, 1,024 paired duels and 1,024 boards per network profile with Tear seed 42 |
| `just fuzz-pair 256` | Generated movement and planting for both players, matching state, legal cells and drop limits |
| `npm run test:duels` | All 20 best-of-five winning orders with up to two draws before each point, two Wasm players checked against a reference and replay, and six network profiles |
| `npm run check:release` | Workers Builds command: build both pages and the relay, typecheck, run `npm test` and check duels with eight boards per network profile |
| `npm run check:relay` | Worker types, handshakes, single-use invitations, invalid messages, expiry, disconnects, results and rematches in Cloudflare’s local runtime |
| `npm run test:online` | A local Worker on a temporary port, desktop Chromium and touch WebKit, QR decoding, simulated sharing, reconnect, rematch and a replay link |
| `npm run test:online -- --series` | A best of five with a draw at 2–2, a 3–2 finish, one player skipping the ending while the other watches, and a fresh series in the same room |
| `npm run check:package` | Rebuild the static game and the TypeScript relay, then run a Cloudflare dry run without publishing |

The [session tests](../session-test.ts) run the production connection code against a simulated socket and browser visibility events. Effect’s test clock advances through deadlines without waiting for wall time. [Tear](../session-property.ts) uses seed `20261226` by default. Try `PBT_SEED=42 PBT_MAX_RUNS=1000 npm run test:session` for another sequence.

The [duel tests](../duel-property.ts) visit consecutive boards and use Tear to vary movement, planting and delivery. Each board has its own property. Tear can shrink the opening choices and the seed for the rest of each input stream. To reproduce a failure, run the printed `PBT_REPLAY=… node …` command, including the board arguments. To explore other inputs on board 17, for example, run `PBT_SEED=42 node network-test.ts 1 17`. Tear is a development dependency. Players need only a browser.

GitHub Actions runs the Blood, web, portrait, landscape and multiplayer jobs in parallel. The web job also rebuilds both pages, compares the offline page to Git and checks the prebuilt Worker with a dry run. Each orientation covers Chromium and WebKit. Run `node browser.ts portrait` or `node browser.ts landscape` to reproduce one group. `npm run test:browser` runs both groups and the arena checks. When upgrading Playwright, update the [container tag and digest](../.github/workflows/test.yml) to match the locked version.

The Linux CI relay test uses `npm run test:online -- --paint-on-demand`. It draws the active board for the screenshot so two software renderers sharing one machine don’t introduce an extra network stall. The separate offline suite, default local duel and live check all draw continuously.

### Hosting

For Cloudflare Workers Builds, use `npm run check:release` as the build command and `npm run deploy` as the deploy command. The first command prepares and tests the bundle locally. Only the second publishes it.

The Worker serves the game and its share card. The game opens same-origin WebSockets under `/duels/`. To host your own copy, set the Worker name and domain in [cloudflare.config.ts](../cloudflare.config.ts) to your own before building. Run `npm run check:package` to prepare and inspect the bundle. After checking your Cloudflare account and domain, `npm run deploy` publishes that bundle.

To check a deployment you control, run `node relay/browser.ts --live`. This opens two real invitations on the configured domain and tests a complete duel, reconnect, rematch and replay. The default tests keep all play local.

## Browser benchmarks

Run `just bench` after installing the browsers. The [benchmark](../benchmark.ts) reports raw and gzip bytes for each build and writes individual timings to `target/benchmark.json`. The online total includes the versioned Wasm file fetched on startup. Set `SAMPLES=30` to increase the sample count. To compare versions, put the earlier offline page, online page and bundled Worker in one directory as `offline.html`, `online.html` and `worker.mjs`. Include the matching `duel-*.wasm` if the earlier version served it separately. Then run `npm run bench -- path/to/directory`.

The benchmark alternates versions after a warm-up. It serves the HTML locally in desktop Chromium and phone-sized WebKit. Startup runs from navigation to the first ready frame. Input runs from a synthetic right-arrow keydown until the game has drawn the first move on Pulse seed 1. Both pages run solo with the mixer initialized. The results exclude hardware input latency, display scanout and the network trip to a friend.

The [rendering check](../render-test.ts) drives three seconds of play at simulated 60 and 120 Hz. Both runs plant a drop and escape the blast. The benchmark records draws and simulation ticks in `target/benchmark.json`. The current build must draw each tick once, produce the same game state at both rates, repaint a correction between ticks and draw once after a six-tick catch-up. These counts measure work requested from the renderer. Actual frame times and battery use depend on the device.

## Testing and capture

Playwright routes live sound through a silent gain node in its own pages. Offline audio rendering still checks the mix and supplies the demo soundtrack.

Blood advances one tick at 60 Hz. A recording stores the arena, starting score, seed, rules version and changes to movement and planting at the engine boundary. The rival plays from the same state on replay. Frame timing and audio are outside the simulation.

- Blood’s test-only `verify` package checks advancement and retries across all four arenas. `just arenas` also checks saved scores, practice links and replay compatibility.
- `just test` runs the Blood tests, board and packaging checks, and 32 full duels per arena. A second Wasm instance replays the saved commands and compares every state word at every tick.
- `just simulate 256` compares a fixed set of seeds with a simple [sparring partner](../simulate.ts). Its win rate helps compare builds and says little about human difficulty.
- `just fuzz 100` generates action sequences with Blood’s `std.Tape`. Run the printed `blood test --replay` command to reproduce a reduced failure. These tokens belong to the test runner.

Run `just browser` and `just arenas` after installing the browsers in the [build instructions](../README.md#build-and-test). Screenshots go to `target/`. Phone checks use emulated viewports.

With Chromium, FFmpeg and Gifsicle installed, `just demo` records the opening chain and kick on Pulse seed 1. The [capture script](../demo.ts) drives the engine at 60 Hz, renders every second tick and mixes the same events into 48 kHz stereo. It writes a six-second clip to `target/demo.mp4` and a loop to `target/demo.gif`. The [20-second trailer](demo.mp4) is a separate edit.
