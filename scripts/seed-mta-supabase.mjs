import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceRoleKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.')
}

const { manifest, stations } = JSON.parse(
  await readFile(resolve('public/data/stations.json'), 'utf8'),
)
if (!manifest?.version || !Array.isArray(stations) || !stations.length) {
  throw new Error('MTA station dataset is missing a version or station records.')
}
if (new Set(stations.map(({ id }) => id)).size !== stations.length) {
  throw new Error('MTA dataset contains duplicate complex IDs.')
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const { error: datasetError } = await supabase.from('game_datasets')
  .upsert({ version: manifest.version, manifest }, { onConflict: 'version' })
if (datasetError) throw datasetError

const rows = stations.map((station) => ({
  dataset_version: manifest.version,
  station_id: String(station.id),
  station,
}))
for (let offset = 0; offset < rows.length; offset += 500) {
  const { error } = await supabase.from('game_stations')
    .upsert(rows.slice(offset, offset + 500), { onConflict: 'dataset_version,station_id' })
  if (error) throw error
}
console.log(`Seeded ${rows.length} MTA station complexes (${manifest.version}).`)
