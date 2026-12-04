// Quick safety check before pushing: every JS file and every inline <script> in the HTML pages
// must at least parse. Run: node tools/check.mjs
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import os from 'node:os';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SKIP = new Set(['node_modules', 'lib', '.git', 'design']);
const files = []; (function walk(d) { for (const f of fs.readdirSync(d)) { if (SKIP.has(f)) continue; const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(p); } })(ROOT);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chk')); let bad = 0, n = 0;
const check = (file, code, label) => { n++; const t = path.join(tmp, 'x.mjs'); fs.writeFileSync(t, code.replace(/^\s*import\s[^;]*;?\s*$/mg, '')); try { execFileSync(process.execPath, ['--check', t], { stdio: 'pipe' }); } catch (e) { bad++; console.log('✗', label, '\n', String(e.stderr).split('\n').slice(0, 5).join('\n')); } };
for (const f of files) {
  const rel = path.relative(ROOT, f);
  if (f.endsWith('.js') || f.endsWith('.mjs')) check(f, fs.readFileSync(f, 'utf8'), rel);
  if (f.endsWith('.html')) { let i = 0; for (const m of fs.readFileSync(f, 'utf8').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) check(f, m[1], rel + ' script ' + (++i)); }
}
console.log(bad ? `${bad} of ${n} failed` : `all ${n} scripts parse`); process.exit(bad ? 1 : 0);
