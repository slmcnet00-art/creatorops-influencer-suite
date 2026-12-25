// The Gmail grant (gmail.send refresh token) belongs to the CreatorOps user who connected it.
// It is stored with that user's id and is never handed to a different signed-in user.
export const GMAIL_AUTH_STORE_KEY = 'creatorops.gmailAuth.v1'

export function gmailAuthForUser(auth, userId) {
  if (!auth || typeof auth !== 'object') return null
  if (!userId) return auth // local mode without sign-in
  return auth.userId === userId ? auth : null
}

export function readGmailAuth(storage) {
  try {
    return JSON.parse(storage.getItem(GMAIL_AUTH_STORE_KEY) || 'null')
  } catch {
    return null
  }
}

export function writeGmailAuth(storage, auth, userId) {
  const bound = { ...auth, userId: userId || auth?.userId || '' }
  storage.setItem(GMAIL_AUTH_STORE_KEY, JSON.stringify(bound))
  return bound
}

export function clearGmailAuth(storage) {
  storage.removeItem(GMAIL_AUTH_STORE_KEY)
}
