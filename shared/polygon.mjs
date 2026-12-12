/**
 * Boundary-inclusive ray-cast test shared by the browser preview and authority.
 * Rings use GeoJSON coordinate order: [longitude, latitude].
 */
export function pointInPolygon(lon, lat, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    const cross = (lon - xi) * (yj - yi) - (lat - yi) * (xj - xi)
    if (
      Math.abs(cross) < 1e-10 &&
      lon >= Math.min(xi, xj) - 1e-10 &&
      lon <= Math.max(xi, xj) + 1e-10 &&
      lat >= Math.min(yi, yj) - 1e-10 &&
      lat <= Math.max(yi, yj) + 1e-10
    ) return true
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const orientation = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const onSegment = (a, b, p) =>
  p[0] >= Math.min(a[0], b[0]) - 1e-10 &&
  p[0] <= Math.max(a[0], b[0]) + 1e-10 &&
  p[1] >= Math.min(a[1], b[1]) - 1e-10 &&
  p[1] <= Math.max(a[1], b[1]) + 1e-10

function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c), o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a), o4 = orientation(c, d, b), epsilon = 1e-12
  return (o1 * o2 < -epsilon && o3 * o4 < -epsilon) ||
    (Math.abs(o1) < epsilon && onSegment(a, b, c)) ||
    (Math.abs(o2) < epsilon && onSegment(a, b, d)) ||
    (Math.abs(o3) < epsilon && onSegment(c, d, a)) ||
    (Math.abs(o4) < epsilon && onSegment(c, d, b))
}

/** Returns a normalized simple ring, or null for invalid/degenerate geometry. */
export function validatePolygonRing(input) {
  if (!Array.isArray(input) || input.length < 3 || input.length > 80) return null
  let ring = input.map(point => Array.isArray(point) && point.length === 2 ? point.map(Number) : [])
  if (ring.some(([lon, lat]) => !Number.isFinite(lon) || !Number.isFinite(lat))) return null
  if (ring.length > 3 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring = ring.slice(0, -1)
  if (ring.length < 3 || ring.some((point, i) => point[0] === ring[(i + 1) % ring.length][0] && point[1] === ring[(i + 1) % ring.length][1])) return null
  let area = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    area += a[0] * b[1] - b[0] * a[1]
  }
  if (Math.abs(area) < 1e-9) return null
  for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) {
    if (j === (i + 1) % ring.length || i === (j + 1) % ring.length) continue
    if (segmentsIntersect(ring[i], ring[(i + 1) % ring.length], ring[j], ring[(j + 1) % ring.length])) return null
  }
  return ring
}
