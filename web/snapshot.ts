// Blood shares one flat Int32Array with the renderer and prediction code.
// These are word indices, including the bases of the board's cell arrays.
export const stateWords = 2420
export const Slot = {
  TICK: 0,
  SCORE: 1,
  RESULT: 2,
  SEED: 3,
  PULSE: 4,
  ARENA: 5,
  BONUSES: 6,
  SQUEEZE: 7,
  YOU: 8,
  CPU: 20,
  NEXT_ARENA: 31,
  BANKED: 32,
  VOLLEY: 33,
  CHAIN_CELL: 35,
  RECORDING: 38,
  PAIR: 39,
  TILE: 40,
  FUSE: 210,
  OWNER: 380,
  REACH: 550,
  FIRE: 720,
  SOURCE: 890,
  DROP: 1060,
  DIR: 1230,
  TRAVEL: 1400,
  EDGE: 1570,
  LINK: 1740,
  ZONE: 2250,
} as const

// The actor's current cell is at its base (YOU or CPU).
export const Actor = {
  PREVIOUS_CELL: 1,
  MOVE_TICKS: 2,
  ALIVE: 3,
  CAN_KICK: 4,
  FACING: 5,
  CHARGED: 6,
  COOLDOWN: 7,
  LAST_PLANT: 8,
  CAPACITY: 9,
  LAST_KICK: 10,
} as const
