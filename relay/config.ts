import project from '../cloudflare.config.ts'

// The prebuilt manifest accepts resolved exports, without cf's optional
// container factory. Duel only uses the two SQLite binding fields.
const { type, storage } = project.worker.exports.Duel
if (storage !== 'sqlite') throw Error('Duel requires SQLite storage')
export const config = { ...project.worker, exports: { Duel: { type, storage } } }
