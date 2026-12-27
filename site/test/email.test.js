import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanEmail } from '../lib/email.js'

test('an address is trimmed and written in small letters', () => {
  assert.equal(cleanEmail('  Lea.Martin+mac@Exemple.FR '), 'lea.martin+mac@exemple.fr')
})

test('an apostrophe is a normal part of a name', () => {
  assert.equal(cleanEmail("jean.o'brien@exemple.fr"), "jean.o'brien@exemple.fr")
})

test('anything that is not one plain address is refused', () => {
  const bad = [undefined, null, 12, {}, [], '', 'lea', 'lea@', '@exemple.fr', 'lea@exemple', 'lea@@exemple.fr', 'le a@exemple.fr', 'lea@exemple.fr,tom@exemple.fr',
    '../secret@exemple.fr', 'a/b@exemple.fr', 'a..b@exemple.fr', '.lea@exemple.fr', 'lea.@exemple.fr', 'lea@-exemple.fr', 'lea@exemple..fr', 'lea\n@exemple.fr', `${'a'.repeat(65)}@exemple.fr`, `lea@${'a'.repeat(250)}.fr`]
  for (const value of bad) assert.equal(cleanEmail(value), null, JSON.stringify(value))
})
