export type LocationStatus = 'denied' | 'unavailable' | 'timeout' | 'error'
export function geolocationStatus(error: Pick<GeolocationPositionError, 'code'>): LocationStatus
