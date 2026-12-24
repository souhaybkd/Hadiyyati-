import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getPostSignInPath } from '@/lib/auth-redirect'
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_OAUTH_COOKIE_PATH,
  getGoogleOAuthConfig,
} from '@/lib/google-oauth'
import { createSupabaseServerClient } from '@/lib/supabase-server'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url)
  const fail = (reason: string, detail?: unknown) => {
    console.error(`Google sign-in failed: ${reason}`, detail ?? '')
    return NextResponse.redirect(`${origin}/auth/auth-code-error`)
  }

  // The state, nonce and verifier are single use
  const cookieStore = await cookies()
  const [state, nonce, verifier] = (cookieStore.get(GOOGLE_OAUTH_COOKIE)?.value ?? '').split('.')
  cookieStore.set(GOOGLE_OAUTH_COOKIE, '', { path: GOOGLE_OAUTH_COOKIE_PATH, maxAge: 0 })

  const config = getGoogleOAuthConfig()
  if (!config) return fail('GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is not set')
  if (!state || !nonce || !verifier || searchParams.get('state') !== state) {
    return fail('state mismatch or expired')
  }

  const googleError = searchParams.get('error')
  if (googleError === 'access_denied') return NextResponse.redirect(`${origin}/auth`)

  const code = searchParams.get('code')
  if (googleError || !code) return fail('no code returned', googleError)

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: `${origin}${GOOGLE_CALLBACK_PATH}`,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    const tokens = await tokenResponse.json()
    if (!tokenResponse.ok || !tokens.id_token) return fail('token exchange', tokens.error)

    const supabase = await createSupabaseServerClient()
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: tokens.id_token,
      access_token: tokens.access_token,
      nonce,
    })
    if (error) return fail('Supabase rejected the ID token', error.message)

    return NextResponse.redirect(`${origin}${await getPostSignInPath(supabase, '/dashboard')}`)
  } catch (error) {
    return fail('unexpected error', error)
  }
}
