// The first nine voices are synthesized in Blood. The last eight are the
// short mechanical attacks from Blood Chime's rendering of the Blood site.
const PLANT = 0,
  TICK = 1,
  BOOM = 2,
  PICK = 3,
  HURT = 4,
  WET = 5,
  GLASS = 6,
  BEAT = 7,
  SPRAY = 8
const TOOTH = 9,
  PAPER = 10,
  PIN = 11,
  STOP = 12,
  CLICK = 13,
  LIFT = 14,
  RING = 15,
  BRUSH = 16
const stains = new Uint8Array(165),
  walks = new Int32Array(2)
let audio: AudioContext | OfflineAudioContext,
  master: GainNode,
  send: GainNode,
  wash: BiquadFilterNode,
  room: GainNode & { tone: BiquadFilterNode }
// Offline captures advance this same clock before rendering the buffer.
let mixOffset = 0
const mixTime = () => audio.currentTime + mixOffset
const calls = [
  [0.75, 1], // Pulse answers the player's rising fifth
  [1.1892, 0.8909, 1.4983], // Vein skips across the lane
  [0.75, 0.7071, 0.5946], // Clot closes in by semitones
  [0.5, 0.5, 0.25], // Systole drops an octave
]
let heartbeatAt = -100,
  lastWash = -1
const music = new Set<AudioBufferSourceNode>()
function cutPhrase() {
  if (!audio) return
  const now = mixTime()
  for (const voice of music) voice.stop(now + 0.008)
  music.clear()
}
function tuneArena() {
  heartbeatAt = -100
  lastWash = -1
  if (!audio) return
  cutPhrase()
  const now = mixTime()
  // Pulse is dry, Vein wide and bright, Clot muffled, Systole cavernous.
  const [gain, hz] = [
    [0.64, 2850],
    [1.6, 4600],
    [0.83, 1200],
    [1.84, 2250],
  ][s[Slot.ARENA]]
  room.gain.setTargetAtTime(gain, now, 0.014)
  room.tone.frequency.setTargetAtTime(hz, now, 0.014)
  for (const [param, value] of [
    [wash.frequency, 18000],
    [send.gain, 1],
  ] as const) {
    param.cancelScheduledValues(now)
    param.setValueAtTime(value, now)
  }
}
function setup(context: AudioContext | OfflineAudioContext) {
  audio = context
  const limit = audio.createDynamicsCompressor()
  limit.threshold.value = -12
  limit.knee.value = 9
  limit.ratio.value = 5
  limit.attack.value = 0.002
  limit.release.value = 0.15
  master = audio.createGain()
  master.gain.value = 0.76
  limit.connect(master)
  master.connect(audio.destination)
  send = audio.createGain()
  send.connect(limit)
  // Only the splash and low end pass through this filter. Fuse timing,
  // kick transients and the next chain note stay dry and intelligible.
  wash = audio.createBiquadFilter()
  wash.frequency.value = 18000
  wash.Q.value = -3
  wash.connect(send)
  room = Object.assign(audio.createGain(), { tone: audio.createBiquadFilter() })
  send.connect(room).connect(room.tone)
  tuneArena()
  // Two short, dark cross-room returns. No feedback loop.
  for (const [gap, pan, gain] of [
    [0.073, -0.6, 0.105],
    [0.124, 0.62, 0.067],
  ]) {
    const delay = audio.createDelay(),
      level = audio.createGain(),
      p = audio.createStereoPanner()
    delay.delayTime.value = gap
    level.gain.value = gain
    p.pan.value = pan
    room.tone.connect(delay).connect(level).connect(p).connect(limit)
  }
}

// Build one clip at a time while the menu is idle. No audio context or
// playback until a gesture. An early tap can request any clip immediately.
const voiceLengths = [9600, 4800, 36000, 36000, 27000, 9000, 28800, 14400, 28800]
// oxlint-disable-next-line unicorn/no-new-array -- Reserve empty slots for lazy decoding.
const bank = new Array<AudioBuffer>(voiceLengths.length + 8)
function voiceBuffer(i: number) {
  if (bank[i]) return bank[i]
  const n = voiceLengths[i] ?? 4800
  const clip = new AudioBuffer({ length: n, sampleRate: 48000 })
  if (i < voiceLengths.length) {
    w.duel_voice(buf, n, i)
    clip.copyToChannel(new Float32Array(w.memory.buffer, buf, n), 0)
  } else {
    // Rejoin the two byte streams from packFoley and wrap each sum to
    // signed PCM16. The buffer's remaining frames are already silent.
    const bytes = atob(foley[i - voiceLengths.length])
    const length = bytes.length / 2
    const wave = clip.getChannelData(0)
    let sample = 0
    for (let j = 0; j < length; j++) {
      const delta = bytes.charCodeAt(j) | (bytes.charCodeAt(j + length) << 8)
      sample = ((sample + delta) << 16) >> 16
      wave[j] = sample / 32768
    }
  }
  bank[i] = clip
  return clip
}
function warmAudio(i = 0) {
  if (i >= bank.length || !soundOn || !window.AudioContext) return
  const next = () => {
    voiceBuffer(i)
    warmAudio(i + 1)
  }
  if (window.requestIdleCallback) window.requestIdleCallback(next)
  else setTimeout(next, 12)
}

