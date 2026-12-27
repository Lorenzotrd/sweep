const $ = (id) => document.getElementById(id)
const WORDS = {
  get: { path: '/api/download', ask: 'Ton email, et c’est parti', send: 'Télécharger', busy: 'Une seconde…', say: 'Gratuit, pour Mac avec puce Apple et macOS 15 ou plus. On garde ton email pour te prévenir des nouvelles versions, rien d’autre.', other: 'Me retirer de la liste' },
  leave: { path: '/api/forget', ask: 'L’adresse à retirer', send: 'Me retirer', busy: 'Une seconde…', say: 'On efface ton adresse tout de suite.', other: 'Revenir au téléchargement' },
}
const NO_ANSWER = 'Pas de réponse. Vérifie ta connexion et réessaie.'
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
  const words = WORDS[mode]
  $('ask').textContent = words.ask
  $('send').textContent = words.send
  $('leave').textContent = words.other
  $('done').hidden = true
  $('get').hidden = mode === 'get' && !onMac
  $('elsewhere').hidden = !$('get').hidden
  say(words.say)
}

async function send(path, body) {
  const answer = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (answer.ok) return answer
  const said = await answer.json().catch(() => null)
  if (typeof said?.error === 'string') throw new Error(said.error)
  throw new Error(answer.status === 429 ? 'Doucement. Réessaie dans une minute.' : NO_ANSWER)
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
    say('Écris une adresse complète, comme lea@exemple.fr.', true)
    $('email').focus()
    return
  }
  const words = WORDS[asked]
  $('send').disabled = true
  $('leave').disabled = true
  $('send').textContent = words.busy
  try {
    const answer = await send(words.path, Object.fromEntries(new FormData($('get'))))
    if (asked === 'leave') {
      $('email').value = ''
      say('C’est fait, ton adresse est effacée.')
    } else {
      save(await answer.blob())
      $('get').hidden = true
      $('done').hidden = false
      $('done').focus({ preventScroll: true })
      dispatchEvent(new Event('sweep:party'))
    }
  } catch (error) {
    say(error instanceof TypeError ? NO_ANSWER : error.message, true)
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
    $('copy').textContent = 'Lien copié'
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
