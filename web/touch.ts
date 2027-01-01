// The stick is a four-way controller. Only the direction goes into Blood,
// so a drag, a key press and a replay all use the same corner assist.
const pad = $('pad')
const grip = $('grip')
const arrows = [...pad.querySelectorAll('button')]
let stick: {
  id: number
  x: number
  y: number
  size: number
  intent: InstanceType<typeof StickIntent>
  direction: number
} | null = null

function steerStick(direction: number) {
  if (!stick || stick.direction === direction) return
  const previous = stick.direction
  stick.direction = direction
  if (direction) press(stick.id, direction)
  else {
    releaseDirection(stick.id)
    if (buffered === previous) buffered = 0
    slideTurn = 0
  }
  for (const arrow of arrows) arrow.classList.toggle('pressed', Number(arrow.dataset.dir) === direction)
}

function moveStick(e: PointerEvent) {
  if (e.pointerId !== stick?.id) return
  const rawX = e.clientX - stick.x
  const rawY = e.clientY - stick.y
  const direction = stick.intent.sample(rawX, rawY, e.timeStamp)
  const x = rawX - stick.intent.originX
  const y = rawY - stick.intent.originY
  const distance = Math.hypot(x, y)
  // Follow the thumb directly, then resist near the rim. Keep tracking
  // outside the pad so missing the edge doesn't drop a turn.
  const radius = stick.size * 0.108
  const scale = distance > radius ? (radius + min(radius * 0.2, (distance - radius) * 0.2)) / distance : 1
  grip.style.transform = 'translate(' + x * scale + 'px,' + y * scale + 'px)'

  steerStick(direction)
}

function releaseStick(tap = false) {
  if (!stick) return
  // Preserve a quick tap until the next movement tick. Cancellation
  // and a deliberate return to center must also drop queued movement.
  if (tap) releaseDirection(stick.id)
  else {
    steerStick(0)
    releasedUntil = -1
  }
  slideTurn = 0
  stick = null
  pad.classList.remove('tracking')
  grip.style.transform = ''
  for (const arrow of arrows) arrow.classList.remove('pressed')
}

pad.onpointerdown = (e) => {
  e.preventDefault()
  if (stick || e.button !== 0 || replayInput) return
  if (mode === 'ready' || mode === 'intro') start(true)
  const rect = pad.getBoundingClientRect()
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  // Anywhere on the grip can be the resting point. Pressing the ring
  // instead gives an immediate direction, including one-tile taps.
  const center = Math.hypot(e.clientX - x, e.clientY - y) <= rect.width * 0.25
  stick = {
    id: e.pointerId,
    x: center ? e.clientX : x,
    y: center ? e.clientY : y,
    size: rect.width,
    intent: new StickIntent(rect.width),
    direction: 0,
  }
  pad.setPointerCapture(e.pointerId)
  pad.classList.add('tracking')
  moveStick(e)
}
pad.onpointermove = moveStick
pad.onpointerup = (e) => {
  if (stick?.id === e.pointerId) releaseStick(true)
}
// iOS can cancel an arrow press before capture moves to the pad.
pad.onpointercancel = (e) => {
  if (e.pointerId === stick?.id) releaseStick()
}
pad.onlostpointercapture = (e) => {
  if (e.target === pad && e.pointerId === stick?.id) releaseStick()
}
for (const arrow of arrows) {
  arrow.onclick = (e) => {
    if (e.detail) return
    press('arrow', Number(arrow.dataset.dir))
    held.delete('arrow')
  }
}
