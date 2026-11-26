# Reliable Contact

If a user hasn't marked a scheduled dose as taken within a delay they choose
(30 min to 6 h), Panacea sends one SMS to a contact they nominate. It runs on the
server from a scheduler, so it works with the browser closed and the user signed out.

## How it fits the existing app

Nothing parallel was added for dose tracking. A dose is identified exactly as it
already is: `dose_logs (schedule_id, scheduled_time)`, with times built from
`schedule_times` in India time. A dose counts as unmarked unless its `dose_logs`
row is `taken` (or `skipped`, which the existing reminder job also treats as handled).
Rows the app marks `missed` after 2 hours are still unmarked, so they still escalate.

```
scheduler (every minute)
   -> POST /api/cron/escalations            (Bearer CRON_SECRET)
        1. retry temporary failures, recover abandoned attempts
        2. find doses whose (scheduled time + delay) has passed
        3. skip if taken/skipped; claim the dose (unique row) ; re-check settings + dose; send
        4. poll TextBee for sent/delivered/failed
TextBee --webhook--> POST /api/textbee/webhook   (HMAC verified; triggers step 4)
```

Rules enforced in `lib/reliable-contact/processor.ts` (all covered by tests):

- No alert unless the feature is on, a valid number is saved and consent is confirmed.
- No alert before `scheduled time + delay`, so never for future doses.
- Current settings are read at send time, so a changed delay or number, or turning
  the feature off, applies to anything not yet sent.
- One alert per dose, guaranteed by `unique (schedule_id, scheduled_time)`; overlapping
  or repeated scheduler runs cannot double-send.
- Doses scheduled before the feature was switched on are ignored, so enabling it
  doesn't text anyone about the morning's doses.
- Alerts more than 2 hours past their deadline are dropped (scheduler outage) rather
  than sent late and confusing.
- Dates are evaluated in the user's time zone for yesterday and today, so a 23:00 dose
  with a 3 h delay escalates correctly at 02:00 the next day.

### Delivery states

`pending` (claimed) -> `queued` (accepted by TextBee, **not** delivery) -> `sent` ->
`delivered`; or `retry` -> ... ; `failed`; `cancelled` (nothing sent because the dose
was marked, or the feature turned off, in time).

Temporary failures (HTTP 429, 5xx, network/timeout) retry up to 4 attempts, waiting
2, 5, then 15 minutes. After a timeout or 5xx, TextBee may already have the message, so
before retrying Panacea asks TextBee whether an identical message was already accepted
and adopts it instead of sending again. Permanent failures (HTTP 400/401/403/404) are
not retried. A failure reported by the phone is recorded and not resent automatically.

## Files

Created:

| Path | Purpose |
| --- | --- |
| `supabase/migrations/20261101000000_reliable_contact.sql` | Tables, constraints, indexes, RLS, triggers |
| `supabase/migrations/20261101000100_reliable_contact_cron.sql` | Optional Supabase `pg_cron` schedule |
| `lib/reliable-contact/processor.ts` | Escalation logic (storage and SMS injected) |
| `lib/reliable-contact/textbee.ts` | TextBee client |
| `lib/reliable-contact/supabase-store.ts` | Supabase implementation of the store |
| `lib/reliable-contact/{phone,time,constants,security,runtime}.ts` | Validation, time zones, options, HMAC, wiring |
| `lib/reliable-contact/reliable-contact.test.ts`, `test-helpers.ts` | 62 automated tests, fake SMS |
| `app/api/cron/escalations/route.ts` | Scheduler endpoint |
| `app/api/textbee/webhook/route.ts` | Delivery-status webhook |
| `app/api/reliable-contact/route.ts` | Settings GET/PUT (authenticated, validated) |
| `app/reliable-contact/page.tsx`, `components/reliable-contact/reliable-contact-form.tsx` | UI |
| `.env.example`, `vitest.config.mts`, `docs/reliable-contact.md` | Config and docs |

Modified: `components/dashboard/workspace-sidebar.tsx` (nav link), `.gitignore`
(allow `.env.example`), `package.json` / `pnpm-lock.yaml` (`vitest`, `test` script).

## Setup

### 1. Database

Open Supabase -> SQL Editor, paste and run
`supabase/migrations/20261101000000_reliable_contact.sql` (safe to re-run), or use
`supabase db push` if you use the CLI.

The migration assumes `schedules.id` and `medicines.id` are `uuid`. If the foreign
keys error with a type mismatch, change those two columns' types in the migration to
match your tables.

### 2. Environment variables

