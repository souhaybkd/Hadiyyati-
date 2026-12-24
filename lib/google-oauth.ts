// Server-only: Google sign-in on our own domain, so Google's account chooser
// names hadiyyati.me rather than the Supabase project host.
export const GOOGLE_OAUTH_COOKIE = 'google_oauth'
export const GOOGLE_OAUTH_COOKIE_PATH = '/auth/google'
export const GOOGLE_CALLBACK_PATH = '/auth/google/callback'

/** Null until both variables are set; sign-in then uses Supabase's redirect. */
export function getGoogleOAuthConfig() {
  // Tolerate an ID pasted as a link (http://<id>/), which Google rejects
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim().replace(/^https?:\/\/|\/+$/g, '')
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
  return clientId && clientSecret ? { clientId, clientSecret } : null
}
