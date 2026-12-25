# Set up Brevo email for First48

These steps use the Supabase Edge Function that sends First48 alerts. Google sign-in is configured separately in Supabase Auth.

## 1. Verify a sender in Brevo

1. In Brevo, open **Settings → Senders, Domains & Dedicated IPs → Senders**.
2. Select **Add a sender**. Enter `First48` as the display name and an address you control as the sender. Complete the verification Brevo requests.
3. If Brevo asks you to authenticate the sender's domain, open **Domains**, add the DNS records Brevo provides, and wait until the domain is authenticated. Keep the exact verified sender address for the next section.

## 2. Create the Brevo API key

1. Open your account menu and go to **SMTP & API → API Keys**.
2. Select **Generate a new API key**, name it `First48 production`, and generate it.
3. Copy the key when Brevo displays it and save it in a password manager. First48 uses a Brevo API key for HTTPS requests. Keep the key out of GitHub, chat, and environment variables prefixed with `NEXT_PUBLIC_`.

## 3. Add the key to First48

1. Open the Supabase project used by [the live app](https://doorway-nu.vercel.app). Go to **Edge Functions → Secrets**.
2. Add these three project secrets.

   | Name | Value |
   | --- | --- |
   | `BREVO_API_KEY` | The key you generated in Brevo |
   | `BREVO_SENDER_EMAIL` | The exact email address verified in Brevo |
   | `APP_URL` | `https://doorway-nu.vercel.app` |

3. Save the secrets. Supabase makes updated secrets available to the deployed function without a Vercel redeploy.
4. In **Integrations → Cron**, confirm `first48-refresh-feeds` and `first48-queue-and-deliver` are active. If they are missing, finish the scheduler setup in the [README](README.md#setup).

## 4. Verify delivery

1. From the repo, run `npm run test:stripe`. It simulates a new matching Stripe opening and verifies one email request across repeated checks. It uses a fake provider and sends no email.
2. Sign in on the live site with Google, enable email alerts in **Settings**, and create an active Stripe watch that matches the roles you want. Allow the feed to establish its baseline. The next eligible new opening can produce an alert, and the notifications job checks about every five minutes.
3. After an eligible alert, check `first48_outbox` in the Supabase Table Editor for the alert's `status` and `provider_id`. `sent` means Brevo accepted the request. Check **Transactional → Logs** in Brevo for the recipient and subject, then verify the message in your inbox or spam folder.
4. If delivery reports `configured: false`, check the secret names and make sure they were added to the production Supabase project. If it reports `providerRejected: true`, verify the key is active and Brevo allows requests from the worker. For rows marked `uncertain` or stuck in `sending`, check Brevo logs before retrying to avoid duplicate mail.

[Brevo API key management](https://help.brevo.com/hc/en-us/articles/209467485-Create-and-manage-your-API-keys) · [Brevo transactional email API](https://developers.brevo.com/reference/sendtransacemail)
