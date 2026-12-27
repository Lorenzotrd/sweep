import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blobStore } from '../lib/store.js'

test('each address is one private file, written again when the same person comes back', async () => {
  const calls = []
  const store = blobStore({ put: async (...a) => { calls.push(['put', ...a]) }, del: async (...a) => { calls.push(['del', ...a]) } })
  await store.keep('lea@exemple.fr', { at: 'hier' })
  await store.forget('lea@exemple.fr')
  assert.deepEqual(calls, [
    ['put', 'emails/lea@exemple.fr.json', '{"at":"hier"}', { access: 'private', allowOverwrite: true, contentType: 'application/json' }],
    ['del', 'emails/lea@exemple.fr.json'],
  ])
})
