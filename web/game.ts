const keys: Record<string, number> = {
  ArrowUp: 1,
  ArrowRight: 2,
  ArrowDown: 3,
  ArrowLeft: 4,
  KeyW: 1,
  KeyD: 2,
  KeyS: 3,
  KeyA: 4,
}
const held = new Map<string | number, number>(),
  old = new Int32Array(stateWords)
type GameMode =
  | 'ready'
  | 'link'
  | 'intro'
  | 'staged'
  | 'running'
  | 'help'
  | 'paused'
  | 'ending'
  | 'round'
  | 'over'
let mode: GameMode = 'ready',
  previous: GameMode = 'ready',
  buffered = 0,
  bufferTime = 0,
  slideTurn = 0,
  releasedUntil = -1,
  planting = 0,
  soundOn = true,
  best = 0
let clock = 0,
  last = 0,
  acc = 0,
  dirty = true,
  ended = 0,
  lastDraw = -1
best = Number(Platform.load('bloodmanBest')) || 0
soundOn = Platform.load('bloodmanSound') !== 'off'
// An online build installs the invite controls. The standalone file has
// no WebSocket code and can still play a recorded two-player tape.
let friend: FriendSession | null = null
const controlled = () => (friend?.seat === 1 ? CPU : YOU)
function playerLabel(id: number) {
  if (!s[Slot.PAIR]) return id ? 'CPU' : 'You'
  if (friend) return id === friend.seat ? 'You' : 'Friend'
  return id ? 'White' : 'Red'
}
let saved: Round[] | null = null,
  recording: Round,
  replayInput: ReturnType<typeof playback> | null = null,
  shared = false
