// Playwright installs these hooks in the page before using them.
declare function runSteps(direction: number, ticks: number, drop?: boolean): void
declare function finishHold(): void
interface Window {
  runSteps: typeof runSteps
  finishHold: typeof finishHold
  frame(index: number): void
  resumeFrames(): void
  taps: Parameters<typeof play>[]
  copied: string
  copiedReplay: string
  sharedUrl: string
  peerSocket: WebSocket
  oldSocket: WebSocket
  jsQR: typeof import('jsqr').default
  resumeIntro(): void
  paintBoard(): void
  restoreDelivery(): void
  lateClose(event: CloseEvent): void
  plantTap: [string, number, number]
  cues(): (string | number)[]
  predictedCues: (string | number)[]
}
