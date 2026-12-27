// Makes public/index.html, en.html and fr.html. Vercel runs this at each deployment.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { allPages } from '../lib/page.js'
import { WORDS } from '../public/words.js'

const ROOT = join(import.meta.dirname, '..')
const pages = allPages(await readFile(join(ROOT, 'pages', 'page.html'), 'utf8'), WORDS)
await Promise.all(Object.entries(pages).map(([name, page]) => writeFile(join(ROOT, 'public', name), page)))
