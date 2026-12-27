import { cleanEmail } from './email.js'

const BIGGEST_BODY = 2000
const RETRY = 'Petit souci de notre côté. Réessaie dans une minute.'

class Refused extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const answer = (status, error = null) => Response.json({ success: !error, data: null, error }, { status, headers: { 'cache-control': 'no-store' } })

async function readEmail(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Refused(415, 'Format non reconnu.')
  const text = await request.text()
  if (text.length > BIGGEST_BODY) throw new Refused(400, 'Demande trop longue.')
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new Refused(400, 'Demande illisible.')
  }
  // People never see the field `site`. Robots fill it.
  if (body?.site) throw new Refused(400, 'Demande refusée.')
  const email = cleanEmail(body?.email)
  if (!email) throw new Refused(400, 'Cette adresse a l’air incomplète. Vérifie-la.')
  return email
}

const hideAddresses = (text) => text.replace(/[^\s/"]+(@|%40)[^\s/",]+/gi, '[email]')

const guarded = (work, log) => async (request) => {
  try {
    return await work(request)
  } catch (error) {
    if (error instanceof Refused) return answer(error.status, error.message)
    log('site error', error.constructor.name, error.code ?? '', hideAddresses(error.message))
    return answer(503, RETRY)
  }
}

/** Keeps the address, then sends the app. */
export const downloadHandler = ({ store, readZip, domainExists, now, log }) => guarded(async (request) => {
  const email = await readEmail(request)
  if (!(await domainExists(email.split('@')[1]))) throw new Refused(400, 'Ce domaine n’existe pas. Vérifie ce qui suit le @.')
  const zip = await readZip()
  await store.keep(email, { at: now().toISOString() })
  return new Response(zip, {
    headers: {
      'content-type': 'application/zip', 'content-length': String(zip.length),
      'content-disposition': 'attachment; filename="Sweep.zip"', 'cache-control': 'no-store',
    },
  })
}, log)

/** Takes an address off the list. The answer never tells whether it was there. */
export const forgetHandler = ({ store, log }) => guarded(async (request) => {
  await store.forget(await readEmail(request))
  return answer(200)
}, log)
