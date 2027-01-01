import { maxTicks, packetPattern } from './commands.ts'
import { Slot } from './snapshot.ts'

// The relay counts every board, even draws. Only wins advance the arena.
// Reconnecting can prepare the same board again without changing the score.
export class DuelSeries {
  readonly bestOf = 5
  number = 1
  readonly wins = [0, 0]
  private confirmed = -1
  start(round: number) {
    if (round !== this.confirmed + 1) return
    if (this.complete) this.wins.fill(0)
    this.number = this.wins[0] + this.wins[1] + 1
  }
  finish(round: number, winner: number) {
    if (round !== this.confirmed + 1) return
    this.confirmed = round
    if (winner !== 3) this.wins[winner - 1]++
  }
  get complete() {
    return this.wins.some((wins) => wins > this.bestOf / 2)
  }
}

// Only align the first tick. Each browser measures time on its own clock.
// A noisy or asymmetric route cannot hold the faster seat for over 100 ms.
export function startWait(seat: number, rtts?: readonly number[]) {
  if (!rtts) return 0
  return Math.min(100, Math.max(0, (rtts[1 - seat] - rtts[seat]) / 2))
}

const predictionLimit = 12

// Keep the full tape on each device and only one confirmed Wasm snapshot.
// Rendering and local input cues can lead by a few ticks. The effect callback
// only runs once, after both commands for a tick are known.
export class PairTimeline {
  readonly seat: number
  readonly state: Int32Array
  private readonly step: (red: number, white: number) => void
  private readonly effect: (before: Int32Array) => void
  tracks: string[]
  readonly confirmed: Int32Array
  private readonly scratch: Int32Array
  private latency: number
  private jitter: number

  constructor(
    seat: number,
    state: Int32Array,
    step: PairTimeline['step'],
    effect: PairTimeline['effect'],
    tracks = ['', ''],
  ) {
    this.seat = seat
    this.state = state
    this.step = step
    this.effect = effect
    this.tracks = tracks
    this.confirmed = state.slice()
    this.scratch = state.slice()
    this.latency = 1
    this.jitter = 0
    this.reconcile(false)
  }
  get tick() {
    return this.confirmed[Slot.TICK]
  }
  get local() {
    return this.tracks[this.seat]
  }
  get remote() {
    return this.tracks[1 - this.seat]
  }
  get canStep() {
    return (
      !this.confirmed[Slot.RESULT] &&
      this.local.length < this.tick + predictionLimit &&
      this.local.length < maxTicks
    )
  }
  // Estimate the age of the newest command in ticks, excluding older
  // commands batched with it. An isolated outage should not set the pace.
  tune(rtts?: readonly number[]) {
    if (rtts) this.latency = Math.min(predictionLimit, ((rtts[0] + rtts[1]) / 2) * (60 / 1000))
  }
  get horizon() {
    // Cover a normal packet gap plus the next display frame. Beyond that
    // keep the local player responsive but stop guessing new remote steps.
    return Math.min(predictionLimit, Math.ceil(this.latency + 2 * this.jitter) + 3)
  }
  shouldFlush(sent: number) {
    // Send changes immediately. Spend less time batching on a slow link.
    const batch = this.horizon >= 8 ? 1 : this.horizon >= 6 ? 2 : 3
    return this.local.length - sent >= batch || this.local.at(-2) !== this.local.at(-1) || !this.canStep
  }
  input(command: number) {
    if (!this.canStep) return
    this.tracks[this.seat] += command.toString(16)
    this.reconcile(true)
  }
  receive(at: number, keys: string): 'InvalidSequence' | undefined {
    if (at !== this.remote.length || !packetPattern.test(keys) || at + keys.length > maxTicks)
      return 'InvalidSequence'
    this.tracks[1 - this.seat] += keys
    const age = Math.max(0, this.local.length - this.remote.length + 1)
    const error = age - this.latency
    this.latency += error / 8
    this.jitter += (Math.abs(error) - this.jitter) / 8
    this.reconcile(true)
  }
  reconcile(emit: boolean) {
    const s = this.state
    s.set(this.confirmed)
    const stop = Math.min(this.local.length, this.remote.length)
    const [red, white] = this.tracks
    while (s[Slot.TICK] < stop && !s[Slot.RESULT]) {
      const t = s[Slot.TICK]
      this.step(parseInt(red[t], 16), parseInt(white[t], 16))
      if (emit) this.effect(this.confirmed)
      this.confirmed.set(s)
    }
    // Predict the held direction only. Never invent a plant or display an
    // unconfirmed KO. A late command replaces the prediction on the next pass.
    const held = parseInt(this.remote.at(-1) || '0', 16) & 7
    const until = this.tick + this.horizon
    while (s[Slot.TICK] < this.local.length && !s[Slot.RESULT]) {
      this.scratch.set(s)
      const cmd = parseInt(this.local[s[Slot.TICK]], 16)
      const rival = s[Slot.TICK] < until ? held : 0
      if (this.seat === 0) this.step(cmd, rival)
      else this.step(rival, cmd)
      if (s[Slot.RESULT]) {
        s.set(this.scratch)
        break
      }
    }
  }
  // Ordered delivery has drained the relay. Keep the agreed prefix and
  // discard guesses without replaying sounds or redrawing permanent ink.
  settle() {
    this.tracks = this.tracks.map((track) => track.slice(0, this.tick))
    this.state.set(this.confirmed)
  }
  // An accidental divergence check only. Neither player proves a win.
  checksum() {
    let v = 0
    for (const word of this.confirmed) v = (Math.imul(v, 31) + word) | 0
    return (v >>> 0).toString(16).padStart(8, '0')
  }
}
