// A phone scanning a loopback URL would look for the game on the phone.
function showInviteOptions(hostname: string) {
  const local =
    /^(127(\.\d+){3}|(.*\.)?localhost\.?)$/.test(hostname) || hostname === '[::1]' || hostname === '0.0.0.0'
  $('qr').hidden = local
  $('share').hidden = local || !navigator.share
  $('invite-detail').textContent = local
    ? 'Open the link in a second window on this device.'
    : 'Scan to play as white.'
}

// Invitations use a one-use fragment. The red and white seat credentials
// never appear in the shared URL and only live as long as this page.
function installDuel() {
  const invite = /^#duel=([0-9a-f]{32})\.([0-9a-f]{32})$/.exec(location.hash)
  const dialog = $('invite')
  const insert = (parent: Element, id: string, label: string) => {
    const button = document.createElement('button')
    button.id = id
    button.textContent = label
    button.className = 'text-btn'
    parent.append(button)
    return button
  }
  const challenge = insert($('launch'), 'challenge', 'Challenge a friend')
  const exit = insert(document.querySelector('nav')!, 'leave', 'Leave')
  const back = insert($('review'), 'leave-after', 'Leave')
  exit.hidden = back.hidden = true
  const color = (seat: number) => (seat ? 'white' : 'red')
  const waiting = document.createElement('small')
  waiting.setAttribute('role', 'status')
  waiting.hidden = true
  $('status').before(waiting)

  function show(title: string, detail: string, action = '') {
    $('invite-title').textContent = title
    $('invite-detail').textContent = detail
    $('cancel').textContent =
      action === 'error' ? 'Back to game' : action === 'wait' ? 'Leave duel' : 'Cancel'
    $('join').hidden = action !== 'join'
    $('duplicate').hidden = action !== 'copy'
    if (action === 'copy') showInviteOptions(location.hostname)
    else $('qr').hidden = $('share').hidden = true
    characters(0.37, true)
    dialog.querySelectorAll<HTMLCanvasElement>('.duel-portraits canvas').forEach((el, id) => {
      const c = el.getContext('2d')!
      c.clearRect(0, 0, 270, 260)
      c.drawImage(portraits[id].canvas, 0, 0, 270, 260)
    })
    if (!dialog.open) dialog.showModal()
  }

  function displayCode(link: string) {
    const code = qrcode(0, 'M')
    code.addData(link)
    code.make()
    const n = code.getModuleCount()
    const qr = $('qr')
    qr.width = qr.height = (n + 8) * 8
    const c = qr.getContext('2d')!
    c.fillStyle = '#fff9ef'
    c.fillRect(0, 0, qr.width, qr.height)
    c.fillStyle = '#09090a'
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (code.isDark(i, j)) c.fillRect(32 + j * 8, 32 + i * 8, 8, 8)
    $('duplicate').textContent = 'Copy link'
    $('duplicate').onclick = async () => {
      try {
        await navigator.clipboard.writeText(link)
        $('duplicate').textContent = 'Copied'
        interfaceCue('ready', 'copy')
      } catch {
        window.prompt('Copy invitation', link)
      }
    }
    $('share').onclick = async () => {
      try {
        await navigator.share({ title: 'Bloodman', url: link })
      } catch (e) {
        if (!(e instanceof DOMException) || e.name !== 'AbortError') $('duplicate').click()
      }
    }
    show('Challenge a friend', '', 'copy')
    $('duplicate').focus()
  }

  function leave() {
    const session = friend
    if (!session) return
    friend = null
    session.dispose()
    dialog.close()
    $('watch').hidden = false
    $('go').disabled = false
    waiting.hidden = exit.hidden = back.hidden = true
    delete $('shell').dataset.seat
    $('duplicate').onclick = $('share').onclick = $('join').onclick = null
    if (location.hash.startsWith('#duel=')) history.replaceState(null, '', location.pathname)
    reset()
    challenge.focus()
  }
  $('cancel').onclick = exit.onclick = back.onclick = leave
  dialog.oncancel = (e) => {
    e.preventDefault()
    leave()
  }

  function session(isGuest: boolean) {
    let socket: WebSocket,
      room: string,
      key: string,
      ticket: string | null,
      link: string,
      retry: number,
      deadline: number,
      handshake: number,
      stalledAt = 0,
      holding = false,
      holdSent = false,
      connected = false,
      disposed = false
    let timeline: InstanceType<typeof PairTimeline>,
      round = 0,
      sent = 0,
      syncing = false,
      finished = false,
      accepted = false,
      offered = false,
      requested = false
    const seat = Number(isGuest)
    const series = new DuelSeries()
    function tally() {
      lives.forEach((row, id) => {
        const wins = series.wins[id]
        const counter = document.createElement('span')
        counter.className = 'wins'
        counter.setAttribute('aria-label', wins + (wins === 1 ? ' win' : ' wins'))
        counter.innerHTML = numerals[Math.floor(wins / 10)] + numerals[wins % 10]
        const label = row.previousElementSibling!
        label.replaceChildren(playerLabel(id), counter)
      })
    }
    // Only the local step and button click can play before confirmation.
    // Key by tick so repeating a prediction never repeats either sound.
    const heard = new Map<number, Heard>()
    const transmit = (...data: PlayerMessage) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
    }
    const dispose = () => {
      if (disposed) return
      disposed = true
      clearTimeout(retry)
      clearTimeout(deadline)
      clearTimeout(handshake)
      transmit('leave')
      socket?.close()
      document.removeEventListener('visibilitychange', visibility)
    }
    function stop(why: string) {
      dispose()
      change('link')
      show(why, 'Return to the game to start a new challenge.', 'error')
    }

    function wait() {
      if (syncing) return
      syncing = true
      holding = false
      clearTimeout(deadline)
      change('link')
      show('Reconnecting', 'Waiting for both drops to return…', 'wait')
      deadline = window.setTimeout(() => stop('Connection lost'), 15000)
    }
    function scheduleRetry() {
      clearTimeout(retry)
      if (!document.hidden) retry = window.setTimeout(connect, 650)
    }
    function interrupt() {
      wait()
      socket.close()
      // The relay can release the seat seconds before the browser fires
      // close. Retry with the same seat key while the old socket drains.
      scheduleRetry()
    }
    function visibility() {
      if (document.hidden && mode === 'running' && !finished && !syncing) interrupt()
      else if (!document.hidden && syncing && socket?.readyState >= WebSocket.CLOSING) connect()
    }
    document.addEventListener('visibilitychange', visibility)
    function connect() {
      if (disposed || (syncing && document.hidden) || socket?.readyState <= WebSocket.OPEN) return
      clearTimeout(retry)
      const route = new URL('/duels/' + room, location.href)
      route.protocol = route.protocol === 'https:' ? 'wss:' : 'ws:'
      const ws = new WebSocket(route, ['bloodman', rules, key, ...(ticket ? [ticket] : [])])
      socket = ws
      handshake = window.setTimeout(() => stop('Relay unavailable'), 8000)
      ws.onmessage = (event) => {
        if (disposed || ws !== socket || ws.readyState !== WebSocket.OPEN) return
        try {
          const packet = readRelay(event.data)
          if (!packet) return stop('Out of sync')
          receive(...packet)
        } catch (error) {
          console.error(error)
          stop('Out of sync')
        }
      }
      ws.onclose = (event) => {
        if (disposed || ws !== socket) return
        clearTimeout(handshake)
        if (event.code === 4000) return stop(event.reason || 'Duel ended')
        if (!connected || !timeline || accepted)
          return stop(isGuest ? 'Invite unavailable' : 'Connection lost')
        wait()
        scheduleRetry()
      }
    }

    function prepare(number: number, seed: number, offset = 0) {
      const tapes = offset && timeline ? timeline.tracks.map((track) => track.slice(0, offset)) : ['', '']
      if (tapes.some((track) => track.length !== offset)) throw Error('Missing confirmed inputs')
      round = number
      sent = offset
      holding = holdSent = false
      heard.clear()
      stalledAt = 0
      finished = accepted = requested = offered = syncing = false
      dialog.close()
      $('shell').dataset.seat = String(seat)
      $('go').disabled = false
      $('watch').hidden = true
      $('copy').textContent = 'Copy link'
      series.start(round)
      loadRound(newRound(seed, (series.number - 1) % arenas.length), false)
      tally()
      timeline = new PairTimeline(
        seat,
        s,
        (r, wc) => w.duel_step_pair(ptr, s.length, r, wc),
        (previous) => {
          old.set(previous)
          feedback(heard.get(s[0]))
          heard.delete(s[0])
        },
        tapes,
      )
    }

    // Only the relay starts the clock. A fast browser must not spend its
    // prediction window (or its stall timeout) on the other player's intro.
    function ready() {
      change('staged')
      // The intro and mid-game sync both use 'staged'. A late intro
      // timer must never overwrite the live “Syncing…” label.
      setTimeout(() => {
        if (disposed || holding || mode !== 'staged') return
        waiting.textContent = 'Waiting for ' + color(1 - seat) + '…'
        waiting.hidden = false
      }, 500)
      transmit('sync', round, 0)
    }

    function receive(...[op, a, b, c, d, rtts]: RelayMessage) {
      if (op === 'seat') {
        if (a !== seat) return stop('Seat unavailable')
        clearTimeout(handshake)
        connected = true
        ticket = null
        if (!timeline && !isGuest) displayCode(link)
      } else if (op === 'sync') {
        if (c) {
          if (d === 'hold' && !syncing) {
            holding = true
            if (!finished) {
              timeline.settle()
              heard.clear()
              change('staged')
              waiting.textContent = 'Syncing…'
              waiting.hidden = false
            }
            deadline = window.setTimeout(interrupt, 4000)
          }
          transmit('sync', a, a === round ? timeline?.tick ?? 0 : 0)
          return
        }
        if (d) transmit('echo', a, 0)
        prepare(a, b)
        introTime = 0
        change('intro')
        entrance(0)
        play(BEAT, -0.44, 0.94, 1)
        play(BRUSH, -0.53, 0.74, 0.4)
      } else if (op === 'echo') {
        if (a === round && mode === 'intro') transmit('echo', a, b)
      } else if (op === 'go') {
        clearTimeout(deadline)
        if (holding && d && a === round && c === timeline.tick) {
          holding = holdSent = false
          stalledAt = 0
          sent = c
          // An end packet can cross the barrier on its way to the relay.
          if (finished) return transmit('end', round, c, timeline.checksum())
          clock = c / 60
        } else if (d) {
          prepare(a, b, c)
          scenery()
          update()
          clock = c / 60
        } else if (a !== round || mode !== 'staged') return stop('Out of sync')
        timeline.tune(rtts)
        change('running')
        // Hold only the opening fraction of a second. Keep accepting input.
        acc = -startWait(seat, rtts) / 1000
        finish()
      } else if (op === 'keys' && !syncing && !finished) {
        if (a !== round) return stop('Out of sync')
        timeline.receive(b, c)
        dirty = true
        finish()
      } else if (op === 'wait') wait()
      else if (op === 'done') {
        if (accepted) return
        series.finish(round, s[2])
        tally()
        accepted = true
        if (series.last && !reduce.matches) stillFriends()
        else if (mode === 'over') result()
      } else if (op === 'again') {
        offered = true
        if (mode === 'over') result()
      }
    }

    function flush() {
      const batch = timeline.local.slice(sent)
      if (batch) transmit('keys', round, sent, batch)
      sent = timeline.local.length
    }
    function finish() {
      if (finished || !timeline.confirmed[2]) return
      finished = true
      flush()
      finishRound(recording, s)
      recording.pair = timeline.tracks.map((track) => track.slice(0, s[0]))
      remember()
      transmit('end', round, s[0], timeline.checksum())
      change('ending')
      ended = clock
      outcome(seat && s[2] !== 3 ? 3 - s[2] : s[2])
    }
    function advance() {
      if (syncing || finished) return
      if (!timeline.canStep) {
        // A sleeping phone can lose connectivity without a WebSocket close.
        // Never keep playing past the prediction window on either device.
        const now = performance.now()
        stalledAt ||= now
        if (!holdSent && now - stalledAt >= 200) {
          holdSent = true
          transmit('hold', round)
        }
        if (now - stalledAt > 4000) interrupt()
        return
      }
      stalledAt = 0
      const [wanted, dir, bomb] = readControls()
      const cmd = dir + (bomb ? 8 : 0)
      const a = controlled()
      const heading = s[a + 5]
      timeline.input(cmd)
      usedControls(wanted, dir, bomb)
      // Only preview a newly simulated tick. A predicted KO can hold the
      // visible state back, or the peer may have already confirmed this one.
      if (s[0] === timeline.local.length && s[0] > timeline.tick) {
        const step = s[a + 2] === 9
        const plant = s[a + 7] === 11
        if (step) footstep(a, heading)
        if (plant) plantClick(s[a + 8])
        if (step || plant) heard.set(s[0], { step: step && a, plant: plant && a })
      }
      if (timeline.shouldFlush(sent)) flush()
      finish()
    }
    function result() {
      const { number, length, wins, last } = series
      const winner = s[2] === 3 ? 'Draw' : s[2] === seat + 1 ? 'You win' : 'Friend wins'
      const title = last && accepted ? 'Still friends?' : winner
      const label = last && accepted ? 'Round ' + number + ' · ' + winner : 'Round ' + number + '/' + length
      const score = 'You ' + wins[seat] + ' – ' + wins[1 - seat] + ' Friend'
      $('message').innerHTML =
        '<div class="round-label">' + label + '</div><h2>' + title + '</h2>' +
        (accepted ? '<div class="preview">' + score + '</div>' : '')
      $('go').disabled = !accepted || requested
      $('go').textContent = requested
        ? 'Waiting…'
        : !accepted
          ? 'Checking…'
          : offered
            ? last ? 'Accept series' : 'Accept rematch'
            : last ? 'New series' : 'Rematch'
      $('copy').textContent = 'Copy replay'
    }
    function primary() {
      if (mode !== 'over' || !accepted || requested) return
      requested = true
      transmit('again', round)
      result()
    }
    function controls() {
      $('pause').hidden = $('help').hidden = true
      $('skip').hidden = !finale
      exit.hidden = !['running', 'intro', 'staged'].includes(mode)
      if (mode !== 'staged') waiting.hidden = true
      back.hidden = mode !== 'over'
    }
    async function host() {
      show('Challenge a friend', 'Creating a private link…')
      try {
        const response = await fetch('/duels', {
          method: 'POST',
          headers: { 'X-Bloodman': rules },
          signal: AbortSignal.timeout(8000),
        })
        if (disposed) return
        if (!response.ok) return stop(response.status === 429 ? 'Try again in a minute' : 'Relay unavailable')
        const info = await response.json()
        if (disposed) return
        room = info.room
        key = info.host
        link = location.origin + '/#duel=' + room + '.' + info.invite
        connect()
      } catch {
        if (!disposed) stop('Relay unavailable')
      }
    }
    function guest() {
      if (!invite) return
      room = invite[1]
      ticket = invite[2]
      key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
      show('You’re white', 'Start at the bottom right.', 'join')
      $('join').onclick = () => {
        unlock()
        history.replaceState(null, '', location.pathname)
        show('Joining duel', 'Waiting for red…')
        connect()
      }
    }
    return { seat, dialog, host, guest, controls, primary, ready, advance, result, dispose }
  }
  challenge.onclick = () => {
    if (friend || mode !== 'ready') return
    unlock()
    interfaceCue('help', mode)
    friend = session(false)
    friend.host()
  }
  if (invite) {
    friend = session(true)
    friend.guest()
  }
}
