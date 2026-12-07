// Everything you can wear. Suits and helmets are paid with gems earned by playing;
// tool colour packs and the premium track of «باس روبتر» are paid with real money only.
// Looks only: nothing here makes you stronger.
export const SUITS = [
  { id: 'field', name: 'ميدان', suit: '#55604A', vest: '#34402F', price: 0 },
  { id: 'urban', name: 'مدينة', suit: '#4A4F57', vest: '#2E3238', price: 0 },
  { id: 'desert', name: 'صحراء', suit: '#9C8763', vest: '#6B5B40', price: 120 },
  { id: 'night', name: 'ليل', suit: '#2A2F3A', vest: '#171B22', price: 160 },
  { id: 'snow', name: 'تلج', suit: '#D6D9DC', vest: '#9AA1A8', price: 220 },
  { id: 'rust', name: 'صدا', suit: '#7A4A34', vest: '#4E2E20', price: 220 },
  { id: 'navy', name: 'بحري', suit: '#2F4560', vest: '#1E2D40', price: 260 },
  { id: 'forest', name: 'غابة', suit: '#3D5634', vest: '#26381F', price: 260 },
  { id: 'graphite', name: 'فحم', suit: '#3A3A3A', vest: '#232323', price: 320 },
  { id: 'sand', name: 'رمل', suit: '#B8A27A', vest: '#8A7552', price: 320 },
  { id: 'royal', name: 'ملكي', suit: '#3E3358', vest: '#29213D', price: 480 },
  { id: 'gold', name: 'ذهبي', suit: '#3A3428', vest: '#B8902E', price: 900, lvl: 10 },
  { id: 'coffee', name: 'قهوة', suit: '#5C4433', vest: '#3B2A1F', price: 200 },
  { id: 'sky', name: 'سما', suit: '#5D86A8', vest: '#3C5D7A', price: 280 },
  { id: 'mint', name: 'نعنع', suit: '#5E9C86', vest: '#3B6B5A', price: 300 },
  { id: 'cherry', name: 'كرز', suit: '#7A2E3A', vest: '#4F1C25', price: 340 },
  { id: 'teal', name: 'فيروزي', suit: '#2F7272', vest: '#1C4A4A', price: 380 },
  { id: 'ice', name: 'جليد', suit: '#BFD8E6', vest: '#7FA6BF', price: 420, lvl: 3 },
  { id: 'ocean', name: 'محيط', suit: '#1F3F66', vest: '#3FA0C8', price: 560, lvl: 5 },
  { id: 'lava', name: 'بركان', suit: '#2B2224', vest: '#C8541F', price: 750, lvl: 7 },
];
export const HELMETS = [
  { id: 'dark', name: 'غامق', color: '#2B2E28', price: 0 },
  { id: 'olive', name: 'زيتي', color: '#4E5A3A', price: 60 },
  { id: 'steel', name: 'حديد', color: '#6E747E', price: 90 },
  { id: 'sand', name: 'رملي', color: '#A08A5E', price: 90 },
  { id: 'white', name: 'أبيض', color: '#DCDCD6', price: 140 },
  { id: 'black', name: 'أسود', color: '#151619', price: 140 },
  { id: 'copper', name: 'نحاسي', color: '#9A5B34', price: 260, lvl: 4 },
  { id: 'gold', name: 'ذهبي', color: '#C9A13A', price: 700, lvl: 8 },
  { id: 'teal', name: 'فيروزي', color: '#2F8A8A', price: 120 },
  { id: 'red', name: 'أحمر', color: '#9A2F2F', price: 120 },
  { id: 'blue', name: 'أزرق', color: '#2F5A9A', price: 120 },
  { id: 'orange', name: 'برتقاني', color: '#D0662B', price: 180 },
  { id: 'mint', name: 'نعنعي', color: '#6FB59B', price: 180 },
  { id: 'pearl', name: 'لؤلؤي', color: '#E9E4DA', price: 320, lvl: 5 },
];
// colour packs for the tools: the body of every tool takes the pack's colour (the team stripe stays).
// Bought with real money only (usd); the ones marked pass come only from «باس روبتر».
export const GUNS = [
  { id: 'jungle', name: 'أدغال', main: '#4E6B3A', dark: '#3A5229', usd: 0.99 },
  { id: 'desert', name: 'صحرا', main: '#B89A66', dark: '#937A4E', usd: 0.99 },
  { id: 'fire', name: 'نار', main: '#C8452B', dark: '#9A3320', usd: 1.49 },
  { id: 'ice', name: 'تلج', main: '#A8D2E6', dark: '#7FAFC8', usd: 1.49 },
  { id: 'night', name: 'ليل', main: '#2E3D63', dark: '#1F2A45', usd: 1.99 },
  { id: 'candy', name: 'سكاكر', main: '#E58FB4', dark: '#C66F95', usd: 1.99 },
  { id: 'toxic', name: 'سام', main: '#7CC24A', dark: '#5C9634', usd: 1.99 },
  { id: 'pearl', name: 'لؤلؤ', main: '#EDE8DE', dark: '#CFC8BA', usd: 2.99 },
  { id: 'gold', name: 'دهب', main: '#D4A73A', dark: '#A9832A', usd: 2.99 },
  { id: 'storm', name: 'عاصفة', main: '#5B6F86', dark: '#3E4E61', pass: 1 },
  { id: 'mintp', name: 'نعناع', main: '#7FD1B5', dark: '#4F9E85', pass: 1 },
  { id: 'magma', name: 'حمم', main: '#E0662A', dark: '#8E2E14', pass: 1 },
  { id: 'crown', name: 'تاج', main: '#6B4BB0', dark: '#E2B640', pass: 1 },
];
export const gunPack = id => GUNS.find(g => g.id === id) || null;
// suits and helmets that only the pass gives (never sold)
export const PASS_SUITS = [
  { id: 'p_scout', name: 'كشّاف', suit: '#6E7F5A', vest: '#C9B27A' },
  { id: 'p_storm', name: 'عاصفة', suit: '#34414F', vest: '#8FA3B8' },
  { id: 'p_magma', name: 'حمم', suit: '#2A2224', vest: '#E0662A' },
  { id: 'p_crown', name: 'تاج', suit: '#3B2C66', vest: '#E2B640' },
];
export const PASS_HELMETS = [{ id: 'p_star', name: 'نجمة', color: '#E2B640' }, { id: 'p_frost', name: 'صقيع', color: '#BFE3F2' }];

