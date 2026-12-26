import assert from 'node:assert/strict'
import * as Effect from 'effect/Effect'
import { readPlayer, readRelay, readInvitation } from './web/protocol.ts'

for (const frame of [
  ['keys', 2, 0, 'a0'],
  ['echo', 0, 1],
]) {
  assert.deepEqual(readRelay(JSON.stringify(frame)), frame)
  assert.deepEqual(readPlayer(JSON.stringify(frame)), frame)
}
for (const frame of [
  ['go', 0, 1, 0, false],
  ['go', 4, 65535, 5100, true, [4, 56]],
  ['sync', 4, 2, true, 'hold'],
  ['seat', 0],
  ['wait'],
  ['done'],
  ['again'],
]) {
  assert.deepEqual(readRelay(JSON.stringify(frame)), frame)
  assert.equal(readPlayer(JSON.stringify(frame)), null)
}
for (const frame of [['leave'], ['hold', 1], ['end', 2, 22, 'abcdef12'], ['sync', 1, 6], ['again', 4]]) {
  assert.deepEqual(readPlayer(JSON.stringify(frame)), frame)
  assert.equal(readRelay(JSON.stringify(frame)), null)
}
for (const frame of [
  '{',
  null,
  [],
  {},
  ['seat', 2],
  ['keys', 0, -1, '1'],
  ['leave', 0],
  ['keys', 0, 0, 'eeee'],
  ['go', 1, 12, 0, true, [24]],
  ['sync', -1, 2],
  ['keys', 0, 0, '0'.repeat(7)],
]) {
  for (const read of [readPlayer, readRelay]) assert.equal(read(JSON.stringify(frame)), null)
}
const key = 'f'.repeat(32)
const invitation = { room: key, host: key, invite: key }
assert.deepEqual(Effect.runSync(readInvitation(invitation)), invitation)
assert.equal(Effect.runSync(Effect.isFailure(readInvitation({ ...invitation, host: '' }))), true)
console.log('Duel packet direction, tuple lengths, bounds and invitations passed')
