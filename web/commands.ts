// Blood accepts a direction (0–4) with an optional plant bit (8).
// Solo replays use numbers. Duel packets and saved tracks use hex digits.
export const maxTicks = 5100
export const commands = [0, 1, 2, 3, 4, 8, 9, 10, 11, 12] as const
const digits = commands.map((cmd) => cmd.toString(16)).join('')
export const trackPattern = new RegExp(`^[${digits}]+$`)
export const packetPattern = new RegExp(`^[${digits}]{1,6}$`)
