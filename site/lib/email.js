const LONGEST = 254
const NAME = /^[a-z0-9_%+'-]+(\.[a-z0-9_%+'-]+)*$/
const DOMAIN = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/

/** One plain address in small letters, or null. It also names a file, so no slash and no double dot can pass. */
export function cleanEmail(value) {
  if (typeof value !== 'string' || value.length > LONGEST + 20) return null
  const email = value.trim().toLowerCase()
  const [name, domain, ...rest] = email.split('@')
  if (rest.length > 0 || !name || !domain || email.length > LONGEST || name.length > 64) return null
  return NAME.test(name) && DOMAIN.test(domain) ? email : null
}
