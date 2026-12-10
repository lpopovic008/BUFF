// contact: a message from Settings → Contact us, to the app's inbox. A Supabase Edge Function (Deno) — deployed with
// the others (see .github/workflows/supabase-functions.yml); setting it up is in docs/contact.md.
//
// POST { message } — from anyone, signed in or not (supabase-js's functions.invoke sends the app's publishable key, and
// a signed-in sender's token, whose email the reply goes to). Every message is kept in public.suggestions (Table
// Editor → suggestions), and, once the RESEND_API_KEY secret is set, emailed to CONTACT_TO (contact@commish.win unless
// set) from CONTACT_FROM (an address on a domain verified with Resend) — so nothing's lost before email's set up.
//
// "Verify JWT" off: a sender needn't be signed in.

import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?commish\.win$/, /^https:\/\/lpopovic008\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^capacitor:\/\/localhost$/];
const SITE_ORIGIN = (Deno.env.get("SITE_ORIGIN") ?? "").replace(/\/+$/, "");
/** The longest a message can be (characters) — as the form (src/lib/support.ts) and the table hold it to. */
const MAX = 2000;

function cors(origin: string | null): Record<string, string> {
  const ok = origin && (ALLOWED_ORIGINS.some((o) => o.test(origin)) || (SITE_ORIGIN !== "" && origin === SITE_ORIGIN));
  return {
    "Access-Control-Allow-Origin": ok ? origin : "https://commish.win",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    Vary: "Origin",
  };
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get("Origin")), "Content-Type": "application/json" };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  let message = "";
  try {
    const body = await req.json();
    message = typeof body?.message === "string" ? body.message.trim().slice(0, MAX) : "";
  } catch {
    // Not JSON: no message.
  }
  if (!message) return reply({ error: "No message" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Who sent it, if they're signed in: their id kept with it, and their email to reply to.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = who?.user ?? null;

  const { error: storing } = await admin.from("suggestions").insert({ body: message, user_id: user?.id ?? null });

  let emailed = false;
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("CONTACT_FROM");
  if (key && from) {
    const first = message.split("\n")[0].slice(0, 60);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [Deno.env.get("CONTACT_TO") || "contact@commish.win"],
        subject: `Commish: ${first}`,
        text: `${message}\n\n— ${user?.email ?? "not signed in"}`,
        ...(user?.email ? { reply_to: user.email } : {}),
      }),
    }).catch(() => null);
    emailed = Boolean(res?.ok);
  }

  if (storing && !emailed) return reply({ error: "Couldn't send it" }, 500);
  return reply({ sent: true, emailed });
});
