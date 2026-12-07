// Real-money purchases. Two ways in, both turned on only by settings on the server (never in the code):
//  - the website: Stripe Checkout. STRIPE_SECRET_KEY, and STRIPE_WEBHOOK_SECRET for Stripe's messages.
//  - the Android app: Google Play Billing. PLAY_SERVICE_ACCOUNT (the service account's JSON) and PLAY_PACKAGE.
// The server always checks the payment with Stripe or Google itself before giving anything.
import crypto from 'node:crypto';
import { product } from '../core/catalog.js';

const env = k => (process.env[k] || '').trim();
export const config = () => ({ stripe: !!env('STRIPE_SECRET_KEY'), play: !!(env('PLAY_SERVICE_ACCOUNT') && env('PLAY_PACKAGE')) });

// ---------------------------------------------------------------- Stripe (website)
async function stripe(path, method = 'GET', form) {
  const r = await fetch('https://api.stripe.com/v1/' + path, { method, headers: { Authorization: 'Bearer ' + env('STRIPE_SECRET_KEY'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: form ? new URLSearchParams(form).toString() : undefined });
  const j = await r.json(); if (!r.ok) throw new Error('stripe ' + (j.error?.message || r.status)); return j;
}
// a payment page for one item; the player comes back to back (the page they came from)
export async function stripeCheckout(acct, sku, origin, back) {
  const p = product(sku); if (!p) throw new Error('sku');
  const ret = new URL(back.startsWith('/') ? back : '/locker/', origin);
  ret.searchParams.set('paid', '{CHECKOUT_SESSION_ID}');
  const s = await stripe('checkout/sessions', 'POST', {
    mode: 'payment', client_reference_id: String(acct), 'metadata[sku]': sku, 'metadata[acct]': String(acct),
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(Math.round(p.usd * 100)),
    'line_items[0][price_data][product_data][name]': 'Roptr · ' + p.name,
    success_url: ret.toString().replace('%7BCHECKOUT_SESSION_ID%7D', '{CHECKOUT_SESSION_ID}'), cancel_url: new URL(back.startsWith('/') ? back : '/locker/', origin).toString(),
  });
  return s.url;
}
// asked by the page after coming back (does not wait for Stripe's message): is this session paid, and whose is it
export async function stripeSession(id) {
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) return null;
  const s = await stripe('checkout/sessions/' + id);
  return s.payment_status === 'paid' ? { acct: +s.client_reference_id, sku: s.metadata?.sku, ref: 'stripe:' + s.id, usd: (s.amount_total || 0) / 100 } : null;
}
// Stripe's own message that a payment went through: only trusted if its signature matches our secret
export function stripeEvent(raw, sig) {
  const sec = env('STRIPE_WEBHOOK_SECRET'); if (!sec || !sig) return null;
  const parts = Object.fromEntries(String(sig).split(',').map(x => x.split('=')).filter(x => x.length === 2 && x[0] !== 'v1'));
  const v1 = String(sig).split(',').filter(x => x.startsWith('v1=')).map(x => x.slice(3));
  const t = +parts.t; if (!t || Math.abs(Date.now() / 1000 - t) > 600) return null;
  const want = crypto.createHmac('sha256', sec).update(t + '.' + raw).digest('hex');
  if (!v1.some(v => v.length === want.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(want)))) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

// ---------------------------------------------------------------- Google Play (Android app)
let gTok = null;
async function googleToken() {
  if (gTok && gTok.exp > Date.now() + 60e3) return gTok.t;
  const sa = JSON.parse(env('PLAY_SERVICE_ACCOUNT')), now = Math.floor(Date.now() / 1000);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'RS256', typ: 'JWT' }), body = b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + body + '.' + sig }) });
  const j = await r.json(); if (!j.access_token) throw new Error('google token');
  gTok = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return gTok.t;
}
// checks a purchase the app made; returns the reference to record, or null if it is not a real, finished payment
export async function playVerify(sku, token) {
  if (!product(sku) || !/^[A-Za-z0-9._-]{20,600}$/.test(token)) return null;
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(env('PLAY_PACKAGE'))}/purchases/products/${encodeURIComponent(sku)}/tokens/${encodeURIComponent(token)}`;
  const h = { Authorization: 'Bearer ' + await googleToken() };
  const r = await fetch(base, { headers: h }); if (!r.ok) return null;
  const p = await r.json(); if (p.purchaseState !== 0) return null;   // 0 = paid
  if (p.acknowledgementState === 0) await fetch(base + ':acknowledge', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
  return { ref: 'play:' + (p.orderId || crypto.createHash('sha256').update(token).digest('hex')), usd: product(sku).usd };
}
