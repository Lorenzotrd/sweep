import assert from 'node:assert/strict'
import { test } from 'node:test'
import { downloadHandler, forgetHandler } from '../lib/handlers.js'

const ZIP = Buffer.from('PK-exemple')
const NOW = new Date('2026-12-27T14:00:00Z')

function setup(over = {}) {
  const kept = new Map()
  const logs = []
  const parts = {
    store: { keep: async (email, note) => { kept.set(email, note) }, forget: async (email) => { kept.delete(email) } },
    readZip: async () => ZIP,
    domainExists: async () => true,
    now: () => NOW,
    log: (...line) => logs.push(line),
    ...over,
  }
  return { kept, logs, download: downloadHandler(parts), forget: forgetHandler(parts) }
}

const post = (body, headers = {}) => new Request('https://sweep.test/api/download', {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
})

test('a good address is kept, then the app comes back as a file', async () => {
  const { kept, download } = setup()
  const answer = await download(post({ email: ' Lea@Exemple.fr ' }))
  assert.equal(answer.status, 200)
  assert.equal(answer.headers.get('content-type'), 'application/zip')
  assert.match(answer.headers.get('content-disposition'), /filename="Sweep\.zip"/)
  assert.equal(answer.headers.get('cache-control'), 'no-store')
  assert.deepEqual(Buffer.from(await answer.arrayBuffer()), ZIP)
  assert.deepEqual([...kept], [['lea@exemple.fr', { at: NOW.toISOString() }]])
})

test('a wrong address, a wrong body and an unknown domain give no file and keep nothing', async () => {
  const cases = [
    [setup(), post({ email: 'lea' }), 400],
    [setup(), post({}), 400],
    [setup(), post('null'), 400],
    [setup(), post('{oups'), 400],
    [setup(), post({ email: 'lea@exemple.fr', pad: 'x'.repeat(3000) }), 400],
    [setup(), new Request('https://sweep.test/api/download', { method: 'POST', body: 'email=lea@exemple.fr' }), 415],
    [setup({ domainExists: async () => false }), post({ email: 'lea@nexistepas.fr' }), 400],
  ]
  for (const [{ kept, download }, request, status] of cases) {
    const answer = await download(request)
    const body = await answer.json()
    assert.equal(answer.status, status)
    assert.equal(body.success, false)
    assert.ok(body.error.length > 0)
    assert.equal(kept.size, 0)
  }
})

test('a robot that fills the hidden field is refused', async () => {
  const { kept, download } = setup()
  const answer = await download(post({ email: 'robot@exemple.fr', site: 'https://spam.test' }))
  assert.equal(answer.status, 400)
  assert.equal(kept.size, 0)
})

test('when the list cannot be written, the visitor is told to try again and the address stays out of the logs', async () => {
  const { logs, download } = setup({ store: { keep: async () => { throw new Error('panne') } } })
  const answer = await download(post({ email: 'lea@exemple.fr' }))
  assert.equal(answer.status, 503)
  assert.match((await answer.json()).error, /Try again/)
  assert.equal(logs.length, 1)
  assert.ok(!JSON.stringify(logs).includes('lea@'))
})

test('the log says what broke, with every address hidden', async () => {
  class BlobStoreNotFoundError extends Error {}
  const { logs, download } = setup({ store: { keep: async () => { throw new BlobStoreNotFoundError('no store for emails/lea@exemple.fr.json, https://blob.test/emails/lea%40exemple.fr.json') } } })
  await download(post({ email: 'lea@exemple.fr' }))
  const said = logs[0].join(' ')
  assert.match(said, /BlobStoreNotFoundError/)
  assert.match(said, /no store for/)
  assert.ok(!/lea|exemple/.test(said), said)
})

test('an address can be taken off the list, and an unknown one gets the same answer', async () => {
  const { kept, download, forget } = setup()
  await download(post({ email: 'lea@exemple.fr' }))
  const answers = [await forget(post({ email: 'LEA@exemple.fr' })), await forget(post({ email: 'inconnue@exemple.fr' }))]
  for (const answer of answers) {
    assert.equal(answer.status, 200)
    assert.deepEqual(await answer.json(), { success: true, data: null, error: null })
  }
  assert.equal(kept.size, 0)
  assert.equal((await forget(post({ email: 'x' }))).status, 400)
  const broken = setup({ store: { forget: async () => { throw new Error('panne') } } })
  assert.equal((await broken.forget(post({ email: 'lea@exemple.fr' }))).status, 503)
})

test('an error is told in the language of the page, English when it is not known', async () => {
  const { download } = setup()
  const said = async (language) => (await (await download(post({ email: 'lea' }, language ? { 'accept-language': language } : {}))).json()).error
  assert.equal(await said('fr'), 'Cette adresse a l’air incomplète. Vérifie-la.')
  assert.equal(await said('fr-FR,fr;q=0.9,en;q=0.8'), 'Cette adresse a l’air incomplète. Vérifie-la.')
  for (const other of ['en', 'de', 'fro', '']) assert.equal(await said(other), 'That address looks incomplete. Please check it.')
  const broken = setup({ readZip: async () => { throw new Error('panne') } })
  assert.match((await (await broken.download(post({ email: 'lea@exemple.fr' }, { 'accept-language': 'fr' }))).json()).error, /Réessaie/)
})
