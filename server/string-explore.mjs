const toRadians = degrees => degrees * Math.PI / 180
const EARTH_METERS = 6_371_008.8

const reasons = {
  artwork: 'Look for a piece of public art.',
  gallery: 'Discover an exhibition nearby.',
  museum: 'Explore a local collection.',
  park: 'Take a break in a neighborhood park.',
  garden: 'Look for a green space off the main street.',
  cafe: 'Take a coffee break nearby.',
  library: 'Explore a neighborhood library.',
  books: 'Browse a local bookshop.',
}

export function nearbyPlaces(station, elements) {
  const names = new Set()
  return elements.flatMap(element => {
    const { lat, lon } = element.center ?? element
    const tags = element.tags ?? {}
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || typeof tags.name !== 'string' ||
        !tags.name.trim() || !['node', 'way', 'relation'].includes(element.type) ||
        !Number.isSafeInteger(element.id)) return []
    const a = Math.sin(toRadians(lat - station.lat) / 2) ** 2 +
      Math.cos(toRadians(station.lat)) * Math.cos(toRadians(lat)) *
      Math.sin(toRadians(lon - station.lon) / 2) ** 2
    const meters = 2 * EARTH_METERS * Math.asin(Math.sqrt(Math.min(1, a)))
    const kind = tags.tourism ?? tags.leisure ?? tags.amenity ?? tags.shop
    return meters <= 500 ? [{
      name: tags.name.trim().slice(0, 120),
      reason: Object.hasOwn(reasons, kind) ? reasons[kind] : 'Explore a mapped local attraction.',
      meters: Math.round(meters),
      url: `https://www.openstreetmap.org/${element.type}/${element.id}`,
    }] : []
  }).sort((a, b) => a.meters - b.meters).filter(place => {
    if (names.has(place.name)) return false
    names.add(place.name)
    return true
  }).slice(0, 5)
}

export async function exploreCityStation(station, apiKey) {
  if (!apiKey || !station) throw new Error('String discovery requires configuration')
  const area = `around:500,${station.lat},${station.lon}`
  const query = `[out:json][timeout:12];(nwr(${area})["tourism"~"artwork|gallery|museum|attraction"]["name"];nwr(${area})["leisure"~"park|garden"]["name"];nwr(${area})["amenity"~"cafe|library"]["name"];nwr(${area})["shop"="books"]["name"];);out center 60;`
  const source = new URL('https://overpass-api.de/api/interpreter')
  source.searchParams.set('data', query)
  const response = await fetch('https://request.usestring.ai/v1/fetch', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: source.toString(), format: 'markdown', markdownMode: 'full',
      actions: [{ type: 'wait', selector: 'pre', state: 'attached', timeout: 5000 }] }),
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok) throw new Error('String could not open the discovery source')
  const { data, partial, statusCode } = await response.json()
  if (partial || statusCode >= 400 || typeof data !== 'string') throw new Error('Discovery source is unavailable')
  const start = data.indexOf('{')
  const end = data.lastIndexOf('}')
  const result = JSON.parse(data.slice(start, end + 1))
  if (!Array.isArray(result.elements)) throw new Error('Discovery response has no places')
  return nearbyPlaces(station, result.elements)
}
