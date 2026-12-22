// The player's own controls: which keyboard key does what, and where the phone buttons sit (and how big).
// Saved in profile.settings (keys, pad), so they follow the account to another device.
import { save } from './profile.js';

export const ACTIONS = [
  { id: 'fwd', name: 'لقدّام', def: 'KeyW' }, { id: 'back', name: 'لورا', def: 'KeyS' },
  { id: 'left', name: 'شمال', def: 'KeyA' }, { id: 'right', name: 'يمين', def: 'KeyD' },
  { id: 'jump', name: 'نطّ', def: 'Space' }, { id: 'crouch', name: 'وطّي', def: 'KeyC' },
  { id: 'reload', name: 'عبّي', def: 'KeyR' }, { id: 'use', name: 'اركب · افتح', def: 'KeyE' },
  { id: 'chat', name: 'رسائل', def: 'KeyT' }, { id: 'board', name: 'الترتيب', def: 'Tab' },
  { id: 'voice', name: 'المايك', def: 'KeyV' },
];
const FIXED = new Set(['Escape']);   // always pauses, cannot be taken
let map = new Map();                 // the key pressed -> the default key the game listens for
// the game keeps listening for the default keys; a key the player chose is turned into the default one,
// and a default key that now belongs to nothing does nothing
export function useKeys(profile) {
  const k = profile.settings?.keys || {}; map = new Map();
  for (const a of ACTIONS) { const c = k[a.id] || a.def; map.set(c, a.def); }
  for (const a of ACTIONS) if (!map.has(a.def)) map.set(a.def, null);
  if (!map.has('KeyF')) map.set('KeyF', 'KeyE');
}
export const canon = code => map.has(code) ? map.get(code) : code;
export const keyName = c => !c ? '—' : c.startsWith('Key') ? c.slice(3) : c.startsWith('Digit') ? c.slice(5) : ({ Space: 'مسافة', Tab: 'Tab', ShiftLeft: 'Shift', ShiftRight: 'Shift R', ControlLeft: 'Ctrl', AltLeft: 'Alt', Enter: 'Enter', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps' }[c] || c);

// phone buttons: each one moved by a part of the screen (so it fits other screens) and scaled
export function usePad(profile, els) {
  const pad = profile.settings?.pad || {}, op = pad._op ?? 1;
  for (const [id, el] of Object.entries(els)) { if (!el) continue;
    const p = pad[id] || {}; el.style.transform = `translate(${(p.x || 0) * innerWidth}px,${(p.y || 0) * innerHeight}px) scale(${p.s || 1})`; el.style.transformOrigin = 'center'; el.style.opacity = op; }
}

const CSS = `.ctl{position:fixed;inset:0;z-index:60;font-family:inherit;color:#EDEAE3;direction:rtl}
.ctl .bg{position:absolute;inset:0;background:#05070Cd0;display:flex;align-items:center;justify-content:center}
.ctl .card{background:#11151F;border:1px solid #FFFFFF22;border-radius:12px;padding:14px;width:min(420px,92vw);max-height:90vh;overflow:auto}
.ctl h2{font-size:18px;margin:0 0 8px}.ctl .tabs{display:flex;gap:4px;margin-bottom:8px}
.ctl button{font:inherit;font-weight:900;color:inherit;border:0;border-radius:8px;background:#FFFFFF14;height:36px;padding:0 12px;cursor:pointer}
.ctl button.on,.ctl .pri{background:#FF7A33;color:#10162B}
.ctl .row{display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px solid #FFFFFF10;font-weight:700;font-size:14px}
.ctl .row button{min-width:84px;direction:ltr}.ctl .row button.wait{background:#3FE0C5;color:#10162B}
.ctl .foot{display:flex;gap:6px;margin-top:10px}.ctl .foot button{flex:1}
.ctl p{font-size:12px;color:#EDEAE399;margin:6px 0}
.ctl .edit{position:absolute;inset:0;touch-action:none}
.ctl .bar{position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:6px;align-items:center;background:#11151FEE;border-radius:10px;padding:6px 8px;font-size:12px;font-weight:700;flex-wrap:wrap;justify-content:center;max-width:96vw}
.ctl .bar input{width:90px}.ctl .sel{position:fixed;border:2px dashed #3FE0C5;border-radius:12px;pointer-events:none}`;

// opens the controls panel. els: { name: element } of the phone buttons this game has
export function openControls(profile, els, done) {
  if (!document.getElementById('ctlcss')) { const s = document.createElement('style'); s.id = 'ctlcss'; s.textContent = CSS; document.head.appendChild(s); }
  const st = profile.settings ||= {}, root = document.createElement('div'); root.className = 'ctl'; document.body.appendChild(root);
  const coarse = matchMedia('(pointer:coarse)').matches;
  let tab = coarse ? 'pad' : 'keys', wait = null;
  const close = () => { removeEventListener('keydown', onKey, true); root.remove(); useKeys(profile); usePad(profile, els); save(profile); done?.(); };
  function onKey(e) {
    if (!wait) return; e.preventDefault(); e.stopPropagation();
    if (e.code !== 'Escape' && !FIXED.has(e.code)) {
      const k = st.keys ||= {};
      for (const a of ACTIONS) if ((k[a.id] || a.def) === e.code && a.id !== wait) k[a.id] = (k[wait] || ACTIONS.find(x => x.id === wait).def);   // swap with the action that had it
      k[wait] = e.code;
    }
    wait = null; draw();
  }
  addEventListener('keydown', onKey, true);
  function draw() {
    if (tab === 'move') return edit();
    const k = st.keys || {};
    root.innerHTML = `<div class="bg"><div class="card"><h2>التحكّم</h2><div class="tabs"><button data-t="keys" class="${tab === 'keys' ? 'on' : ''}">الكيبورد</button><button data-t="pad" class="${tab === 'pad' ? 'on' : ''}">أزرار الشاشة</button></div>
      ${tab === 'keys' ? `<p>كبوس على الزر وبعدين كبوس الزر الجديد بالكيبورد</p>${ACTIONS.map(a => `<div class="row"><span>${a.name}</span><button data-k="${a.id}" class="${wait === a.id ? 'wait' : ''}" data-noi18n>${wait === a.id ? '…' : keyName(k[a.id] || a.def)}</button></div>`).join('')}
        <div class="foot"><button data-r="keys">رجّع الأصلي</button><button class="pri" data-x>خلصت</button></div>`
      : `<p>حرّك الأزرار لوين ما بدّك، وكبّرها أو صغّرها</p><div class="foot"><button class="pri" data-m>حرّك الأزرار</button></div>
        <div class="row"><span>شفافية الأزرار</span><input type="range" min="0.3" max="1" step="0.05" value="${st.pad?._op ?? 1}" data-op></div>
        <div class="foot"><button data-r="pad">رجّع الأصلي</button><button class="pri" data-x>خلصت</button></div>`}</div></div>`;
  }
  // moving the buttons: the game screen shows through; drag a button, pick it to change its size
  let sel = null, dragP = null;
  function edit() {
    root.innerHTML = `<div class="edit"></div><div class="sel" hidden></div><div class="bar"><span>اسحب أي زر</span><span>الحجم</span><input type="range" min="0.6" max="1.8" step="0.05" data-s disabled><button class="pri" data-back>تمام</button></div>`;
    usePad(profile, els); mark();
  }
  const pad = () => st.pad ||= {};
  const hit = (x, y) => Object.entries(els).find(([, el]) => { if (!el || el.offsetParent === null && getComputedStyle(el).display === 'none') return false; const r = el.getBoundingClientRect(); return x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 8 && y <= r.bottom + 8; })?.[0];
  function mark() {
    const box = root.querySelector('.sel'), s = root.querySelector('[data-s]'); if (!box) return;
    if (!sel) { box.hidden = true; s.disabled = true; return; }
    const r = els[sel].getBoundingClientRect(); Object.assign(box.style, { left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' }); box.hidden = false;
    s.disabled = false; s.value = pad()[sel]?.s || 1;
  }
  root.addEventListener('pointerdown', e => {
    if (tab !== 'move' || !e.target.classList.contains('edit')) return;
    sel = hit(e.clientX, e.clientY) || null; dragP = sel ? { x: e.clientX, y: e.clientY } : null; mark();
  });
  root.addEventListener('pointermove', e => {
    if (!dragP || !sel) return; const p = pad()[sel] ||= {};
    p.x = Math.round(((p.x || 0) + (e.clientX - dragP.x) / innerWidth) * 1000) / 1000; p.y = Math.round(((p.y || 0) + (e.clientY - dragP.y) / innerHeight) * 1000) / 1000;
    dragP = { x: e.clientX, y: e.clientY }; usePad(profile, els); mark();
  });
  root.addEventListener('pointerup', () => { dragP = null; });
  root.addEventListener('input', e => {
    if (e.target.dataset.s !== undefined && sel) { (pad()[sel] ||= {}).s = +e.target.value; usePad(profile, els); mark(); }
    if (e.target.dataset.op !== undefined) { pad()._op = +e.target.value; usePad(profile, els); }
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.t) { tab = b.dataset.t; wait = null; draw(); }
    if (b.dataset.k) { wait = wait === b.dataset.k ? null : b.dataset.k; draw(); }
    if (b.dataset.r === 'keys') { delete st.keys; draw(); }
    if (b.dataset.r === 'pad') { delete st.pad; usePad(profile, els); draw(); }
    if (b.dataset.m !== undefined) { tab = 'move'; sel = null; draw(); }
    if (b.dataset.back !== undefined) { tab = 'pad'; sel = null; draw(); }
    if (b.dataset.x !== undefined) close();
  });
  draw();
}
