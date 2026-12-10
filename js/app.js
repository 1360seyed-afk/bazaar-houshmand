import { api, mode, feeRate, feeBreakdown, computeMatches } from './api.js';
import { mountHeroScene, unmountHeroScene } from './scene.js';
import { initWelcome } from './welcome.js';
import { buildCover, buildContent, editMedia, inferCategory } from './content.js';
import { mountMarketNodes, unmountMarketNodes } from './nodes.js';
import { mountShowcase, unmountShowcase, viewColor } from './showcase.js';

const CATEGORIES = ['بسته‌بندی', 'مواد غذایی', 'تجهیزات', 'مواد اولیه', 'خدمات و کار محلی', 'سایر'];
const UNITS = ['عدد', 'کیلوگرم', 'تن', 'بسته', 'متر', 'لیتر', 'ساعت', 'نفر', 'روز'];
const SALE_KIND_LABEL = { surplus: 'فروش فوری محصول مازاد', preharvest: 'پیش‌فروش برداشت آینده' };
const SELLER_TYPE_LABEL = { producer: 'مستقیم از تولیدکننده', business: 'کسب‌وکار', shop: 'فروشگاه', individual: '' };
const DELIVERY_LABEL = { pickup: 'تحویل حضوری', local: 'تحویل محلی', shipping: 'ارسال باربری', both: 'حضوری یا ارسال' };
const MARKET_MODES = [
  { id: 'all', label: 'همهٔ عرضه‌ها' },
  { id: 'surplus', label: 'فروش فوری و مازاد' },
  { id: 'preharvest', label: 'پیش‌فروش برداشت' },
  { id: 'producer', label: 'مستقیم از تولیدکننده' },
  { id: 'service', label: 'خدمات محلی' }
];
const CHAT_KEY = 'bazaar-houshmand-chat';

const state = {
  view: 'home',
  loading: true,
  error: '',
  busy: false,
  user: null,
  listings: [],
  requests: [],
  notifications: [],
  chat: [],
  marketSearch: '',
  category: 'همه',
  marketMode: 'all',
  cityFilter: 'همه',
  sort: 'new'
};

