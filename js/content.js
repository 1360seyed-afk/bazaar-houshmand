/* تولید محتوا و تصویر برای کالاهای فروشندگان.
   بدون مدل زبانی و بدون سرویس بیرونی: از قالب‌های دسته‌بندی، شهر، مقدار و قیمت استفاده می‌کند.
   عکس تولیدشده SVG کم‌حجم است؛ اگر فروشنده خودش عکس یا فیلم بگذارد، همان با canvas ویرایش می‌شود. */

const PALETTES = {
  'بسته‌بندی': { from: '#0f5c4d', to: '#1c9a7e', ink: '#eafff7', glyph: '▤' },
  'مواد غذایی': { from: '#8a4c12', to: '#dc8c45', ink: '#fffaf2', glyph: '◍' },
  'تجهیزات': { from: '#1f3038', to: '#4f7c8c', ink: '#eef7fb', glyph: '⌂' },
  'مواد اولیه': { from: '#5b4a12', to: '#a08a3a', ink: '#fff9e8', glyph: '❖' },
  'سایر': { from: '#2f3a44', to: '#6e7d78', ink: '#f3f7f6', glyph: '◆' }
};

const FEATURES = {
  'بسته‌بندی': ['جنس مقاوم و قابل اتکا', 'مناسب حمل و انبار', 'قابل سفارش در تیراژ بالا', 'کیفیت یکنواخت بین سفارش‌ها'],
  'مواد غذایی': ['محصول تازه و درجه‌بندی‌شده', 'بسته‌بندی بهداشتی', 'امکان نمونه پیش از خرید', 'ارسال با باربری'],
  'تجهیزات': ['سالم و آمادهٔ به‌کار', 'بازدید حضوری ممکن است', 'بسته‌بندی ایمن برای ارسال', 'شرایط در متن آگهی روشن'],
  'مواد اولیه': ['موجودی پایدار برای تولید', 'قابل تأمین ماهانه', 'تحویل با هماهنگی قبلی', 'انعطاف در مقدار سفارش'],
  'سایر': ['شرایط در متن آگهی', 'قابل بازدید حضوری', 'امکان تحویل در محل', 'قابل مذاکره برای مقدار بیشتر']
};

const DELIVERY = {
  'باغ ملک': 'تحویل در باغ ملک یا ارسال با باربری مبارکه',
  'مبارکه': 'تحویل در مبارکه یا ارسال با باربری',
  'اصفهان': 'ارسال از اصفهان با باربری یا پیک',
  'تهران': 'ارسال از تهران با باربری یا پیک'
};

const faNumber = (n) => new Intl.NumberFormat('fa-IR').format(Number(n) || 0);

function hashOf(text) {
  let hash = 0;
  for (const char of String(text)) hash = (hash * 31 + char.charCodeAt(0)) % 100000;
  return hash;
}

function escapeXml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

function wrapTitle(title, perLine = 22, maxLines = 3) {
  const words = String(title || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > perLine && line) {
      lines.push(line.trim());
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = `${line} ${word}`;
    }
  }
  if (line && lines.length < maxLines) lines.push(line.trim());
  return lines;
}

/* دستهٔ پیشنهادی از روی نام کالا؛ اگر روشن نبود، دستهٔ انتخاب‌شده می‌ماند. */
export function inferCategory(item) {
  const text = `${item.title || ''} ${item.category || ''}`;
  if (/خرما|رطب|کبکاب|مضافتی|پیارم|کشمش|پسته|بادام/.test(text)) return 'مواد غذایی';
  if (/صندلی|میز|اداری|تجهیز|مانیتور|کمد/.test(text)) return 'تجهیزات';
  if (/شکر|برنج|آرد|نمک|قند|روغن/.test(text)) return 'مواد اولیه';
  if (/کارتن|جعبه|کارتون|ظرف|لیوان|نوار|پلاستیک/.test(text)) return 'بسته‌بندی';
  return item.category || 'سایر';
}

