import assert from 'node:assert/strict'
import { test } from 'node:test'
import { domainChecker } from '../lib/domain.js'

const failing = (code) => async () => { throw Object.assign(new Error(code), { code }) }

test('only a domain that does not exist is refused: a slow or broken lookup never blocks someone', async () => {
  assert.equal(await domainChecker(async () => [{ exchange: 'mx.exemple.fr' }])('exemple.fr'), true)
  assert.equal(await domainChecker(failing('ENOTFOUND'))('nexistepas.fr'), false)
  assert.equal(await domainChecker(failing('ENODATA'))('exemple.fr'), true)
  assert.equal(await domainChecker(failing('ESERVFAIL'))('exemple.fr'), true)
  assert.equal(await domainChecker(() => new Promise(() => {}), 20)('lent.fr'), true)
})
