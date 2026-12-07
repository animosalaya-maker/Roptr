// Lists Arabic texts in the app that core/lang/en.js and tr.js do not have yet. Run: node tools/i18n-new.mjs out.json
import { execSync } from 'child_process'; import fs from 'fs';
const files = execSync('git ls-files').toString().split('\n').filter(f => /\.(html|js)$/.test(f) && !/^(lib|server|android|tools|design|admin)\//.test(f) && f !== 'sw.js' && f !== 'core/i18n.js' && !f.startsWith('core/lang/'));
const AR = /[؀-ۿ]/;
const SEP = /(\s*(?:[0-9٠-٩]+(?:[.,:][0-9]+)*[%KM]?|#|[·:!?؟،,()\/|—–\-+×=•…«»"]|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}])\s*)/u;
const norm = s => s.replace(/[0-9٠-٩]+(?:[.,:][0-9]+)*/g, '#');
const keys = new Map();
const add = (k, f) => { k = k.trim(); if (!k || !AR.test(k)) return; if (!keys.has(k)) keys.set(k, new Set()); keys.get(k).add(f); };
for (const f of files) {
  let s = fs.readFileSync(f, 'utf8');
  s = s.replace(/\/\/ i18n:off[\s\S]*?\/\/ i18n:on/g, '');
  s = s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/\$\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '#');
  for (const m of s.matchAll(/[^<>"'`\n]*[؀-ۿ][^<>"'`\n]*/g)) {
    let piece = m[0];
    // a JS line: cut at code-ish characters
    for (const p of piece.split(/[;{}\[\]]|\s\+\s|=>|\|\|/)) {
      const n = norm(p.trim()); if (!AR.test(n)) continue;
      const parts = n.split(SEP);
      if (parts.length > 1) add(n, f);
      for (const c of parts) if (AR.test(c)) add(c, f);
      if (parts.length === 1) add(n, f);
    }
  }
}
const en = (await import('../core/lang/en.js')).default, out = {}; for (const [k, v] of keys) if (en[k] == null) out[k] = [...v].join(',');
fs.writeFileSync(process.argv[2] || 'new-texts.json', JSON.stringify(out, null, 1));
console.log(Object.keys(out).length, 'texts still need English and Turkish');
