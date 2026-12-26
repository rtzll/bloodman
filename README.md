# Bloodman

A one-hit arcade duel powered by [Blood](https://blood-lang.org/). Outplay the CPU across four arenas or send a friend a private duel link.

**[Play Bloodman](https://bloodman.christianrotzoll.com/)** · [Play offline](#play-offline) · [Challenge a friend](#challenge-a-friend)

[![Red and white lock eyes, face off and land in opposite corners of the arena.](docs/demo.gif)](docs/demo.mp4)

[Watch with sound · 20 seconds](docs/demo.mp4) · [Field guide](docs/guide.md)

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

Already played a solo round? Tap the house beside the speaker or press **Esc** on the result screen. Your arena progress and last replay stay saved.

Open [Bloodman](https://bloodman.christianrotzoll.com/) and choose **Challenge a friend**. Send the link or let your friend scan the QR code. The invitation expires after five minutes. The first guest to tap **Play** takes white. Red starts at the top left, white at the bottom right.

A series lasts ten rounds. Each win earns one point. Draws count as a round and neither player scores. A **Rematch** moves you to the next arena, cycling from Pulse through Systole. After ten rounds, both players can choose **New series** to start at 0–0 in Pulse without a new invitation. **Leave** ends the duel and clears the tally for both players. Your solo campaign and best score stay separate.

**Local development.** With Node 26 installed, run `npm ci` and `npm run dev`, then open [localhost](http://127.0.0.1:5193/). Open the invitation in a second window and keep both games visible. To try it on another device on trusted Wi-Fi, see [testing with a phone](docs/guide.md#testing-with-a-phone).

## Under the hood

- **One clock.** The [Blood engine](engine/duel.blood) runs at 60 ticks per second. A replay stores the seed, arena, score, rules version and your inputs. [The rival](engine/rival.blood) makes its decisions again on every playback.
- **Two scales.** The [same 60 × 50 grid](engine/ink.blood) draws the tiny figures on the board and their close-ups. The arena, buttons and keycaps share a sheet of glyphs.
- **Nine voices.** [Blood synthesizes](engine/sound.blood) the wick, thumps, splashes and other sounds. [Web Audio](web/audio.ts) places them across the board. Try pausing and resuming a few times to hear the pitch change.

Blood compiles to WebAssembly and runs the same simulation in both browsers. Strict TypeScript handles input, drawing, sound playback and the Cloudflare relay. [Effect](https://effect.website/) manages [duel connections](web/session.ts), browser capabilities and invitation requests. The browser and Worker validate messages against the [same schemas](web/protocol.ts).

The trailer follows three seeded matches against the game’s CPU. Red’s inputs are scripted. The camera moves, close-ups and slow motion are part of the edit.

## Build and test

The [WebAssembly module](web/duel.wasm) is checked in. To repack the page and test it with Node 26, run the following from the project root.

```sh
npm ci
npm run typecheck
node pack.ts
npm test
npx playwright install --only-shell chromium webkit
npm run test:browser
```

To change the engine, use Blood 0.0.23, LLVM and LLD 22, Node 26 and [just](https://just.systems/). Put the LLVM and LLD tools on your PATH.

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
- OpenMono is embedded under the [SIL Open Font License](assets/OpenMono-OFL.txt). See the [Blood runtime and musl notices](THIRD_PARTY_NOTICES.txt).
- The online build includes [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase. [MIT license](relay/QR-LICENSE.txt)