saved = decodeMatch(Platform.load('bloodmanReplay'), rules)
if (location.hash.startsWith('#watch=')) {
  const linked = decodeMatch(Platform.link(location.hash.slice(7)), rules)
  if (linked) {
    saved = linked
    shared = true
  }
  if (!shared) {
    $('unavailable').hidden = false
    saved = null
  }
}
// A file URL includes the player's local folders and only works on their machine.
const shareable = location.protocol === 'https:' || location.protocol === 'http:'
$('copy').hidden = !shareable
const seedParam = new URL(location.href).searchParams.get('seed')
const digits = (n: number) => String(min(999999, max(0, round(n)))).padStart(6, '0')
function update() {
  if (!replayInput && s[Slot.SCORE] > best) {
    best = s[Slot.SCORE]
    Platform.save('bloodmanBest', String(best))
  }
  display($('score'), s[Slot.SCORE])
  display($('best'), best)
  loadout()
  $('status').classList.toggle('charged', !!s[controlled() + Actor.CHARGED])
  supply()
}
function clear(keepDirections = false) {
  if (!keepDirections) {
    held.clear()
    releaseStick()
  }
  slideTurn = 0
  releasedUntil = -1
  buffered = 0
  planting = 0
}
function controls() {
  $('sound').setAttribute('aria-pressed', String(soundOn))
  $('sound').title = (soundOn ? 'Mute' : 'Unmute') + ' (M)'
  $('pause').hidden = mode !== 'running'
  // Live duels already have Leave. A paused replay has Exit replay.
  const result = mode === 'over' || mode === 'round'
  const canGoHome = result || (mode === 'ready' && replayInput) || (mode === 'paused' && !replayInput)
  $('home').hidden = !!friend || !canGoHome
  $('home').title = mode === 'paused' ? 'Back to start' : 'Back to start (Esc)'
  $('help').hidden = !['ready', 'paused'].includes(mode)
  $('again').hidden = mode !== 'paused'
  $('again').textContent = replayInput ? 'Exit replay' : 'Restart arena'
  $('again').title = $('again').textContent + ' (R)'
  if (friend) friend.controls()
  $('touch').inert = !!replayInput || !['ready', 'intro', 'staged', 'running'].includes(mode)
}
function change(next: GameMode) {
  if (finale && next !== 'ending') clearFinale()
  if (next === 'intro') sizeFaceOff(true)
  if (mode === 'intro' && next !== mode) {
    sizeFaceOff(false)
    cutPhrase()
    rendered = -99
  }
  clear(next === 'staged' || ((mode === 'intro' || mode === 'staged') && next === 'running'))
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
    const [stage, detail] = arenas[s[Slot.ARENA]]
    const hint =
      s[Slot.ARENA] === 2
        ? 'Broken crates grow back in ' + w.duel_growth_ticks(ptr, s.length) / 60 + ' s.'
        : detail
    $('message').innerHTML = '<h2>Paused</h2>' + stage + ' · ' + hint
    $('go').textContent = 'Resume'
  }
  if ((mode === 'over' || mode === 'round') && !s[Slot.PAIR]) {
    const won = !replayInput && s[Slot.RESULT] === 1
    const complete = won && s[Slot.ARENA] === arenas.length - 1
    const title = complete
      ? 'Run complete'
      : ['', 'You win', playerLabel(1) + ' wins', 'Draw'][s[Slot.RESULT]]
    const bonuses = s[Slot.BONUSES]
    const highlight = bonuses & 1 ? 'Return' : bonuses & 2 ? 'Chain ×3' : bonuses & 4 ? 'Close call' : ''
    const [name, detail] = arenas[checkpoint.arena]
    const finish =
      practice >= 0 ? 'Final arena cleared.' : 'All four arenas cleared · ' + s[Slot.SCORE] + ' pts'
    const note = complete ? finish : won ? name + ' · ' + detail : ''
    $('message').innerHTML =
      '<div class="round-label">' +
      (replayInput ? 'Replay · ' : '') +
      arenas[s[Slot.ARENA]][0] +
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
    const input = touch ? 'Drag to move. Tap Plant.' : 'Move with arrows or WASD. Space to plant.'
    $('message').innerHTML =
      '<h2>How to play</h2>' +
      '<p>You’re <em>red</em>. One hit. Win to advance.<br>' +
      input +
      '<br>Turn a corner to dodge the blast.</p>' +
      '<p class="rules">' +
      '<span role="img" aria-label="Double">' +
      pixels(icons.range) +
      '</span>' +
      ' next blast · ' +
      pixels(icons.extra) +
      ' third drop<br>' +
      pixels(icons.kick) +
      ' Walk into drops to kick or volley.<br>Move inward when the edges pulse.</p>' +
      '<a href="https://blood-lang.org/" target="_blank" rel="noopener">written in Blood ↗</a>'
    $('go').textContent = previous === 'running' ? 'Resume' : 'Back'
  }
  if (mode === 'over' && friend) friend.result()
  else if (mode === 'over' && s[Slot.PAIR]) {
    const winner = ['', 'Red wins', 'White wins', 'Draw'][s[Slot.RESULT]]
    $('message').innerHTML =
      '<div class="round-label">' + arenas[s[Slot.ARENA]][0] + ' · Replay</div><h2>' + winner + '</h2>'
    $('go').textContent = 'Play ' + arenas[checkpoint.arena][0]
  }
  controls()
}
function watch() {
  if (friend || !saved || !['over', 'ready'].includes(mode)) return
  loadRound(saved[0])
  start()
}
async function copyReplay() {
  if (!saved || !shareable) return
  const url = new URL(location.href)
  url.hash = 'watch=' + btoa(encodeMatch(rules, saved))
  const result = await Platform.runPromise(Platform.copy(url.href, 'Copy replay link'))
  if (result === 'copied') $('copy').textContent = 'Copied'
}
function reset() {
  if (shared) {
    shared = false
    history.replaceState(null, '', location.href.split('#')[0])
  }
  if (audio && mode === 'ready') interfaceCue('ready', mode)
  const seed = seedParam === null ? floor(Math.random() * 65536) : Number(seedParam) & 65535
  loadRound(newRound(seed, checkpoint.arena, checkpoint.score), false)
}
function returnToStart() {
  if ($('home').hidden) return
  reset()
  $('start').focus({ preventScroll: true })
}
function restart() {
  if (friend) return
  const playNow = mode !== 'ready' && !replayInput
  reset()
  if (playNow) start()
}
function loadRound(round: Round, watching = true) {
  recording = round
  replayInput = watching ? playback(round) : null
  if (round.pair || friend) w.duel_pair(ptr, s.length, round.seed, round.arena)
  else w.duel_start(ptr, s.length, round.seed, round.arena, round.startScore)
  s[RECORDING] = previousRules.get(round.originalRules ?? '') ?? 0
  $('shell').classList.toggle('paired', !!s[Slot.PAIR])
  $('human').querySelector('b')!.textContent = playerLabel(0)
  const rival = playerLabel(1)
  $('rival').querySelector('b')!.textContent = rival
  $('rival').setAttribute('aria-label', friend ? 'White · ' + rival : rival)
  $('board').setAttribute(
    'aria-label',
    'Bloodman. ' + playerLabel(0) + ' in red at top left. ' + playerLabel(1) + ' in white at bottom right.',
  )
  $('stage-number').textContent = s[Slot.PAIR]
    ? friend
      ? friend.seat
        ? 'You · White'
        : 'You · Red'
      : 'Duel replay'
    : 'Arena ' + (s[Slot.ARENA] + 1) + '/' + arenas.length
  $('stage-name').textContent = arenas[s[Slot.ARENA]][0]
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
  if (!saved) return reset()
  loadRound(saved[saved.indexOf(recording) + 1])
  start()
}
function start(skip = false) {
  if (friend) return
  if (mode === 'intro') {
    rendered = -99
    change('running')
    return
  }
  if (mode === 'over') reset()
  if (!['ready', 'paused'].includes(mode)) return
  unlock()
  if (mode === 'ready' && !replayInput && introduced !== s[Slot.ARENA]) {
    introduced = s[Slot.ARENA]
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
  if (friend) return friend.primary()
  if (mode === 'round') nextReplayRound()
  else if (mode === 'help') change(previous)
  else start()
}
function pause() {
  if (friend) return
  if (mode === 'running' || mode === 'intro') change('paused')
  else primary()
}
function help() {
  if (friend) return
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
  Platform.save('bloodmanSound', soundOn ? 'on' : 'off')
  if (soundOn) unlock()
  else cutPhrase()
  if (master) {
    master.gain.setTargetAtTime(soundOn ? 0.76 : 0, audio.currentTime, 0.004)
  }
  controls()
  if (soundOn) interfaceCue('sound', mode)
}
function releaseDirection(key: string | number) {
  const a = controlled()
  if (s[a + Actor.MOVE_TICKS] && held.get(key) === s[a + Actor.FACING]) releasedUntil = s[Slot.TICK] + 3
  held.delete(key)
}
function press(key: string | number, d: number) {
  if (replayInput) return
  if (mode === 'ready' || mode === 'intro') start(true)
  if (mode !== 'running' && !(friend && (mode === 'intro' || mode === 'staged'))) return
  // A tiny gap between keys (or crossing the stick center) should have
  // the same one-step corner assist as overlapping them. Blood still
  // decides whether it is safe to carry the old heading through a turn.
  const a = controlled()
  const forward = s[a + Actor.FACING]
  const rolling =
    s[a + Actor.MOVE_TICKS] && (releasedUntil >= s[Slot.TICK] || [...held.values()].includes(forward))
  slideTurn = held.get(key) || (rolling ? forward : 0)
  releasedUntil = -1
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
function readControls(): [number, number, boolean | number] {
  const directions = [...held.values()]
  const wanted = buffered || directions.at(-1) || 0
  const forward = directions.findLast((value) => value !== wanted) || (held.size ? slideTurn : 0)
  const d = !forward
    ? wanted
    : friend
      ? w.duel_turn(ptr, s.length, friend.seat, wanted, forward)
      : w.duel_steer(ptr, s.length, wanted, forward)
  return [wanted, d, planting > 0]
}
function usedControls(wanted: number, d: number, bomb: number | boolean) {
  const a = controlled()
  if (s[a + Actor.MOVE_TICKS] === 9) slideTurn = 0
  if ((s[a + Actor.MOVE_TICKS] === 9 && d === wanted) || --bufferTime <= 0) buffered = 0
  if (bomb) planting = s[a + Actor.COOLDOWN] === 11 ? 0 : planting - 1
}
function feedback(heard?: Heard) {
  shake *= 0.77
  if (shake < 0.1) shake = 0
  events(old, heard)
  supply(old)
  if (old[Slot.SCORE] !== s[Slot.SCORE] || statusChanged(YOU) || statusChanged(CPU)) update()
}
function statusChanged(a: number) {
  return (
    old[a + Actor.ALIVE] !== s[a + Actor.ALIVE] ||
    old[a + Actor.CAN_KICK] !== s[a + Actor.CAN_KICK] ||
    old[a + Actor.CHARGED] !== s[a + Actor.CHARGED] ||
    old[a + Actor.CAPACITY] !== s[a + Actor.CAPACITY]
  )
}
function advance() {
  if (friend) return friend.advance()
  old.set(s)
  if (recording.pair) {
    const [red, white] = recording.pair
    w.duel_step_pair(ptr, s.length, parseInt(red[s[Slot.TICK]], 16), parseInt(white[s[Slot.TICK]], 16))
  } else {
    let [wanted, d, bomb] = readControls()
    if (replayInput) [d, bomb] = replayInput(s[Slot.TICK])
    else recordInput(recording, s[Slot.TICK], d, bomb)
    w.duel_step(ptr, s.length, d, +bomb)
    usedControls(wanted, d, bomb)
  }
  feedback()
  if (
    replayInput &&
    (s[Slot.RESULT] || s[Slot.TICK] >= recording.ticks) &&
    (s[Slot.RESULT] !== recording.result ||
      s[Slot.TICK] !== recording.ticks ||
      s[Slot.SCORE] !== recording.score)
  ) {
    saved = null
    reset()
    change('paused')
    $('message').textContent = 'Replay out of sync'
    return
  }
  if (s[Slot.RESULT]) {
    if (!replayInput) {
      finishRound(recording, s)
      finishArena()
      remember()
    }
    change('ending')
    ended = clock
    beginFinale()
    outcome(s[Slot.RESULT])
  }
}
function remember() {
  saved = [recording]
  Platform.save('bloodmanReplay', encodeMatch(rules, saved))
}
function loop(now: number) {
  const dt = min(0.12, max(0, (now - last) / 1000))
  last = now
  if (mode === 'running') {
    acc += dt
    while (acc >= 1 / 60 && mode === 'running') {
      acc -= 1 / 60
      clock += 1 / 60
      advance()
      // Between ticks only an explicit change, such as a peer correction, needs a paint.
      dirty = true
    }
  } else if (mode === 'intro') {
    clock += dt
    advanceIntro(dt)
    dirty = true
  } else if (mode === 'ending') {
    clock += dt
    // Let the score keep time across a slow frame on a phone.
    if (finale?.audioStart != null) clock = max(clock, ended + audio.currentTime - finale.audioStart)
    dirty = true
    shake *= Math.exp(-20 * dt)
    if (sinceHit() >= (reduce.matches ? 0.36 : (finale?.duration ?? 1)))
      change(replayInput && recording !== saved?.at(-1) ? 'round' : 'over')
  } else if (mode === 'round' && replayInput && !document.hidden) {
    clock += dt
    if (clock - ended > 1.85) nextReplayRound()
  } else if (mode === 'ready' && !reduce.matches && !friend?.dialog.open) {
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
  home: returnToStart,
  start,
  skip: () => (finale ? change('over') : start()),
  go: primary,
  watch,
  copy: copyReplay,
  pause,
  help,
  again: restart,
  sound: mute,
  board: () => {
    if (finale) return change('over')
    if (mode === 'ready' || mode === 'intro') start()
  },
})) {
  $(id).addEventListener('click', (_e) => {
    $(id).blur()
    if (id !== 'sound') unlock()
    // oxlint-disable-next-line typescript/no-floating-promises -- copyReplay handles its own result.
    run()
  })
}
function keyDown(e: KeyboardEvent) {
  if (friend?.dialog.open) return
  if (e.altKey || e.ctrlKey || e.metaKey) return
  if (
    (e.code === 'Space' || e.code === 'Enter') &&
    e.target instanceof Element &&
    e.target.closest('button,a')
  )
    return
  if (
    !keys[e.code] &&
    !['Space', 'KeyM', 'KeyR', 'KeyV', 'Enter', 'Escape', 'KeyP', 'Slash'].includes(e.code)
  )
    return
  e.preventDefault()
  if (e.repeat) return
  if (e.code !== 'KeyM') unlock()
  if (finale && ['Enter', 'Space', 'Escape'].includes(e.code)) return change('over')
  if (keys[e.code]) press(e.code, keys[e.code])
  else if (e.code === 'Space') plant()
  else if (e.code === 'KeyV') watch()
  else if (e.code === 'KeyR') restart()
  else if (e.code === 'KeyM') mute()
  else if (e.code === 'Slash') help()
  else if (e.code === 'Enter') primary()
  else if (e.code === 'Escape' && ['ready', 'over', 'round'].includes(mode)) returnToStart()
  else pause()
}
function away() {
  clear()
  if (friend) return
  if (mode === 'running' || mode === 'intro') change('paused')
  if (audio?.state === 'running' && audio instanceof AudioContext)
    void Platform.changeAudio(audio.suspend.bind(audio))
}
$('plant').onpointerdown = (e) => {
  e.preventDefault()
  plant()
}
$('plant').onclick = (e) => {
  if (!e.detail) plant()
}
// Opening a copied link in a tab already showing the game can change
// only its fragment. Run the same boot path as a freshly opened link.
window.addEventListener('hashchange', () => {
  if (!friend && /^#(watch|duel)=/.test(location.hash)) location.reload()
})
function boot(instance: WebAssembly.Instance) {
  initArt(instance)
  printHud()
  printIntro()
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', (e) => releaseDirection(e.code))
  window.addEventListener('blur', away)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) away()
  })
  $('shell').hidden = false
  if (shared && saved) loadRound(saved[0])
  else reset()
  if (typeof installDuel === 'function' && shareable) installDuel()
  requestAnimationFrame(loop)
  warmAudio()
}
