const PATIENCE_MS = 1500

/** Whether a mail domain exists. Only a clear "no" counts: a slow or broken lookup never blocks someone. */
export function domainChecker(lookup, patience = PATIENCE_MS) {
  return async (domain) => {
    let timer
    const late = new Promise((resolve) => { timer = setTimeout(resolve, patience, true) })
    const asked = lookup(domain).then(() => true, (error) => error.code !== 'ENOTFOUND')
    try {
      return await Promise.race([asked, late])
    } finally {
      clearTimeout(timer)
    }
  }
}