// «باس روبتر»: a season of 30 steps. Playing fills points (counted on the server); every step has a
// free gift and a premium gift; the premium track is opened with real money. Seasons follow each other.
export const PASS_START = Date.UTC(2026, 11, 1), PASS_DAYS = 35, PASS_STEP = 100, PASS_USD = 4.99;
export function season(t = Date.now()) {
  const n = Math.max(0, Math.floor((t - PASS_START) / (PASS_DAYS * 864e5))), start = PASS_START + n * PASS_DAYS * 864e5;
  return { n: n + 1, start, end: start + PASS_DAYS * 864e5, sku: 'pass_s' + (n + 1) };
}
// profile pictures: the first ones are for everyone, the pass ones are rare (gold frame)
export const AVATARS = [
  { id: 'cube', name: 'مكعّب', shape: 'cube', bg: '#FF7A33', bg2: '#C9461A' }, { id: 'bolt', name: 'برق', shape: 'bolt', bg: '#3BA7FF', bg2: '#1E6FC0' },
  { id: 'leaf', name: 'ورقة', shape: 'leaf', bg: '#4FA35A', bg2: '#2E7038' }, { id: 'shield', name: 'درع', shape: 'shield', bg: '#5E6878', bg2: '#3A414D' },
  { id: 'star', name: 'نجمة', shape: 'star', bg: '#7B5BD0', bg2: '#4F3596' }, { id: 'target', name: 'هدف', shape: 'target', bg: '#D0453B', bg2: '#8E2A23' },
  { id: 'wrench', name: 'مفتاح', shape: 'wrench', bg: '#2FA39A', bg2: '#1C6B65' }, { id: 'paw', name: 'كفّ', shape: 'paw', bg: '#B8864E', bg2: '#7E5A30' },
  { id: 'p_flame', name: 'لهب', shape: 'flame', bg: '#E0662A', bg2: '#8E2E14', pass: 1 }, { id: 'p_rocket', name: 'صاروخ', shape: 'rocket', bg: '#2E3D63', bg2: '#141B30', pass: 1 },
  { id: 'p_snow', name: 'صقيع', shape: 'snow', bg: '#7FB6D6', bg2: '#3E7799', pass: 1 }, { id: 'p_dragon', name: 'تنّين', shape: 'dragon', bg: '#3F8A4E', bg2: '#1D4A27', pass: 1 },
  { id: 'p_planet', name: 'كوكب', shape: 'planet', bg: '#5B4BB0', bg2: '#2C2266', pass: 1 }, { id: 'p_gem', name: 'جوهرة', shape: 'gem', bg: '#2BB8A3', bg2: '#16695D', pass: 1 },
  { id: 'p_crown', name: 'تاج', shape: 'crown', bg: '#6B4BB0', bg2: '#E2B640', pass: 1 },
];
const SPECIAL = { 1: { gun: 'storm' }, 3: { avatar: 'p_flame' }, 5: { avatar: 'p_rocket' }, 8: { helmet: 'p_frost' }, 10: { card: 1 }, 12: { gun: 'mintp' }, 14: { avatar: 'p_snow' },
  16: { suit: 'p_storm' }, 18: { avatar: 'p_dragon' }, 20: { gun: 'magma' }, 22: { card: 1 }, 24: { suit: 'p_magma' }, 27: { helmet: 'p_star' }, 30: { gun: 'crown', suit: 'p_crown', avatar: 'p_crown' } };
const FREE = { 10: { avatar: 'p_planet' }, 15: { suit: 'p_scout', gems: 50 }, 20: { card: 1 }, 30: { avatar: 'p_gem', gems: 100 } };
export const PASS_TIERS = Array.from({ length: 30 }, (_, i) => {
  const t = i + 1;
  return { t, free: FREE[t] || (t % 2 === 0 ? { gems: 20 + t * 2 } : null), prem: SPECIAL[t] ? { ...SPECIAL[t], gems: 40 } : { gems: 30 + t * 3 } };
});
// how many pass points one more of each thing is worth (the server counts them from the saved progress)
export const PASS_POINTS = { rounds: 25, wins: 15, hideRounds: 15, hideWins: 10, defendWins: 30, cityJobs: 4, obbyBest: 3 };
// everything sold for real money: sku -> price and what it is
export const PRODUCTS = Object.fromEntries([...GUNS.filter(g => g.usd).map(g => ['gun_' + g.id, { usd: g.usd, name: 'لون سلاح · ' + g.name }])]);
export const product = sku => PRODUCTS[sku] || (/^pass_s\d{1,3}$/.test(sku) ? { usd: PASS_USD, name: 'باس روبتر · الموسم ' + sku.slice(6) } : null);
export const SKINS = ['#E8C3A0', '#E0B794', '#D9A882', '#C99472', '#B88462', '#A8775A', '#8C5E44', '#6E4632'];
