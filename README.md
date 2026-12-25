# First48

First48 tracks early-career software roles in India from discovery through referral and application. The default sample workspace runs without provider accounts and saves changes in the current browser.

## Run locally

```powershell
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:3000. Use **Continue with Google** for a private account and live openings, or explore the sample workspace immediately.

## Live configuration

The production target is a Vercel Next.js project imported from GitHub. The managed Sites preview predates Google sign-in.

- Set the Supabase URL and publishable key locally and in Vercel. Apply the Supabase migrations once per project. Enable Google in Supabase Auth with a Google OAuth web client ID and secret. In Google Cloud, add `https://<project-ref>.supabase.co/auth/v1/callback` as the authorized redirect URI. In Supabase Auth URL Configuration, use the Vercel production site URL and allow `<app-url>/auth/callback` and `http://localhost:3000/auth/callback`.
- This project uses Supabase Cron and the `first48-scheduler` Edge Function. Production polls the Stripe, Databricks, and Rubrik boards every 15 minutes and checks notifications every five minutes. The first successful sync establishes each board’s baseline. For another project, apply the managed-scheduler migration, deploy the Edge Function, then run `supabase/schedule.sql` with its function URL.
- Set `APP_URL` to the deployed website URL, plus `BREVO_API_KEY` and a verified `BREVO_SENDER_EMAIL`, in the Edge Function’s secrets. With these settings, queued notifications can be sent. Brevo sends opening alerts, referral-action notices, and deadline reminders. Google sign-in works independently of Brevo. The hosted app’s `/api/brevo` accepts delivery events with the configured `BREVO_WEBHOOK_TOKEN` bearer token. Review outbox rows marked `uncertain` or left in `sending` against Brevo before retrying.
- Inngest is an alternative scheduler. To use it, disable both First48 Cron jobs, set `FIRST48_SCHEDULER=inngest`, set the server-only service-role key and Inngest keys, then register `/api/inngest`.
- Import LinkedIn’s `Connections.csv` or add a contact, then verify school and company tenure. Use LinkedIn to send the prepared draft and record the outcome. Follow the employer posting or referral invite to submit and confirm the application in First48. Direct LinkedIn and employer actions require approved provider access.

## Checks

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

The browser suite uses local Chrome and verifies sample workspace flows with controlled API responses.

Run `npm.cmd run test:stripe` to simulate a new Stripe India opening, repeat the check, and verify a single email request against a fake provider. The test uses in-memory fixtures and makes no production writes or email sends.
