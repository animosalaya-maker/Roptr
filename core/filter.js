// What may be written in the game (friends' chat, names). Used by the phone (to warn before sending)
// and by the server (which decides). Blocks swearing in Arabic (also written in Latin letters and
// numbers), English and Turkish, and anything that shares personal details or leads out of the game:
// phone numbers, links, emails, social accounts, asking where someone lives.
// i18n:off  (word lists and code: not screen text)
const AR = ['كلب', 'كلبه', 'حمار', 'حماره', 'حيوان', 'جحش', 'تيس', 'بقره', 'غبي', 'غبيه', 'اهبل', 'هبله', 'زفت', 'خرا', 'خره', 'شرموط', 'شرموطه', 'شراميط',
  'عرص', 'معرص', 'منيك', 'منيوك', 'منيوكه', 'متناك', 'نيك', 'انيك', 'بنيك', 'نيج', 'كس', 'كسم', 'كسمك', 'كسختك', 'طيز', 'زب', 'زبي', 'قحبه', 'قحاب',
  'لوطي', 'خول', 'يلعن', 'حقير', 'حقيره', 'وسخ', 'وسخه', 'واطي', 'تفو', 'سكس', 'سكسي', 'بزاز', 'عاهره', 'داعر', 'ديوث', 'انقلع', 'حيوانه', 'سافل', 'سافله'];
const LAT = ['fuck', 'fck', 'fuk', 'fuq', 'shit', 'bitch', 'btch', 'bastard', 'asshole', 'ass', 'dick', 'pussy', 'cunt', 'whore', 'slut', 'sex', 'sexy', 'porn',
  'nigger', 'nigga', 'faggot', 'fag', 'retard', 'idiot', 'stupid', 'dumb', 'moron', 'loser', 'kys', 'stfu', 'wtf', 'crap', 'noob',
  'kalb', 'klb', '7mar', 'hmar', 'sharmoot', 'sharmota', 'sharmo6a', 'sharmuta', 'kos', 'kuss', 'kus', 'kosomak', 'ksmk', 'kosom', '5ara', 'khara', 'zeft', 'teez', 'tiz',
  'ayre', 'ayri', 'ayr', 'manyak', 'manyok', 'neek', 'nik', 'mnyk', 'ars', '3ars', 'm3ars', 'ghabi', '8abi', 'hayawan', '7ayawan', '7mara', 'hmara',
  'amk', 'aq', 'amina', 'amına', 'orospu', 'piç', 'pic', 'siktir', 'sik', 'sikerim', 'sikik', 'yarrak', 'göt', 'gerizekalı', 'gerizekali', 'salak', 'aptal', 'ibne', 'kahpe', 'şerefsiz', 'serefsiz', 'pezevenk'];
// the long ones are also looked for with the spaces and dots taken out ("f u c k", "f.u.c.k")
const SQUASH = ['fuck', 'bitch', 'shit', 'pussy', 'whore', 'sharmo', 'orospu', 'siktir', 'yarrak', 'nigger', 'faggot', 'kosomak', 'شرموط', 'منيوك', 'معرص', 'كسمك', 'قحبه', 'متناك'];
const PHRASE = ['kill yourself', 'go die', 'ابن الكلب', 'ابن الحرام', 'كس امك', 'كس اختك', 'يلعن ابوك', 'يلعن دينك', 'روح موت', 'موت يا'];
// leading out of the game or asking for personal details
const OUT = ['insta', 'instagram', 'snap', 'snapchat', 'tiktok', 'whatsapp', 'whats', 'telegram', 'discord', 'facebook', 'youtube', 'twitter',
  'انستا', 'انستغرام', 'انستقرام', 'سناب', 'تيك', 'تيكتوك', 'واتس', 'واتساب', 'تلغرام', 'تليجرام', 'تلجرام', 'ديسكورد', 'فيس', 'فيسبوك', 'يوتيوب', 'تويتر'];
const ASK = ['عنوانك', 'وين ساكن', 'وين ساكنه', 'وين بيتك', 'رقمك', 'رقم تلفونك', 'رقم موبايلك', 'صورتك', 'ابعتلي صوره', 'ابعتيلي صوره', 'كم عمرك', 'قديش عمرك', 'شو اسمك الحقيقي', 'اسمك الحقيقي',
  'your address', 'where do you live', 'your number', 'phone number', 'send pic', 'send a pic', 'your pic', 'how old are you', 'real name', 'adresin', 'numaran', 'kaç yaşındasın'];

