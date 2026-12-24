// Vocal Remover Worker backend: sign-in (Google), contact storage, checkout.
// The separation tool itself never touches this: audio stays in the browser.

const SESSION_COOKIE = "vr_session";
const STATE_COOKIE = "vr_oauth_state";
const SESSION_TTL = 30 * 24 * 60 * 60; // 30 days, seconds
const CONTACT_LIMIT = 25;
const CONTACT_WINDOW = 60 * 60; // one hour, seconds

const PLANS = [
  { id: "free", name: "Free", monthly_usd: 0, yearly_usd: null, files: "50 MB per file, 1 song per job" },
  { id: "pro", name: "Pro", monthly_usd: 7.5, yearly_usd: 75, files: "500 MB per file, 5 songs per job" },
  { id: "studio", name: "Studio", monthly_usd: 15, yearly_usd: 150, files: "2 GB per file, 20 songs per job" },
];

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

const isBrowser = (request) => {
  const mode = (request.headers.get("sec-fetch-mode") ?? "").toLowerCase();
  if (mode) return mode !== "cors" && mode !== "no-cors" ? true : false;
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("text/html");
};

const humanPage = (request, env, title, body, status = 503) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — Vocal Remover</title>` +
    `<meta name="robots" content="noindex"><body style="font-family:system-ui,sans-serif;max-width:34rem;margin:12vh auto 0;padding:0 20px;line-height:1.6;color:#f4edf4;background:#17121a">` +
    `<p style="margin:0 0 8px"><a href="/" style="color:#f24fa0">&larr; Vocal Remover</a></p><h1 style="font-size:1.4rem">${title}</h1><p>${body}</p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } },
  );

const cookieValue = (request, name) => {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
};

const cookieHeader = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

