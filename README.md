# Bloodman

A one-hit arcade duel written in [Blood](https://blood-lang.org/). Four arenas, four rivals, one HTML file.

[![Red and white lock eyes, face off and land in opposite corners of the arena.](docs/demo.gif)](docs/demo.mp4)

[Watch with sound · 20 seconds](docs/demo.mp4) · [Play offline](#play-offline) · [Field guide](docs/guide.md)

## Play offline

Download [index.html](index.html) with **Download raw file** and open it in a browser. The game, font and sound are all inside. If you have the source, you can also run `node serve.mjs` and open [localhost](http://127.0.0.1:5192/).

**You’re red.** Trap the white drop in a blast and get behind a pillar before it goes off. A bright blast ends the round. The dark stains are safe. Win once to move on. Lose or draw and you can retry the same arena.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Arrows or WASD | Slide across the arrows |
| Plant a drop | Space | Plant |
| Start or continue | Enter | Play or the highlighted button |
| Pause | P or Esc | Pause |
| Sound | M | Speaker |

**Try a return.** Break a red crate and look for the double chevron. With Kick, you can walk into a planted drop to send it sliding. If your rival sends one your way, hold **toward** it to volley it back at double speed. The fuse keeps burning.

The [field guide](docs/guide.md) covers pickups, scoring, all four arenas and a first chain reaction you can practice on a fixed board.

## Under the hood

- **One clock.** The [Blood engine](engine/duel.blood) runs at 60 ticks per second. A replay stores the seed, arena, score, rules version and your inputs. [The rival](engine/rival.blood) makes its decisions again on every playback.
- **Two scales.** The [same 60 × 50 grid](engine/ink.blood) draws the tiny figures on the board and their close-ups. The arena, buttons and keycaps share a sheet of glyphs.
- **Nine voices.** [Blood synthesizes](engine/sound.blood) the wick, thumps, splashes and other sounds. [Web Audio](web/audio.js) places them across the board. Try pausing and resuming a few times to hear the pitch change.

The trailer follows three seeded matches against the game’s CPU. Red’s inputs are scripted. The camera moves, close-ups and slow motion are part of the edit.

## Build and test

The [WebAssembly module](web/duel.wasm) is checked in. To repack the page and test it with Node 26, run the following from the project root.

```sh
node pack.mjs
npm test
npm ci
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

`npm test` checks all 65,536 board seeds and 512 duels against a stationary player. `just test` also runs the native Blood tests and compares 32 replays per arena, tick by tick. Browser tests exercise the offline page in Chromium and WebKit at desktop and phone sizes. See the [testing and capture notes](docs/guide.md#testing-and-capture) for replay checks, fuzzing and a six-second gameplay capture.

## Credits and license

[MIT](LICENSE) © 2026 Christian Rotzoll. Bloodman is an independent game inspired by [Blood](https://blood-lang.org/) and [Kit Langton’s launch film](https://x.com/kitlangton/status/2135472599459320165). The two characters are original.

- [Rose](https://github.com/rtzll/rose/blob/main/pixels.blood) provided the glyph masks and coverage routine. [MIT license](assets/Rose-LICENSE.txt)
- [Blood Chime](https://github.com/rtzll/blood-chime/blob/main/sounds/render.mjs) rendered [eight percussion samples](assets/foley.pcm) from [Anomaly’s Blood website](https://github.com/anomalyco/blood/tree/a750efa75aa87f02aeb7d52b3772e3a576e198c6/site). [MIT license](assets/Blood-sounds-LICENSE.txt)
- OpenMono is embedded under the [SIL Open Font License](assets/OpenMono-OFL.txt). See the [Blood runtime and musl notices](THIRD_PARTY_NOTICES.txt).
