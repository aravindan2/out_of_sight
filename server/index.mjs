import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createAuthority } from './authority.mjs'

const dataDir = resolve(process.env.DATA_DIR || 'data')
const dbFile = resolve(dataDir, 'rooms.json')
const { manifest: dataset, stations } = JSON.parse(
  await readFile(resolve('public/data/stations.json'), 'utf8'),
)
let rooms = {}
try {
  rooms = JSON.parse(await readFile(dbFile, 'utf8'))
} catch {}
const sessions = rooms._meta?.sessions || {}

let serial = Promise.resolve()
const persist = () => {
  const operation = serial.then(async () => {
    rooms._meta = { sessions }
    await mkdir(dataDir, { recursive: true })
    const temporary = `${dbFile}.${process.pid}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, JSON.stringify(rooms, null, 2), { mode: 0o600 })
      await rename(temporary, dbFile)
    } catch (error) {
      await import('node:fs/promises').then(fs => fs.rm(temporary, { force: true }))
      throw error
    }
  })
  serial = operation.catch(() => {})
  return operation
}

const authority = createAuthority({ rooms, sessions, dataset, stations, persist })
const port = Number(process.env.PORT || 8787)
createServer(authority.handleNode).listen(port, '0.0.0.0', () => {
  console.log(`Out of Sight local authority listening on :${port}`)
})
