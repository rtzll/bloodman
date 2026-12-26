// The same wire types are compiled into the online client and the relay.
// Validate the shape at receipt. Each side still enforces phase and tape order.
import * as S from 'effect/Schema'
import * as Result from 'effect/Result'
import { maxTicks, packetPattern } from './commands.ts'

const round = S.Int.check(S.isGreaterThanOrEqualTo(0))
const tick = S.Int.check(S.isBetween({ minimum: 0, maximum: maxTicks }))
const seed = S.Int.check(S.isBetween({ minimum: 0, maximum: 65535 }))
const key = S.String.check(S.isPattern(/^[0-9a-f]{32}$/))
const keys = S.Tuple([S.Literal('keys'), round, tick, S.String.check(S.isPattern(packetPattern))])
const echo = S.Tuple([S.Literal('echo'), round, S.Int.check(S.isBetween({ minimum: 0, maximum: 2 }))])
const rtt = S.Int.check(S.isGreaterThanOrEqualTo(0))
const invitation = S.Struct({ room: key, host: key, invite: key })
const fromPlayer = S.Union([
  keys,
  echo,
  S.Tuple([S.Literal('leave')]),
  S.Tuple([S.Literal('again'), round]),
  S.Tuple([S.Literal('sync'), round, tick]),
  S.Tuple([S.Literal('hold'), round]),
  S.Tuple([S.Literal('end'), round, tick, S.String.check(S.isPattern(/^[0-9a-f]{8}$/))]),
])
const fromRelay = S.Union([
  keys,
  echo,
  S.Tuple([S.Literal('seat'), S.Int.check(S.isBetween({ minimum: 0, maximum: 1 }))]),
  S.Tuple([S.Literal('sync'), round, seed, S.Boolean, S.Literals([true, 'hold'])]),
  S.Tuple([S.Literal('go'), round, seed, tick, S.Boolean, S.optionalKey(S.Tuple([rtt, rtt]))]),
  S.Tuple([S.Literal('wait')]),
  S.Tuple([S.Literal('done')]),
  S.Tuple([S.Literal('again')]),
])

export type PlayerMessage = typeof fromPlayer.Type
export type RelayMessage = typeof fromRelay.Type
export type Invitation = typeof invitation.Type
export const readInvitation = S.decodeUnknownEffect(invitation)
const player = S.decodeUnknownResult(S.fromJsonString(fromPlayer))
const relay = S.decodeUnknownResult(S.fromJsonString(fromRelay))
export const readPlayer = (raw: unknown) =>
  typeof raw === 'string' && raw.length <= 96 ? Result.getOrNull(player(raw)) : null
export const readRelay = (raw: unknown) =>
  typeof raw === 'string' && raw.length <= 192 ? Result.getOrNull(relay(raw)) : null
