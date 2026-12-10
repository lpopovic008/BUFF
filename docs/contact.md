# Contact us (Settings)

Settings → Contact us sends each message to the `contact` Supabase Edge Function (`supabase/functions/contact`). It:

1. keeps every message in the `suggestions` table (Supabase dashboard → Table Editor → suggestions), with the
   sender's account if they're signed in, and
2. emails it to contact@commish.win once email is set up below. The reply-to is the sender's email when they're
   signed in.

If the function can't be reached (not deployed yet, or offline), Send opens the sender's own email app instead, with the
message filled in.

## Setting up the email

1. Make a free account at resend.com.
2. In Resend → Domains, add `commish.win`, and add the DNS records it shows at your domain's registrar. Wait for
   Resend to mark the domain verified.
3. In Resend → API Keys, create a key with "Sending access".
4. In the Supabase dashboard → Edge Functions → Secrets, add:
   - `RESEND_API_KEY`: the key from step 3. Enter it only here, never in the code or a chat.
   - `CONTACT_FROM`: who the emails come from, an address on the verified domain, e.g.
     `Commish <app@commish.win>`.
   - `CONTACT_TO` (optional): where they go. Without it, they go to contact@commish.win.
5. Deploy the function: GitHub → Actions → "Deploy Supabase functions" → Run workflow.

Until steps 1–4 are done, messages are still kept in the `suggestions` table. Nothing is lost.
