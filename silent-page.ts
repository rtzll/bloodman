import type { Page } from 'playwright'

// Keep the real mixer, clock and source events. Only the test page's final
// output is silent, including after reloads. OfflineAudioContext is unchanged.
export async function silenceSpeakers(page: Page) {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        const silent = this.createGain()
        silent.gain.value = 0
        silent.connect(this.destination)
        Object.defineProperty(this, 'destination', { value: silent })
      }
    }
  })
}
