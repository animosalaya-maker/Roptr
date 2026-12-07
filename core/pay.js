// Buying with real money. Inside the Android app it goes through Google Play (the store's own
// payment sheet); on the website it goes through Stripe's payment page. The server checks every
// payment with Google or Stripe before the item is given.
import { api } from './profile.js';

const PLAY = 'https://play.google.com/billing', APP = 'roptr.app';
// opened from the Android app (its first page comes from the app; remembered for the next pages)
try { if (document.referrer.startsWith('android-app://') || new URLSearchParams(location.search).get('src') === 'app') localStorage.setItem(APP, '1'); } catch (e) {}
export const inApp = () => { try { return localStorage.getItem(APP) === '1'; } catch (e) { return false; } };
const hasPlay = () => 'getDigitalGoodsService' in window;

let cfg = null;
export async function payConfig() {
  if (!cfg) try { cfg = await (await fetch(new URL('../api/pay/config', import.meta.url))).json(); } catch (e) { cfg = {}; }
  return cfg;
}
// can this device buy right now? (the shop shows «قريباً» when not)
export async function canBuy() { const c = await payConfig(); return inApp() ? !!(c.play && hasPlay()) : !!c.stripe; }

// returns 'ok' (bought), 'away' (went to the payment page), 'soon' (not open yet), 'cancel' or 'fail'
export async function buy(sku, back = location.pathname) {
  const c = await payConfig();
  if (inApp()) {
    if (!c.play || !hasPlay()) return 'soon';   // inside the app only the store's own payment is allowed
    try {
      const req = new PaymentRequest([{ supportedMethods: PLAY, data: { sku } }], { total: { label: 'Roptr', amount: { currency: 'USD', value: '0' } } });
      const r = await req.show();
      try { await api('pay/play', 'POST', { sku, token: r.details.purchaseToken }); await r.complete('success'); return 'ok'; }
      catch (e) { await r.complete('fail'); return 'fail'; }
    } catch (e) { return 'cancel'; }
  }
  if (!c.stripe) return 'soon';
  try { const r = await api('pay/stripe', 'POST', { sku, back }); location.href = r.url; return 'away'; } catch (e) { return 'fail'; }
}
// back from Stripe's page: ask the server to check it (gives the item if it is paid). Returns the sku, false, or null
export async function afterReturn() {
  const q = new URLSearchParams(location.search), id = q.get('paid'); if (!id) return null;
  q.delete('paid'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : ''));
  try { const r = await api('pay/stripe/check?id=' + encodeURIComponent(id)); return r.paid ? r.sku : false; } catch (e) { return false; }
}
// in the app: purchases the server has not heard of yet (the app closed mid-payment, a new phone) are sent again
export async function restore() {
  if (!inApp() || !hasPlay() || !(await payConfig()).play) return 0;
  try {
    const s = await window.getDigitalGoodsService(PLAY); let n = 0;
    for (const p of await s.listPurchases()) { try { await api('pay/play', 'POST', { sku: p.itemId, token: p.purchaseToken }); n++; } catch (e) {} }
    return n;
  } catch (e) { return 0; }
}
