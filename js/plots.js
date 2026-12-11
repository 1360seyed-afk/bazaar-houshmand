/* نقشهٔ بازار و قیمت‌گذاری جای حجره‌ها.
   بازار سه دالان دارد و هر دالان شش جای در هر سمت (جمعاً ۳۶ جای).
   دید (میزان عبور) و اجارهٔ پیشنهادی همان فرمول جدول bazaar_plots است:
   - وسط دالان بیشترین عبور را دارد و از وسط دور شوی عبور کم می‌شود
   - دالان ۲ دالان اصلی است و ضریب ۱ دارد؛ دو دالان دیگر ضریب ۰٫۸
   - گوشه‌های هر دالان ۰٫۱ امتیاز بیشتر دارند (دیده‌شدن بهتر از دو طرف)
   - اجارهٔ ماهانه = (دید + امتیاز گوشه) × ۲ میلیون تومان، گرد به ده‌هزار تومان
   منبع اصلی عددها جدول bazaar_plots است؛ این فایل برای نمایش و حالت نمایشی است. */

export const ALLEY_COUNT = 3;
export const SLOTS_PER_SIDE = 6;

export const CATEGORY_ACCENT = {
  'بسته‌بندی': '#8a5a2b',
  'مواد غذایی': '#0f5c4d',
  'تجهیزات': '#2f4858',
  'مواد اولیه': '#6b8e23',
  'خدمات و کار محلی': '#7d5ba6',
  'سایر': '#147d68'
};

const digits = (text) => String(text).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

export function faNumber(n) {
  return new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
}

export function seedPlots() {
  const plots = [];
  for (let alley = 1; alley <= ALLEY_COUNT; alley += 1) {
    for (const side of ['left', 'right']) {
      for (let slot = 1; slot <= SLOTS_PER_SIDE; slot += 1) {
        const id = (alley - 1) * 12 + (side === 'left' ? 0 : SLOTS_PER_SIDE) + slot;
        const corner = slot === 1 || slot === SLOTS_PER_SIDE;
        const traffic = Math.round((1 - Math.abs(slot - 3.5) / 4) * (alley === 2 ? 1 : 0.8) * 100) / 100;
        const baseRent = Math.round(((traffic + (corner ? 0.1 : 0)) * 2000000) / 10000) * 10000;
        plots.push({ id, alley, side, slot, traffic, corner, baseRent });
      }
    }
  }
  return plots;
}

export function plotLabel(plot) {
  return `دالان ${digits(plot.alley)} · سمت ${plot.side === 'left' ? 'چپ' : 'راست'} · جای ${digits(plot.slot)}`;
}

export function trafficLabel(plot) {
  return `${faNumber(Math.round(plot.traffic * 100))}٪`;
}

export function rentLabel(plot) {
  return `${faNumber(plot.baseRent)} تومان در ماه`;
}
