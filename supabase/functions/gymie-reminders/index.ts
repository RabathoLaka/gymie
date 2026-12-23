import { createClient } from 'npm:@supabase/supabase-js@2.121.0'
import webpush from 'npm:web-push@3.6.7'
import { timingSafeEqual } from 'node:crypto'

const secret = Deno.env.get('GYMIE_CRON_SECRET') ?? ''
const encoder = new TextEncoder()
const recipient = /^https:\/\/(web\.push\.apple\.com\/|fcm\.googleapis\.com\/(fcm\/send\/|wp\/)|updates\.push\.services\.mozilla\.com\/wpush\/v[0-9]+\/)[A-Za-z0-9_=:.-]+$/

Deno.serve(async req => {
  const supplied = encoder.encode(req.headers.get('x-gymie-cron') ?? '')
  const expected = encoder.encode(secret)
  if (req.method !== 'POST' || expected.length < 32 || supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)) return new Response(null, { status: 403 })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } })
  const vapidDetails = {
    publicKey: Deno.env.get('VAPID_PUBLIC_KEY')!,
    privateKey: Deno.env.get('VAPID_PRIVATE_KEY')!,
    subject: Deno.env.get('VAPID_SUBJECT')!
  }
  webpush.setVapidDetails(vapidDetails.subject, vapidDetails.publicKey, vapidDetails.privateKey)
  const { data, error } = await db.rpc('gymie_claim_reminders')
  if (error || !data) return new Response(null, { status: 503 })
  let failed = 0
  for (const row of data) {
    try {
      const endpoint: string = row.endpoint
      if (!recipient.test(endpoint) || new URL(endpoint).href !== endpoint) throw Error('Invalid endpoint')
      const details = webpush.generateRequestDetails({
        endpoint, keys: { p256dh: row.p256dh, auth: row.auth_key }
      }, 'workout', { TTL: 300, vapidDetails })
      const headers = new Headers(details.headers)
      headers.delete('Content-Length')
      const result = await fetch(endpoint, {
        method: 'POST', headers, body: new Uint8Array(details.body), redirect: 'error',
        signal: AbortSignal.timeout(8000)
      })
      await result.body?.cancel()
      if (result.status === 404 || result.status === 410) {
        const { error } = await db.from('gymie_duo_push').delete().eq('user_id',row.user_id).eq('endpoint',endpoint)
        if (error) failed++
      } else if (!result.ok) failed++
    } catch { failed++ }
  }
  return Response.json({ claimed: data.length, failed }, { status: failed ? 502 : 200 })
})
