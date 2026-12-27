import { resolveMx } from 'node:dns/promises'
import { readFile } from 'node:fs/promises'
import { del, put } from '@vercel/blob'
import { domainChecker } from './domain.js'
import { blobStore } from './store.js'

/** The real pieces behind the two handlers. */
export const parts = {
  store: blobStore({ put, del }),
  readZip: () => readFile(new URL('../files/Sweep.zip', import.meta.url)),
  domainExists: domainChecker(resolveMx),
  now: () => new Date(),
  log: console.error,
}
