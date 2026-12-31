# Bloodman

A one-hit arcade duel powered by [Blood](https://blood-lang.org/). Outplay the CPU across four arenas or send a friend a private duel link.

**[Play Bloodman](https://bloodman.christianrotzoll.com/)** · [Play offline](#play-offline) · [Challenge a friend](#challenge-a-friend)

[![Red and white face off in Vein. Red volleys the drop back for the win.](docs/demo.gif)](docs/demo.mp4)

[Watch with sound · 20 seconds](docs/demo.mp4) · [Field guide](docs/guide.md) · [Under the hood](#under-the-hood)

## Play offline

Download [index.html](index.html) with **Download raw file** and open it in a browser. The game, font and sound are all inside. If you have the source, you can also run `node serve.ts` and open [localhost](http://127.0.0.1:5192/).

**You’re red.** Trap the white drop in a blast and get behind a pillar before it goes off. A bright blast ends the round. The dark stains are safe. Win once to move on. Lose or draw and you can retry the same arena.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Arrows or WASD | Drag the stick or tap an arrow |
| Plant a drop | Space | Plant |
| Start or continue | Enter | Play or the highlighted button |
| Skip the solo intro or either finale | Enter | Skip or tap the board |
| Pause | P or Esc | Pause |
| Back to start after a result | Esc | House beside the speaker |
| Sound | M | Speaker |

**Try a return.** Break a red crate and look for the double chevron. With Kick, you can walk into a planted drop to send it sliding. If your rival sends one your way, hold **toward** it to volley it back at double speed. The fuse keeps burning.

The [field guide](docs/guide.md) covers pickups, scoring, all four arenas and a first chain reaction you can practice on a fixed board.

## Challenge a friend

Playing against the CPU? Pause and choose **Challenge a friend**. Cancel the invitation to resume right where you left off. Once your friend joins, the duel replaces the paused round.

On the result screen, tap the house beside the speaker or press **Esc** to return to the start. Your arena progress and last replay stay saved.

Open [Bloodman](https://bloodman.christianrotzoll.com/) and choose **Challenge a friend**. Send the link or let your friend scan the QR code. The invitation expires after five minutes. The first guest to tap **Play** takes white. Red starts at the top left, white at the bottom right.

**Best of five.** First to three wins takes the series. After a win, **Rematch** moves you to the next arena. A draw leaves the score untouched. Play that round again on a fresh board in the same arena.

When the series ends, both players can choose **New series** to start at 0–0 in Pulse without a new invitation. **Leave** ends the duel and clears the tally for both players. Your solo campaign and best score stay separate.

**Local development.** With Node 26 installed, run `npm ci` and `npm run dev`, then open [localhost](http://127.0.0.1:5193/). Open the invitation in a second window and keep both games visible. To try it on another device on trusted Wi-Fi, see [testing with a phone](docs/guide.md#testing-with-a-phone).

## Under the hood

When you volley a drop back at a friend, both browsers calculate the return. They start from the same seed and exchange inputs over WebSockets.

- **[Blood](engine/duel.blood)** compiles to WebAssembly and runs the simulation at 60 ticks per second. A solo [replay](web/replay.ts) records your inputs. The [CPU](engine/rival.blood) makes its decisions again on playback.
- **[TypeScript](web/game.ts)** handles keyboard and [touch input](web/steering.ts), draws the arena on Canvas and plays sound through [Web Audio](web/audio.ts). It [predicts movement](web/pair.ts) while waiting for your friend’s next input.
- **[Effect](https://effect.website/)** manages [connection timeouts and reconnects](web/session.ts). The browser and relay use the [same Effect schemas](web/protocol.ts) to validate messages.
- **[Cloudflare Durable Objects](relay/worker.ts)** run the multiplayer relay in strict TypeScript. One object per room forwards inputs and checks that both players report the same final tick and checksum. The [full input history](docs/guide.md#what-the-relay-does) stays on the players’ devices.

The tiny figures on the board and their close-ups use the [same 60 × 50 grid](engine/ink.blood). The arena, buttons and keycaps share a sheet of glyphs. Blood [synthesizes nine voices](engine/sound.blood), from the chirp of the wick to the double thump of a blast. Try pausing and resuming a few times to hear the pitch change.

The trailer follows three seeded matches against the game’s CPU. Red’s inputs are scripted. The camera moves, close-ups and slow motion are part of the edit.

## Build and test

The [WebAssembly module](web/duel.wasm) is checked in. With Node 26, you can build and test both versions from the project root.

```sh
npm ci
npm run check:release
npx playwright install --only-shell chromium webkit
npm run test:browser
```

`npm run check:release` builds the offline page, hosted game and relay, then runs type checks, game tests and simulated network duels. It does not deploy.

To change the engine, use Blood 0.0.28, LLVM and LLD 22, Node 26 and [just](https://just.systems/). `just build` uses Homebrew’s LLVM and LLD 22 on macOS. Elsewhere, put them on your PATH for the Wasm build.

```sh
blood pkg fetch
blood check .
blood lint .
just build
just test
```

`npm test` checks all 65,536 board seeds, 512 duels against a stationary player, replay compatibility and multiplayer sessions. [Tear](https://github.com/anomalyco/tear) generates the connection sequences and Effect’s test clock advances through timeouts. `just test` also runs the native Blood tests and compares 32 replays per arena, tick by tick. Browser tests exercise the offline page in Chromium and WebKit at desktop and phone sizes. See the [testing and capture notes](docs/guide.md#testing-and-capture) for replay checks, fuzzing and a six-second gameplay capture.

For multiplayer, run `npm run check:relay` and `npm run test:online`. The [multiplayer checks](docs/guide.md#multiplayer-checks) include a two-browser duel and a forced disconnect.

## Credits and license

[MIT](LICENSE) © 2026 Christian Rotzoll. Bloodman is an independent game inspired by [Blood](https://blood-lang.org/) and [Kit Langton’s launch film](https://x.com/kitlangton/status/2135472599459320165). The two characters are original.

- [Rose](https://github.com/rtzll/rose/blob/main/pixels.blood) provided the glyph masks and coverage routine. [MIT license](assets/Rose-LICENSE.txt)
- [Blood Chime](https://github.com/rtzll/blood-chime/blob/main/sounds/render.mjs) rendered [eight percussion samples](assets/foley.pcm) from [Anomaly’s Blood website](https://github.com/anomalyco/blood/tree/a750efa75aa87f02aeb7d52b3772e3a576e198c6/site). [MIT license](assets/Blood-sounds-LICENSE.txt)
- OpenMono is embedded under the [SIL Open Font License](assets/OpenMono-OFL.txt). See the [Blood runtime, musl and FDLIBM notices](THIRD_PARTY_NOTICES.txt).
- The online build includes [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase. [MIT license](relay/QR-LICENSE.txt)