function unlock() {
  if (!soundOn) return
  if (!audio && window.AudioContext) {
    const context = Platform.audioContext()
    if (context) setup(context)
  }
  if (audio?.state === 'suspended') void Platform.changeAudio(audio.resume.bind(audio))
}
function play(kind: number, pan = 0, rate = 1, vol = 1, delay = 0) {
  if (!audio || !soundOn) return
  const source = audio.createBufferSource(),
    gain = audio.createGain(),
    p = audio.createStereoPanner()
  source.buffer = voiceBuffer(kind)
  source.playbackRate.value = rate
  gain.gain.value = vol
  p.pan.value = max(-0.9, min(0.9, pan))
  source.connect(gain)
  gain.connect(p)
  p.connect(kind === BOOM || kind === WET || kind === SPRAY ? wash : send)
  source.start(mixTime() + delay)
  return source
}
function note(kind: number, pan: number, rate: number, level: number, when: number) {
  const voice = play(kind, pan, rate, level, when)
  if (!voice) return
  music.add(voice)
  voice.onended = () => music.delete(voice)
}
function entrance(id: number) {
  const pan = id ? 0.46 : -0.46
  const melody = id ? calls[s[Slot.ARENA]] : [0.5, 0.74915]
  const touch = vary(0.06)
  melody.forEach((v, i) => {
    const delay = 0.038 + i * (melody.length === 2 ? 0.126 : 0.084)
    note(GLASS, pan, v, 0.64 * touch, delay)
    note(i === 0 ? STOP : PIN, pan, v * 1.3, 0.58, delay)
  })
}
function heartbeat() {
  if (s[Slot.RESULT] || !audio || !soundOn) return
  // The closing lanes and Systole floor share a one-second downbeat.
  // Between warnings a nearby fuse can bring the next pulse forward.
  const fixed = s[PULSE] || s[SQUEEZE] || s[Slot.ARENA] === 3
  const alarm = s[PULSE] || s[SQUEEZE] > 0
  const danger = poses[friend?.seat ?? 0].danger
  const age = s[Slot.TICK] - heartbeatAt
  if (fixed) {
    if ((s[PULSE] ? s[PULSE] - 1 : s[Slot.TICK]) % 60 !== 0) return
  } else if (age < 84 - 54 * danger || s[Slot.TICK] < 42) return
  heartbeatAt = s[Slot.TICK]
  const level = (alarm ? 0.36 : fixed ? 0.19 : 0.088) + 0.21 * danger
  const pitch = vary(0.022)
  play(BEAT, -0.05, pitch, level)
  play(BEAT, 0.05, pitch * 1.14, level * 0.66, fixed ? 1 / 6 : 1 / 6 - danger * 0.05)
}
function submerge() {
  if (!audio || !soundOn) return
  const now = mixTime()
  if (now - lastWash < 0.18) return
  lastWash = now
  const hz = wash.frequency
  hz.cancelScheduledValues(now)
  hz.setValueAtTime(18000, now + 0.026)
  hz.exponentialRampToValueAtTime(640, now + 0.075)
  hz.exponentialRampToValueAtTime(18000, now + 0.32)
}

// Fresh articulation for the same action, but the palette stays small.
// Long gaps reset the phrase. Fast alternation shortens and softens attacks.
let sequence = 0,
  heat = 0,
  lastCue = -10,
  variation = 0