const randomId = (bytes = 24) => {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const siteOrigin = (request, env) => {
  const url = new URL(request.url);
  const base = env.NEXT_PUBLIC_SITE_URL;
  if (base && !url.hostname.endsWith("workers.dev")) return url.origin;
  try { return new URL(base).origin; } catch { return url.origin; }
};

const clientIp = (request) =>
  request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";

// --- Google sign-in ------------------------------------------------------

const googleConfigured = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

async function authConfig(_request, env) {
  return json({ sign_in_ready: googleConfigured(env) });
}

async function authStart(request, env) {
  if (!googleConfigured(env)) {
    if (isBrowser(request)) {
      return new Response(null, { status: 302, headers: { Location: "/?sign_in=google_auth_not_configured" } });
    }
    return json({ error: "google_auth_not_configured" }, 409);
  }
  const state = randomId(16);
  const origin = siteOrigin(request, env);
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  return new Response(null, {
    status: 302,
    headers: { Location: auth.toString(), "Set-Cookie": cookieHeader(STATE_COOKIE, state, 600) },
  });
}

function decodeIdToken(idToken) {
  try {
    const payload = idToken.split(".")[1];
    return JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
  } catch { return null; }
}

async function authCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== cookieValue(request, STATE_COOKIE)) {
    return Response.redirect(`${siteOrigin(request, env)}/?sign_in=state_mismatch`, 302);
  }
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${siteOrigin(request, env)}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) return Response.redirect(`${siteOrigin(request, env)}/?sign_in=token_exchange_failed`, 302);
  const token = await tokenResponse.json();
  const claims = decodeIdToken(token.id_token);
  if (!claims?.sub || !claims?.email) return Response.redirect(`${siteOrigin(request, env)}/?sign_in=token_exchange_failed`, 302);
  const sid = randomId();
  const expires = Math.floor(Date.now() / 1000) + SESSION_TTL;
  await env.DB.prepare(
    "INSERT INTO sessions (id, google_sub, email, expires_at) VALUES (?, ?, ?, ?) " +
    "ON CONFLICT(id) DO UPDATE SET google_sub = excluded.google_sub, email = excluded.email, expires_at = excluded.expires_at",
  ).bind(sid, claims.sub, claims.email, expires).run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(Math.floor(Date.now() / 1000)).run();
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${siteOrigin(request, env)}/`,
      "Set-Cookie": `${cookieHeader(SESSION_COOKIE, sid, SESSION_TTL)}, ${cookieHeader(STATE_COOKIE, "", 0)}`,
    },
  });
}

async function authLogout(request, env) {
  const sid = cookieValue(request, SESSION_COOKIE);
  if (sid) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
  return new Response(null, {
    status: 302,
    headers: { Location: `${siteOrigin(request, env)}/`, "Set-Cookie": cookieHeader(SESSION_COOKIE, "", 0) },
  });
}

async function authMe(request, env) {
  const sid = cookieValue(request, SESSION_COOKIE);
  if (!sid) return json({ error: "not_signed_in" }, 401);
  const now = Math.floor(Date.now() / 1000);
  const session = await env.DB.prepare("SELECT google_sub, email, expires_at FROM sessions WHERE id = ? AND expires_at >= ?")
    .bind(sid, now).first();
  if (!session) return json({ error: "not_signed_in" }, 401);
  const sub = await env.DB.prepare(
    "SELECT plan, billing_period FROM subscriptions WHERE user_google_sub = ? AND status = 'active' ORDER BY rowid DESC LIMIT 1",
  ).bind(session.google_sub).first();
  return json({ signed_in: true, email: session.email, plan: sub?.plan ?? "free", billing_period: sub?.billing_period ?? null });
}

// --- Contact -------------------------------------------------------------

async function contactSave(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let fields = {};
  const type = request.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) fields = await request.json();
    else fields = Object.fromEntries((await request.formData()).entries());
  } catch { return json({ error: "invalid_input" }, 400); }
  const email = String(fields.email ?? "").trim();
  const message = String(fields.message ?? "").trim();
  const name = String(fields.name ?? "").trim();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (!valid || !message || message.length > 5000 || name.length > 200) return json({ error: "invalid_input" }, 400);
  const now = Math.floor(Date.now() / 1000);
  const ip = clientIp(request);
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE created_at > ? AND payload LIKE ?",
  ).bind(now - CONTACT_WINDOW, `%"ip":"${ip}"%`).first();
  if ((recent?.n ?? 0) >= CONTACT_LIMIT) return json({ error: "rate_limited" }, 429);
  await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)").bind(
    randomId(), "/api/_site/contact", JSON.stringify({ name: name || null, email, message, ip }), now,
  ).run();
  return json({ ok: true, stored: true });
}

// Aggregate task events: accept the kit's single {name, path, props, sid}; store no identifiers.
async function eventSave(request, env) {
  let data;
  try { data = await request.json(); } catch { return json({ error: "invalid_input" }, 400); }
  const name = String(data?.name ?? "").slice(0, 64);
  const path = String(data?.path ?? "/").slice(0, 512);
  if (!name) return json({ error: "invalid_input" }, 400);
  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (name, path, props, created_at) VALUES (?, ?, ?, ?)").bind(
      name, path, JSON.stringify(data?.props ?? {}), now,
    ).run();
  } catch {
    // Aggregate events must never break a page: report accepted without storage.
    return json({ ok: true, stored: false });
  }
  return json({ ok: true });
}

// --- Payments ------------------------------------------------------------

const stripeKey = (env) => {
  const live = env.PAYMENT_SECRET_KEY;
  if (live) return { key: live, mode: live.startsWith("sk_live_") || live.startsWith("rk_live_") ? "live" : "test" };
  return null;
};

async function payStatus(_request, env) {
  const stripe = stripeKey(env);
  return json({ ready: Boolean(stripe), keysBound: Boolean(stripe), mode: stripe?.mode ?? "setup", project: env.SHIPSITE_PROJECT_ID ?? null });
}

async function payPlans(_request, env) {
  return json({
    project: env.SHIPSITE_PROJECT_ID ?? null,
    products: PLANS.filter((plan) => plan.monthly_usd > 0).map((plan) => ({
      id: plan.id, monthly_usd: plan.monthly_usd, yearly_usd: plan.yearly_usd, files: plan.files,
    })),
    connected: Boolean(stripeKey(env)),
  });
}

async function payCheckoutPost(request, env) {
  const sid = cookieValue(request, SESSION_COOKIE);
  if (!sid) return json({ error: "not_signed_in" }, 401);
  const stripe = stripeKey(env);
  if (!stripe) return json({ error: "payment_not_connected" }, 503);
  let body = {};
  try { body = await request.json(); } catch { return json({ error: "invalid_plan" }, 400); }
  const plan = PLANS.find((p) => p.id === body.plan && p.monthly_usd > 0);
  const period = body.billing_period === "yearly" ? "yearly" : "monthly";
  if (!plan) return json({ error: "invalid_plan" }, 400);
  const priceEnvName = `PAYMENT_PRICE_${plan.id.toUpperCase()}_${period.toUpperCase()}`;
  const priceId = env[priceEnvName];
  if (!priceId) return json({ error: "payment_not_connected" }, 503);
  const origin = siteOrigin(request, env);
  const form = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": "1",
    success_url: `${origin}/api/pay/return?order={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pricing/`,
    client_reference_id: sid,
    "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID ?? "",
    "metadata[shipsite_tier_id]": plan.id,
    "metadata[billing_period]": period,
  });
  const created = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${stripe.key}`, "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!created.ok) return json({ error: "checkout_failed" }, 502);
  const session = await created.json();
  await env.DB.prepare("INSERT INTO subscriptions (id, user_google_sub, plan, billing_period, provider_customer_id, provider_subscription_id, status) VALUES (?, ?, ?, ?, NULL, ?, 'pending')")
    .bind(session.id, sid, plan.id, period, session.subscription ?? null).run();
  return json({ checkout_url: session.url });
}