const ARD = '٠١٢٣٤٥٦٧٨٩', FAD = '۰۱۲۳۴۵۶۷۸۹';
// one way of writing each letter: no vowel marks or stretching, the same alef, ta marbuta as ha...
function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => ARD.indexOf(d)).replace(/[۰-۹]/g, d => FAD.indexOf(d));
}
const leet = w => w.replace(/0/g, 'o').replace(/1/g, 'i').replace(/4/g, 'a').replace(/@/g, 'a').replace(/\$/g, 's').replace(/!/g, 'i');
const once = w => w.replace(/(.)\1+/g, '$1');                      // "fuuuck" -> "fuck"
const arSet = new Set(AR), latSet = new Set(LAT);
const PRE = ['يا', 'وال', 'بال', 'فال', 'لل', 'ال', 'و', 'ف', 'ب', 'ل'], SUF = ['كم', 'كن', 'ها', 'هم', 'ين', 'ات', 'ون', 'ك', 'ه', 'ي'];
function arBad(w) {
  const tries = new Set([w, once(w)]);
  for (const x of [...tries]) for (const p of PRE) if (x.startsWith(p) && (x.length - p.length >= 3 || p === 'يا')) tries.add(x.slice(p.length));
  for (const x of [...tries]) for (const s of SUF) if (x.endsWith(s) && x.length - s.length >= 2) tries.add(x.slice(0, -s.length));
  for (const x of tries) if (arSet.has(x)) return true;
  return false;
}
function latBad(w) {
  for (const x of new Set([w, leet(w), once(w), once(leet(w))])) {
    if (latSet.has(x) || latSet.has(x.replace(/s$/, '')) || latSet.has(x.replace(/(er|ing|ed|ers)$/, ''))) return true;
    if (x.length >= 5 && ['fuck', 'shit', 'bitch', 'sikt', 'orospu', 'sharmo', 'yarra'].some(b => x.startsWith(b))) return true;
  }
  return false;
}

// 'ok', or why it cannot be sent: 'bad' (swearing), 'info' (personal details / leaving the game), 'empty', 'long'
export function check(text, max = 200) {
  const t = norm(text).trim();
  if (!t) return 'empty';
  if (t.length > max) return 'long';
  if (/(https?:|www\.|\.(com|net|org|me|gg|ly|io|co|tv|xyz)\b|t\.me|wa\.me|@[a-z0-9_])/i.test(t)) return 'info';
  if (/\d[\d\s\-().+]{5,}\d/.test(t) || (t.replace(/\D/g, '').length >= 6 && !/^[a-z0-9]{6}$/i.test(t.replace(/\s/g, '')))) return 'info';   // phone numbers
  const flat = ' ' + t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  if (ASK.some(a => flat.includes(' ' + norm(a) + ' ') || flat.includes(' ' + norm(a)))) return 'info';
  const words = flat.trim().split(' ');
  if (words.some(w => OUT.includes(w))) return 'info';
  if (PHRASE.some(p => flat.includes(' ' + norm(p) + ' ') || flat.includes(' ' + norm(p)))) return 'bad';
  for (const w of words) if (/[؀-ۿ]/.test(w) ? arBad(w) : latBad(w)) return 'bad';
  const squash = once(leet(t.replace(/[^\p{L}\p{N}$@!]+/gu, '')));
  if (SQUASH.some(b => squash.includes(once(norm(b))))) return 'bad';
  return 'ok';
}
// i18n:on
export const WHY = { bad: 'رسالتك فيها كلام ممنوع · خلّيك محترم', info: 'ممنوع تبعت أرقام أو روابط أو حسابات أو تسأل عن معلومات شخصية', long: 'الرسالة طويلة كتير', empty: '' };
// ready-made messages: always allowed
export const QUICK = ['مرحبا 👋', 'يلا نلعب؟', 'تعا لعندي', 'لعبة حلوة', 'شكراً', 'تمام', 'بعدين', 'خلّصت', 'جاي هلّق', 'باي'];
