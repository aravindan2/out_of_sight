export type GeoJSONPoint = readonly [longitude: number, latitude: number]
export function pointInPolygon(longitude: number, latitude: number, ring: readonly GeoJSONPoint[]): boolean
export function validatePolygonRing(input: unknown): GeoJSONPoint[] | null