See `.env.example`. New ones: `TEXTBEE_API_KEY`, `TEXTBEE_DEVICE_ID` (optional),
`TEXTBEE_WEBHOOK_SECRET`, `TEXTBEE_BASE_URL` (optional). `SUPABASE_SERVICE_ROLE_KEY`
and `CRON_SECRET` are already used by the reminder job. Add them in your host
(for example Vercel -> Settings -> Environment Variables) and redeploy.
None may use the `NEXT_PUBLIC_` prefix, and none are ever sent to the browser.

### 3. TextBee

1. Create an account at https://textbee.dev.
2. Install the TextBee Android app on a phone with a SIM that can send SMS, sign in
   (or scan the QR code on the dashboard) and grant the SMS permission.
3. In the dashboard, create an API key -> `TEXTBEE_API_KEY`.
4. Copy the device's ID from the dashboard -> `TEXTBEE_DEVICE_ID` (optional if it is
   your only device).
5. The phone must stay on, online and signed in. TextBee accepting a request does not
   mean the SMS has gone out.

### 4. Scheduler

The escalation job must be called about once a minute:
`POST https://<your-domain>/api/cron/escalations` with header
`Authorization: Bearer <CRON_SECRET>`. Use whatever already triggers
`/api/cron/reminders`, or:

- **Supabase:** enable `pg_cron` and `pg_net`, store the URL and secret in Vault, and run
  `supabase/migrations/20261101000100_reliable_contact_cron.sql`.
- **Vercel Cron:** the route also accepts `GET`, which is what Vercel Cron sends.
- **cron-job.org / GitHub Actions:** any HTTP POST every minute with the header above.

Check it with:

```bash
curl -X POST https://<your-domain>/api/cron/escalations -H "Authorization: Bearer $CRON_SECRET"
# {"success":true,"evaluated":0,"attempted":0,"accepted":0,...}
```

### 5. Webhook (optional but recommended)

Status polling already happens on every scheduler run, so the webhook only makes
status updates quicker. In the TextBee dashboard -> Webhooks, add:

- URL: `https://<your-production-domain>/api/textbee/webhook`
- Events: `MESSAGE_SENT`, `MESSAGE_DELIVERED`, `MESSAGE_FAILED`, `SMS_STATUS_UPDATED`
- Signing secret: any random string of 20+ characters; put the same value in
  `TEXTBEE_WEBHOOK_SECRET`.

Requests are accepted only when `X-Signature` equals the HMAC-SHA256 hex digest of the
raw body. TextBee does not publish a payload schema for status events, so the payload
is not trusted for data: a verified event just makes Panacea re-check in-flight
messages against TextBee's own API.

## Testing

```bash
pnpm install
pnpm test        # 62 tests, fake SMS provider, no network
pnpm typecheck
```

The automated tests cover: feature off; taken before the deadline; untaken after it;
disabled or dose marked between claim and send; delay/number changes; several
medicines and times; repeated and overlapping scheduler runs; phone validation;
TextBee temporary, permanent, ambiguous and exhausted failures; crash recovery;
delivery states; two users kept apart; time zones, midnight and DST; the message text;
and webhook signatures.

Not covered by automated tests (do these once by hand):

1. Save settings in the UI, reload the page, confirm they persist. Try `12345` and see the error.
2. Sign in as a second account and confirm you cannot see the first account's contact or messages.
3. Add a dose a few minutes in the past with a 30-minute delay and a number you control,
   close the browser, run the `curl` above, and confirm the SMS arrives and the history
   shows Sent/Delivered.
4. Mark the dose as taken first and confirm no SMS.

## Security notes

- TextBee credentials and the service-role key exist only in server environment variables.
- Row Level Security: users can read and write only their own settings, and read only
  their own alert history. Only the server (service role) writes alerts.
- Settings are validated on the server (phone to E.164, delay from the allowed list,
  name length). The database re-checks them with constraints.
- Enabling requires confirming that the contact agreed. Changing the number clears that
  confirmation. Logs never contain the API key or the message text.

## Limitations

- The UI doesn't expose a time zone, because the rest of the app is India-time throughout.
  The column and logic support others, so adding a picker later is small.
- Delivery depends on the Android phone running TextBee being on and online. Carrier
  charges, SMS limits and TextBee plan limits apply; check your plan.
- Failures reported by the phone are recorded, not resent, to avoid duplicate alerts to a
  worried contact. A failed alert is shown in the user's message history.
- Panacea can say only that a dose hasn't been marked, not that it was missed; the SMS
  says so. It is not an emergency service.
