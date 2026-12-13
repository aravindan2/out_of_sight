export function geolocationStatus(error) {
  if (error.code === 1) return 'denied'
  if (error.code === 2) return 'unavailable'
  if (error.code === 3) return 'timeout'
  return 'error'
}
