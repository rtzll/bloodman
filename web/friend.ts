// A phone scanning a loopback URL would look for the game on the phone.
function canScan(hostname: string) {
  return !/^(127(\.\d+){3}|(.*\.)?localhost\.?|\[::1\]|0\.0\.0\.0)$/.test(hostname)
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
  const challengeLabel = 'Challenge a friend'
  const challenge = insert($('launch'), 'challenge', challengeLabel)
  const pauseChallenge = insert($('panel'), 'pause-challenge', challengeLabel)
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
    $('qr').hidden = $('share').hidden = true
    if (mode !== 'paused') characters(0.37, true)
    dialog.querySelectorAll<HTMLCanvasElement>('.duel-portraits canvas').forEach((el, id) => {
      const c = el.getContext('2d')!
      c.clearRect(0, 0, 270, 260)
      c.drawImage(portraits[id].canvas, 0, 0, 270, 260)
    })
    if (!dialog.open) dialog.showModal()
  }

  function displayLink(link: string, remote: boolean) {
    $('duplicate').textContent = 'Copy link'
    async function deliver(action: 'copy' | 'share') {
      const result = await Platform.runPromise(Platform[action](link, 'Copy invitation'))
      if (result === 'copied') {
        $('duplicate').textContent = 'Copied'
        interfaceCue('ready', 'copy')
      }
    }
    $('duplicate').onclick = () => deliver('copy')
    $('share').onclick = () => deliver('share')
    const detail = remote
      ? 'Send the link to play as white.'
      : 'Open the link in a second window on this device.'
    show(challengeLabel, detail, 'copy')
    $('share').hidden = !remote || !navigator.share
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
    // The solo board and its recording stay paused until the relay starts a duel.
    if (mode === 'paused') {
      interfaceCue('paused', 'help')
      $('go').focus({ preventScroll: true })
      return
    }
    reset()
    challenge.focus()
  }
  $('cancel').onclick = exit.onclick = back.onclick = leave
  dialog.oncancel = (e) => {
    e.preventDefault()
    leave()
  }

  function session(isGuest: boolean) {
    let encoder: Promise<typeof import('./qr.ts') | null> | undefined
    let channel: import('./session.ts').Channel
    let cancelConnection: (() => void) | undefined
    // A hold can cross a submitted result on the wire, so synchronisation
    // and round progression are independent.
    type Flow = 'open' | 'holdRequested' | 'held' | 'reconnecting'
    type Phase = 'playing' | 'checking' | 'confirmed' | 'offered' | 'requested'
    let flow: Flow = 'open'
    let phase: Phase = 'playing'
    let disposed = false
    let timeline: InstanceType<typeof PairTimeline>
    let round = 0, sent = 0, stalledAt = 0
    const canRematch = () => phase === 'confirmed' || phase === 'offered'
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
    const transmit = (...data: PlayerMessage) => channel.send(...data)
    function dispose() {
      if (disposed) return
      disposed = true
      cancelConnection?.()
    }
    function stop(why: string) {
      dispose()
      if (mode !== 'paused') change('link')
      show(why, 'Return to the game to start a new challenge.', 'error')
    }

    function connect(guest?: { room: string; key: string; ticket: string }) {
      if (disposed || cancelConnection) return
      cancelConnection = startDuel(
        {
          guest,
          rules,
          onOpen: (connection) => {
            channel = connection
          },
          onInvitation(fragment) {
            const link = location.origin + '/' + fragment
            displayLink(link, !!encoder)
            // A late download must not repaint a cancelled or joined room.
            void encoder?.then((qr) => {
              if (!qr || disposed || timeline || !dialog.open) return
              qr.drawCode($('qr'), link)
              $('qr').hidden = false
              $('invite-detail').textContent = 'Scan to play as white.'
            })
          },
          onPacket: receive,
          playing: () => mode === 'running' && phase === 'playing',
          canResume: () => !!timeline && (phase === 'playing' || phase === 'checking'),
          onWait() {
            flow = 'reconnecting'
            if (mode !== 'paused') change('link')
            show('Reconnecting', 'Waiting for both drops to return…', 'wait')
          },
        },
        stop,
      )
    }

    function prepare(number: number, seed: number, offset = 0): 'MissingInputs' | undefined {
      const tapes = offset && timeline ? timeline.tracks.map((track) => track.slice(0, offset)) : ['', '']
      if (tapes.some((track) => track.length !== offset)) return 'MissingInputs'
      round = number
      sent = offset
      flow = 'open'
      heard.clear()
      stalledAt = 0
      phase = 'playing'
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
          feedback(heard.get(s[Slot.TICK]))
          heard.delete(s[Slot.TICK])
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
      channel.waitingLabel(() => {
        if (disposed || flow === 'held' || mode !== 'staged') return
        waiting.textContent = 'Waiting for ' + color(1 - seat) + '…'
        waiting.hidden = false
      })
      transmit('sync', round, 0)
    }

    function receive(...[op, a, b, c, d, rtts]: RelayMessage): void | import('./session.ts').SyncIssue {
      if (op === 'sync') {
        if (c) {
          if (d === 'hold' && flow !== 'reconnecting') {
            flow = 'held'
            if (phase === 'playing') {
              timeline.settle()
              heard.clear()
              change('staged')
              waiting.textContent = 'Syncing…'
              waiting.hidden = false
            }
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
        if (flow === 'held' && d && a === round && c === timeline.tick) {
          flow = 'open'
          stalledAt = 0
          sent = c
          // An end packet can cross the barrier on its way to the relay.
          if (phase !== 'playing') return transmit('end', round, c, timeline.checksum())
          clock = c / 60
        } else if (d) {
          const issue = prepare(a, b, c)
          if (issue) return issue
          scenery()
          update()
          clock = c / 60
        } else if (a !== round || mode !== 'staged') return 'UnexpectedRound'
        timeline.tune(rtts)
        change('running')
        // Hold only the opening fraction of a second. Keep accepting input.
        acc = -startWait(seat, rtts) / 1000
        finish()
      } else if (op === 'keys' && flow !== 'reconnecting' && phase === 'playing') {
        if (a !== round) return 'UnexpectedRound'
        const issue = timeline.receive(b, c)
        if (issue) return issue
        dirty = true
        finish()
      } else if (op === 'done') {
        if (phase !== 'checking') return
        series.finish(round, s[Slot.RESULT])
        tally()
        phase = 'confirmed'
        if (series.last && !reduce.matches) stillFriends()
        else if (mode === 'over') result()
      } else if (op === 'again' && phase === 'confirmed') {
        phase = 'offered'
        if (mode === 'over') result()
      }
    }

    function flush() {
      const batch = timeline.local.slice(sent)
      if (batch) transmit('keys', round, sent, batch)
      sent = timeline.local.length
    }
    function finish() {
      if (phase !== 'playing' || !timeline.confirmed[Slot.RESULT]) return
      phase = 'checking'
      flush()
      finishRound(recording, s)
      recording.pair = timeline.tracks.map((track) => track.slice(0, s[Slot.TICK]))
      remember()
      transmit('end', round, s[Slot.TICK], timeline.checksum())
      change('ending')
      ended = clock
      outcome(seat && s[Slot.RESULT] !== 3 ? 3 - s[Slot.RESULT] : s[Slot.RESULT])
    }
    function advance() {
      if (flow === 'reconnecting' || phase !== 'playing') return
      if (!timeline.canStep) {
        // A sleeping phone can lose connectivity without a WebSocket close.
        // Never keep playing past the prediction window on either device.
        const now = performance.now()
        stalledAt ||= now
        if (flow === 'open' && now - stalledAt >= 200) {
          flow = 'holdRequested'
          transmit('hold', round)
        }
        if (now - stalledAt > 4000) channel.interrupt()
        return
      }
      stalledAt = 0
      const [wanted, dir, bomb] = readControls()
      const cmd = dir + (bomb ? 8 : 0)
      const a = controlled()
      const heading = s[a + Actor.FACING]
      timeline.input(cmd)
      usedControls(wanted, dir, bomb)
      // Only preview a newly simulated tick. A predicted KO can hold the
      // visible state back, or the peer may have already confirmed this one.
      if (s[Slot.TICK] === timeline.local.length && s[Slot.TICK] > timeline.tick) {
        const step = s[a + Actor.MOVE_TICKS] === 9
        const plant = s[a + Actor.COOLDOWN] === 11
        if (step) footstep(a, heading)
        if (plant) plantClick(s[a + Actor.LAST_PLANT])
        if (step || plant) heard.set(s[Slot.TICK], { step: step && a, plant: plant && a })
      }
      if (timeline.shouldFlush(sent)) flush()
      finish()
    }
    function result() {
      if (phase === 'playing') return
      const accepted = phase !== 'checking'
      const { number, length, wins, last } = series
      const winner = s[Slot.RESULT] === 3 ? 'Draw' : s[Slot.RESULT] === seat + 1 ? 'You win' : 'Friend wins'
      const title = last && accepted ? 'Still friends?' : winner
      const label = last && accepted ? 'Round ' + number + ' · ' + winner : 'Round ' + number + '/' + length
      const score = 'You ' + wins[seat] + ' – ' + wins[1 - seat] + ' Friend'
      $('message').innerHTML =
        '<div class="round-label">' +
        label +
        '</div><h2>' +
        title +
        '</h2>' +
        (accepted ? '<div class="preview">' + score + '</div>' : '')
      $('go').disabled = !canRematch()
      $('go').textContent = {
        checking: 'Checking…',
        confirmed: last ? 'New series' : 'Rematch',
        offered: last ? 'Accept series' : 'Accept rematch',
        requested: 'Waiting…',
      }[phase]
      $('copy').textContent = 'Copy replay'
    }
    function primary() {
      if (mode !== 'over' || !canRematch()) return
      phase = 'requested'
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
    function host() {
      show(challengeLabel, 'Creating a private link…')
      if (canScan(location.hostname)) encoder = Platform.runPromise(loadQR)
      connect()
    }
    function guest() {
      if (!invite) return
      const [, room, ticket] = invite
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')
      show('You’re white', 'Start at the bottom right.', 'join')
      $('join').onclick = () => {
        unlock()
        history.replaceState(null, '', location.pathname)
        show('Joining duel', 'Waiting for red…')
        connect({ room, ticket, key })
      }
    }
    return { seat, dialog, host, guest, controls, primary, ready, advance, result, dispose }
  }
  challenge.onclick = pauseChallenge.onclick = () => {
    if (friend || replayInput || (mode !== 'ready' && mode !== 'paused')) return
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
