import { resolveMx } from 'node:dns/promises'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { del, put } from '@vercel/blob'
import { domainChecker } from './domain.js'
import { blobStore } from './store.js'

/** The real pieces behind the two handlers. */
export const parts = {
  store: blobStore({ put, del }),
  readZip: () => readFile(join(process.cwd(), 'files', 'Sweep.zip')),
  domainExists: domainChecker(resolveMx),
  now: () => new Date(),
  log: console.error,
}