export function buildCover(item, compact = false) {
  const category = inferCategory(item);
  const palette = PALETTES[category] || PALETTES['سایر'];
  const seed = hashOf(`${item.title}${item.city}${item.price}`);
  const rotation = (seed % 40) - 20;
  const offset = (seed % 70) + 360;
  const lines = wrapTitle(item.title);
  const titleBlock = lines
    .map((line, index) => `<tspan x="44" dy="${index === 0 ? 0 : 48}">${escapeXml(line)}</tspan>`)
    .join('');
  const features = (FEATURES[item.category] || FEATURES['سایر']).slice(0, 2);
  const featureBlock = compact ? '' : features
    .map((text, index) => `<text x="44" y="${440 + index * 30}" font-size="19" fill="${palette.ink}" opacity=".86">· ${escapeXml(text)}</text>`)
    .join('');
  const textBlock = compact ? '' : `<text x="44" y="86" font-size="17" fill="${palette.ink}" opacity=".78">bazare hooshmand · ${escapeXml(item.city || '')}</text>
    <text x="44" y="250" font-size="40" font-weight="bold" fill="${palette.ink}">${titleBlock}</text>
    <text x="44" y="356" font-size="26" fill="${palette.ink}">${faNumber(item.price)} تومان · ${escapeXml(item.unit || 'عدد')}</text>
    ${featureBlock}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="520" viewBox="0 0 640 520" font-family="Tahoma,Arial,sans-serif">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${palette.from}"/>
        <stop offset="1" stop-color="${palette.to}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="520" fill="url(#bg)"/>
    <g transform="translate(${offset},150) rotate(${rotation})" opacity=".12" fill="none" stroke="${palette.ink}" stroke-width="3">
      <rect x="-70" y="-70" width="140" height="140" rx="24"/>
      <rect x="40" y="-20" width="90" height="90" rx="18"/>
    </g>
    ${textBlock}
    <circle cx="430" cy="240" r="200" fill="${palette.ink}" opacity=".08"/>
    ${subjectSvg(subjectKind(item))}
    <text x="596" y="486" text-anchor="end" font-size="16" fill="${palette.ink}" opacity=".7">${escapeXml(item.category || '')}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function subjectKind(item) {
  const text = `${item.title || ''} ${item.category || ''}`;
  if (/خرما|رطب|کبکاب|مضافتی|پیارم|سایر مواد غذایی/.test(text)) return 'dates';
  if (/صندلی|میز|اداری|تجهیز/.test(text)) return 'chair';
  if (/شکر|برنج|آرد|مواد اولیه|نمک|قند/.test(text)) return 'sack';
  if (/ظرف|لیوان|یک‌بار|بسته‌های/.test(text)) return 'cup';
  return 'crate';
}

function subjectSvg(kind) {
  if (kind === 'dates') {
    return `<g transform="translate(430,120)">
      <ellipse cx="0" cy="310" rx="140" ry="22" fill="#061a15" opacity=".2"/>
      <path d="M-20 40 C-90 -10 -170 10 -200 70 C-130 92 -60 76 -20 52 Z" fill="#2f7f4f"/>
      <path d="M30 30 C90 -40 180 -20 210 40 C150 66 80 58 30 46 Z" fill="#3c9a62"/>
      <path d="M-130 210 L130 210 L104 300 L-104 300 Z" fill="#a9713f"/>
      <path d="M-130 210 L130 210 L120 236 L-120 236 Z" fill="#c98a52"/>
      <g fill="#5a3116">
        <ellipse cx="-46" cy="150" rx="38" ry="27" transform="rotate(-18 -46 150)"/>
        <ellipse cx="34" cy="168" rx="38" ry="27" transform="rotate(14 34 168)"/>
        <ellipse cx="-2" cy="106" rx="38" ry="27" transform="rotate(-4 -2 106)"/>
        <ellipse cx="-84" cy="118" rx="32" ry="23" transform="rotate(-30 -84 118)"/>
        <ellipse cx="76" cy="112" rx="32" ry="23" transform="rotate(24 76 112)"/>
        <ellipse cx="104" cy="158" rx="30" ry="22" transform="rotate(30 104 158)"/>
        <ellipse cx="-110" cy="166" rx="30" ry="22" transform="rotate(-34 -110 166)"/>
      </g>
      <g fill="#8a5a34" opacity=".85">
        <ellipse cx="-52" cy="140" rx="12" ry="7" transform="rotate(-18 -52 140)"/>
        <ellipse cx="26" cy="158" rx="12" ry="7" transform="rotate(14 26 158)"/>
        <ellipse cx="-10" cy="96" rx="12" ry="7"/>
      </g>
    </g>`;
  }
  if (kind === 'chair') {
    return `<g transform="translate(420,130)">
      <ellipse cx="0" cy="320" rx="150" ry="22" fill="#061a15" opacity=".2"/>
      <rect x="-96" y="-30" width="192" height="124" rx="28" fill="#37474f"/>
      <rect x="-76" y="-14" width="152" height="92" rx="20" fill="#455a64"/>
      <rect x="-104" y="100" width="208" height="40" rx="16" fill="#455a64"/>
      <rect x="-104" y="100" width="208" height="40" rx="16" fill="#4e6270" opacity=".6"/>
      <rect x="-12" y="140" width="24" height="74" rx="8" fill="#2b3a42"/>
      <g stroke="#2b3a42" stroke-width="12" stroke-linecap="round">
        <path d="M0 214 L-96 268"/>
        <path d="M0 214 L96 268"/>
        <path d="M0 214 L-30 290"/>
        <path d="M0 214 L30 290"/>
        <path d="M-96 268 L-96 290"/>
        <path d="M96 268 L96 290"/>
      </g>
      <g fill="#1f2b31">
        <circle cx="-96" cy="294" r="12"/>
        <circle cx="96" cy="294" r="12"/>
        <circle cx="-30" cy="296" r="12"/>
        <circle cx="30" cy="296" r="12"/>
      </g>
    </g>`;
  }
  if (kind === 'sack') {
    return `<g transform="translate(430,120)">
      <ellipse cx="0" cy="320" rx="140" ry="22" fill="#061a15" opacity=".2"/>
      <path d="M-96 110 C-122 210 -70 310 0 310 C70 310 122 210 96 110 Z" fill="#e2d6b6"/>
      <path d="M-96 110 C-122 210 -70 310 0 310 L0 110 Z" fill="#f2ead2" opacity=".7"/>
      <path d="M-64 110 L-40 34 L0 74 L40 34 L64 110 Z" fill="#d9cba6"/>
      <path d="M-52 96 L52 96" stroke="#b9a980" stroke-width="7"/>
      <rect x="-52" y="170" width="104" height="52" rx="10" fill="#147d68" opacity=".85"/>
      <g fill="#ffffff" opacity=".9">
        <polygon points="70,250 84,244 96,254 84,264"/>
        <polygon points="88,272 102,266 112,276 100,284"/>
        <polygon points="62,276 74,270 84,280 72,288"/>
      </g>
    </g>`;
  }
  if (kind === 'cup') {
    return `<g transform="translate(430,130)">
      <ellipse cx="0" cy="320" rx="140" ry="22" fill="#061a15" opacity=".2"/>
      <g transform="translate(-58,-18)">
        <path d="M-62 40 L62 40 L42 240 L-42 240 Z" fill="#dceae4"/>
        <ellipse cx="0" cy="40" rx="62" ry="16" fill="#eaf5f0"/>
      </g>
      <path d="M-84 60 L84 60 L56 290 L-56 290 Z" fill="#f6fbf9"/>
      <g fill="#bfe3d6">
        <path d="M-76 120 L76 120 L72 146 L-72 146 Z"/>
        <path d="M-70 186 L70 186 L66 212 L-66 212 Z"/>
      </g>
      <ellipse cx="0" cy="60" rx="84" ry="20" fill="#e2f0ea"/>
      <ellipse cx="0" cy="60" rx="66" ry="14" fill="#cfe7dd"/>
    </g>`;
  }
  return `<g transform="translate(420,130)">
    <ellipse cx="0" cy="300" rx="160" ry="24" fill="#061a15" opacity=".2"/>
    <g transform="translate(-118,26) scale(.72)">
      <polygon points="0,0 120,60 0,120 -120,60" fill="#d9b58a"/>
      <polygon points="-120,60 0,120 0,230 -120,170" fill="#b98d5f"/>
      <polygon points="120,60 0,120 0,230 120,170" fill="#a2724a"/>
      <path d="M0 0 L0 120" stroke="#eadcc2" stroke-width="16"/>
    </g>
    <g transform="translate(10,110)">
      <polygon points="0,0 130,64 0,128 -130,64" fill="#e0bd93"/>
      <polygon points="-130,64 0,128 0,240 -130,176" fill="#c39668"/>
      <polygon points="130,64 0,128 0,240 130,176" fill="#ab7a50"/>
      <path d="M0 0 L0 128" stroke="#f0e2c9" stroke-width="18"/>
      <path d="M-130 64 L130 64" stroke="#8a5f3a" stroke-width="3" opacity=".5"/>
    </g>
    <path d="M-96 62 L-40 34 L-8 50" stroke="#c89b6a" stroke-width="6" fill="none" stroke-linecap="round"/>
  </g>`;
}

export function buildContent(item) {
  const category = inferCategory(item);
  const features = FEATURES[category] || FEATURES['سایر'];
  const delivery = DELIVERY[item.city] || `تحویل در ${item.city} با هماهنگی قبلی`;
  const quantity = Number(item.quantity) || 0;
  const unit = item.unit || 'عدد';
  const price = Number(item.price) || 0;
  const description = [
    `${item.title} در دستهٔ ${category} از ${item.city} عرضه می‌شود؛ موجودی ${faNumber(quantity)} ${unit} و قیمت ${faNumber(price)} تومان برای هر ${unit}.`,
    `${delivery}. شرایط و کیفیت را پیش از معامله مستقیم با فروشنده بررسی کن؛ کارمزد پلتفرم از هر طرف ۲٪ است.`
  ].join(' ');
  const tags = [category, item.city, `${unit}`, 'خرید عمده', 'بازار باغ ملک']
    .filter(Boolean)
    .slice(0, 5);
  return {
    subtitle: `${category} · ${item.city} · موجودی ${faNumber(quantity)} ${unit}`,
    description,
    features,
    tags,
    delivery
  };
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('این فایل عکس خوانده نشد.')); };
    image.src = url;
  });
}

function videoFrame(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadeddata = () => { video.currentTime = Math.min(1, (video.duration || 2) / 3); };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 960;
      canvas.height = video.videoHeight || 540;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('از این فیلم پوستر ساخته نشد.'));
      image.src = canvas.toDataURL('image/jpeg', 0.9);
    };
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error('این فیلم خوانده نشد.')); };
    video.src = url;
  });
}

/* ویرایش: کوچک‌کردن تا ۱۰۰۰ پیکسل، اصلاح نور و رنگ، و نوار نام پلتفرم */
export async function editMedia(file) {
  if (!file) return '';
  const source = String(file.type || '').startsWith('video/') ? await videoFrame(file) : await loadImage(file);
  const max = 1000;
  const ratio = Math.min(1, max / Math.max(source.width || max, source.height || max));
  const width = Math.round((source.width || max) * ratio);
  const height = Math.round((source.height || max) * ratio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.filter = 'contrast(1.07) saturate(1.12) brightness(1.03)';
  context.drawImage(source, 0, 0, width, height);
  context.filter = 'none';

  const strip = Math.max(26, Math.round(height * 0.09));
  const gradient = context.createLinearGradient(0, height - strip * 2, 0, height);
  gradient.addColorStop(0, 'rgba(7,26,21,0)');
  gradient.addColorStop(1, 'rgba(7,26,21,.72)');
  context.fillStyle = gradient;
  context.fillRect(0, height - strip * 2, width, strip * 2);
  context.fillStyle = '#eafff7';
  context.font = `${Math.max(12, Math.round(strip * 0.5))}px Tahoma, Arial`;
  context.fillText('bazare hooshmand', Math.round(width * 0.04), height - Math.round(strip * 0.38));
  context.fillStyle = 'rgba(234,255,247,.75)';
  context.font = `${Math.max(10, Math.round(strip * 0.36))}px Tahoma, Arial`;
  context.textAlign = 'right';
  context.fillText('ویرایش خودکار', width - Math.round(width * 0.04), height - Math.round(strip * 0.38));

  return canvas.toDataURL('image/jpeg', 0.78);
}
