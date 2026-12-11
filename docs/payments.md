# Commish Pro: taking payments

Commish Pro is $5 a month. It unlocks AI-written recaps, every export theme plus exports split for group chats, and
the payouts tools (the League floor's payouts view, and the money paid out and its rules on the History page).

There are two ways to pay, each renewing by itself until it's cancelled:

| Way | Fee on $5 (about) |
|---|---|
| Card (Stripe) | 2.9% + 30¢ + 0.7% Billing ≈ $0.48 |
| PayPal | ~3.5% + 49¢ ≈ $0.66 |

Check each company's pricing page for today's fees.

**Nothing is locked until you switch it on.** Until the `PAY_METHODS` repository variable is set (step 5), the
Commish Pro section doesn't show and everyone keeps every feature. Set up whichever ways you want, test them, then
switch on.

The pieces, for reference:

- **Table:** `public.subscriptions`, in `supabase/schema.sql`.
- **`billing` function:** what Settings calls, in `supabase/functions/billing`.
- **`billing-webhook` function:** where Stripe and PayPal report changes, in `supabase/functions/billing-webhook`.
- **Settings section:** `src/app/(chrome)/settings/ProSection.tsx`.
- **Who counts as Pro:** the logic in `src/lib/pro.ts` and `src/lib/billing.ts`.

Your Supabase project's functions live at `https://uybcjhzfwidbetnzfxwu.supabase.co/functions/v1/`.

## 1. The table (once)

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
     - `charge.refunded`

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
     - `PAYMENT.SALE.REFUNDED`
     - `PAYMENT.CAPTURE.REFUNDED` (a Season or Lifetime Pass refunded)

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
6. **Free week (optional):** first-time subscribers get 7 days free. By card that needs nothing from you: Stripe's
   checkout adds it. PayPal needs a second plan with the trial built in.
   - In PayPal, **Pay & Get Paid → Subscriptions → Create plan**, the same product, with a **free trial** of
     **7 days**, then $5.00 every month. Copy its id (`P-…`).
   - Add it as the Supabase secret `PAYPAL_TRIAL_PLAN_ID` and the repository variable `PAYPAL_TRIAL_PLAN_ID`.

   Without it, first-timers paying with PayPal start at $5 straight away (the pop-up says so), and the free week is
   by card only.

7. **Passes:** besides monthly, the pop-up sells a **Season Pass** ($20 once, Pro to the end of the coming February:
   bought from March on, next February's; in January or February, this one's) and a **Lifetime Pass** ($100 once, Pro
   for good). Nothing to set up for either: the billing function sets the price itself, by card (Stripe Checkout) and
   with PayPal (a one-time order). Prices live in `PASS_PRICES`, in `src/lib/pro.ts` and
   `supabase/functions/_shared/billing.ts` (keep the two the same). Someone on monthly who's still renewing cancels
   first, then buys a pass.

## 5. Deploy and switch on

1. **Deploy the functions:** on GitHub, go to **Actions → Deploy Supabase functions → Run workflow**. This deploys
   `billing` and `billing-webhook` along with the others.
2. **Switch on:** add the repository variable `PAY_METHODS` with the ways you've set up, in the order you want them
   shown. For example: `stripe,paypal`, or just `stripe`.
3. **Rebuild the site:** push anything to `main`, or re-run the latest **Deploy** workflow.

Once the site's rebuilt:

- the Commish Pro section shows in Settings;
- the Pro features lock for everyone without Pro;
- your own comp from step 2 keeps them open for you.

## 6. Testing

- **Stripe test mode:**
  - Card `4242 4242 4242 4242`, any future date, any CVC.
  - Check that Settings says **Renews …** within a few seconds of coming back.
  - Then try **Cancel subscription**: it should say **Pro until …**.
  - Then try **Keep my subscription**.
- **PayPal sandbox:** subscribe with a sandbox *personal* account from developer.paypal.com → Sandbox accounts.

## 7. Going live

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
- **The free week is for first-timers.** Anyone who has ever had Pro (paid, comped, refunded or cancelled) goes
  straight to $5. Cancelling during the free week costs nothing, and Pro lasts to the end of the week. In Stripe,
  **Settings → Billing → Subscriptions and emails** can email a reminder before a trial ends.
- **A refund ends Pro right away.** Refund a Pro payment in Stripe or PayPal and the subscription is cancelled there
  and then (it won't renew), and Pro ends at once — not at the end of the month it had paid for. This needs the
  `charge.refunded` (Stripe) and `PAYMENT.SALE.REFUNDED` (PayPal) webhook events above. To keep someone on Pro after
  refunding them, give them a comp (step 2).
- **A failed renewal isn't an instant lock-out.** If a card or PayPal renewal fails, Pro stays on for a week while the
  processor retries. Settings asks the subscriber to update their card.
- **In the iPhone app**, there's no buying. Settings offers **Subscribe on the website**, which keeps Apple's 15% out of
  it. A subscription bought on the website works in the app too, because both use the same account.
- **The AI recap gate is in the app only.** The AI recap server (the FastAPI backend on Render) doesn't check Pro
  itself yet: the gate is the app's button. Someone determined could call that server directly. Checking the
  caller's Supabase session there too is a small follow-up.