async function payCheckoutGet(request, env) {
  if (isBrowser(request)) {
    return humanPage(request, env, "Checkout",
      stripeKey(env)
        ? "Start a plan from the <a href=\"/pricing/\" style=\"color:#f24fa0\">pricing page</a>: pick a plan and its billing period there."
        : "Paid plans are not open yet. The free separation tool below works fully without one.",
      stripeKey(env) ? 200 : 503);
  }
  return json({ error: "checkout_requires_post" }, 403);
}

async function payReturn(request, env) {
  const url = new URL(request.url);
  const order = url.searchParams.get("order") ?? "";
  const stripe = stripeKey(env);
  if (!stripe || !order) return humanPage(request, env, "Payment status", "We could not look this order up. Nothing was charged unless you completed checkout.", 400);
  const session = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(order)}`, {
    headers: { authorization: `Bearer ${stripe.key}` },
  });
  if (!session.ok) return humanPage(request, env, "Payment status", "We could not look this order up. Nothing was charged unless you completed checkout.", 400);
  const data = await session.json();
  if (data.payment_status === "paid" && data.metadata?.shipsite_project_id === (env.SHIPSITE_PROJECT_ID ?? "")) {
    await env.DB.prepare(
      "UPDATE subscriptions SET status = 'active', provider_customer_id = ?, provider_subscription_id = ? WHERE id = ? AND status = 'pending'",
    ).bind(data.customer ?? null, data.subscription ?? null, order).run();
  }
  return Response.redirect(`${siteOrigin(request, env)}/pricing/?paid=1`, 302);
}

async function payWebhook(request, env) {
  const raw = await request.text();
  const secret = env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return json({ received: true });
  const signature = request.headers.get("stripe-signature") ?? "";
  const parts = Object.fromEntries(signature.split(",").map((p) => p.split("=")));
  const expected = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
    .then((key) => crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.t}.${raw}`)));
  const digest = [...new Uint8Array(expected)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (digest !== parts.v1) return json({ error: "bad_signature" }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "bad_payload" }, 400); }
  const type = event.type ?? "";
  const object = event.data?.object ?? {};
  if (type.startsWith("checkout.session.completed") || type.startsWith("checkout.session.async_payment_succeeded")) {
    if (object.metadata?.shipsite_project_id === (env.SHIPSITE_PROJECT_ID ?? "")) {
      await env.DB.prepare("UPDATE subscriptions SET status = 'active', provider_customer_id = ?, provider_subscription_id = ? WHERE id = ? AND status = 'pending'")
        .bind(object.customer ?? null, object.subscription ?? null, object.id ?? "").run();
    }
  } else if (type.startsWith("customer.subscription.deleted")) {
    await env.DB.prepare("UPDATE subscriptions SET status = 'canceled' WHERE provider_subscription_id = ?").bind(object.id ?? "").run();
  }
  return json({ received: true });
}

