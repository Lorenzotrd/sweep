const wordAt = (words, path) => path.split('.').reduce((tree, key) => tree?.[key], words)

/** Puts the words in the holes of the template: `{{done.title}}`. */
export const fill = (template, words) => template.replace(/\{\{([\w.]+)\}\}/g, (_, path) => {
  const word = wordAt(words, path)
  if (typeof word !== 'string') throw new Error(`No such word: ${path}`)
  return word
})

const markCurrent = (page, lang) => page.replace(`<a href="/${lang}"`, '$& aria-current="page"')

/** One page per language. The front door is the English one, and vercel.json sends French readers to theirs. */
export function allPages(template, words) {
  const pages = Object.fromEntries(Object.entries(words).map(([lang, said]) => [`${lang}.html`, markCurrent(fill(template, said), lang)]))
  return { ...pages, 'index.html': pages['en.html'] }
}
