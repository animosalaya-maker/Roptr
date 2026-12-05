// Languages: the app is written in Arabic; English and Turkish come from dictionaries keyed by the
// Arabic text. Every text on the page (also text added later) is swapped automatically; code that
// draws text itself (canvas, confirm boxes) calls t(). Numbers are kept as they are.
export const LANGS = [['ar', 'عربي'], ['tr', 'Türkçe'], ['en', 'English']];
const KEY = 'roptr.lang';
function pick() {
  try { const s = localStorage.getItem(KEY); if (LANGS.some(l => l[0] === s)) return s; } catch {}
  const n = (navigator.language || 'ar').toLowerCase();
  return n.startsWith('tr') ? 'tr' : n.startsWith('ar') ? 'ar' : 'en';
}
export const lang = typeof location !== 'undefined' && location.pathname.includes('/admin/') ? 'ar' : pick();
export function setLang(l) { try { localStorage.setItem(KEY, l); } catch {} location.reload(); }

let dict = null;
const AR = /[؀-ۿ]/;
const SEP = /(\s*(?:[0-9٠-٩]+(?:[.,:][0-9]+)*[%KM]?|#|[·:!?؟،,()\/|—–\-+×=•…«»"\u2066-\u2069\u200E\u200F]|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}])\s*)/u;
const norm = s => s.replace(/[0-9٠-٩]+(?:[.,:][0-9]+)*/g, '#');

// longest known phrase first, word by word (for names built from parts)
function byWords(s) {
  const w = s.split(/\s+/), out = [];
  for (let i = 0; i < w.length;) {
    let j = w.length, hit = null;
    for (; j > i; j--) { const k = w.slice(i, j).join(' '); if (dict[k] != null) { hit = dict[k]; break; } }
    if (hit == null) return null;
    out.push(hit); i = j;
  }
  return out.join(' ');
}
function tr(s) {
  if (!dict || !s || !AR.test(s)) return s;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0], core = s.trim();
  if (dict[core] != null) return lead + dict[core] + trail;
  // the same text with other numbers in it
  const n = norm(core);
  if (n !== core && dict[n] != null) { const nums = core.match(/[0-9٠-٩]+(?:[.,:][0-9]+)*/g); let i = 0; return lead + dict[n].replace(/#/g, () => nums[i++] ?? '') + trail; }
  // piece by piece, keeping numbers, emoji and marks
  const parts = core.split(SEP);
  if (parts.length > 1) return lead + parts.map(p => (AR.test(p) ? (dict[p.trim()] != null ? p.replace(p.trim(), dict[p.trim()]) : tr(p)) : p)).join('') + trail;
  const w = byWords(core); if (w != null) return lead + w + trail;
  if (missing) missing.add(core);
  return s;
}
export const t = s => tr(String(s));
const missing = typeof location !== 'undefined' && /[?&]i18n=debug/.test(location.search) || globalThis.__i18nDebug ? (globalThis.__i18nMissing = new Set()) : null;

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tip'];
function walk(root) {
  if (root.nodeType === 3) { const v = root.nodeValue; if (AR.test(v)) { const n = tr(v); if (n !== v) root.nodeValue = n; } return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  if (root.nodeType === 1) { if (root.closest?.('[data-noi18n],script,style,textarea')) return; for (const a of ATTRS) { const v = root.getAttribute(a); if (v && AR.test(v)) root.setAttribute(a, tr(v)); } }
  const it = document.createTreeWalker(root, 5, { acceptNode: n => n.nodeType === 1 ? (n.matches('script,style,textarea,[data-noi18n]') ? 2 : 1) : 1 });
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === 3) { const v = n.nodeValue; if (AR.test(v)) { const x = tr(v); if (x !== v) n.nodeValue = x; } }
    else for (const a of ATTRS) { const v = n.getAttribute(a); if (v && AR.test(v)) n.setAttribute(a, tr(v)); }
  }
}
export function translatePage() {
  walk(document.body); if (AR.test(document.title)) document.title = tr(document.title);
  new MutationObserver(ms => { for (const m of ms) {
    if ((m.target.nodeType === 3 ? m.target.parentElement : m.target)?.closest?.('[data-noi18n]')) continue;
    if (m.type === 'characterData') { const v = m.target.nodeValue; if (AR.test(v)) { const x = tr(v); if (x !== v) m.target.nodeValue = x; } }
    else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName); if (v && AR.test(v)) m.target.setAttribute(m.attributeName, tr(v)); }
    else for (const n of m.addedNodes) walk(n);
  } }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

// load the dictionary before anything else draws (top-level await holds the importing modules)
if (typeof document !== 'undefined') {
  const html = document.documentElement;
  html.lang = lang; html.dir = lang === 'ar' ? 'rtl' : 'ltr'; html.classList.add('lang-' + lang);
  if (lang !== 'ar') {
    try { dict = (await import(`./lang/${lang}.js`)).default; } catch (e) { console.warn('i18n', e); }
    if (dict) {
      if (document.body) translatePage(); else addEventListener('DOMContentLoaded', translatePage);
      // text that never touches the page: boxes, shares and text drawn on canvases
      for (const k of ['confirm', 'alert']) { const f = window[k]; window[k] = m => f.call(window, tr(String(m ?? ''))); }
      if (navigator.share) { const f = navigator.share.bind(navigator); navigator.share = d => f({ ...d, text: d?.text && tr(d.text), title: d?.title && tr(d.title) }); }
      const C = CanvasRenderingContext2D.prototype;
      for (const k of ['fillText', 'strokeText', 'measureText']) { const f = C[k]; C[k] = function (s, ...a) { return f.call(this, tr(String(s)), ...a); }; }
    }
  }
}
