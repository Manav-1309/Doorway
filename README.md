# First48

Early-career software roles can close before applicants see them. First48 brings supported India openings, application timing, and manual referral follow-ups into one workspace.

[Open the live site](https://doorway-nu.vercel.app)

## Screenshots

| Dashboard | Referral workspace |
| --- | --- |
| _Placeholder for the openings and countdown view_ | _Placeholder for an outreach batch and draft_ |

## Architecture

```mermaid
flowchart LR
    Browser --> Web["Next.js on Vercel"]
    Web --> Auth["Supabase Auth with Google"]
    Web --> DB["Supabase Postgres"]
    Cron["Supabase Cron"] --> Worker["First48 Edge Function"]
    Worker --> Boards["Public job boards"]
    Worker --> DB
    Worker --> Brevo["Brevo transactional API"]
```

## Setup

1. Install Node.js and npm. From the repository root, run `npm ci` and `npm run dev`. Open [localhost:3000](http://localhost:3000) for the sample workspace. It saves changes in the current browser.
2. For a hosted workspace, import [Manav-1309/Doorway](https://github.com/Manav-1309/Doorway) in Vercel, apply the [Supabase migrations](supabase/migrations), and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel. Use [.env.example](.env.example) as the template for local settings.
3. Enable Google in Supabase Auth with a Google OAuth web client. In Google Cloud, allow `https://<project-ref>.supabase.co/auth/v1/callback`. In Supabase, set the Site URL to your deployment and allow its `/auth/callback` path and `http://localhost:3000/auth/callback` for local development. Redeploy after setting the Vercel variables.
4. For scheduled checks, deploy `first48-scheduler` from the repository root with `supabase functions deploy first48-scheduler --project-ref <project-ref> --no-verify-jwt`. Cron authenticates with a dedicated Vault token checked by the function. Replace the project reference in [schedule.sql](supabase/schedule.sql) and run it in the Supabase SQL Editor. Follow the [Brevo setup guide](BREVO_SETUP.md) for email.

## Security and limitations

- Supabase row-level security scopes workspace reads and writes to the signed-in owner. Brevo credentials and the Supabase service-role key belong on the server. The browser uses the Supabase publishable key.
- Opening coverage depends on supported public boards. The first successful check establishes a baseline. The 48-hour timer uses the posting date or first-seen time, shortened by an earlier employer deadline when available.
- Referral drafts use imported contacts. Users send messages, record replies, and submit applications themselves. First48 tests the 12-hour next batch and the stop after the first yes.
- Tests cover the Google sign-in handoff and a simulated Stripe check through a single email request. Live Google account completion and inbox delivery require separate verification.

## Checks

Run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. With Chrome installed, run `npm run test:browser` after the build.
