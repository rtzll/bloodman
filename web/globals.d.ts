// The offline page is a classic script so it can also run from file://.
// The packer places these exports ahead of the game and its capture hooks.
type Round = import('./replay.ts').Round
declare const rules: string, binary: string, foley: string
declare const { stateWords, maxTicks, newRound, recordInput, playback, finishRound, previousRules, encodeMatch, decodeMatch }: typeof import('./replay.ts')
declare const { StickIntent }: typeof import('./steering.ts')
declare const { DuelSeries, PairTimeline, startWait }: typeof import('./pair.ts')
type RelayMessage = ['seat', number] | ['sync', number, number, boolean, boolean | 'hold']
  | ['go', number, number, number, boolean, number[]?] | ['keys', number, number, string]
  | ['echo', number, number] | ['wait'] | ['done'] | ['again']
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
