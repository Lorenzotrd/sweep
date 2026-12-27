const pathOf = (email) => `emails/${email}.json`

/** The list of addresses: one private file each, so that writing twice or leaving stays simple. */
export function blobStore({ put, del }) {
  return {
    keep: (email, note) => put(pathOf(email), JSON.stringify(note), { access: 'private', allowOverwrite: true, contentType: 'application/json' }),
    forget: (email) => del(pathOf(email)),
  }
}
