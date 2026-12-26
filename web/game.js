const keys = { ArrowUp: 1, ArrowRight: 2, ArrowDown: 3, ArrowLeft: 4, KeyW: 1, KeyD: 2, KeyS: 3, KeyA: 4 }
const held = new Map(),
  old = new Int32Array(s.length)
let mode = 'ready',
  previous,
  buffered = 0,
  bufferTime = 0,
  slideTurn = 0,
  planting = 0,
  soundOn = true,
  best = 0
let clock = 0,
  last = 0,
  acc = 0,
  dirty = true,
  ended = 0,
  lastDraw = -1
try {
  best = Number(localStorage.bloodmanBest) || 0
  soundOn = localStorage.bloodmanSound !== 'off'
} catch {}
let saved = null,
  recording,
  replayInput = null,
  shared = false
try {
  saved = decodeMatch(localStorage.bloodmanReplay, rules)
} catch {}
if (location.hash.startsWith('#watch=')) {
  try {
    const linked = decodeMatch(atob(location.hash.slice(7)), rules)
    if (linked) {
      saved = linked
      shared = true
    }
  } catch {}
  if (!shared) {
    $('unavailable').hidden = false
    saved = null
  }
}
// A file URL includes the player's local folders and only works on their machine.
const shareable = location.protocol === 'https:' || location.protocol === 'http:'
$('copy').hidden = !shareable
const seedParam = new URL(location.href).searchParams.get('seed')
const digits = (n) => String(min(999999, max(0, round(n)))).padStart(6, '0')
function update() {
  if (!replayInput && s[1] > best) {
    best = s[1]
    try {
      localStorage.bloodmanBest = best
    } catch {}
  }
  display($('score'), s[1])
  display($('best'), best)
  loadout()
  $('status').classList.toggle('charged', !!s[14])
  supply()
}
function clear() {
  held.clear()
  slideTurn = 0
  buffered = 0
  planting = 0
  document.querySelectorAll('.pressed').forEach((e) => e.classList.remove('pressed'))
}
function controls() {
  $('sound').setAttribute('aria-pressed', String(soundOn))
  $('sound').title = (soundOn ? 'Mute' : 'Unmute') + ' (M)'
  $('pause').hidden = mode !== 'running'
  $('help').hidden = !['ready', 'paused'].includes(mode)
  $('again').hidden = mode !== 'paused'
  $('again').textContent = replayInput ? 'Exit replay' : 'Restart arena'
  $('again').title = $('again').textContent + ' (R)'
  $('touch').inert = !!replayInput || !['ready', 'intro', 'running'].includes(mode)
}
function change(next) {
  if (mode === 'intro' && next !== mode) cutPhrase()
  clear()
  if (mode !== next && next !== 'ending' && next !== 'over') interfaceCue(next, mode)
  mode = next
  dirty = true
  acc = 0
  last = performance.now()
  $('shell').dataset.mode = mode
  $('panel').hidden = !['over', 'round', 'paused', 'help'].includes(mode)
  if (mode === 'running') $('unavailable').hidden = true
  $('launch').hidden = mode !== 'ready'
  const continuing = checkpoint.arena > 0 && practice < 0
  $('start-label').textContent = replayInput ? 'Watch replay' : continuing ? 'Continue' : 'Play'
  $('review').hidden = mode !== 'over' || !saved
  $('copy').textContent = 'Copy link'
  $('shell').classList.toggle('watching', !!replayInput)
  $('status').hidden = mode !== 'running'
  $('skip').hidden = mode !== 'intro'
  if (mode === 'paused') {
    const [stage, detail] = arenas[s[5]]
    const oldClot = s[5] === 2 && [1, 2].includes(s[RECORDING])
    $('message').innerHTML =
      '<h2>Paused</h2>' + stage + ' · ' + (oldClot ? 'Broken crates grow back in 10 s.' : detail)
    $('go').textContent = 'Resume'
  }
  if (mode === 'over' || mode === 'round') {
    const won = !replayInput && s[2] === 1
    const complete = won && s[5] === arenas.length - 1
    const title = complete ? 'Run complete' : ['', 'You win', rivals[s[5]] + ' wins', 'Draw'][s[2]]
    const highlight = s[6] & 1 ? 'Return' : s[6] & 2 ? 'Chain ×3' : s[6] & 4 ? 'Close call' : ''
    const [name, detail] = arenas[checkpoint.arena]
    const finish = practice > 0 ? 'Final arena cleared.' : 'All four arenas cleared.'
    const note = complete ? finish : won ? name + ' · ' + detail : ''
    $('message').innerHTML =
      '<div class="round-label">' +
      (replayInput ? 'Replay · ' : '') +
      arenas[s[5]][0] +
      (highlight ? ' · ' + highlight : '') +
      '</div><h2>' +
      title +
      '</h2>' +
      (note ? '<div class="preview">' + note + '</div>' : '')
    if (mode === 'round') $('go').textContent = 'Next round'
    else if (replayInput) $('go').textContent = 'Play ' + name
    else if (complete) $('go').textContent = 'Play again'
    else $('go').textContent = won ? 'Next arena' : 'Retry ' + name
  }
  if (mode === 'help') {
    const touch = getComputedStyle($('touch')).display !== 'none'
    const input = touch ? 'Arrows to move. Tap Plant.' : 'Move with arrows or WASD. Space to plant.'
    $('message').innerHTML =
      '<h2>How to play</h2>' +
      '<p>You’re <em>red</em>. One hit. Win to advance.<br>' +
      input +
      '<br>Turn a corner to dodge the blast.</p>' +
      '<p class="rules">' +
      pixels(icons.drop) +
      ' 2× next blast · ' +
      pixels(icons.extra) +
      ' third drop<br>' +
      pixels(icons.kick) +
      ' Walk into drops to kick or volley.<br>Move inward when the edges pulse.</p>' +
      '<a href="https://blood-lang.org/" target="_blank" rel="noopener">written in Blood ↗</a>'
    $('go').textContent = previous === 'running' ? 'Resume' : 'Back'
  }
  controls()
}
function watch() {
  if (!saved || !['over', 'ready'].includes(mode)) return
  loadRound(saved[0])
  start()
}
async function copyReplay() {
  if (!saved || !shareable) return
  const url = new URL(location.href)
  url.hash = 'watch=' + btoa(encodeMatch(rules, saved))
  try {
    await navigator.clipboard.writeText(url.href)
    $('copy').textContent = 'Copied'
  } catch {
    window.prompt('Copy replay link', url.href)
  }
}
function reset() {
  if (audio && mode === 'ready') interfaceCue('ready', mode)
  const seed = seedParam === null ? floor(Math.random() * 65536) : Number(seedParam) & 65535
  loadRound(newRound(seed, checkpoint.arena, checkpoint.score), false)
}
function restart() {
  const playNow = mode !== 'ready' && !replayInput
  reset()
  if (playNow) start()
}
function loadRound(round, watching = true) {
  recording = round
  replayInput = watching ? playback(round) : null
  w.duel_start(ptr, s.length, round.seed, round.arena, round.startScore)
  s[RECORDING] = previousRules.get(round.originalRules) ?? 0
  $('rival').querySelector('b').textContent = rivals[s[5]]
  $('rival').setAttribute('aria-label', 'CPU · ' + rivals[s[5]])
  $('stage-number').textContent = 'Arena ' + (s[5] + 1) + '/' + arenas.length
  $('stage-name').textContent = arenas[s[5]][0]
  smears.clearRect(0, 0, W, H)
  stains.fill(0)
  walks.fill(0)
  resetPoses()
  tuneArena()
  for (const pieces of fragments) pieces.length = 0
  clock = 0
  shake = 0
  bursts = []
  points = []
  rendered = -99
  scenery()
  update()
  change('ready')
}
// Only recordings from the previous game can have multiple rounds.
function nextReplayRound() {
  loadRound(saved[saved.indexOf(recording) + 1])
  start()
}
function start(skip = false) {
  if (mode === 'intro') {
    rendered = -99
    change('running')
    return
  }
  if (mode === 'over') reset()
  if (!['ready', 'paused'].includes(mode)) return
  unlock()
  if (mode === 'ready' && !replayInput && introduced !== s[5]) {
    introduced = s[5]
    if (!skip && !reduce.matches) {
      introTime = 0
      rendered = -99
      change('intro')
      entrance(0)
      play(BEAT, -0.44, 0.94, 1)
      play(BRUSH, -0.53, 1.2, 0.74)
      return
    }
  }
  change('running')
}
function primary() {
  if (mode === 'round') nextReplayRound()
  else if (mode === 'help') change(previous)
  else start()
}
function pause() {
  if (mode === 'running' || mode === 'intro') change('paused')
  else primary()
}
function help() {
  if (mode === 'ending' || mode === 'intro') return
  if (mode === 'help') {
    primary()
    return
  }
  previous = mode
  change('help')
}
function mute() {
  soundOn = !soundOn
  try {
    localStorage.bloodmanSound = soundOn ? 'on' : 'off'
  } catch {}
  if (soundOn) unlock()
  else cutPhrase()
  if (master) {
    master.gain.setTargetAtTime(soundOn ? 0.76 : 0, audio.currentTime, 0.004)
  }
  controls()
  if (soundOn) interfaceCue('sound', mode)
}
function press(key, d) {
  if (replayInput) return
  if (mode === 'ready' || mode === 'intro') start(true)
  if (mode !== 'running') return
  // Sliding a thumb across the D-pad overlaps the two directions for one step.
  slideTurn = typeof key === 'number' ? held.get(key) || 0 : 0
  held.delete(key)
  held.set(key, d)
  buffered = d
  bufferTime = 9
}
function plant() {
  if (replayInput) return
  if (mode === 'ready' || mode === 'intro') start(true)
  if (mode === 'running') planting = 7
}
function advance() {
  old.set(s)
  const directions = [...held.values()]
  const wanted = buffered || directions.at(-1) || 0
  const forward = directions.findLast((value) => value !== wanted) || slideTurn
  let d = forward ? w.duel_steer(ptr, s.length, wanted, forward) : wanted
  let bomb = planting > 0
  if (replayInput) [d, bomb] = replayInput(s[0])
  else recordInput(recording, s[0], d, bomb)
  w.duel_step(ptr, s.length, d, +bomb)
  if (s[10] === 9) slideTurn = 0
  if ((s[10] === 9 && d === wanted) || --bufferTime <= 0) buffered = 0
  if (bomb) planting = s[15] === 11 ? 0 : planting - 1
  shake *= 0.77
  if (shake < 0.1) shake = 0
  events(old)
  supply()
  if (
    old[1] !== s[1] ||
    old[11] !== s[11] ||
    old[23] !== s[23] ||
    old[14] !== s[14] ||
    old[24] !== s[24] ||
    old[29] !== s[29]
  )
    update()
  if (
    replayInput &&
    (s[2] || s[0] >= recording.ticks) &&
    (s[2] !== recording.result || s[0] !== recording.ticks || s[1] !== recording.score)
  ) {
    saved = null
    reset()
    change('paused')
    $('message').textContent = 'Replay out of sync'
    return
  }
  if (s[2]) {
    if (!replayInput) {
      finishRound(recording, s)
      finishArena()
      saved = [recording]
      try {
        localStorage.bloodmanReplay = encodeMatch(rules, saved)
      } catch {}
    }
    change('ending')
    ended = clock
    outcome(s[2])
  }
}
function loop(now) {
  const dt = min(0.12, max(0, (now - last) / 1000))
  last = now
  if (mode === 'running') {
    acc += dt
    while (acc >= 1 / 60 && mode === 'running') {
      acc -= 1 / 60
      clock += 1 / 60
      advance()
    }
    dirty = true
  } else if (mode === 'intro') {
    clock += dt
    advanceIntro(dt)
    dirty = true
  } else if (mode === 'ending') {
    clock += dt
    dirty = true
    shake *= Math.exp(-20 * dt)
    if (sinceHit() >= (reduce.matches ? 0.36 : 1))
      change(replayInput && recording !== saved.at(-1) ? 'round' : 'over')
  } else if (mode === 'round' && replayInput && !document.hidden) {
    clock += dt
    if (clock - ended > 1.85) nextReplayRound()
  } else if (mode === 'ready' && !reduce.matches) {
    clock += dt
    if (now - lastDraw >= 1000 / 30) dirty = true
  }
  if (dirty) {
    draw(reduce.matches ? 0 : clock)
    dirty = false
    lastDraw = now
  }
  requestAnimationFrame(loop)
}
for (const [id, run] of Object.entries({
  start,
  skip: start,
  go: primary,
  watch,
  copy: copyReplay,
  pause,
  help,
  again: restart,
  sound: mute,
  board: () => {
    if (mode === 'ready' || mode === 'intro') start()
  },
})) {
  $(id).addEventListener('click', (e) => {
    e.currentTarget.blur()
    if (id !== 'sound') unlock()
    run()
  })
}
window.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  if ((e.code === 'Space' || e.code === 'Enter') && e.target.closest?.('button,a')) return
  if (
    !keys[e.code] &&
    !['Space', 'KeyM', 'KeyR', 'KeyV', 'Enter', 'Escape', 'KeyP', 'Slash'].includes(e.code)
  )
    return
  e.preventDefault()
  if (e.repeat) return
  if (e.code !== 'KeyM') unlock()
  if (keys[e.code]) press(e.code, keys[e.code])
  else if (e.code === 'Space') plant()
  else if (e.code === 'KeyV') watch()
  else if (e.code === 'KeyR') restart()
  else if (e.code === 'KeyM') mute()
  else if (e.code === 'Slash') help()
  else if (e.code === 'Enter') primary()
  else if (e.code !== 'Escape' || !['ready', 'over'].includes(mode)) pause()
})
window.addEventListener('keyup', (e) => held.delete(e.code))
function away() {
  clear()
  if (mode === 'running' || mode === 'intro') change('paused')
  if (audio?.state === 'running') audio.suspend().catch(() => {})
}
window.addEventListener('blur', away)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) away()
})
const pad = $('pad')
function finger(e) {
  const r = pad.getBoundingClientRect()
  const x = e.clientX - r.left - r.width / 2,
    y = e.clientY - r.top - r.height / 2
  const d = abs(x) > abs(y) ? (x < 0 ? 4 : 2) : y < 0 ? 1 : 3
  if (held.get(e.pointerId) !== d) {
    press(e.pointerId, d)
    for (const b of pad.children) b.classList.toggle('pressed', Number(b.dataset.dir) === d)
  }
}
pad.onpointerdown = (e) => {
  e.preventDefault()
  pad.setPointerCapture(e.pointerId)
  finger(e)
}
pad.onpointermove = (e) => {
  if (pad.hasPointerCapture(e.pointerId)) finger(e)
}
pad.onlostpointercapture = (e) => {
  held.delete(e.pointerId)
  slideTurn = 0
  for (const b of pad.children) b.classList.remove('pressed')
}
$('plant').onpointerdown = (e) => {
  e.preventDefault()
  plant()
}
$('plant').onclick = (e) => {
  if (!e.detail) plant()
}
if (shared) loadRound(saved[0])
else reset()
requestAnimationFrame(loop)