async function payPortal(request, env) {
  if (isBrowser(request) && !cookieValue(request, SESSION_COOKIE)) {
    return Response.redirect(`${siteOrigin(request, env)}/?sign_in=required`, 302);
  }
  if (!stripeKey(env)) return humanPage(request, env, "Manage plan", "Paid plans are not open yet, so there is nothing to manage.", 503);
  const sid = cookieValue(request, SESSION_COOKIE);
  if (!sid) return json({ error: "not_signed_in" }, 401);
  const stripe = stripeKey(env);
  const session = await env.DB.prepare("SELECT provider_customer_id FROM sessions s LEFT JOIN subscriptions b ON b.user_google_sub = s.google_sub WHERE s.id = ? AND b.provider_customer_id IS NOT NULL ORDER BY b.rowid DESC LIMIT 1")
    .bind(sid).first();
  if (!session?.provider_customer_id) return humanPage(request, env, "Manage plan", "No active subscription was found on this account.", 404);
  const form = new URLSearchParams({ customer: session.provider_customer_id, return_url: `${siteOrigin(request, env)}/pricing/` });
  const created = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST", headers: { authorization: `Bearer ${stripe.key}`, "content-type": "application/x-www-form-urlencoded" }, body: form,
  });
  if (!created.ok) return humanPage(request, env, "Manage plan", "The billing portal could not be opened. Please try again later.", 502);
  return Response.redirect((await created.json()).url, 302);
}

export async function handleApi(request, env, _ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();
  try {
    if (path === "/api/auth/config" && method === "GET") return await authConfig(request, env);
    if (path === "/api/auth/google/start" && method === "GET") return await authStart(request, env);
    if (path === "/api/auth/google/callback" && method === "GET") return await authCallback(request, env);
    if (path === "/api/auth/google/logout") return await authLogout(request, env);
    if (path === "/api/auth/me" && method === "GET") return await authMe(request, env);
    if (path === "/api/_site/contact") return await contactSave(request, env);
    if (path === "/api/_site/events" && method === "POST") return await eventSave(request, env);
    if (path === "/api/pay/status" && method === "GET") return await payStatus(request, env);
    if (path === "/api/pay/plan" && method === "GET") return await payPlans(request, env);
    if (path === "/api/pay/checkout" && method === "POST") return await payCheckoutPost(request, env);
    if (path === "/api/pay/checkout" && method === "GET") return await payCheckoutGet(request, env);
    if (path === "/api/pay/return" && method === "GET") return await payReturn(request, env);
    if (path === "/api/pay/webhook" && method === "POST") return await payWebhook(request, env);
    if (path === "/api/pay/portal" && method === "GET") return await payPortal(request, env);
    return json({ error: "not_found" }, 404);
  } catch (error) {
    console.error("api-error", path, error?.message ?? error);
    if (path.startsWith("/api/pay/")) return json({ error: "payment_not_connected" }, 503);
    return json({ error: "server_error" }, 500);
  }
}
