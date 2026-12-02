# Commish Pro: taking payments

Commish Pro is $5 a month. It unlocks AI-written recaps, every export theme plus exports split for group chats, and
the payouts tools (the League floor's payouts view, and the money paid out and its rules on the History page).

There are three ways to pay:

| Way | Renews by itself | Turned on | Fee on $5 (about) |
|---|---|---|---|
| Card (Stripe) | Yes | Straight away | 2.9% + 30¢ + 0.7% Billing ≈ $0.48 |
| PayPal | Yes | Straight away | ~3.5% + 49¢ ≈ $0.66 |
| Venmo business profile | No: a month at a time | By you, from Settings | 1.9% + 10¢ ≈ $0.20 |

Check each company's pricing page for today's fees.

**Nothing is locked until you switch it on.** Until the `PAY_METHODS` repository variable is set (step 6), the
Commish Pro section doesn't show and everyone keeps every feature. Set up whichever ways you want, test them, then
switch on.

The pieces, for reference:

- **Tables:** `public.subscriptions` and `public.venmo_claims`, in `supabase/schema.sql`.
- **`billing` function:** what Settings calls, in `supabase/functions/billing`.
- **`billing-webhook` function:** where Stripe and PayPal report changes, in `supabase/functions/billing-webhook`.
- **Settings section:** `src/app/(chrome)/settings/ProSection.tsx`.
- **Who counts as Pro:** the logic in `src/lib/pro.ts` and `src/lib/billing.ts`.

Your Supabase project's functions live at `https://uybcjhzfwidbetnzfxwu.supabase.co/functions/v1/`.

## 1. The tables (once)

1. In Supabase, go to **SQL Editor** and open a new query.
2. Paste in the Commish Pro part of `supabase/schema.sql`: from `create table if not exists public.subscriptions` to
   the end of the file.
3. Click **Run**.

## 2. Pro for yourself (free, for good)

1. In Supabase, go to **Authentication → Users** and copy your user's **UID**.
2. In **SQL Editor**, run this with your UID filled in:

```sql
insert into public.subscriptions (user_id, provider, status, current_period_end)
values ('YOUR-UID', 'comp', 'active', null)
on conflict (user_id) do update set provider = 'comp', status = 'active', current_period_end = null;
```

The same query gives anyone else Pro for free: a co-commissioner, say.

## 3. Card payments: Stripe

Do all of this in **test mode** first (the toggle at the top of the Stripe dashboard).

1. **Product:** go to **Product catalog → Add product**. Name it "Commish Pro", choose **Recurring**, $5.00,
   **Monthly**, and save. Copy the price's id (`price_…`).
2. **Customer portal:** go to **Settings → Billing → Customer portal**. Turn on **Cancel subscriptions** (at the end of
   the period) and **Update payment methods**, then save. The portal is what Settings' "Card & invoices" opens.
3. **Webhook:** go to **Developers → Webhooks → Add endpoint**.
   - **URL:** `https://uybcjhzfwidbetnzfxwu.supabase.co/functions/v1/billing-webhook?provider=stripe`
   - **Events:**
     - `checkout.session.completed`
     - `customer.subscription.created`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
     - `invoice.paid`
     - `invoice.payment_failed`

   Save it, then copy its **Signing secret** (`whsec_…`).
4. **Secret key:** go to **Developers → API keys** and copy the **Secret key** (`sk_test_…`).
5. **Supabase secrets:** in Supabase, go to **Edge Functions → Secrets** and add:
   - `STRIPE_SECRET_KEY`: the secret key from step 4
   - `STRIPE_PRICE_ID`: the price id from step 1
   - `STRIPE_WEBHOOK_SECRET`: the signing secret from step 3

## 4. PayPal

Use **Sandbox** first.

1. **App:** at developer.paypal.com, go to **Apps & Credentials** and create an app. Copy its **Client ID** and
   **Secret**.
2. **Plan:** in your PayPal business account, go to **Pay & Get Paid → Subscriptions → Create plan**.
   - Product: "Commish Pro"
   - Price: $5.00, every 1 month, no end

   Copy the plan's id (`P-…`). For sandbox, create the plan while logged in to your sandbox business account.
3. **Webhook:** in the app's settings, add a webhook.
   - **URL:** `https://uybcjhzfwidbetnzfxwu.supabase.co/functions/v1/billing-webhook?provider=paypal`
   - **Events:**
     - `BILLING.SUBSCRIPTION.ACTIVATED`
     - `BILLING.SUBSCRIPTION.RE-ACTIVATED`
     - `BILLING.SUBSCRIPTION.UPDATED`
     - `BILLING.SUBSCRIPTION.CANCELLED`
     - `BILLING.SUBSCRIPTION.SUSPENDED`
     - `BILLING.SUBSCRIPTION.EXPIRED`
     - `PAYMENT.SALE.COMPLETED`

   Copy the webhook's **ID**.
4. **Supabase secrets:** add these under **Edge Functions → Secrets**:
   - `PAYPAL_CLIENT_ID`: the app's client id
   - `PAYPAL_CLIENT_SECRET`: the app's secret
   - `PAYPAL_PLAN_ID`: the plan's id
   - `PAYPAL_WEBHOOK_ID`: the webhook's id
   - `PAYPAL_ENV`: `sandbox` while testing. Delete it once you go live.
5. **Repository variables:** on GitHub, go to **Settings → Secrets and variables → Actions → Variables** and add
   `PAYPAL_CLIENT_ID` and `PAYPAL_PLAN_ID`. These are the same values as above. They're public, because PayPal's
   button needs them in the page.

## 5. Venmo business profile

1. **Your handle:** add a Supabase secret `VENMO_HANDLE` with your business profile's handle, with or without the @.
2. **Who approves payments:** add a Supabase secret `ADMIN_USER_IDS` with your Supabase UID (from step 2). Separate
   several with commas.

How it works:

1. A subscriber taps **Pay $5 with Venmo** in Settings. Venmo opens with your handle, $5 and a code like
   `COMMISH-7F3KQ` already in the note.
2. When the payment arrives, open Settings → Commish Pro (signed in as yourself). Under **Venmo payments to turn on**,
   tap **Paid — turn on** next to that code, or type the code in.
3. That gives the subscriber a month of Pro. A month paid ahead adds on to the end of the one they have.

Venmo doesn't renew by itself, so subscribers who pay this way pay again each month.

## 6. Deploy and switch on

1. **Deploy the functions:** on GitHub, go to **Actions → Deploy Supabase functions → Run workflow**. This deploys
   `billing` and `billing-webhook` along with the others.
2. **Switch on:** add the repository variable `PAY_METHODS` with the ways you've set up, in the order you want them
   shown. For example: `stripe,paypal,venmo`, or just `venmo`.
3. **Rebuild the site:** push anything to `main`, or re-run the latest **Deploy** workflow.

Once the site's rebuilt:

- the Commish Pro section shows in Settings;
- the Pro features lock for everyone without Pro;
- your own comp from step 2 keeps them open for you.

## 7. Testing

- **Stripe test mode:**
  - Card `4242 4242 4242 4242`, any future date, any CVC.
  - Check that Settings says **Renews …** within a few seconds of coming back.
  - Then try **Cancel subscription**: it should say **Pro until …**.
  - Then try **Keep my subscription**.
- **PayPal sandbox:** subscribe with a sandbox *personal* account from developer.paypal.com → Sandbox accounts.
- **Venmo:** pay the $5 from another account, or just approve the code yourself, to see the month turn on.

## 8. Going live

- **Stripe:**
  1. Switch Stripe to live mode.
  2. Make the product, webhook and portal settings again there.
  3. Replace the three `STRIPE_*` secrets with the live ones.
- **PayPal:**
  1. Make the app, plan and webhook again under **Live**.
  2. Replace the `PAYPAL_*` secrets, and delete `PAYPAL_ENV`.
  3. Update the two repository variables.
- **Sales tax:** Stripe doesn't collect sales tax unless you turn on Stripe Tax. Check what your state asks of a $5
  digital subscription.

## Worth knowing

- **Cancelling is one tap.** Settings → Commish Pro → **Cancel subscription**, then confirm. Renewal stops, and Pro
  lasts to the end of what's been paid for. With a card, **Keep my subscription** takes it back.
- **A failed renewal isn't an instant lock-out.** If a card or PayPal renewal fails, Pro stays on for a week while the
  processor retries. Settings asks the subscriber to update their card.
- **In the iPhone app**, there's no buying. Settings offers **Subscribe on the website**, which keeps Apple's 15% out of
  it. A subscription bought on the website works in the app too, because both use the same account.
- **The AI recap gate is in the app only.** The AI recap server (the FastAPI backend on Render) doesn't check Pro
  itself yet: the gate is the app's button. Someone determined could call that server directly. Checking the
  caller's Supabase session there too is a small follow-up.
