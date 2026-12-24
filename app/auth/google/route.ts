import { createHash, randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_OAUTH_COOKIE_PATH,
  getGoogleOAuthConfig,
} from '@/lib/google-oauth'
import { createSupabaseServerClient } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

const token = () => randomBytes(32).toString('base64url')

export async function GET(request: NextRequest) {
  const { origin, protocol } = new URL(request.url)
  const config = getGoogleOAuthConfig()

  if (!config) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || origin
    const supabase = await createSupabaseServerClient()
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${siteUrl}/auth/callback?next=/dashboard` },
    })
    return NextResponse.redirect(
      error || !data.url ? `${origin}/auth/auth-code-error` : data.url
    )
  }

  const state = token()
  const nonce = token()
  const verifier = token()

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    // Google gets the hash; Supabase hashes the raw nonce and compares.
    nonce: createHash('sha256').update(nonce).digest('hex'),
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString()

  const response = NextResponse.redirect(url)
  response.cookies.set(GOOGLE_OAUTH_COOKIE, [state, nonce, verifier].join('.'), {
    httpOnly: true,
    secure: protocol === 'https:',
    sameSite: 'lax',
    path: GOOGLE_OAUTH_COOKIE_PATH,
    maxAge: 600,
  })
  return response
}
