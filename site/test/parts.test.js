import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { parts } from '../lib/parts.js'

// On Vercel the server does not start from the folder of the site.
test('the app is found wherever the server starts from', async () => {
  const before = process.cwd()
  process.chdir(tmpdir())
  try {
    const zip = await parts.readZip()
    assert.equal(zip.subarray(0, 2).toString(), 'PK')
  } finally {
    process.chdir(before)
  }
})
