// Player-built worlds: the size, the blocks a builder may use, and a compact text form of the block grid.
// Shared by the editor, the game and the server, so all three agree on what a world is.
export const WSX = 112, WSY = 40, WSZ = 112, WG = 4;          // ground top is y = 3, building starts at y = 4
export const CELLS = WSX * WSY * WSZ;
// block ids (same numbers as games/war/voxel.js B) a builder can pick, with their names
export const PALETTE = [
  [4, 'خرسانة'], [5, 'خرسانة غامقة'], [6, 'طوب'], [12, 'خشب'], [20, 'أبيض'], [25, 'أسود'], [10, 'حديد'],
  [14, 'زجاج'], [19, 'صندوق'], [11, 'أكياس رمل'], [13, 'سقف'], [9, 'زيتي'], [8, 'أزرق بحري'], [7, 'صدأ'],
  [28, 'أصفر'], [26, 'شجر'], [27, 'جذع'], [1, 'عشب'], [2, 'تراب'], [18, 'رمل'], [24, 'بلاط'], [3, 'زفت'],
];
export const ALLOWED = new Set(PALETTE.map(p => p[0]));
// ground looks; the game uses the theme for the sky, the outside ground and the minimap
export const THEMES = {
  city: { top: 3, sky: 'day', name: 'مدينة' },
  forest: { top: 1, sky: 'day', name: 'غابة' },
  desert: { top: 18, sky: 'dusk', name: 'صحرا' },
  winter: { top: 20, sky: 'day', name: 'تلج' },
};
// team A builds from z = 0; the other half is the same world turned around the middle (fair for both teams)
export const SPAWN_A = [[46, 4], [51, 7], [56, 4], [61, 7], [66, 4], [49, 10], [63, 10]];
export const inSpawn = (x, z) => { const m = z >= WSZ / 2 ? [WSX - 1 - x, WSZ - 1 - z] : [x, z]; return m[1] < 13 && m[0] > 42 && m[0] < 70; };
export const inZone = (x, z) => Math.hypot(x + 0.5 - WSX / 2, z + 0.5 - WSZ / 2) < 4;   // the middle stays open so the capture zone is reachable

export function flatWorld(theme = 'city') {
  const d = new Uint8Array(CELLS), top = (THEMES[theme] || THEMES.city).top;
  for (let y = 0; y < WG; y++) for (let z = 0; z < WSZ; z++) for (let x = 0; x < WSX; x++) d[x + WSX * (z + WSZ * y)] = y === 0 ? 15 : y < 3 ? 2 : top;
  return d;
}
// keep only what a builder may place above the ground, keep the spawns and the middle clear, then mirror half A onto half B
export function tidy(d, theme = 'city') {
  const base = flatWorld(theme);
  for (let y = 0; y < WSY; y++) for (let z = 0; z < WSZ / 2; z++) for (let x = 0; x < WSX; x++) {
    const i = x + WSX * (z + WSZ * y), j = (WSX - 1 - x) + WSX * ((WSZ - 1 - z) + WSZ * y);
    let v = y < WG ? base[i] : d[i];
    if (y >= WG && (!ALLOWED.has(v) || inSpawn(x, z) || inZone(x, z) || y > WSY - 4)) v = 0;
    d[i] = v; d[j] = v;
  }
  return d;
}
// run-length text: pairs of (block, run) bytes, runs up to 255, then base64
export function encode(d) {
  const out = [];
  for (let i = 0; i < d.length;) { const v = d[i]; let n = 1; while (n < 255 && i + n < d.length && d[i + n] === v) n++; out.push(v, n); i += n; }
  let s = ''; const u = Uint8Array.from(out);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function decode(text) {
  const s = atob(text), d = new Uint8Array(CELLS); let p = 0;
  for (let i = 0; i + 1 < s.length; i += 2) { const v = s.charCodeAt(i), n = s.charCodeAt(i + 1); if (p + n > CELLS) return null; d.fill(v, p, p + n); p += n; }
  return p === CELLS ? d : null;
}
// world names are picked from two lists (no typing, so nothing rude can get in)
export const NAME_A = ['قلعة', 'مدينة', 'جزيرة', 'حصن', 'ساحة', 'وادي', 'برج', 'ميناء', 'غابة', 'متاهة', 'قرية', 'معسكر', 'جسر', 'سوق', 'كهف', 'مصنع'];
export const NAME_B = ['الصقور', 'النمور', 'الذهب', 'الرعد', 'النجوم', 'الرمل', 'التلج', 'الحديد', 'البحر', 'الريح', 'البرق', 'الأبطال', 'القمر', 'الشمس', 'الصخر', 'الفرسان'];
export const validName = n => { const [a, b, ...r] = String(n).split(' '); return !r.length && NAME_A.includes(a) && NAME_B.includes(b); };
