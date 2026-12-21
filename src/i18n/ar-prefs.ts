// Arabic, part 9: Settings (sound, display, what is shown over the yard, notices).

import type { Dictionary } from './types';

export const prefs: Dictionary = {
  /* sound */
  'Everything below, on or off at once.': 'كل ما يلي، تشغيلًا أو إيقافًا دفعة واحدة.',
  'Effects': 'المؤثرات',
  'Chimes for stars and deliveries, alarms, and the yard at work: horns, air brakes, pallets set down.': 'نغمات النجوم والتسليمات، والتنبيهات، وأصوات الساحة وهي تعمل: أبواق، مكابح هوائية، منصّات تُوضع.',
  'The yard in the background': 'الساحة في الخلفية',
  'Wind, the road, birds by day and crickets by night, rain, motors, and a truck backing up.': 'الريح، والطريق، والعصافير نهارًا وصراصير الليل ليلًا، والمطر، والمحرّكات، وشاحنة ترجع إلى الخلف.',

  /* display */
  'Display': 'العرض',
  'Appearance': 'المظهر',
  'The cards and menus: light, dark, or as your device has it.': 'البطاقات والقوائم: فاتح، أو داكن، أو كما هو في جهازك.',
  'Auto': 'تلقائي',
  'Light': 'فاتح',
  'Dark': 'داكن',
  'Graphics': 'الرسوميات',
  'Auto steps the detail down by itself if the picture stutters. Lighter is easier on a phone or an old laptop.': '«تلقائي» يخفّض التفاصيل من نفسه إن تقطّعت الصورة. و«أخفّ» أرفق بالهاتف أو الحاسوب القديم.',
  'Lighter': 'أخفّ',
  'Full': 'كاملة',
  'Less motion': 'حركة أقل',
  'No confetti, bobbing pins or gliding camera. Your device\'s own setting is followed too.': 'بلا قصاصات احتفال ولا دبابيس متمايلة ولا كاميرا منزلقة. ويُتّبع إعداد جهازك أيضًا.',

  /* over the yard */
  'Over the yard': 'فوق الساحة',
  'Condition bars': 'أشرطة الحالة',
  'A bar over every forklift shows how worn it is.': 'شريط فوق كل رافعة يبيّن مدى اهترائها.',
  'Floating XP': 'نقاط الخبرة الطافية',
  'XP and stars rise from the spot where they were earned.': 'النقاط والنجوم ترتفع من المكان الذي كُسبت فيه.',
  'Cards': 'البطاقات',
  'Put away right now: {n}. A card\'s icon puts it away and brings it back.': 'المخفيّ منها الآن: {n}. أيقونة البطاقة تخفيها وتعيدها.',
  'All on show. A card\'s icon puts it away and brings it back.': 'كلها ظاهرة. أيقونة البطاقة تخفيها وتعيدها.',
  'Show all': 'أظهر الكل',

  /* notices */
  'Notices': 'الإشعارات',
  'Which ones': 'أيّها يظهر',
  'All of them': 'كلها',
  'Only what matters': 'المهم فقط',
  '“Only what matters” leaves out deliveries on time and notes in passing. Alarms, rewards and anything that is your call always show.': '«المهم فقط» يُسقط التسليمات في وقتها والملاحظات العابرة. أما التنبيهات والمكافآت وكل ما هو قرارك فتظهر دائمًا.',

  /* help, and starting over */
  'Help': 'المساعدة',
  'Start again': 'ابدأ من جديد',
  'Back to level 1 with nothing bought, and a new day in the yard.': 'عودة إلى المستوى 1 بلا مشتريات، ويوم جديد في الساحة.',
  'Reset': 'إعادة ضبط',
  'Default settings': 'الإعدادات الافتراضية',
  'Sound, display and notices as on your first visit. Your language and your career stay.': 'الصوت والعرض والإشعارات كما في زيارتك الأولى. لغتك ومسيرتك تبقيان.',
  'Restore': 'استعادة',
  'Yes, restore them': 'نعم، استعدها',
};
