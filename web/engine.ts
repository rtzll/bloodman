// Blood slices cross the Wasm boundary as an address and an element count.
type Slice = [address: number, length: number]
export interface Engine extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(bytes: number, alignment: number): number
  duel_reset(...args: [...Slice, seed: number]): void
  duel_start(...args: [...Slice, seed: number, arena: number, score: number]): void
  duel_pair(...args: [...Slice, seed: number, arena: number]): void
  duel_step(...args: [...Slice, direction: number, plant: number]): void
  duel_step_pair(...args: [...Slice, red: number, white: number]): void
  duel_growth_ticks(...args: Slice): number
  duel_steer(...args: [...Slice, wanted: number, forward: number]): number
  duel_turn(...args: [...Slice, seat: number, wanted: number, forward: number]): number
  duel_warning(...args: [...Slice, ...Slice]): void
  duel_voice(...args: [...Slice, kind: number]): void
  duel_atlas(...args: Slice): void
  duel_print(...args: [...Slice, ...Slice, ...Slice]): void
  duel_figure(
    ...args: [...Slice, cols: number, kind: number, time: number, stride: number, blink: number, gaze: number]
  ): void
  duel_spray(...args: [...Slice, seed: number, prev: number, now: number, dx: number, dy: number]): void
}