function vary(amount: number) {
  variation += 1
  return 1 + amount * (2 * noise(17 + variation * 87) - 1)
}
function interfaceCue(next: string, from: string) {
  if (!audio || !soundOn || document.hidden) return
  const now = mixTime(),
    dt = now - lastCue
  if (dt < 0.032) return
  heat = heat * Math.exp(-dt / 0.42) + 1
  lastCue = now
  sequence = dt > 0.87 ? 0 : (sequence + 1) % 5
  const gain = 1 / sqrt(heat),
    rate = [1, 1.125, 1.25, 1.5, 1.33][sequence] * vary(0.055)
  const opening = next === 'running' || next === 'sound'
  play([CLICK, PIN, TOOTH, PAPER, PIN][sequence], 0.15, rate, (sequence ? 0.83 : 0.55) * gain)
  if (next === 'running' && from === 'ready') {
    play(LIFT, 0, 0.86, 0.97)
    play(GLASS, -0.15, 0.5, 0.61, 0.038)
    play(GLASS, 0.14, 0.75, 0.38, 0.108)
  } else if (next === 'ready') {
    play(BRUSH, 0.18, 0.7 * rate, 0.92 * gain)
    play(STOP, -0.2, 0.89 * rate, 0.63 * gain, 0.04)
  } else {
    play(opening ? RING : BRUSH, 0.21, (opening ? 1 : 0.76) * rate, 0.76 * gain, 0.014)
    if (sequence > 1) play(WET, -0.16, rate, 0.28 * gain, 0.024)
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>('nav button,#start,#panel button')) {
  button.addEventListener('pointerenter', (e) => {
    if (
      e.pointerType !== 'mouse' ||
      !audio ||
      audio.state !== 'running' ||
      audio.currentTime - lastCue < 0.075
    )
      return
    const pan = button.getBoundingClientRect().left / innerWidth - 0.5
    play(TOOTH, pan, vary(0.16), 0.31)
  })
}
function footstep(a: number, previousHeading: number) {
  const id = +(a === CPU)
  const p = s[a],
    pan = (X(p) / W - 0.5) * 1.3,
    turn = s[a + Actor.FACING] !== previousHeading
  const foot = walks[id]++ % 6
  const level = (id ? 0.29 : 0.6) * (turn ? 1.19 : foot % 2 ? 0.76 : 1) * vary(0.11)
  const rate = (id ? 1.23 : 0.86) * (foot % 2 ? 0.94 : 1.04) * vary(0.07)
  play(turn ? PIN : [PAPER, TOOTH, PAPER, PIN, TOOTH, PAPER][foot], pan, rate, level, 0.029)
  if (stains[p]) play(WET, pan, rate * (0.68 + stains[p] / 350), level * 0.65, 0.045)
  else play(BEAT, pan, rate * 2, level * 0.18, 0.023)
}
const tickTimes = [90, 60, 35, 18, 8]
const fusePitch = (p: number) => (s[OWNER + p] === YOU ? 1 : 0.76) * vary(0.044)
function plantClick(p: number, pitch = fusePitch(p)) {
  play(STOP, (X(p) / W - 0.5) * 1.6, 0.83 * pitch, 0.9)
}
function refillSound(ready: number) {
  // Let the blast attack pass, then answer the planting sound at the glint.
  const rate = [1, 1, 1.1892, 1.4983][ready] * vary(0.026)
  play(PIN, 0, rate * 1.2, 0.32, 0.14)
  play(RING, 0, rate, 0.26, 0.17)
}
function fuse(p: number, pan: number, clicked: boolean) {
  const mine = s[OWNER + p] === YOU
  const pitch = fusePitch(p)
  if (s[FUSE + p] === 133) {
    const second = mine && cells.some((q) => q !== p && s[FUSE + q] && s[OWNER + q] === YOU)
    const chord = s[REACH + p] === 4 ? 1.5 : second ? 1.189 : 1
    if (!clicked) plantClick(p, pitch)
    play(PLANT, pan, pitch * chord, 0.76, 0.006)
    play(WET, pan + 0.12, 1.44 * pitch, 0.33, 0.079)
    if (s[REACH + p] === 4) play(GLASS, pan, 0.75, 0.45, 0.04)
  }
  const k = tickTimes.indexOf(s[FUSE + p])
  if (k < 0) return
  const rate = [0.68, 0.765, 0.81, 1.02, 1.36][k] * pitch
  play(TICK, pan, rate, 0.3 + 0.075 * k)
  play(k % 2 ? PAPER : TOOTH, pan, rate, 0.77)
  if (k === 4) play(LIFT, pan, rate * 0.7, 1.1, 0.035)
}
function kickSound(p: number, direction: number) {
  const pan = (X(p) / W - 0.5) * 1.6,
    drift = direction === 4 ? -0.24 : direction === 2 ? 0.24 : 0
  const rate = vary(0.095)
  play(TOOTH, pan, 0.72 * rate, 0.95)
  play(WET, pan + drift, 1.48 * rate, 0.54, 0.018)
  play(BRUSH, pan + drift, 0.8 * rate, 0.63, 0.035)
}
function impact(p: number, pan: number, index: number) {
  const power = s[REACH + p] === 4,
    rate = (power ? 0.79 : 1) * vary(0.095)
  const depth = s[LINK + p]
  if (power || depth >= 3 || index > 0) submerge()
  if (depth > 1) {
    const tone = [1, 1, 1.1892, 1.4983, 1.7818, 2, 2.3784][min(depth, 6)]
    play(GLASS, pan, tone * vary(0.012), 0.68, 0.012)
    play(PIN, pan, tone * 0.83, 0.76)
    // Keep the new note out front. Add the root and a lower harmony
    // under progressively longer chains, panned away from the impulse.
    play(GLASS, -pan, 0.5, 0.33, 0.022)
    if (depth >= 3) play(GLASS, -pan, 0.5946, 0.29, 0.035)
    if (depth >= 4) play(GLASS, pan * 0.6, 0.74915, 0.26, 0.046)
  }
  const level = index === 0 ? 1 : 0.52
  play(BOOM, pan, rate * (1 + 0.07 * max(0, depth - 1)), level, index * 0.018)
  play(SPRAY, pan - 0.23, rate * 1.13, level, 0.012)
  play(SPRAY, pan + 0.22, rate * 0.87, level * 0.7, 0.044)
  // The liquid falls after the pressure wave. Each bead has its own pitch
  // and landing time. Longer jets leave a wider fan of small impacts.
  for (let j = 0; j < (power ? 11 : 7); j++) {
    const k = noise(variation + j * 4 + p)
    play(
      WET,
      pan + 0.78 * (k - 0.5),
      (0.57 + 0.89 * k) * vary(0.1),
      level * (0.37 - j * 0.022),
      0.065 + 0.034 * j + 0.032 * k,
    )
  }
}
function fracture(p: number, pan: number, i: number) {
  const rate = [1, 1.1892, 1.4983, 2][i % 4] * vary(0.017)
  play(TOOTH, pan, rate * 0.7, 1.17, 0.014 + i * 0.012)
  play(BRUSH, pan, 0.75 * rate, 0.76, 0.036 + i * 0.015)
  if ([YOU, BACK].includes(s[SOURCE + p]) && (s[Slot.ARENA] !== 2 || !old[ZONE + p]))
    play(GLASS, pan, rate, i < 3 ? 0.43 : 0.19, 0.072 + i * 0.046)
}
function outcome(result: number) {
  if (!reduce.matches && audio && soundOn) {
    // Drop the room for a beat, leaving space for the paper to break.
    const now = mixTime()
    send.gain.cancelScheduledValues(now)
    send.gain.setValueAtTime(1, now + 0.045)
    send.gain.exponentialRampToValueAtTime(0.055, now + 0.065)
    send.gain.exponentialRampToValueAtTime(1, now + 0.18)
    play(BRUSH, result === 1 ? 0.32 : -0.32, 0.58, 0.9, 0.18)
    play(SPRAY, 0, 0.77, 0.53, 0.19)
  }
  const delay = reduce.matches ? 0.2 : 0.75
  if (!s[Slot.PAIR] && result === 1 && s[Slot.ARENA] === 3) {
    if (finale) {
      cutPhrase()
      note(BRUSH, -0.3, 0.44, 0.54, 0.53)
      note(LIFT, 0.24, 0.68, 0.72, 0.96)
    }
    // Resolve the four rival calls in order, then bring back the opening
    // fifth in both channels. A restart cuts the coda immediately.
    for (const [i, call] of calls.entries()) {
      const pan = (i - 1.5) * 0.32
      const at = finale ? downbeats[i] : delay + i * 0.214
      if (finale) {
        note(BEAT, -0.05, 0.9 + i * 0.025, 0.86, at)
        note(BEAT, 0.05, 1.14, 0.5, at + 0.16)
      }
      note(GLASS, pan, call[0], 0.57, at)
      note(GLASS, pan, call.at(-1)!, 0.49, at + (finale ? 0.16 : 0.09))
      note([PIN, WET, BRUSH, BEAT][i], pan, 1, 0.46, at)
    }
    const resolve = finale ? resolveAt : delay + 0.85
    for (const [j, key] of [0.5, 0.74915, 1, 1.4983, 2].entries())
      note(GLASS, (j - 2) * 0.23, key, 0.62 - j * 0.065, resolve + j * 0.058)
    if (finale) {
      note(PIN, -0.6, 1.25, 0.75, landAt)
      note(GLASS, -0.45, 1, 0.54, landAt)
    } else note(BEAT, 0, 0.91, 0.62, resolve)
    note(SPRAY, 0, 0.72, 0.2, resolve + 0.03)
    return
  }
  const notes = result === 1 ? [1, 1.1892, 1.4983, 2] : result === 2 ? [0.75, 0.5946, 0.5] : [1, 0.75]
  notes.forEach((v, i) => note(GLASS, ((i % 2) - 0.5) * 0.6, v, 0.7, delay + i * 0.119))
}
