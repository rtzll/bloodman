// The same type atlas supplies the texture for buttons and
// keycaps. Icon silhouettes sit on an integer grid like the heart meter.
function printHud() {
  const hudPrint = layer(144, 120)
  hudPrint.globalAlpha = 0.16
  for (let j = 0; j < 12; j++)
    for (let i = 0; i < 18; i++) {
      const h = noise(j * 87 + i)
      char(hudPrint, 4 + 8 * i, 5 + 10 * j, [10, 18, 9, 13, 7, 5][floor(h * 6)], 0.24 * h)
    }
  document.documentElement.style.setProperty('--ink', 'url(' + hudPrint.canvas.toDataURL() + ')')
}
const icons: Record<string, string[]> = {
  sound: [
    '......#....#.',
    '.....##.....#',
    '....###..#..#',
    '...####...#..#',
    '#######...#..#',
    '#######...#..#',
    '#######...#..#',
    '#######...#..#',
    '...####...#..#',
    '....###..#..#',
    '.....##.....#',
    '......#....#.',
  ],
  mute: [
    '......#',
    '.....##',
    '....###',
    '...####..#...#',
    '#######...#.#',
    '#######....#',
    '#######...#.#',
    '#######..#...#',
    '...####',
    '....###',
    '.....##',
    '......#',
  ],
  home: [
    '......#......',
    '.....###.....',
    '....#####....',
    '...#######...',
    '..#########..',
    '.###########.',
    '#############',
    '..#########..',
    '..###...###..',
    '..###...###..',
    '..###...###..',
    '..###...###..',
  ],
  pause: [
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
    '.###...###.',
  ],
  help: [
    '...#######',
    '..#########',
    '.##.......##',
    '##...###...##',
    '##..#...#..##',
    '##.....##..##',
    '##....##...##',
    '##....#....##',
    '##.........##',
    '##....#....##',
    '.##.......##',
    '..#########',
    '...#######',
  ],
  arrow: ['....#', '...###', '..#####', '.##.#.##', '##..#..##', '....#', '....#', '....#', '....#'],
  extra: [
    '....###....',
    '....###....',
    '....###....',
    '....###....',
    '###########',
    '###########',
    '###########',
    '....###....',
    '....###....',
    '....###....',
    '....###....',
  ],
  kick: [
    '###...###....',
    '.###...###...',
    '..###...###..',
    '...###...###.',
    '....###...###',
    '...###...###.',
    '..###...###..',
    '.###...###...',
    '###...###....',
  ],
  heart: [
    '.###...###.',
    '####...####',
    '#####.#####',
    '###########',
    '###########',
    '.#########.',
    '..#######..',
    '...#####...',
    '....###....',
    '.....#.....',
  ],
  drop: [
    '....#',
    '....#',
    '...###',
    '...###',
    '..#####',
    '.#######',
    '.##.####',
    '##.######',
    '#########',
    '#########',
    '.#######',
    '..#####',
  ],
}
function pixels(pattern: string[], klass = '') {
  const w = max(...pattern.map((row) => row.length))
  let path = ''
  pattern.forEach((row, y) =>
    [...row].forEach((v, x) => {
      if (v === '#') path += 'M' + x + ' ' + y + 'h1v1h-1Z'
    }),
  )
  return (
    '<svg class="' +
    klass +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    pattern.length +
    '" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="' +
    path +
    '"/></svg>'
  )
}
$('sound').innerHTML = pixels(icons.sound, 'on') + pixels(icons.mute, 'off')
for (const key of ['home', 'pause', 'help']) $(key).innerHTML = pixels(icons[key])
for (const key of document.querySelectorAll('.keys kbd,#pad button')) key.innerHTML = pixels(icons.arrow)
$('plant').innerHTML = pixels(icons.drop) + 'plant'
const lives = [...document.querySelectorAll('.lives')]
for (const e of lives) e.innerHTML = pixels(icons.extra) + pixels(icons.heart) + pixels(icons.kick)
function loadout() {
  lives.forEach((e, i) => {
    const a = i ? CPU : YOU
    const extra = s[a + Actor.CAPACITY] === 3,
      alive = s[a + Actor.ALIVE],
      kick = s[a + Actor.CAN_KICK]
    e.setAttribute(
      'aria-label',
      (alive ? '1 heart' : 'Out') + (extra ? ', third drop' : '') + (kick ? ', kick' : ''),
    )
    ;(e.children[0] as SVGElement).style.visibility = extra ? '' : 'hidden'
    e.children[1].classList.toggle('spent', !alive)
    ;(e.children[2] as SVGElement).style.visibility = kick ? '' : 'hidden'
  })
}
const numerals = [
  [14, 17, 17, 17, 17, 17, 14],
  [4, 12, 28, 12, 12, 12, 30],
  [14, 27, 3, 6, 12, 24, 31],
  [30, 3, 3, 14, 3, 3, 30],
  [6, 14, 22, 22, 31, 6, 6],
  [31, 24, 24, 30, 3, 27, 14],
  [14, 27, 24, 30, 27, 27, 14],
  [31, 3, 6, 6, 12, 12, 12],
  [14, 27, 27, 14, 27, 27, 14],
  [14, 27, 27, 15, 3, 27, 14],
].map((rows) => pixels(rows.map((bits) => bits.toString(2).padStart(5, '0').replaceAll('1', '#'))))
function display(e: HTMLElement, value: number) {
  const num = digits(value)
  e.setAttribute('aria-label', num)
  e.innerHTML = [...num].map((c) => numerals[Number(c)]).join('')
}
let charges = ''
function supply() {
  const a = controlled()
  let active = 0
  for (const p of cells) if (s[FUSE + p] && s[OWNER + p] === a) active++
  const count = s[a + Actor.CAPACITY] - active
  const seconds = s[PULSE]
    ? Math.ceil((INTERVAL - (s[PULSE] % INTERVAL)) / 60)
    : Math.ceil(abs(s[SQUEEZE]) / 60)
  const warning = (s[SQUEEZE] < 0 ? 'Reopens' : 'Move in') + ' · ' + seconds
  const next = [count, active, s[a + Actor.CHARGED], s[a + Actor.CAN_KICK], warning].join('-')
  if (next === charges) return
  charges = next
  $('status').innerHTML =
    '<div class="reserve">' +
    pixels(icons.drop).repeat(count) +
    pixels(icons.drop, 'empty').repeat(active) +
    '</div>' +
    (s[a + Actor.CHARGED] ? '<span>2× range</span>' : '') +
    (seconds ? '<span class="pulse">' + warning + '</span>' : s[a + Actor.CAN_KICK] ? '<span>Kick</span>' : '')
  $('status').setAttribute(
    'aria-label',
    count +
      ' drops available' +
      (s[a + Actor.CHARGED] ? ', double range' : '') +
      (s[a + Actor.CAN_KICK] ? ', kick' : '') +
      (seconds ? ', ' + warning : ''),
  )
}
