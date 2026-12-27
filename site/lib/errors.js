const ERRORS = {
  en: {
    retry: 'A small problem on our side. Try again in a minute.',
    format: 'Unknown format.', long: 'That request is too long.', unreadable: 'That request can’t be read.', refused: 'Request refused.',
    incomplete: 'That address looks incomplete. Please check it.',
    domain: 'That domain doesn’t exist. Check what comes after the @.',
  },
  fr: {
    retry: 'Petit souci de notre côté. Réessaie dans une minute.',
    format: 'Format non reconnu.', long: 'Demande trop longue.', unreadable: 'Demande illisible.', refused: 'Demande refusée.',
    incomplete: 'Cette adresse a l’air incomplète. Vérifie-la.',
    domain: 'Ce domaine n’existe pas. Vérifie ce qui suit le @.',
  },
}

/** The errors in French when the header `accept-language` starts with it, in English otherwise. */
export const errorsFor = (language) => /^fr\b/i.test(language ?? '') ? ERRORS.fr : ERRORS.en
