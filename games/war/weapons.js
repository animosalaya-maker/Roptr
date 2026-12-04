// The tools of Block War. Cartoon energy tools, not real guns. lvl = player level that unlocks it.
export const WEAPONS = {
  blaster: { name: 'مُطلق الطاقة', mag: 24, reserve: 144, rate: 0.11, dmg: 18, head: 1.7, block: 1, spread: 0.014, reload: 1.4, range: 100, lvl: 1 },
  hammer: { name: 'مطرقة البناء', build: true, blocks: 40, rate: 0.13, dmg: 40, lvl: 1 },
  launcher: { name: 'القاذف', mag: 2, reserve: 8, rate: 0.9, proj: 'rocket', speed: 42, grav: 4, radius: 3.4, power: 7, dmg: 95, reload: 2.2, lvl: 1 },
  charge: { name: 'عبوة الهدم', mag: 2, reserve: 2, rate: 0.7, proj: 'charge', speed: 16, grav: 22, radius: 4.6, power: 10, dmg: 120, fuse: 2.2, reload: 1, lvl: 3 },
  longshot: { name: 'القنّاص', mag: 5, reserve: 25, rate: 0.95, dmg: 70, head: 2, block: 3, spread: 0.0008, reload: 2.1, range: 180, zoom: true, lvl: 5 },
};
export const ORDER = ['blaster', 'hammer', 'launcher', 'charge', 'longshot'];
// what the armory screen shows (0..10 bars)
export const INFO = {
  blaster: { desc: 'سريع وموثوق. بيكسر المكعّبات شوي شوي.', bars: { ضرر: 4, سرعة: 9, هدم: 3, مدى: 6 } },
  hammer: { desc: 'بتبني فيه حيطان وسواتر، ومن قريب بيضرب.', bars: { ضرر: 5, سرعة: 7, هدم: 0, مدى: 1 } },
  launcher: { desc: 'قذيفة بتنفجر وبتفتح الحيطان فتح.', bars: { ضرر: 9, سرعة: 2, هدم: 8, مدى: 7 } },
  charge: { desc: 'لزّقها عالحيط، بعد ثانيتين بتهدّ نص البناية.', bars: { ضرر: 10, سرعة: 2, هدم: 10, مدى: 2 } },
  longshot: { desc: 'للبعيد. بتقرّب فيه وطلقة وحدة بتفرق.', bars: { ضرر: 8, سرعة: 2, هدم: 4, مدى: 10 } },
};
// upgrades bought with gems: more ammo, faster reload, more blocks. Never more damage,
// so a new player can still win a fight against someone who played longer.
export const UPG_MAX = 3, UPG_COST = [150, 350, 700];
export function stats(k, l = 0) {
  const W = WEAPONS[k]; l = Math.max(0, Math.min(UPG_MAX, l | 0));
  if (W.build) return { blocks: W.blocks + 10 * l };
  if (k === 'charge') return { mag: W.mag, reserve: W.reserve + l, reload: W.reload };
  return { mag: Math.round(W.mag * (1 + 0.2 * l)), reserve: Math.round(W.reserve * (1 + 0.25 * l)), reload: +(W.reload * (1 - 0.1 * l)).toFixed(2) };
}
// what each upgrade step gives, for the armory screen
export const UPG_TEXT = { blaster: 'مخزن أكبر وتعبئة أسرع', hammer: '+10 مكعّبات', launcher: 'قذايف زيادة وتعبئة أسرع', charge: '+1 عبوة', longshot: 'طلقات زيادة وتعبئة أسرع' };
