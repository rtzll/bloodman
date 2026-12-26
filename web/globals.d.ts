// The offline page is a classic script so it can also run from file://.
// The packer places these exports ahead of the game and its capture hooks.
type Round = import('./replay.ts').Round
declare const Platform: typeof import('./platform.ts')
declare const rules: string, duelRules: string, foley: string[]
declare const { Slot, Actor, stateWords }: typeof import('./snapshot.ts')
declare const {
  maxTicks,
  newRound,
  recordInput,
  playback,
  finishRound,
  previousRules,
  encodeMatch,
  decodeMatch,
}: typeof import('./replay.ts')
declare const { StickIntent }: typeof import('./steering.ts')
declare const { DuelSeries, PairTimeline, startWait }: typeof import('./pair.ts')
type RelayMessage = import('./protocol.ts').RelayMessage
type PlayerMessage = import('./protocol.ts').PlayerMessage
declare const { startDuel }: typeof import('./session.ts')
declare const { loadQR }: typeof import('./hosted.ts')
interface FriendSession {
  seat: number
  dialog: HTMLDialogElement
  host(): void
  guest(): void
  controls(): void
  primary(): void
  ready(): void
  advance(): void
  result(): void
  dispose(): void
}
