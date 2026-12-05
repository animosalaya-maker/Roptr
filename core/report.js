// Report a world a player built: pick what is wrong, and write more if you want.
// What is written goes only to us (the team), never to other players.
import { token, sync, load } from './profile.js';

export const WARN_ICON = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 1.5L17 16H1z" fill="#FFB020" stroke="#0B0E14" stroke-width="1.2" stroke-linejoin="round"/><rect x="8.1" y="6" width="1.8" height="5.4" rx=".9" fill="#0B0E14"/><circle cx="9" cy="13.4" r="1.05" fill="#0B0E14"/></svg>`;
const REASONS = [['rude', 'فيه كلام أو رسمة وسخة'], ['shape', 'فيه أشكال أو رموز مش منيحة'], ['broken', 'ما بيشتغل منيح'], ['other', 'شي تاني']];
const CSS = `#rpov{position:fixed;inset:0;z-index:100;background:#05070CC8;display:flex;align-items:center;justify-content:center;font-family:inherit}
#rpov .bx{width:min(440px,94vw);max-height:calc(100% - 16px);overflow:auto;background:#11151FF6;border:1px solid #FFFFFF1F;border-radius:12px;padding:14px;color:#EDEAE3;text-align:right}
#rpov h2{margin:0 0 4px;font-size:17px;display:flex;align-items:center;gap:8px}
#rpov p{margin:0 0 8px;font-size:12px;color:#EDEAE3A6}
#rpov .rs{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#rpov button{font:inherit;font-size:13px;font-weight:900;height:38px;border-radius:8px;background:#FFFFFF14;border:1px solid #FFFFFF1F;color:#EDEAE3;cursor:pointer}
#rpov button.on{background:#FFB020;color:#10162B;border-color:transparent}
#rpov textarea{width:100%;box-sizing:border-box;margin-top:8px;height:64px;resize:none;border-radius:8px;border:1px solid #FFFFFF2A;background:#0B0E14;color:#EDEAE3;font:inherit;font-size:13px;padding:8px;user-select:text;-webkit-user-select:text}
#rpov .ft{display:flex;gap:6px;margin-top:8px}
#rpov .send{flex:1;background:#FF7A33;color:#10162B;border-color:transparent}
#rpov .send:disabled{opacity:.45}
#rpov small{display:block;text-align:left;font-size:11px;color:#EDEAE3A6;margin-top:2px}`;

// worldId: number. toast: function to show a short message
export function openReport(worldId, toast = () => {}) {
  if (!document.getElementById('rpcss')) { const st = document.createElement('style'); st.id = 'rpcss'; st.textContent = CSS; document.head.append(st); }
  document.getElementById('rpov')?.remove();
  const ov = document.createElement('div'); ov.id = 'rpov';
  ov.innerHTML = `<div class="bx"><h2>${WARN_ICON}بلّغ عن هالعالم</h2><p>شو المشكلة؟ اختار وحدة، واكتب أكتر إذا بدك. اللي بتكتبو بيوصلنا نحنا بس.</p>
    <div class="rs">${REASONS.map(([k, t]) => `<button data-r="${k}">${t}</button>`).join('')}</div>
    <textarea maxlength="300" placeholder="اكتب شو شفت (مش ضروري)"></textarea><small><span class="num">0</span>/300</small>
    <div class="ft"><button class="send" disabled>ابعت التبليغ</button><button class="cl" style="padding:0 14px">رجوع</button></div></div>`;
  document.body.append(ov);
  let reason = null; const ta = ov.querySelector('textarea'), send = ov.querySelector('.send');
  const ready = () => { send.disabled = !reason && !ta.value.trim(); };
  ov.querySelector('.rs').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; reason = b.dataset.r; ov.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b)); ready(); };
  ta.oninput = () => { ov.querySelector('small .num').textContent = ta.value.length; ready(); };
  ta.addEventListener('keydown', e => e.stopPropagation());     // typing is not game controls
  ov.querySelector('.cl').onclick = () => ov.remove();
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  send.onclick = async () => {
    send.disabled = true;
    try {
      if (!token()) await sync(load());
      const r = await fetch('/api/worlds/' + worldId + '/report', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: JSON.stringify({ reason: reason || 'other', note: ta.value }) });
      if (!r.ok) throw 0;
      ov.remove(); toast('وصل التبليغ · شكراً إنك ساعدتنا');
    } catch (e) { send.disabled = false; toast('ما وصل · جرّب كمان شوي'); }
  };
  setTimeout(() => ov.querySelector('[data-r]').focus?.(), 50);
}
