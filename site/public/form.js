import { WORDS } from './words.js'

const $ = (id) => document.getElementById(id)
const lang = document.documentElement.lang
const said = WORDS[lang].form
let mode = 'get'

// An iPhone says "like Mac OS X". An iPad says "Macintosh", but has a touch screen.
const onMac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2

function say(text, bad = false) {
  $('say').textContent = text
  $('say').classList.toggle('bad', bad)
  $('email').setAttribute('aria-invalid', String(bad))
}

function show(next) {
  mode = next
  const words = said[mode]
  $('ask').textContent = words.ask
  $('send').textContent = words.send
  $('leave').textContent = words.other
  $('done').hidden = true
  $('get').hidden = mode === 'get' && !onMac
  $('elsewhere').hidden = !$('get').hidden
  say(words.say)
}

async function send(path, body) {
  const answer = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'accept-language': lang }, body: JSON.stringify(body) })
  if (answer.ok) return answer
  const reply = await answer.json().catch(() => null)
  if (typeof reply?.error === 'string') throw new Error(reply.error)
  throw new Error(answer.status === 429 ? said.slow : said.silent)
}

function save(file) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'Sweep.zip'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

$('get').addEventListener('submit', async (event) => {
  event.preventDefault()
  if ($('send').disabled) return
  const asked = mode
  if (!$('email').value.trim() || !$('email').checkValidity()) {
    say(said.incomplete, true)
    $('email').focus()
    return
  }
  const words = said[asked]
  $('send').disabled = true
  $('leave').disabled = true
  $('send').textContent = words.busy
  try {
    const answer = await send(words.path, Object.fromEntries(new FormData($('get'))))
    if (asked === 'leave') {
      $('email').value = ''
      say(said.gone)
    } else {
      save(await answer.blob())
      $('get').hidden = true
      $('done').hidden = false
      $('done').focus({ preventScroll: true })
      dispatchEvent(new Event('sweep:party'))
    }
  } catch (error) {
    say(error instanceof TypeError ? said.silent : error.message, true)
  } finally {
    $('send').disabled = false
    $('leave').disabled = false
    $('send').textContent = words.send
  }
})

$('leave').addEventListener('click', () => {
  show(mode === 'get' ? 'leave' : 'get')
  if (!$('get').hidden) $('email').focus()
})

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href)
    $('copy').textContent = said.copied
  } catch {
    $('copy').textContent = location.host
  }
})

for (const tab of document.querySelectorAll('.tabs button')) {
  tab.addEventListener('click', () => {
    for (const other of document.querySelectorAll('.tabs button')) other.setAttribute('aria-pressed', String(other === tab))
    $('shot').src = `/img/${tab.dataset.shot}.webp`
    $('shot').alt = tab.dataset.alt
    $('caption').textContent = tab.dataset.text
  })
}

show('get')
