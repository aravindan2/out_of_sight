import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const endpoint='https://data.ny.gov/resource/5f5g-n3cz.json?$limit=5000'
const response=await fetch(endpoint)
if(!response.ok)throw new Error(`Official data request failed: ${response.status}`)
const rows=await response.json()
const stations=rows.filter(row=>row.borough!=='SI').map(row=>{
 const lat=Number(row.latitude),lon=Number(row.longitude)
 if(!row.complex_id||!row.stop_name||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<40.45||lat>40.95||lon< -74.3||lon> -73.65)throw new Error(`Invalid MTA station record: ${JSON.stringify(row)}`)
 return {id:String(row.complex_id),name:row.stop_name,displayName:row.display_name,lat,lon,borough:row.borough,services:[...new Set((row.daytime_routes||'').split(/\s+/).filter(Boolean))].sort(),stationIds:row.station_ids||'',gtfsStopIds:row.gtfs_stop_ids||'',accessible:row.ada==='1'}
})
if(!stations.length||new Set(stations.map(s=>s.id)).size!==stations.length)throw new Error('MTA dataset unexpectedly empty or complex IDs duplicated')
const manifest={version:`mta-complexes-${new Date().toISOString().slice(0,10)}`,generatedAt:new Date().toISOString(),source:'MTA Subway Stations and Complexes, data.ny.gov dataset 5f5g-n3cz',sourceUrl:endpoint,excludedBorough:'SI (Staten Island Railway)',count:stations.length,coordinateSystem:'EPSG:4326',hidingRadiusMeters:500}
await mkdir(resolve('public/data'),{recursive:true})
await writeFile(resolve('public/data/stations.json'),JSON.stringify({manifest,stations},null,2)+'\n')
console.log(`Wrote ${stations.length} official station complexes (${manifest.version})`)
