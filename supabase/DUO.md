# Private partner sync

Off by default. V14 offers this minimal pair board as an alternative to Firebase household sync. Setting `VITE_HOUSEHOLD_SERVER=true` disables this board completely. Use a dedicated Supabase project with no existing permissive Storage policies. The app needs only `duo.sql` for partner sync. The older `schema.sql` is unused. Keep the site on a trusted HTTPS origin. Never commit passwords, service role keys, VAPID private keys or cron secrets.

1. Disable public sign ups. Provision two confirmed email and password users in Supabase Auth. Run `supabase/duo.sql` once in the SQL editor.
2. Assign the two Auth user UUIDs in the SQL editor. Each user has one slot. Never recycle a pair ID when changing partners.

```sql
with pair as (select gen_random_uuid() as id)
insert into public.gymie_duo_members (user_id, pair_id, slot)
select '<first-auth-uuid>'::uuid, id, 'male' from pair
union all
select '<second-auth-uuid>'::uuid, id, 'female' from pair;
```

3. In an untracked `.env.local`, set `VITE_DUO_URL` to the HTTPS project URL without a trailing slash and `VITE_DUO_PUBLISHABLE_KEY` to its `sb_publishable_…` key. Both values become public in the browser build. Leave `VITE_HOUSEHOLD_SERVER` unset. Run `npm run build` and redeploy. If using a CSP allow the pinned SDK from cdn.jsdelivr.net, HTTPS and WebSocket connections to this project and blob images.
4. On each phone choose its assigned profile. Open **Progress → Private partner sync → Connect**. Signing in shares weekly pair points, workout count and total kg. Pair points use the v13 cap of 900 each week from Monday in Johannesburg. Each workout is worth 100 and each trail 50. The shared board uses these aggregate totals separately from the on-device leaderboard. The active phone is the source of truth for that profile. Signing in on another device replaces those totals. Switching profiles or reloading signs out. Check that both phones see each other's scores, including changes after a completed workout.
5. **Share a local photo → Share with partner** publishes a selected local photo and caption. Only the 12 newest shared photos are displayed. Older files remain in private Storage until removed. **Unshare** hides the image and removes its caption before deleting the file. Check Storage for orphaned objects after interrupted uploads or failed clean up. Before unpairing clear the corresponding Storage folder using the Storage API or dashboard, then remove both membership rows. The associated database records cascade. Existing downloaded copies cannot be revoked.

# Optional iPhone workout notifications

Use a Home Screen installation on iOS 16.4 or newer. [Apple Web Push guidance](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/). The schedule uses South African time and excludes the selected rest days. Each signed-in profile can have one receiving phone.

1. Run `supabase/push.sql` once after `duo.sql`. Enable Supabase Cron, Vault and pg_net. Generate VAPID keys with `npx web-push@3.6.7 generate-vapid-keys`. Set only the public key in `VITE_DUO_VAPID_PUBLIC_KEY` in `.env.local` and rebuild.
2. In Edge Function secrets set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a monitored mailto URI) and `GYMIE_CRON_SECRET` (a new random secret of at least 32 bytes). Save the same cron secret in Vault as `gymie_cron_secret`. The function requires the server environment variables `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. In the linked project deploy with `supabase functions deploy gymie-reminders --no-verify-jwt`. The function checks the private scheduler header on every request. Run the following once after replacing the project reference. This runs every minute. Check project quotas before enabling.

```sql
select cron.schedule('gymie-workout-reminders','* * * * *',$$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/gymie-reminders',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-gymie-cron',(select decrypted_secret from vault.decrypted_secrets where name='gymie_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
$$);
```

4. Redeploy Gymie and connect the profile in **Progress → Private partner sync**. In **Workout notifications**, select your training days and up to eight times, press **Apply push schedule** and allow notifications. Check delivery with the app closed and verify tapping the notification opens Gymie. Reapply after changing times or rest days. The last applied schedule continues after sign out. **Stop on this phone** unsubscribes immediately. If signed out, expired endpoints are removed when the push provider returns 404 or 410. A replacement device supersedes the old subscription on the next successful apply.
5. Monitor Cron and Edge Function logs. Jobs claim each due minute once. Failures are counted without logging sensitive endpoints. Late deliveries and automatic retries are intentionally omitted. To pause all sends, run `select cron.unschedule('gymie-workout-reminders');`.

[Supabase scheduled functions](https://supabase.com/docs/guides/functions/schedule-functions) · [Storage access control](https://supabase.com/docs/guides/storage/security/access-control) · [Realtime access](https://supabase.com/docs/guides/realtime/postgres-changes)