const page = document.getElementById('page');
const faNumber = (n) => new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
const faPercent = (n) => `${faNumber(Math.round(n * 1000) / 10)}٪`;
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const minutes = (Date.now() - d.getTime()) / 60000;
  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${faNumber(Math.round(minutes))} دقیقه پیش`;
  if (minutes < 1440) return `${faNumber(Math.round(minutes / 60))} ساعت پیش`;
  return new Intl.DateTimeFormat('fa-IR', { month: 'long', day: 'numeric' }).format(d);
}

function toFaDigits(text) {
  return String(text).replace(/\d[\d,]*\d|\d/g, (m) => faNumber(m.replace(/,/g, '')));
}

/* --- MVP نجات محصول و حذف واسطه: مهلت، پیش‌فروش و خرید مستقیم --- */
function daysLeft(iso) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.ceil(ms / 86400000);
}
function dateFa(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long' }).format(d);
}
function itemBadges(item) {
  const badges = [];
  if (item.saleKind === 'surplus') {
    const left = daysLeft(item.expiresAt);
    badges.push(`<span class="offer-badge urgent">فوری و مازاد${left != null ? ` · ${left >= 0 ? `${faNumber(left)} روز فرصت` : 'مهلت گذشته'}` : ''}</span>`);
  }
  if (item.saleKind === 'preharvest') badges.push(`<span class="offer-badge pre">پیش‌فروش${item.availableFrom ? ` · آماده از ${escapeHtml(dateFa(item.availableFrom))}` : ''}</span>`);
  if (item.sellerType === 'producer') badges.push('<span class="offer-badge producer">مستقیم از تولیدکننده · بی‌واسطه</span>');
  return badges.join('');
}
function offerMeta(item) {
  const parts = [];
  if (item.minOrder) parts.push(`حداقل سفارش ${faNumber(item.minOrder)} ${escapeHtml(item.unit)}`);
  if (DELIVERY_LABEL[item.delivery]) parts.push(DELIVERY_LABEL[item.delivery]);
  if (item.saleKind === 'preharvest' && item.availableFrom) parts.push(`برداشت از ${escapeHtml(dateFa(item.availableFrom))}`);
  if (item.saleKind === 'surplus' && item.expiresAt) parts.push(`مهلت فروش تا ${escapeHtml(dateFa(item.expiresAt))}`);
  return parts;
}
function requestDeadline(req) {
  const left = daysLeft(req.neededBy);
  if (left == null) return '';
  if (left < 0) return '<span class="offer-badge urgent">مهلت نیاز گذشته</span>';
  if (left <= 3) return `<span class="offer-badge urgent">نیاز فوری · ${faNumber(left)} روز مانده</span>`;
  return `<span class="offer-badge pre">مهلت نیاز تا ${escapeHtml(dateFa(req.neededBy))}</span>`;
}
function goMarketMode(modeId) {
  clearToast();
  state.marketMode = modeId;
  state.view = 'market';
  location.hash = 'market';
  render();
}

function platformReport() {
  const listings = state.listings.length;
  const requests = state.requests.length;
  const matches = computeMatches(state.listings, state.requests).length;
  const samples = state.listings.filter((item) => item.sample).length;
  const who = state.user?.name ? `${state.user.name} عزیز، ` : '';
  return `${who}بازار هوشمند این بخش‌ها را دارد: خانه، بازار کالا، درخواست‌های خرید، تطبیق پیشنهادی، دستیار انتخاب، اعلان‌ها و حساب من. `
    + `همین حالا ${faNumber(listings)} کالا و ${faNumber(requests)} درخواست خرید روی سرور است، ${faNumber(matches)} تطبیق پیشنهادی ساخته شده و ${faNumber(samples)} کالا هم نمونهٔ نمایشی است. `
    + 'نسخهٔ اول پوشش می‌دهد: ثبت کالا با تصویر و محتوای خودکار، ثبت درخواست خرید، تطبیق بر اساس دسته‌بندی، شهر، مقدار و بودجه، اعلان فوری، ورود با ایمیل و رمز، کارمزد دو درصد از هر طرف، فروش فوری محصول مازاد با مهلت فروش، پیش‌فروش برداشت آینده، خرید مستقیم از تولیدکننده بدون واسطه، خدمات محلی و دستورهای صوتی. '
    + 'هنوز پوشش نمی‌دهد: پرداخت و درگاه، مدل هوش مصنوعی واقعی، اپلیکیشن موبایل، و اتصال به اینستاگرام و واتس‌اپ و تلگرام و لینکدین و یوتیوب.';
}

function speakPlatformReport() {
  speak(platformReport());
  showToast('گزارش صوتی بازار پخش می‌شود؛ اگر صدا نیامد، متن پایین همین صفحه است.');
}

let toastTimer;
function clearToast() {
  const el = document.getElementById('toast');
  if (!el) return;
  clearTimeout(toastTimer);
  el.classList.remove('show');
}
function showToast(text) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function iconPin() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
}
function iconSearch() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg>';
}
function iconMic() {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
}

/* ---------- دستیار صوتی ---------- */

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
let listening = false;

const VOICE_COMMANDS = [
  { match: ['فروش فوری', 'محصول مازاد', 'مازاد', 'نجات محصول'], run: () => goMarketMode('surplus'), say: 'فروش فوری و محصولات مازاد را نشان می‌دهم.' },
  { match: ['پیش فروش', 'پیش‌فروش', 'برداشت آینده'], run: () => goMarketMode('preharvest'), say: 'پیش‌فروش برداشت‌های آینده باز شد.' },
  { match: ['تولیدکننده', 'بی واسطه', 'بی‌واسطه', 'مستقیم'], run: () => goMarketMode('producer'), say: 'عرضهٔ مستقیم از تولیدکننده‌ها باز شد.' },
  { match: ['خدمات محلی', 'خدمات', 'کارگر', 'تعمیرکار', 'حمل بار'], run: () => goMarketMode('service'), say: 'خدمات و کار محلی باز شد.' },
  { match: ['گزارش', 'چه بخش', 'ام وی پی', 'چی داره'], run: () => speakPlatformReport(), say: 'گزارش صوتی بازار هوشمند را پخش می‌کنم.' },
  { match: ['ثبت کالا', 'کالای جدید', 'کالای قابل فروش'], run: () => openEntryModal('listing'), say: 'فرم ثبت کالا باز شد.' },
  { match: ['ثبت درخواست', 'درخواست جدید'], run: () => openEntryModal('request'), say: 'فرم ثبت درخواست خرید باز شد.' },
  { match: ['اعلان', 'پیام‌های تازه'], run: () => setView('notifications'), say: 'اعلان‌ها باز شد.' },
  { match: ['حساب', 'ورود', 'ثبت نام', 'ثبت‌نام'], run: () => setView('account'), say: 'حساب من باز شد.' },
  { match: ['تطبیق'], run: () => setView('matches'), say: 'تطبیق‌های پیشنهادی باز شد.' },
  { match: ['درخواست'], run: () => setView('requests'), say: 'درخواست‌های خرید باز شد.' },
  { match: ['بازار', 'کالا'], run: () => setView('market'), say: 'بازار کالا باز شد.' },
  { match: ['دستیار'], run: () => setView('assistant'), say: 'دستیار انتخاب باز شد.' },
  { match: ['خانه', 'صفحهٔ اصلی'], run: () => setView('home'), say: 'خانه باز شد.' }
];

function normalizeVoice(text) {
  return String(text || '').replace(/[\u200c\u200e\u200f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function speak(text) {
  const said = String(text || '').trim();
  if (!said || !window.speechSynthesis) return;
  try {
    speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(said);
    utter.lang = 'fa-IR';
    speechSynthesis.speak(utter);
  } catch { /* گفتار اختیاری است */ }
}

function paintMic(on) {
  listening = on;
  document.querySelectorAll('#assistantMic, .voice-button, .nav-voice').forEach((el) => {
    el.classList.toggle('listening', on);
  });
}

function runVoiceCommand(text) {
  const said = normalizeVoice(text);
  if (!said) return;
  const hit = VOICE_COMMANDS.find((command) => command.match.some((word) => said.includes(word)));
  if (!hit) {
    const reply = 'دستور را نفهمیدم. مثلاً بگو «برو بازار» یا «ثبت کالا».';
    showToast(reply);
    speak(reply);
    return;
  }
  hit.run();
  showToast(hit.say);
  speak(hit.say);
}

function dedupeChatHistory(entries) {
  if (!Array.isArray(entries)) return [];
  const clean = [];
  for (let i = 0; i < entries.length; i += 1) {
    const message = entries[i];
    const next = entries[i + 1];
    const previousQuestion = clean[clean.length - 2];
    const previousAnswer = clean[clean.length - 1];
    if (message?.role === 'user' && next?.role === 'ai'
      && previousQuestion?.role === 'user' && previousAnswer?.role === 'ai'
      && message.text === previousQuestion.text && next.text === previousAnswer.text) {
      i += 1;
      continue;
    }
    if (message && ['user', 'ai'].includes(message.role) && typeof message.text === 'string') clean.push(message);
  }
  return clean.slice(-40);
}

function askAssistant(question) {
  const text = String(question || '').trim();
  if (!text) return;
  const answer = assistantAnswer(text);
  state.chat.push({ role: 'user', text });
  state.chat.push({ role: 'ai', text: answer });
  try { localStorage.setItem(CHAT_KEY, JSON.stringify(state.chat.slice(-40))); } catch { /* بی‌اهمیت */ }
  render();
  document.getElementById('assistantInput')?.focus();
  speak(answer.replace(/\n+/g, ' ').slice(0, 240));
}

function stopVoice() {
  paintMic(false);
  if (recognizer) { try { recognizer.stop(); } catch { /* بی‌اهمیت */ } }
}

function toggleVoice(mode) {
  if (!SpeechRecognition) {
    showToast('این مرورگر ضبط صدا را پشتیبانی نمی‌کند؛ صفحه را در Safari باز کن.');
    return;
  }
  if (listening) { stopVoice(); return; }
  const input = mode === 'assistant' ? document.getElementById('assistantInput') : null;
  if (input) input.value = '';
  recognizer = new SpeechRecognition();
  recognizer.lang = 'fa-IR';
  recognizer.interimResults = true;
  recognizer.continuous = false;
  recognizer.maxAlternatives = 1;
  let heard = '';
  recognizer.onstart = () => {
    paintMic(true);
    showToast(mode === 'assistant' ? 'گوش می‌دهم؛ پرسشت را بگو…' : 'دستورت را بگو…');
  };
  recognizer.onresult = (event) => {
    let text = '';
    for (let i = 0; i < event.results.length; i += 1) text += event.results[i][0].transcript;
    heard = text;
    if (input) input.value = text;
  };
  recognizer.onerror = (event) => {
    const reasons = {
      'not-allowed': 'اجازهٔ میکروفن داده نشد؛ آن را در تنظیمات مرورگر فعال کن.',
      'service-not-allowed': 'اجازهٔ میکروفن داده نشد؛ آن را در تنظیمات مرورگر فعال کن.',
      'no-speech': 'صدایی نشنیدم؛ دوباره میکروفن را بزن.',
      'audio-capture': 'میکروفن پیدا نشد.',
      network: 'تشخیص گفتار به سرویس مرورگر نیاز دارد؛ این صفحه را در Safari باز کن.'
    };
    showToast(reasons[event.error] || 'ضبط صدا قطع شد.');
  };
  recognizer.onend = () => {
    paintMic(false);
    if (!heard.trim()) return;
    if (mode === 'assistant') askAssistant(heard);
    else runVoiceCommand(heard);
  };
  try { recognizer.start(); } catch { paintMic(false); }
}

/* ---------- نوار وضعیت و سرصفحه ---------- */

function paintChrome() {
  const strip = document.getElementById('modeStrip');
  const note = document.getElementById('modeNote');
  if (mode === 'supabase') {
    strip.className = 'demo-strip ok';
    strip.textContent = 'متصل به سرور · کالاها، درخواست‌ها و اعلان‌ها بین همهٔ کاربران مشترک است';
    note.innerHTML = '<strong>اتصال</strong>دادهٔ مشترک بین کاربران و به‌روزرسانی زنده فعال است.';
  } else {
    strip.className = 'demo-strip warn';
    strip.textContent = 'حالت نمایشی · اتصال به سرور برقرار نیست؛ داده‌ها فقط در همین مرورگر می‌مانند';
    note.innerHTML = '<strong>اتصال</strong>ثبت‌ها فقط روی همین دستگاه ذخیره می‌شوند.';
  }
  const chip = document.getElementById('userName');
  const avatar = document.getElementById('userAvatar');
  if (state.user) {
    chip.textContent = state.user.name || state.user.email || 'حساب من';
    avatar.textContent = String(state.user.name || state.user.email || '؟').slice(0, 1);
  } else {
    chip.textContent = 'ورود / ثبت‌نام';
    avatar.textContent = '؟';
  }
  const unread = state.notifications.filter((n) => !n.read).length;
  const badge = document.getElementById('notificationBadge');
  badge.textContent = faNumber(unread);
  badge.hidden = !unread;
}

/* ---------- اجزای صفحه ---------- */

function header(title, subtitle, button = '') {
  return `<div class="page-head"><div><div class="eyebrow">bazare hooshmand · ${mode === 'supabase' ? 'نسخهٔ متصل' : 'نسخهٔ نمایشی'}</div><h1>${title}</h1><p>${subtitle}</p></div>${button}</div>`;
}

function itemCard(item) {
  const generated = buildContent(item);
  const cover = item.photo || item.cover || buildCover(item, true);
  const sourceText = item.contentText || generated.subtitle;
  const subtitle = sourceText.length > 120 ? `${sourceText.slice(0, 120).trimEnd()}…` : sourceText;
  const features = (item.features?.length ? item.features : generated.features).slice(0, 2);
  return `<article class="listing-card">
    <div class="listing-main">
      <div class="listing-cover">
        <img src="${cover}" alt="${escapeHtml(item.title)}" loading="lazy">
        ${item.sample ? '<span class="cover-badge sample">نمونه</span>' : ''}
      </div>
      <div class="listing-info">
        <div>
          <h3 class="listing-title">${escapeHtml(item.title)}</h3>
          <p class="listing-description">${escapeHtml(subtitle)}</p>
          ${itemBadges(item)}
          <div class="feature-chips">${features.map((feature) => `<span class="feature-chip">${escapeHtml(feature)}</span>`).join('')}</div>
        </div>
      </div>
      <div class="listing-price"><strong>${faNumber(item.price)} تومان</strong><small>برای هر ${escapeHtml(item.unit)}</small></div>
    </div>
    <div class="listing-meta">
      <div class="meta-line">
        <span>${iconPin()} ${escapeHtml(item.city)}</span>
        <span>${faNumber(item.quantity)} ${escapeHtml(item.unit)}</span>
        <span class="tag">${escapeHtml(item.category)}</span>
        <span class="tag">${escapeHtml(item.ownerName)}</span>
        ${offerMeta(item).map((part) => `<span class="tag tag-offer">${part}</span>`).join('')}
      </div>
      <button class="btn btn-light btn-small" data-action="deal" data-listing="${escapeHtml(item.id)}">ثبت معامله</button>
    </div>
  </article>`;
}

function requestCard(req) {
  return `<article class="request-card">
    <h3>${escapeHtml(req.title)}</h3>
    <p>${escapeHtml(req.description || '')}</p>
    <div class="request-details">
      <span class="request-detail">${escapeHtml(req.category)}</span>
      <span class="request-detail">${faNumber(req.quantity)} ${escapeHtml(req.unit)}</span>
      <span class="request-detail">بودجه تا ${faNumber(req.budget)} تومان / ${escapeHtml(req.unit)}</span>
      <span class="request-detail">${escapeHtml(req.city)}</span>
      ${requestDeadline(req)}
    </div>
    <div class="listing-meta">
      <span class="meta-line">خریدار: ${escapeHtml(req.buyerName)}</span>
      <button class="btn btn-quiet btn-small" data-action="deal" data-request="${escapeHtml(req.id)}">پیشنهاد معامله</button>
    </div>
  </article>`;
}

function matchCard(m) {
  const quantity = Math.min(m.listing.quantity, m.req.quantity);
  const { sellerFee, buyerFee, buyerTotal, sellerPayout } = feeBreakdown(m.listing.price, quantity);
  return `<article class="match-card">
    <div class="match-card-top">
      <div>
        <h3>${escapeHtml(m.listing.title)}</h3>
        <p>برای درخواست: ${escapeHtml(m.req.title)}</p>
      </div>
      <span class="score-pill">${faNumber(m.score)}٪ تطبیق</span>
    </div>
    <div class="match-reason">${escapeHtml(m.reasons.slice(0, 3).join(' · '))}</div>
    <div class="match-reason">نمونهٔ ${faNumber(quantity)} ${escapeHtml(m.listing.unit)} با کارمزد ۲٪ از هر طرف: پرداختی خریدار ${faNumber(buyerTotal)} تومان، دریافتی فروشنده ${faNumber(sellerPayout)} تومان (کارمزد ${faNumber(sellerFee + buyerFee)} تومان)</div>
    <button class="btn btn-quiet btn-small" data-action="deal" data-listing="${escapeHtml(m.listing.id)}" data-request="${escapeHtml(m.req.id)}">ثبت معامله</button>
  </article>`;
}

/* ---------- نماها ---------- */

function viewRow(item, tag, title, text, flip) {
  const box = item
    ? `<div class="view-box" data-view-box="${escapeHtml(item.id)}" style="background:${viewColor(item.category)}"><img class="view-photo" src="${escapeHtml(item.photo || item.cover || buildCover(item, true))}" alt="${escapeHtml(item.title)}"></div>`
    : '<div class="view-box" style="background:#d4f0e6"></div>';
  const price = item ? `<div class="view-price">${escapeHtml(item.title)} · ${faNumber(item.price)} تومان برای هر ${escapeHtml(item.unit)}</div>` : '';
  return `<section class="view-row${flip ? ' flip' : ''}">
    <div class="view-copy"><span class="view-tag">${tag}</span><h2>${title}</h2><p>${text}</p>${price}</div>
    ${box}
  </section>`;
}

function renderHome() {
  const matches = computeMatches(state.listings, state.requests).slice(0, 2);
  const recent = state.listings.slice(0, 3);
  const urgentOffers = state.listings
    .filter((x) => x.saleKind === 'surplus' || x.saleKind === 'preharvest' || x.sellerType === 'producer')
    .sort((a, b) => (daysLeft(a.expiresAt) ?? 999) - (daysLeft(b.expiresAt) ?? 999))
    .slice(0, 4);
  const urgentPanel = `<section class="panel urgent-panel">
      <div class="panel-head"><div><h2>نجات محصول و خرید مستقیم از تولیدکننده</h2><p class="listing-description">محصول مازاد با مهلت فروش، پیش‌فروش برداشت و عرضهٔ بی‌واسطهٔ تولیدکننده‌ها؛ قبل از آنکه محصول هدر برود یا چند واسطه قیمتش را بالا ببرد.</p></div><button class="btn btn-quiet btn-small" type="button" data-mode-go="surplus">همهٔ فروش فوری ←</button></div>
      <div class="listing-stack">${urgentOffers.length ? urgentOffers.map(itemCard).join('') : '<div class="empty-state"><strong>هنوز عرضهٔ فوری یا تولیدکننده‌ای ثبت نشده</strong>اولین محصول مازاد یا برداشتت را با نوع عرضهٔ «فروش فوری» یا «پیش‌فروش» ثبت کن تا اینجا دیده شود.</div>'}</div>
    </section>`;
  return `<section class="home-hero">
    <div class="home-kicker">bazare hooshmand · خرید و فروش محلی</div>
    <h1>بازار هوشمند، شفاف و بی‌واسطه</h1>
    <p>محصول مازاد و برداشتت را قبل از هدررفت، مستقیم و با قیمت شفاف بفروش؛ خریدار هم بدون واسطهٔ گران از تولیدکنندهٔ محلی می‌خرد.</p>
    <div class="home-actions">
      <button class="btn btn-primary" data-action="new-listing">＋ ثبت کالای قابل فروش</button>
      <button class="btn btn-light" data-action="new-request">ثبت درخواست خرید</button>
    </div>
    <div class="home-3d" id="home3d" aria-label="کالاهای بازار در مدار سه‌بعدی"></div>
  </section>
  ${urgentPanel}
  ${viewRow(state.listings[0], 'فروشنده', 'کالای خودت را ثبت کن', 'عکس واقعی کالا را بگذار؛ محتوا، ویژگی‌ها و قیمت را بازار برایت می‌سازد. هر معامله با کارمزد ۲٪ از هر طرف انجام می‌شود.', false)}
  ${viewRow(state.listings[1] || state.listings[0], 'خریدار', 'نیازت را ثبت کن', 'درخواست خرید بده تا فروشندهٔ متناسب را ببینی. تطبیق بر اساس دسته، شهر، مقدار و بودجه است.', true)}
  <section class="stats">
    <div class="stat-card"><span class="stat-icon">▤</span><div><strong>${faNumber(state.listings.length)}</strong><small>کالای فعال در بازار</small></div></div>
    <div class="stat-card"><span class="stat-icon">⌕</span><div><strong>${faNumber(state.requests.length)}</strong><small>درخواست خرید</small></div></div>
    <div class="stat-card"><span class="stat-icon">⇄</span><div><strong>${faNumber(computeMatches(state.listings, state.requests).length)}</strong><small>تطبیق پیشنهادی</small></div></div>
  </section>
  <section class="panel voice-report">
    <div class="panel-head"><h2>بازار هوشمند چه بخش‌هایی دارد؟</h2><button class="btn btn-quiet btn-small" type="button" data-action="voice-report">شنیدن گزارش صوتی</button></div>
    <p class="listing-description">خانه، بازار کالا، درخواست‌های خرید، تطبیق پیشنهادی، دستیار انتخاب، اعلان‌ها و حساب من. نسخهٔ اول پوشش می‌دهد: ثبت کالا با تصویر و محتوای خودکار، ثبت درخواست، تطبیق، اعلان فوری، ورود با ایمیل و رمز، کارمزد ۲٪ از هر طرف و دستورهای صوتی. هنوز پوشش نمی‌دهد: پرداخت و درگاه، مدل هوش مصنوعی واقعی، اپلیکیشن موبایل و اتصال به شبکه‌های اجتماعی.</p>
  </section>
  <section class="match-preview">
    <div class="match-preview-top">
      <div><h2>تطبیق‌های پیشنهادی</h2><p>پیشنهادها با قواعد روشن (دسته‌بندی، شهر، مقدار، بودجه) ساخته می‌شوند.</p></div>
      <button class="text-link" data-view="matches">دیدن همهٔ تطبیق‌ها ←</button>
    </div>
    <div class="match-grid">${matches.length ? matches.map(matchCard).join('') : '<div class="empty-state">هنوز تطبیقی پیدا نشد؛ با ثبت کالا یا درخواست خرید، پیشنهادها ساخته می‌شوند.</div>'}</div>
  </section>
  <div class="content-grid">
    <section class="panel">
      <div class="panel-head"><h2>تازه‌ترین کالاهای قابل معامله</h2><button class="text-link" data-view="market">بازار کالا ←</button></div>
      <div class="listing-stack">${recent.length ? recent.map(itemCard).join('') : '<div class="empty-state"><strong>هنوز کالایی ثبت نشده</strong>اولین کالای خودت را ثبت کن.</div>'}</div>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>درخواست‌های خرید تازه</h2><button class="text-link" data-view="requests">همهٔ درخواست‌ها ←</button></div>
      <div class="listing-stack">${state.requests.slice(0, 2).length ? state.requests.slice(0, 2).map(requestCard).join('') : '<div class="empty-state">درخواستی ثبت نشده است.</div>'}</div>
    </section>
  </div>
  ${legalNote()}`;
}

function listingsForView() {
  const search = state.marketSearch.toLowerCase();
  const modeOk = (x) => {
    if (state.marketMode === 'surplus') return x.saleKind === 'surplus';
    if (state.marketMode === 'preharvest') return x.saleKind === 'preharvest';
    if (state.marketMode === 'producer') return x.sellerType === 'producer';
    if (state.marketMode === 'service') return x.category === 'خدمات و کار محلی';
    return true;
  };
  let items = state.listings
    .filter((x) => state.category === 'همه' || x.category === state.category)
    .filter((x) => state.cityFilter === 'همه' || x.city === state.cityFilter)
    .filter(modeOk)
    .filter((x) => `${x.title} ${x.category} ${x.city} ${x.ownerName}`.toLowerCase().includes(search));
  if (state.sort === 'price-up') items = [...items].sort((a, b) => a.price - b.price);
  if (state.sort === 'price-down') items = [...items].sort((a, b) => b.price - a.price);
  if (state.sort === 'urgent') items = [...items].sort((a, b) => (daysLeft(a.expiresAt) ?? 999) - (daysLeft(b.expiresAt) ?? 999));
  if (state.sort === 'producer') items = [...items].sort((a, b) => ((b.sellerType === 'producer') - (a.sellerType === 'producer')) || a.price - b.price);
  if (state.sort === 'near' && state.cityFilter !== 'همه') items = [...items].sort((a, b) => a.price - b.price);
  return items;
}

function listingResultsHtml() {
  const items = listingsForView();
  return items.length
    ? items.map(itemCard).join('')
    : '<div class="empty-state"><strong>موردی پیدا نشد</strong>واژهٔ دیگری جست‌وجو کن یا دسته‌بندی را تغییر بده.</div>';
}

function renderMarket() {
  const cities = [...new Set(state.listings.map((x) => x.city).filter(Boolean))];
  return `${header('بازار کالا', 'کالاهای ثبت‌شده را جست‌وجو کن و اطلاعات مهم را پیش از معامله مقایسه کن.', '<button class="btn btn-primary" data-action="new-listing">＋ ثبت کالا</button>')}
  <section class="market-3d">
    <div class="market-3d-head"><h2>شبکهٔ سه‌بعدی کالاها</h2><p>هر کارت یک کالاست؛ روی کارت بزن تا معامله پیشنهاد شود.</p></div>
    <div id="marketNodes"></div>
  </section>
  <div class="category-row mode-row" role="group" aria-label="نوع عرضه">${MARKET_MODES.map((m) => `<button class="category-chip mode-chip${state.marketMode === m.id ? ' active' : ''}" type="button" data-mode="${m.id}">${escapeHtml(m.label)}</button>`).join('')}</div>
  <div class="toolbar">
    <label class="search-box">${iconSearch()}<input id="marketSearch" type="search" placeholder="جست‌وجوی کالا، محل یا فروشنده" value="${escapeHtml(state.marketSearch)}" aria-label="جست‌وجوی کالا"></label>
    <select class="select-control" id="cityFilter" aria-label="فیلتر شهر">
      <option value="همه"${state.cityFilter === 'همه' ? ' selected' : ''}>همهٔ شهرها و روستاها</option>
      ${cities.map((c) => `<option value="${escapeHtml(c)}"${state.cityFilter === c ? ' selected' : ''}>شهر: ${escapeHtml(c)}</option>`).join('')}
    </select>
    <select class="select-control" id="sortListings" aria-label="مرتب‌سازی">
      <option value="new"${state.sort === 'new' ? ' selected' : ''}>جدیدترین</option>
      <option value="urgent"${state.sort === 'urgent' ? ' selected' : ''}>مهلت‌دار اول</option>
      <option value="producer"${state.sort === 'producer' ? ' selected' : ''}>تولیدکننده و قیمت</option>
      <option value="price-up"${state.sort === 'price-up' ? ' selected' : ''}>قیمت: کم به زیاد</option>
      <option value="price-down"${state.sort === 'price-down' ? ' selected' : ''}>قیمت: زیاد به کم</option>
    </select>
  </div>
  <div class="category-row">${['همه', ...CATEGORIES].map((c) => `<button class="category-chip${c === state.category ? ' active' : ''}" data-category="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
  <div class="listing-stack" id="listingResults">${listingResultsHtml()}</div>
  ${legalNote()}`;
}

function renderRequests() {
  const requests = [...state.requests].sort((a, b) => (daysLeft(a.neededBy) ?? 999999) - (daysLeft(b.neededBy) ?? 999999));
  return `${header('درخواست‌های خرید', 'نیازهای ثبت‌شده را ببین و اگر کالای متناسب داری، پیشنهاد معامله بده.', '<button class="btn btn-primary" data-action="new-request">＋ ثبت درخواست</button>')}
  <div class="listing-stack">${requests.length ? requests.map(requestCard).join('') : '<div class="empty-state"><strong>درخواستی ثبت نشده</strong>اولین درخواست خرید را ثبت کن تا فروشندگان آن را ببینند.</div>'}</div>
  ${legalNote()}`;
}

function renderMatches() {
  const matches = computeMatches(state.listings, state.requests);
  return `${header('تطبیق هوشمند', 'کالاها و درخواست‌های هم‌دسته را بر اساس شهر، مقدار و بودجه مقایسه کن.')}
  <div class="legal-note" style="margin:0 0 14px"><strong>توضیح امتیاز</strong>این امتیاز از قواعد روشن (نه مدل هوش مصنوعی) به دست می‌آید و ضمانت معامله نیست.</div>
  ${matches.length ? `<div class="match-grid">${matches.map(matchCard).join('')}</div>` : '<div class="empty-state"><strong>هنوز تطبیقی وجود ندارد</strong>برای دیدن پیشنهاد، کالا و درخواست هم‌دسته ثبت کن.</div>'}
  ${legalNote()}`;
}

function renderAssistant() {
  const messages = state.chat.length ? state.chat : [{
    role: 'ai',
    text: 'سلام. من در این مرحله می‌توانم کالاها و درخواست‌های ثبت‌شده را با جست‌وجوی ساده در متن پیدا کنم؛ به مدل زبانی وصل نیستم. مثلاً بپرس: «برای خرید کارتن چه گزینه‌ای هست؟»'
  }];
  return `${header('دستیار انتخاب', 'برای مقایسهٔ گزینه‌های موجود سؤال بپرس؛ پاسخ‌ها از داده‌های همین بازار ساخته می‌شوند.')}
  <section class="assistant-shell">
    <div class="assistant-head">
      <div class="assistant-avatar">د</div>
      <div><strong>دستیار بازار</strong><small>جست‌وجوی محلی · بدون اتصال به مدل زبانی</small></div>
      <span class="assistant-status">● ${mode === 'supabase' ? 'دادهٔ زنده' : 'دادهٔ نمایشی'}</span>
    </div>
    <div class="chat-messages" id="chatMessages">${messages.map((m) => `<div class="bubble ${m.role === 'user' ? 'user' : 'ai'}">${escapeHtml(m.text)}</div>`).join('')}</div>
    <div class="suggestions">
      <button class="suggestion" data-prompt="برای خرید کارتن چه گزینه‌ای هست؟">گزینه‌های خرید کارتن</button>
      <button class="suggestion" data-prompt="کدام کالاها در باغ ملک موجودند؟">کالاهای باغ ملک</button>
      <button class="suggestion" data-prompt="برای فروش خرما چه درخواستی هست؟">درخواست خرما</button>
    </div>
    <form class="chat-form" id="assistantForm">
      <input id="assistantInput" type="text" placeholder="مثلاً: برای خرید کارتن چه گزینه‌ای هست؟" autocomplete="off" required>
      <button class="btn btn-light mic-btn" type="button" id="assistantMic" data-action="voice" aria-label="پرسیدن با صدا" title="پرسیدن با صدا">${iconMic()}</button>
      <button class="btn btn-primary" type="submit">پرسیدن</button>
    </form>
    <div class="assistant-disclaimer">این دستیار هنوز به مدل هوش مصنوعی وصل نیست. میکروفن از تشخیص گفتار خود مرورگر استفاده می‌کند و در Safari بهتر کار می‌کند. اتصال به مدل در مرحلهٔ سرور انجام می‌شود تا کلید API مخفی بماند.</div>
  </section>`;
}

function renderNotifications() {
  return `${header('اعلان‌ها', 'به‌روزرسانی‌های مربوط به کالاها، درخواست‌ها و معاملات.', `<button class="btn btn-light" data-action="mark-read">خوانده‌شده کردن همه</button>`)}
  <div class="notification-list">${state.notifications.length ? state.notifications.map((n) => `<article class="notification-item ${n.read ? 'read' : 'unread'}">
      <span class="notification-dot"></span>
      <div><strong>${escapeHtml(toFaDigits(n.text))}</strong><p>${mode === 'supabase' ? 'از سرور bazare hooshmand' : 'نمونهٔ نمایشی · فقط در این مرورگر'}</p><time>${escapeHtml(formatTime(n.createdAt))}</time></div>
    </article>`).join('') : '<div class="empty-state"><strong>اعلانی نیست</strong>وقتی کالای مرتبط با درخواست تو ثبت شود، اینجا نمایش داده می‌شود.</div>'}</div>`;
}

function renderAccount() {
  if (state.user) {
    return `${header('حساب من', 'اطلاعات حساب و وضعیت اتصال این نسخه.')}
    <section class="panel">
      <div class="panel-head"><h2>${escapeHtml(state.user.name || 'کاربر بازار')}</h2><span class="tag">${mode === 'supabase' ? 'حساب واقعی' : 'حساب نمایشی'}</span></div>
      <div class="meta-line">ایمیل: ${escapeHtml(state.user.email || '—')}</div>
      <div class="form-actions"><button class="btn btn-light" data-action="signout">خروج از حساب</button></div>
      <p class="form-note">${mode === 'supabase' ? 'این حساب روی سرور بازار ساخته شده و بین دستگاه‌ها مشترک است.' : 'این یک ورود نمایشی است و روی سرور ذخیره نمی‌شود.'}</p>
    </section>`;
  }

  const note = mode === 'supabase'
    ? 'با ایمیل و رمز عبور وارد شو. برای ساخت حساب جدید، نام کسب‌وکار یا نام خودت را هم وارد کن.'
    : 'حالت نمایشی: هر ایمیل و رمز عبوری پذیرفته می‌شود و هیچ داده‌ای به سرور نمی‌رود.';

  return `${header('ورود به bazare hooshmand', 'برای ثبت کالا، درخواست و معامله به حساب نیاز داری.')}
  <div class="content-grid">
    <section class="panel">
      <div class="panel-head"><h2>ورود</h2></div>
      <form id="authSignIn">
        <div class="form-grid">
          <div class="form-field full"><label for="signinEmail">ایمیل</label><input class="form-control" id="signinEmail" name="email" type="email" required autocomplete="email" placeholder="نشانی ایمیل"></div>
          <div class="form-field full"><label for="signinPassword">رمز عبور</label><input class="form-control" id="signinPassword" name="password" type="password" required autocomplete="current-password" minlength="6"></div>
        </div>
        <div class="form-actions"><button class="btn btn-primary" type="submit">ورود</button></div>
        <p class="form-note">${note}</p>
      </form>
    </section>
    <section class="panel">
      <div class="panel-head"><h2>ساخت حساب</h2></div>
      <form id="authSignUp">
        <div class="form-grid">
          <div class="form-field full"><label for="signupName">نام یا نام کسب‌وکار</label><input class="form-control" id="signupName" name="name" required maxlength="60" placeholder="مثلاً فروشگاه نمونه"></div>
          <div class="form-field full"><label for="signupEmail">ایمیل</label><input class="form-control" id="signupEmail" name="email" type="email" required autocomplete="email" placeholder="نشانی ایمیل"></div>
          <div class="form-field full"><label for="signupPassword">رمز عبور</label><input class="form-control" id="signupPassword" name="password" type="password" required autocomplete="new-password" minlength="6"></div>
        </div>
        <div class="form-actions"><button class="btn btn-quiet" type="submit">ساخت حساب</button></div>
        <p class="form-note">${note}</p>
      </form>
    </section>
  </div>`;
}

function legalNote() {
  return `<div class="legal-note"><strong>پیش از معامله</strong>قیمت، مقدار، کیفیت، هزینه و زمان تحویل را مستقیم با طرف مقابل تأیید کن. کارمزد این پلتفرم ۲٪ از فروشنده و ۲٪ از خریدار است. این نسخه پرداخت واقعی انجام نمی‌دهد.</div>`;
}

const renderers = {
  home: renderHome, market: renderMarket, requests: renderRequests,
  matches: renderMatches, assistant: renderAssistant,
  notifications: renderNotifications, account: renderAccount
};

function openDealForNode(item) {
  if (mode === 'supabase' && item.ownerId && item.ownerId === state.user?.id) {
    showToast('نمی‌توانی با خودت معامله ثبت کنی.');
    return;
  }
  openDealModal({ listing: item });
}

function heroImages() {
  return state.listings.length ? state.listings.slice(0, 6).map((item) => item.photo || item.cover || buildCover(item, true)) : undefined;
}

function pickHeroItem(index) {
  const item = state.listings.slice(0, 6)[index];
  if (item) openDealForNode(item);
  else setView('market');
}

function render() {
  if (!renderers[state.view]) state.view = 'home';
  const errorBlock = state.error
    ? `<div class="legal-note" style="margin:0 0 14px;border-right-color:var(--red)"><strong>خطا</strong>${escapeHtml(state.error)}</div>`
    : '';
  page.innerHTML = state.loading && !state.listings.length && !state.requests.length
    ? `<div class="empty-state">در حال بارگذاری…</div>`
    : errorBlock + renderers[state.view]();
  document.querySelectorAll('[data-view]').forEach((el) => el.classList.toggle('active', el.dataset.view === state.view));
  paintChrome();
  if (state.view === 'home') {
    mountHeroScene(document.getElementById('home3d'), { images: heroImages(), onPick: pickHeroItem });
    mountShowcase(state.listings, openDealForNode);
  } else {
    unmountShowcase();
    unmountHeroScene('home3d');
  }
  if (state.view === 'market') mountMarketNodes(listingsForView(), openDealForNode);
  else unmountMarketNodes();
  if (state.view === 'assistant') {
    const box = document.getElementById('chatMessages');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

function setView(view) {
  clearToast();
  state.view = view;
  location.hash = view;
  render();
}

/* ---------- بارگذاری داده ---------- */

async function refresh() {
  try {
    const [user, data] = await Promise.all([api.getUser(), api.fetchData()]);
    state.user = user;
    state.listings = data.listings;
    state.requests = data.requests;
    state.notifications = data.notifications;
    state.error = '';
  } catch (error) {
    state.error = error?.message || 'بارگذاری داده ممکن نشد.';
  } finally {
    state.loading = false;
    render();
  }
}

function openDealFromNode(listing) {
  if (!listing) return;
  if (!state.user) {
    showToast('برای ثبت معامله اول وارد حساب شو.');
    setView('account');
    return;
  }
  if (mode === 'supabase' && listing.ownerId && listing.ownerId === state.user.id) {
    showToast('نمی‌توانی با خودت معامله ثبت کنی.');
    return;
  }
  openDealModal({ listing });
}

/* ---------- مودال‌ها ---------- */

function showModal(html) {
  document.getElementById('modalContent').innerHTML = html;
  document.getElementById('modalBackdrop').hidden = false;
}
function closeModal() {
  document.getElementById('modalBackdrop').hidden = true;
  document.getElementById('modalContent').innerHTML = '';
}

function openEntryModal(type) {
  const listing = type === 'listing';
  showModal(`<div class="modal-head">
      <div><h2 id="modalTitle">${listing ? 'ثبت کالای قابل فروش' : 'ثبت درخواست خرید'}</h2><p>${mode === 'supabase' ? 'اطلاعات روی سرور ذخیره می‌شود و برای همه قابل مشاهده است.' : 'حالت نمایشی: اطلاعات فقط در همین مرورگر ذخیره می‌شود.'}</p></div>
      <button class="close-button" type="button" data-action="close-modal" aria-label="بستن">×</button>
    </div>
    <form id="entryForm" data-type="${type}">
      <div class="form-grid">
        <div class="form-field full"><label for="entryTitle">${listing ? 'نام کالا' : 'چه کالایی نیاز داری؟'}</label><input class="form-control" id="entryTitle" name="title" required maxlength="90" placeholder="مثلاً کارتن سه‌لایه سایز متوسط"><small class="field-hint" id="entryTitleHint" hidden>برای پیش‌نمایش، اول نام کالا را وارد کن.</small></div>
        <div class="form-field"><label for="entryCategory">دسته‌بندی</label><select class="form-control" id="entryCategory" name="category" required>${CATEGORIES.map((c) => `<option>${escapeHtml(c)}</option>`).join('')}</select></div>
        <div class="form-field"><label for="entryCity">محل (روستا یا شهر)</label><input class="form-control" id="entryCity" name="city" required maxlength="40" value="باغ ملک" placeholder="مثلاً باغ ملک"></div>
        <div class="form-field"><label for="entryQuantity">${listing ? 'موجودی' : 'مقدار مورد نیاز'}</label><input class="form-control" id="entryQuantity" name="quantity" type="number" min="1" step="1" required placeholder="مثلاً ۱۰۰"></div>
        <div class="form-field"><label for="entryUnit">واحد</label><select class="form-control" id="entryUnit" name="unit">${UNITS.map((u) => `<option>${escapeHtml(u)}</option>`).join('')}</select></div>
        <div class="form-field full"><label for="entryPrice">${listing ? 'قیمت پیشنهادی به تومان (برای هر واحد)' : 'حداکثر بودجه به تومان (برای هر واحد)'}</label><input class="form-control" id="entryPrice" name="price" type="number" min="0" step="any" required placeholder="مثلاً ۱۰۰۰۰۰"></div>
        <div class="form-field full"><label for="entryDescription">توضیح</label><textarea class="form-control" id="entryDescription" name="description" maxlength="400" placeholder="شرایط تحویل، کیفیت، حداقل سفارش…"></textarea></div>
        ${listing ? '' : '<div class="form-field"><label for="entryNeededBy">تا چه تاریخی نیاز داری؟ (فوری‌ها اول دیده می‌شوند)</label><input class="form-control" id="entryNeededBy" name="neededBy" type="date"></div>'}
        ${listing ? `<div class="form-field"><label for="entrySaleKind">نوع عرضه</label><select class="form-control" id="entrySaleKind" name="saleKind"><option value="normal">عرضهٔ عادی</option><option value="surplus">فروش فوری محصول مازاد (مهلت‌دار)</option><option value="preharvest">پیش‌فروش برداشت آینده</option></select><small class="field-hint" id="entrySaleHint">عرضهٔ مازاد یا برداشت آینده را انتخاب کن تا اطلاعات مربوط به تاریخ نمایش داده شود.</small></div>
        <div class="form-field"><label for="entrySellerType">تو کی هستی؟</label><select class="form-control" id="entrySellerType" name="sellerType"><option value="producer">تولیدکننده / کشاورز (خرید مستقیم)</option><option value="business">کسب‌وکار</option><option value="shop">فروشگاه</option><option value="individual">فرد</option></select></div>
        <div class="form-field"><label for="entryMinOrder">حداقل سفارش (اختیاری)</label><input class="form-control" id="entryMinOrder" name="minOrder" type="number" min="1" step="any" placeholder="مثلاً ۱۰"></div>
        <div class="form-field"><label for="entryDelivery">نحوهٔ تحویل</label><select class="form-control" id="entryDelivery" name="delivery"><option value="both">حضوری در محل یا ارسال</option><option value="pickup">فقط تحویل حضوری</option><option value="local">تحویل محلی در شهر</option><option value="shipping">ارسال باربری</option></select></div>
        <div class="form-field" data-offer-field="availableFrom" hidden><label for="entryAvailableFrom">تاریخ آماده‌سازی / برداشت</label><input class="form-control" id="entryAvailableFrom" name="availableFrom" type="date"><small class="field-hint">تاریخ را از انتخاب‌گر گوشی یا مرورگر انتخاب کن.</small></div>
        <div class="form-field" data-offer-field="expiresAt" hidden><label for="entryExpiresAt">مهلت فروش محصول مازاد</label><input class="form-control" id="entryExpiresAt" name="expiresAt" type="date"><small class="field-hint">تاریخ را از انتخاب‌گر گوشی یا مرورگر انتخاب کن.</small></div>
        <div class="form-field full"><label>عکس یا فیلم کالا (اختیاری)</label><label class="file-drop" for="entryMedia">انتخاب عکس یا فیلم از گالری</label><input class="file-input" id="entryMedia" name="media" type="file" accept="image/*,video/*" hidden><small class="field-hint">عکس تا ۱۰۰۰ پیکسل ویرایش می‌شود؛ از فیلم، پوستر ساخته می‌شود.</small></div>
        <div class="form-field full"><label class="check-row"><input type="checkbox" id="entryAuto" name="auto" checked> محتوا، ویژگی‌ها و تصویر خودکار ساخته شود</label></div>
        <div class="form-field full entry-preview" id="entryPreview" hidden></div>` : ''}
      </div>
      <p class="form-note">کارمزد معامله از هر طرف ۲٪ است و هنگام ثبت معامله نمایش داده می‌شود.</p>
      <div class="form-actions"><button class="btn btn-primary" type="submit">${listing ? 'ثبت کالا' : 'ثبت درخواست'}</button>${listing ? '<button class="btn btn-quiet" type="button" data-action="preview-content">پیش‌نمایش محتوا</button>' : ''}<button class="btn btn-light" type="button" data-action="close-modal">انصراف</button></div>
    </form>`);
}

function openDealModal({ listing, req }) {
  const listingQty = Number(listing?.quantity) || 0;
  const reqQty = Number(req?.quantity) || 0;
  const quantity = listingQty ? Math.min(listingQty, reqQty || listingQty) : (reqQty || 1);
  const unitPrice = Number(listing?.price ?? req?.budget ?? 0);
  const fees = feeBreakdown(unitPrice, quantity);
  const title = listing ? listing.title : (req ? req.title : 'معامله');
  showModal(`<div class="modal-head">
      <div><h2 id="modalTitle">ثبت معامله</h2><p>${escapeHtml(title)} · کارمزد ${faPercent(feeRate)} از فروشنده و ${faPercent(feeRate)} از خریدار</p></div>
      <button class="close-button" type="button" data-action="close-modal" aria-label="بستن">×</button>
    </div>
    <form id="dealForm" data-listing="${escapeHtml(listing?.id || '')}" data-request="${escapeHtml(req?.id || '')}" data-seller="${escapeHtml(listing?.ownerId || '')}" data-buyer="${escapeHtml(req?.buyerId || '')}">
      <div class="form-grid">
        <div class="form-field"><label for="dealQuantity">مقدار معامله (${escapeHtml(listing?.unit || req?.unit || 'عدد')})</label><input class="form-control" id="dealQuantity" name="quantity" type="number" min="1" step="1" value="${quantity}" required></div>
        <div class="form-field"><label for="dealPrice">قیمت هر واحد (تومان)</label><input class="form-control" id="dealPrice" name="price" type="number" min="0" step="any" value="${unitPrice}" required></div>
      </div>
      <div class="fee-table" id="dealFees" style="margin-top:14px">
        <div class="fee-row"><span>مبلغ کالا</span><strong data-fee="amount">${faNumber(fees.amount)}</strong></div>
        <div class="fee-row fee"><span>کارمزد فروشنده (${faPercent(feeRate)})</span><strong data-fee="sellerFee">${faNumber(fees.sellerFee)}</strong></div>
        <div class="fee-row fee"><span>کارمزد خریدار (${faPercent(feeRate)})</span><strong data-fee="buyerFee">${faNumber(fees.buyerFee)}</strong></div>
        <div class="fee-row"><span>دریافتی فروشنده</span><strong data-fee="sellerPayout">${faNumber(fees.sellerPayout)}</strong></div>
        <div class="fee-row total"><span>پرداختی خریدار</span><strong data-fee="buyerTotal">${faNumber(fees.buyerTotal)}</strong></div>
      </div>
      <p class="form-note">در این مرحله معامله فقط ثبت و به طرفین اطلاع داده می‌شود؛ پرداخت و آزادسازی وجه در مرحلهٔ بعد (درگاه پرداخت) اضافه می‌شود.</p>
      <div class="form-actions"><button class="btn btn-primary" type="submit">ثبت پیشنهاد معامله</button><button class="btn btn-light" type="button" data-action="close-modal">انصراف</button></div>
    </form>`);
}

function updateDealFees(form) {
  const quantity = Number(form.querySelector('#dealQuantity')?.value) || 0;
  const price = Number(form.querySelector('#dealPrice')?.value) || 0;
  const fees = feeBreakdown(price, quantity);
  const box = document.getElementById('dealFees');
  if (!box) return;
  box.querySelector('[data-fee="amount"]').textContent = faNumber(fees.amount);
  box.querySelector('[data-fee="sellerFee"]').textContent = faNumber(fees.sellerFee);
  box.querySelector('[data-fee="buyerFee"]').textContent = faNumber(fees.buyerFee);
  box.querySelector('[data-fee="sellerPayout"]').textContent = faNumber(fees.sellerPayout);
  box.querySelector('[data-fee="buyerTotal"]').textContent = faNumber(fees.buyerTotal);
}

/* ---------- دستیار محلی ---------- */

function assistantAnswer(question) {
  const q = String(question || '');
  const special = (label, test, empty) => {
    const found = state.listings.filter(test).slice(0, 3);
    if (!found.length) return empty;
    return `${label}:\n${found.map((x) => `• ${x.title} — ${faNumber(x.quantity)} ${x.unit}، ${faNumber(x.price)} تومان برای هر ${x.unit}، ${x.city}${x.sellerType === 'producer' ? ' (مستقیم از تولیدکننده)' : ''}`).join('\n')}\n\nقیمت و موجودی را پیش از معامله با فروشنده تأیید کن.`;
  };
  if (/فوری|مازاد|نجات محصول|هدر/.test(q)) return special('عرضه‌های فوری و مازاد', (x) => x.saleKind === 'surplus', 'فعلاً عرضهٔ فوری/مازادی ثبت نشده؛ خودت با نوع عرضهٔ «فروش فوری محصول مازاد» و مهلت فروش ثبتش کن.');
  if (/پیش\s*فروش|برداشت آینده|روی درخت|روی زمین/.test(q)) return special('پیش‌فروش برداشت', (x) => x.saleKind === 'preharvest', 'فعلاً پیش‌فروش برداشتی ثبت نشده؛ محصول روی درخت/مزرعه را با نوع عرضهٔ «پیش‌فروش برداشت آینده» ثبت کن.');
  if (/تولیدکننده|بی\s*واسطه|مستقیم|کشاورز/.test(q)) return special('خرید مستقیم از تولیدکننده، بدون واسطه', (x) => x.sellerType === 'producer', 'فعلاً عرضهٔ مستقیمی از تولیدکننده ثبت نشده است.');
  if (/خدمات|تعمیرکار|کارگر|حمل بار|کار محلی/.test(q)) return special('خدمات و کار محلی', (x) => x.category === 'خدمات و کار محلی', 'فعلاً خدمتی در دستهٔ «خدمات و کار محلی» ثبت نشده؛ با واحد ساعت/نفر/روز ثبتش کن.');
  if (/ارزان|کمترین قیمت|قیمت پایین/.test(q)) {
    const cheap = [...state.listings].sort((a, b) => a.price - b.price).slice(0, 3);
    return cheap.length ? `ارزان‌ترین گزینه‌های فعلی:\n${cheap.map((x) => `• ${x.title} — ${faNumber(x.price)} تومان برای هر ${x.unit}، ${x.city}`).join('\n')}` : 'کالایی ثبت نشده است.';
  }
  const words = question.toLowerCase().split(/[\s،؟?!.]+/).filter((w) => w.length > 2);
  const listings = state.listings
    .map((item) => ({ item, score: words.reduce((n, w) => n + (`${item.title} ${item.category} ${item.city} ${item.ownerName}`.toLowerCase().includes(w) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  if (listings.length) {
    const lines = listings.map((x) => `• ${x.item.title} — ${faNumber(x.item.quantity)} ${x.item.unit}، ${faNumber(x.item.price)} تومان برای هر ${x.item.unit}، ${x.item.city}`);
    return `این گزینه‌ها بیشترین ارتباط را با پرسش تو دارند:\n${lines.join('\n')}\n\nاین نتیجهٔ جست‌وجوی ساده در متن است؛ موجودی، قیمت و شرایط را باید مستقیم بررسی کنی.`;
  }
  const requests = state.requests.filter((r) => words.some((w) => `${r.title} ${r.category} ${r.city}`.toLowerCase().includes(w)));
  if (requests.length) {
    return `این درخواست‌ها ممکن است مرتبط باشند:\n${requests.slice(0, 3).map((r) => `• ${r.title} — ${r.city}، ${faNumber(r.quantity)} ${r.unit}`).join('\n')}\n\nپیشنهاد نهایی را با شرایط واقعی طرفین بسنج.`;
  }
  return 'در داده‌های فعلی مورد روشنی پیدا نکردم. نام کالا، دسته‌بندی یا شهر را دقیق‌تر بنویس؛ یا یک کالا/درخواست ثبت کن. این دستیار هنوز به مدل زبانی وصل نیست.';
}

/* ---------- تعامل‌ها ---------- */

document.addEventListener('click', (event) => {
  const viewLink = event.target.closest('[data-view]');
  if (viewLink) {
    event.preventDefault();
    setView(viewLink.dataset.view);
    return;
  }

  const categoryButton = event.target.closest('[data-category]');
  if (categoryButton) {
    state.category = categoryButton.dataset.category;
    render();
    return;
  }

  const modeButton = event.target.closest('[data-mode]');
  if (modeButton) {
    state.marketMode = modeButton.dataset.mode;
    render();
    return;
  }

  const modeGo = event.target.closest('[data-mode-go]');
  if (modeGo) {
    goMarketMode(modeGo.dataset.modeGo);
    return;
  }

  const prompt = event.target.closest('[data-prompt]');
  if (prompt) {
    const input = document.getElementById('assistantInput');
    if (input) { input.value = prompt.dataset.prompt; input.focus(); }
    return;
  }

  const action = event.target.closest('[data-action]');
  if (!action) return;
  const name = action.dataset.action;

  if (name === 'voice') toggleVoice('assistant');
  if (name === 'voice-command') toggleVoice('command');
  if (name === 'voice-report') speakPlatformReport();
  if (name === 'new-listing') openEntryModal('listing');  if (name === 'new-request') openEntryModal('request');
  if (name === 'close-modal') closeModal();

  if (name === 'preview-content') {
    const form = document.getElementById('entryForm');
    const box = document.getElementById('entryPreview');
    if (!form || !box) return;
    const data = new FormData(form);
    const item = {
      title: String(data.get('title') || '').trim(),
      category: String(data.get('category') || ''),
      city: String(data.get('city') || '').trim(),
      quantity: Number(data.get('quantity')),
      unit: String(data.get('unit') || 'عدد'),
      price: Number(data.get('price'))
    };
    if (!item.title) {
      const titleHint = form.querySelector('#entryTitleHint');
      if (titleHint) titleHint.hidden = false;
      form.querySelector('#entryTitle')?.focus();
      return;
    }
    const titleHint = form.querySelector('#entryTitleHint');
    if (titleHint) titleHint.hidden = true;
    const content = buildContent(item);
    box.hidden = false;
    box.innerHTML = `<img src="${buildCover(item)}" alt="پیش‌نمایش تصویر کالا">
      <strong>${escapeHtml(content.subtitle)}</strong>
      <p class="listing-description">${escapeHtml(content.description)}</p>
      <div class="feature-chips">${content.features.map((feature) => `<span class="feature-chip">${escapeHtml(feature)}</span>`).join('')}</div>`;
    box.scrollIntoView({ block: 'center' });
  }

  if (name === 'deal') {
    const listing = state.listings.find((l) => l.id === action.dataset.listing);
    const req = state.requests.find((r) => r.id === action.dataset.request);
    const seller = listing?.ownerId || state.user?.id;
    const buyer = req?.buyerId || state.user?.id;
    if (mode === 'supabase' && seller && seller === buyer) {
      showToast('نمی‌توانی با خودت معامله ثبت کنی.');
      return;
    }
    if (listing || req) openDealModal({ listing, req });
  }

  if (name === 'mark-read') {
    api.markNotificationsRead()
      .then(() => { state.notifications = state.notifications.map((n) => ({ ...n, read: true })); render(); })
      .catch((error) => showToast(error.message));
  }

  if (name === 'signout') {
    api.signOut().then(() => { state.user = null; showToast('از حساب خارج شدی.'); return refresh(); });
  }
});

document.getElementById('modalBackdrop').addEventListener('click', (event) => {
  if (event.target.id === 'modalBackdrop') closeModal();
});

document.addEventListener('submit', async (event) => {
  const form = event.target;

  if (form.id === 'entryForm') {
    event.preventDefault();
    if (state.busy) return;
    const data = new FormData(form);
    const type = form.dataset.type;
    const payload = {
      title: String(data.get('title') || '').trim(),
      category: String(data.get('category') || ''),
      city: String(data.get('city') || '').trim(),
      quantity: Number(data.get('quantity')),
      unit: String(data.get('unit') || 'عدد'),
      description: String(data.get('description') || '').trim()
    };
    const price = Number(data.get('price'));
    if (!payload.title || !payload.city || payload.quantity <= 0 || price < 0) { showToast('همهٔ فیلدهای لازم را کامل کن.'); return; }
    state.busy = true;
    try {
      if (type === 'listing') {
        const autoContent = form.querySelector('#entryAuto')?.checked !== false;
        const mediaFile = form.querySelector('#entryMedia')?.files?.[0] || null;
        let photo = '';
        if (mediaFile) photo = await editMedia(mediaFile);
        const item = { ...payload, price };
        const content = autoContent ? buildContent(item) : null;
        await api.addListing({
          ...item,
          category: autoContent ? inferCategory(item) : item.category,
          saleKind: String(data.get('saleKind') || 'normal'),
          sellerType: String(data.get('sellerType') || 'individual'),
          minOrder: data.get('minOrder') ? Number(data.get('minOrder')) : null,
          availableFrom: String(data.get('availableFrom') || '') || null,
          expiresAt: String(data.get('expiresAt') || '') ? `${String(data.get('expiresAt'))}T23:59:59` : null,
          delivery: String(data.get('delivery') || 'both'),
          photo,
          cover: buildCover(item),
          features: content?.features || [],
          contentText: content?.description || '',
          sample: false
        });
      } else {
        await api.addRequest({ ...payload, budget: price, neededBy: String(data.get('neededBy') || '') || null });
      }
      closeModal();
      await refresh();
      setView(type === 'listing' ? 'market' : 'requests');
      showToast(type === 'listing' ? 'کالا ثبت شد.' : 'درخواست خرید ثبت شد.');
    } catch (error) {
      showToast(error.message);
    } finally {
      state.busy = false;
    }
    return;
  }

  if (form.id === 'dealForm') {
    event.preventDefault();
    if (state.busy) return;
    const data = new FormData(form);
    const unitPrice = Number(data.get('price'));
    const quantity = Number(data.get('quantity'));
    if (quantity <= 0 || unitPrice < 0) { showToast('مقدار و قیمت را درست وارد کن.'); return; }
    state.busy = true;
    try {
      await api.addDeal({
        listingId: form.dataset.listing || null,
        requestId: form.dataset.request || null,
        sellerId: form.dataset.seller || undefined,
        buyerId: form.dataset.buyer || undefined,
        unitPrice,
        quantity
      });
      const fees = feeBreakdown(unitPrice, quantity);
      closeModal();
      showToast(`معامله ثبت شد. کارمزد کل ${faNumber(fees.sellerFee + fees.buyerFee)} تومان (۲٪ + ۲٪).`);
      await refresh();
    } catch (error) {
      showToast(error.message);
    } finally {
      state.busy = false;
    }
    return;
  }

  if (form.id === 'authSignIn' || form.id === 'authSignUp') {
    event.preventDefault();
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    const name = String(data.get('name') || '').trim();
    const signingUp = form.id === 'authSignUp';
    try {
      if (signingUp) await api.signUp({ email, password, name });
      else await api.signIn({ email, password });
      closeModal();
      await refresh();
      showToast('خوش آمدی.');
      if (signingUp) guideAfterSignUp(name);
    } catch (error) {
      showToast(error.message);
    }
    return;
  }

  if (form.id === 'assistantForm') {
    event.preventDefault();
    askAssistant(document.getElementById('assistantInput')?.value || '');
  }
});

document.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  const card = event.target.closest('.listing-card');
  if (!card) return;
  const rect = card.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width - 0.5;
  const y = (event.clientY - rect.top) / rect.height - 0.5;
  card.style.transform = `perspective(720px) rotateY(${x * 5}deg) rotateX(${-y * 5}deg)`;
});

document.addEventListener('pointerout', (event) => {
  const card = event.target.closest('.listing-card');
  if (card) card.style.transform = '';
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'entryTitle' && event.target.value.trim()) {
    const hint = document.getElementById('entryTitleHint');
    if (hint) hint.hidden = true;
  }
  if (event.target.id === 'marketSearch') {
    state.marketSearch = event.target.value;
    const results = document.getElementById('listingResults');
    if (results) results.innerHTML = listingResultsHtml();
    if (state.view === 'market') mountMarketNodes(listingsForView(), openDealForNode);
    return;
  }
  if (event.target.id === 'dealQuantity' || event.target.id === 'dealPrice') {
    const form = event.target.closest('form');
    if (form) updateDealFees(form);
  }
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'entrySaleKind') {
    const kind = event.target.value;
    const availableFrom = document.querySelector('[data-offer-field="availableFrom"]');
    const expiresAt = document.querySelector('[data-offer-field="expiresAt"]');
    if (availableFrom) {
      availableFrom.hidden = kind !== 'preharvest';
      if (kind !== 'preharvest') availableFrom.querySelector('input').value = '';
    }
    if (expiresAt) {
      expiresAt.hidden = kind !== 'surplus';
      if (kind !== 'surplus') expiresAt.querySelector('input').value = '';
    }
    const hint = document.getElementById('entrySaleHint');
    if (hint) hint.textContent = kind === 'surplus'
      ? 'مهلت فروش را مشخص کن تا خریدار فرصت باقی‌مانده را ببیند.'
      : kind === 'preharvest'
        ? 'تاریخ برداشت یا آماده‌شدن محصول را مشخص کن تا خریدار پیش‌فروش را آگاهانه انتخاب کند.'
        : 'عرضهٔ مازاد یا برداشت آینده را انتخاب کن تا اطلاعات مربوط به تاریخ نمایش داده شود.';
    return;
  }
  if (event.target.id === 'cityFilter') {
    state.cityFilter = event.target.value;
    render();
    return;
  }
  if (event.target.id === 'sortListings') {
    state.sort = event.target.value;
    render();
    return;
  }
  if (event.target.id === 'entryMedia') {
    const file = event.target.files?.[0];
    const box = document.getElementById('entryPreview');
    if (!box) return;
    if (!file) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = String(file.type).startsWith('video/')
      ? `<strong>فیلم انتخاب شد: ${escapeHtml(file.name)}</strong><span>از ثانیهٔ اول پوستر گرفته می‌شود و مثل عکس ویرایش می‌شود.</span>`
      : `<img src="${URL.createObjectURL(file)}" alt="پیش‌نمایش عکس کالا"><span>این عکس هنگام ثبت ویرایش و برش می‌شود.</span>`;
  }
});

window.addEventListener('hashchange', () => {
  const view = location.hash.slice(1);
  if (renderers[view]) { state.view = view; render(); }
});

/* ---------- شروع ---------- */

function openWelcomeAccount({ name } = {}) {
  setView('account');
  const nameField = document.getElementById('signupName');
  if (nameField && name) nameField.value = name;
  const focusEmail = () => {
    const field = document.getElementById('signupEmail');
    if (!field || field === document.activeElement) return;
    field.scrollIntoView({ block: 'center' });
    field.focus();
  };
  focusEmail();
  setTimeout(focusEmail, 300);
  setTimeout(focusEmail, 900);
  showToast('ایمیل و رمز عبور را در فرم تایپ کن تا ثبت‌نام کامل شود.');
}

function guideAfterSignUp(name) {
  const role = localStorage.getItem('bazaar-role');
  const who = name ? `${name} عزیز، ` : '';
  if (role === 'seller') {
    speak(`${who}ثبت‌نام فروشندگی‌ات کامل شد. حالا اولین کالای قابل فروشت را ثبت کن.`);
    openEntryModal('listing');
  } else if (role === 'buyer') {
    speak(`${who}ثبت‌نام خریداری‌ات کامل شد. حالا اولین درخواست خریدت را ثبت کن.`);
    openEntryModal('request');
  } else {
    speak(`${who}ثبت‌نامت کامل شد. کالا یا درخواست خریدت را ثبت کن.`);
  }
}

try { state.chat = dedupeChatHistory(JSON.parse(localStorage.getItem(CHAT_KEY) || '[]')); } catch { state.chat = []; }
state.view = renderers[(location.hash || '#home').slice(1)] ? (location.hash || '#home').slice(1) : 'home';

paintChrome();
render();
refresh().then(() => {
  api.subscribe(() => { refresh(); });
  api.onAuth(() => { refresh(); });
});

initWelcome({ openAccount: openWelcomeAccount });
