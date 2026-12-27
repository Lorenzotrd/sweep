import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { errorsFor } from '../lib/errors.js'
import { allPages, fill } from '../lib/page.js'
import { WORDS } from '../public/words.js'

const template = readFileSync(new URL('../pages/page.html', import.meta.url), 'utf8')
const pages = allPages(template, WORDS)
const paths = (tree, at = '') => Object.entries(tree).flatMap(([key, value]) => typeof value === 'object' ? paths(value, `${at}${key}.`) : [`${at}${key}`])
const texts = (tree) => Object.values(tree).flatMap((value) => typeof value === 'object' ? texts(value) : [value])

test('both languages say the same things, and nothing is empty', () => {
  assert.deepEqual(paths(WORDS.en), paths(WORDS.fr))
  assert.deepEqual(Object.keys(errorsFor('en')), Object.keys(errorsFor('fr')))
  for (const lang of ['en', 'fr']) for (const text of texts(WORDS[lang])) assert.match(text, /^[^"]+$/)
})

test('nothing French is left in the English texts', () => {
  const said = [...texts(WORDS.en), ...Object.values(errorsFor('en'))].join('\n')
  assert.doesNotMatch(said, /[àâçéèêëîïôùûœ]|\b(ton|une|est|dans|pas|adresse|corbeille)\b/i)
})

test('the site has a page per language, and the front door speaks English', () => {
  assert.deepEqual(Object.keys(pages).sort(), ['en.html', 'fr.html', 'index.html'])
  assert.equal(pages['index.html'], pages['en.html'])
  for (const lang of ['en', 'fr']) {
    const page = pages[`${lang}.html`]
    assert.doesNotMatch(page, /\{\{|undefined/)
    assert.match(page, new RegExp(`<html lang="${lang}">`))
    assert.match(page, new RegExp(`<link rel="canonical" href="https://sweepmymac.vercel.app/${lang}">`))
    assert.match(page, new RegExp(`<a href="/${lang}"[^>]*aria-current="page"`))
    assert.equal(page.match(/aria-current="page"/g).length, 1)
    assert.match(page, /https:\/\/blood-lang\.org/)
  }
})

test('every file that a page names is there', () => {
  for (const page of Object.values(pages)) {
    const named = [...page.matchAll(/(?:src|href)="(\/[^"]+\.\w+)"/g)].map((found) => found[1])
    const shots = [...page.matchAll(/data-shot="([^"]+)"/g)].map((found) => `/img/${found[1]}.webp`)
    const shared = [...page.matchAll(/content="https:\/\/sweepmymac\.vercel\.app(\/img[^"]+)"/g)].map((found) => found[1])
    assert.equal(shots.length, 3)
    assert.equal(shared.length, 1)
    for (const file of [...named, ...shots, ...shared]) assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)), file)
  }
})

test('a word that does not exist stops the build', () => {
  assert.equal(fill('<p>{{a.b}}</p>', { a: { b: 'x' } }), '<p>x</p>')
  assert.throws(() => fill('{{a.c}}', { a: { b: 'x' } }), /a\.c/)
  assert.throws(() => fill('{{a}}', { a: { b: 'x' } }), /a/)
})
