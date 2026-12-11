import { SUPABASE_URL, SUPABASE_ANON_KEY, FEE_RATE } from './config.js';
import { seedPlots } from './plots.js';

const SUPABASE_JS = 'https://esm.sh/@supabase/supabase-js@2';
const DEMO_KEY = 'bazaar-houshmand-demo-v3';
const DEMO_USER_KEY = 'bazaar-houshmand-demo-user';

export const mode = SUPABASE_URL && SUPABASE_ANON_KEY ? 'supabase' : 'demo';
export const feeRate = FEE_RATE;

let clientPromise = null;
function client() {
  if (!clientPromise) {
    clientPromise = import(SUPABASE_JS).then((m) => m.createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
  }
  return clientPromise;
}

/* ---------- منطق مشترک (هم در حالت نمایشی، هم در Supabase) ---------- */

export function feeBreakdown(unitPrice, quantity) {
  const amount = Math.round(Number(unitPrice) * Number(quantity));
  const sellerFee = Math.round(amount * feeRate);
  const buyerFee = Math.round(amount * feeRate);
  return { amount, sellerFee, buyerFee, sellerPayout: amount - sellerFee, buyerTotal: amount + buyerFee };
}

export function scoreMatch(listing, req) {
  let score = 45;
  const reasons = [];
  if (listing.category === req.category) { score += 25; reasons.push('دسته‌بندی یکسان'); }
  if (listing.city === req.city) { score += 15; reasons.push('شهر یکسان'); }
  else { score += 5; reasons.push('امکان بررسی ارسال بین‌شهری'); }
  const lq = Number(listing.quantity);
  const rq = Number(req.quantity);
  if (rq > 0 && lq >= rq) { score += 10; reasons.push('موجودی کافی'); }
  else if (rq > 0 && lq >= rq * 0.7) { score += 5; reasons.push('موجودی نزدیک به مقدار درخواستی'); }
  if (req.budget == null || Number(listing.price) <= Number(req.budget)) { score += 5; reasons.push('قیمت در محدودهٔ بودجهٔ ثبت‌شده'); }
  if (listing.sellerType === 'producer') { score += 4; reasons.push('خرید مستقیم از تولیدکننده، بدون واسطه'); }
  if (listing.saleKind === 'surplus') { score += 4; reasons.push('عرضهٔ مازاد/فوری؛ سریع‌تر از زنجیرهٔ واسطه'); }
  if (listing.minOrder && Number(listing.minOrder) <= rq) { score += 3; reasons.push('حداقل سفارش پوشش داده می‌شود'); }
  return { score: Math.min(score, 99), reasons };
}

export function computeMatches(listings, requests) {
  const out = [];
  for (const req of requests) {
    for (const listing of listings) {
      if (listing.category !== req.category) continue;
      const result = scoreMatch(listing, req);
      out.push({ listing, req, ...result });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 24);
}

/* میانگین قیمت بازار برای مقایسه: هم‌دسته و هم‌شهر، بدون خود کالا */
export function marketStats(listings, { category, city, excludeId }) {
  const peers = listings.filter((x) => x.category === category && x.city === city && x.id !== excludeId && Number(x.price) > 0);
  if (!peers.length) return null;
  return { count: peers.length, avg: Math.round(peers.reduce((n, x) => n + Number(x.price), 0) / peers.length) };
}

/* جمع رزروهای فعال پیش‌فروش گروهی یک کالا */
export function pledgedSum(pledges, listingId) {
  return (pledges || [])
    .filter((p) => p.listingId === listingId && p.status === 'pledged')
    .reduce((n, p) => n + Number(p.quantity || 0), 0);
}

/* ---------- صفحهٔ شروع: تنظيم‌های داشبودنی (خوش‌آمدگویی، یادداشت روزانه، صحنهٔ حجره) ---------- */
export const HOME_DEFAULT = {
  greeting: { enabled: true, template: 'خدا برکت بده بهت {name} آقا', requireListingToday: true },
  dailyNotes: [
    'حجرهٔ کوچکِ امروز، بازار بزرگِ فردا را می‌سازد.',
    'قیمت شفاف، خریدار همیشگی می‌آورد.',
    'امروز یک درخواست خرید تازه داری؟ در حجره را روشن نگه دار.',
    'کالای تازه‌ات را ثبت کن؛ خریدار همان دسته منتظر است.'
  ],
  bazaar: { sign: 'حجره', sky: '#f4e8d4', wall: '#d9a86c', wood: '#8a5a2b', accent: '#0f5c4d', lantern: '#ffd98a', ground: '#d8c3a0', persons: ['#2f4858', '#7d5ba6', '#0f5c4d'] }
};
function mapHomeConfig(row) {
  return {
    greeting: row?.greeting && typeof row.greeting === 'object' ? row.greeting : HOME_DEFAULT.greeting,
    dailyNotes: Array.isArray(row?.daily_notes) && row.daily_notes.length ? row.daily_notes : HOME_DEFAULT.dailyNotes,
    bazaar: row?.bazaar && typeof row.bazaar === 'object' ? row.bazaar : HOME_DEFAULT.bazaar
  };
}

/* ---------- حالت نمایشی ---------- */

const demoSeed = {
  listings: [
    { id: 'l1', photo: 'assets/cartons.jpg', title: 'کارتن سه‌لایه، سایز متوسط', category: 'بسته‌بندی', quantity: 2000, unit: 'عدد', price: 8500, city: 'باغ ملک', ownerName: 'تأمین بسته‌بندی آریا', description: 'مناسب بسته‌بندی فروشگاهی؛ تحویل از انبار باغ ملک.', createdAt: new Date().toISOString() },
    { id: 'l2', photo: 'assets/dates.jpg', title: 'خرمای کبکاب درجه یک', category: 'مواد غذایی', quantity: 500, unit: 'کیلوگرم', price: 145000, city: 'مبارکه', ownerName: 'نخلستان جنوب', description: 'محصول امسال، بسته‌بندی عمده؛ امکان ارسال باربری.', saleKind: 'surplus', sellerType: 'producer', minOrder: 10, delivery: 'local', expiresAt: new Date(Date.now() + 3 * 86400000).toISOString(), createdAt: new Date().toISOString() },
    { id: 'l3', photo: 'assets/chair.jpg', title: 'صندلی اداری مدل کارا', category: 'تجهیزات', quantity: 24, unit: 'عدد', price: 3250000, city: 'باغ ملک', ownerName: 'تجهیزات اداری نوین', description: 'مناسب دفتر کار؛ رنگ مشکی، آماده تحویل.', createdAt: new Date().toISOString() },
    { id: 'l4', photo: 'assets/cups.png', title: 'ظرف یک‌بارمصرف گیاهی', category: 'بسته‌بندی', quantity: 1200, unit: 'بسته', price: 68000, city: 'مبارکه', ownerName: 'سبزپک', description: 'بسته‌های ۵۰ عددی؛ مناسب کافه و رستوران.', createdAt: new Date().toISOString() }
  ],
  requests: [
    { id: 'r1', title: 'خرید کارتن برای بسته‌بندی سفارش‌ها', category: 'بسته‌بندی', quantity: 1500, unit: 'عدد', budget: 10000, city: 'باغ ملک', buyerName: 'فروشگاه آنلاین نمونه', description: 'تحویل در باغ ملک؛ کیفیت یکنواخت و امکان خرید تکراری.', createdAt: new Date().toISOString() },
    { id: 'r2', title: 'تأمین خرمای عمده برای فروشگاه', category: 'مواد غذایی', quantity: 300, unit: 'کیلوگرم', budget: 160000, city: 'مبارکه', buyerName: 'فروشگاه محلی نمونه', description: 'درجه یک، ترجیحاً با امکان ارسال نمونه.', createdAt: new Date().toISOString() },
    { id: 'r3', title: 'تجهیز دفتر جدید', category: 'تجهیزات', quantity: 12, unit: 'عدد', budget: 3500000, city: 'باغ ملک', buyerName: 'دفتر خدماتی نمونه', description: 'صندلی اداری سالم با تحویل طی یک هفته.', createdAt: new Date().toISOString() }
  ],
  notifications: [
    { id: 'n1', text: 'نمونهٔ نمایشی: یک تطبیق برای درخواست خرید کارتن پیدا شد.', read: false, createdAt: new Date().toISOString() },
    { id: 'n2', text: 'نمونهٔ نمایشی: درخواست خرید خرمای عمده ثبت شده است.', read: true, createdAt: new Date().toISOString() }
  ],
  deals: [],
  reviews: [],
  pledges: []
};

function readDemo() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
    const db = saved ? { ...structuredClone(demoSeed), ...saved } : structuredClone(demoSeed);
    db.listings = (db.listings || []).map((item) => ({ ...item, ownerId: item.ownerId || `demo-seller-${item.id}` }));
    db.requests = (db.requests || []).map((item) => ({ ...item, buyerId: item.buyerId || `demo-buyer-${item.id}` }));
    db.deals = (db.deals || []).map((deal) => ({ ...deal, offers: Array.isArray(deal.offers) ? deal.offers : [] }));
    return db;
  } catch {
    return structuredClone(demoSeed);
  }
}
function writeDemo(db) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch { /* حافظه در دسترس نیست */ }
}
function demoUser() {
  try { return JSON.parse(localStorage.getItem(DEMO_USER_KEY) || 'null'); } catch { return null; }
}
const DEMO_PROFILES_KEY = 'bazaar-houshmand-demo-profiles';
const DEMO_CONTACTS_KEY = 'bazaar-houshmand-demo-contacts';
function readDemoMap(key) {
  try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; }
}
function writeDemoMap(key, map) {
  try { localStorage.setItem(key, JSON.stringify(map)); } catch { /* حافظه در دسترس نیست */ }
}
function slug(text) { return String(text || '').slice(0, 12); }
function demoUserId(email) { return `demo-${encodeURIComponent(String(email || '').trim().toLowerCase())}`; }
const uid = (prefix) => `${prefix}${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
const DEMO_REPORTS_KEY = 'bazaar-houshmand-demo-reports';
const DEMO_STALLS_KEY = 'bazaar-houshmand-demo-stalls';
/* تبدیل data URL عکس به Blob برای آپلود در Storage */
function dataUrlToBlob(dataUrl) {
  const [head, body] = String(dataUrl).split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'image/jpeg';
  const binary = atob(body || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
function isDataUrl(value) { return String(value || '').startsWith('data:'); }
/* پروفایل نمایشی: نام و عکس فروشنده برای هر شناسه، از کالاهای ثبت‌شده و حساب جاری */
function buildDemoProfiles(db) {
  const map = {};
  for (const listing of db.listings || []) {
    if (!listing.ownerId) continue;
    map[listing.ownerId] = { id: listing.ownerId, name: listing.ownerName, sellerPhoto: '' };
  }
  const saved = readDemoMap(DEMO_PROFILES_KEY);
  for (const [id, profile] of Object.entries(saved)) {
    map[id] = { ...(map[id] || { id, name: '' }), ...profile };
  }
  const user = demoUser();
  if (user) map[user.id] = { ...(map[user.id] || { id: user.id, name: user.name }), name: map[user.id]?.name || user.name };
  return map;
}
function demoNotice(db, userId, text) {
  db.notifications.unshift({ id: uid('n'), userId, text, read: false, createdAt: new Date().toISOString() });
}
function demoPartyIds(listingId, requestId, sellerId, buyerId, userId) {
  return {
    sellerId: sellerId || (listingId ? `demo-seller-${listingId}` : userId),
    buyerId: buyerId || (requestId ? `demo-buyer-${requestId}` : userId)
  };
}

const demoApi = {
  async getUser() { return demoUser(); },
  onAuth(cb) {
    const handler = () => cb(demoUser());
    window.addEventListener('bazaar-auth', handler);
    return () => window.removeEventListener('bazaar-auth', handler);
  },
  async signUp({ email, password, name }) {
    if (!email || !password) throw new Error('ایمیل و رمز عبور لازم است.');
    if (String(password).length < 6) throw new Error('رمز عبور باید حداقل ۶ نویسه باشد.');
    const user = { id: demoUserId(email), email, name: name || slug(email) };
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
    window.dispatchEvent(new Event('bazaar-auth'));
    return user;
  },
  async signIn({ email, password }) {
    if (!email || !password) throw new Error('ایمیل و رمز عبور لازم است.');
    const user = { id: demoUserId(email), email, name: demoUser()?.email === email ? demoUser()?.name || slug(email) : slug(email) };
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
    window.dispatchEvent(new Event('bazaar-auth'));
    return user;
  },
  async signOut() {
    localStorage.removeItem(DEMO_USER_KEY);
    window.dispatchEvent(new Event('bazaar-auth'));
  },
  async fetchData() {
    const db = readDemo();
    const userId = demoUser()?.id;
    return {
      listings: db.listings,
      requests: db.requests,
      notifications: db.notifications.filter((n) => !n.userId || n.userId === userId),
      deals: db.deals.filter((deal) => (deal.sellerId === userId || deal.buyerId === userId) && deal.offers.length),
      reviews: db.reviews || [],
      pledges: db.pledges || [],
      profiles: buildDemoProfiles(db)
    };
  },
  async updateProfile({ sellerPhoto }) {
    const user = demoUser();
    if (!user) throw new Error('برای ویرایش پروفایل اول وارد حساب شو.');
    const map = readDemoMap(DEMO_PROFILES_KEY);
    map[user.id] = { ...map[user.id], sellerPhoto: String(sellerPhoto || '') };
    writeDemoMap(DEMO_PROFILES_KEY, map);
    return map[user.id];
  },
  async updateContact({ phone }) {
    const user = demoUser();
    if (!user) throw new Error('برای ثبت شمارهٔ تماس اول وارد حساب شو.');
    const map = readDemoMap(DEMO_CONTACTS_KEY);
    map[user.id] = String(phone || '').trim();
    writeDemoMap(DEMO_CONTACTS_KEY, map);
    return map[user.id];
  },
  async getContact(userId) {
    if (!userId) return null;
    const map = readDemoMap(DEMO_CONTACTS_KEY);
    return map[userId] ? { userId, phone: map[userId] } : null;
  },
  async submitReview({ dealId, rating, comment }) {
    const user = demoUser();
    if (!user) throw new Error('برای ثبت امتیاز اول وارد حساب شو.');
    const value = Number(rating);
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new Error('امتیاز باید بین ۱ تا ۵ باشد.');
    const db = readDemo();
    const deal = db.deals.find((item) => item.id === dealId);
    if (!deal || deal.status !== 'accepted') throw new Error('فقط معاملهٔ پذیرفته‌شده قابل امتیازدهی است.');
    if (!deal.deliveredAt) throw new Error('امتیاز بعد از تأیید تحویل فعال می‌شود؛ اول دکمهٔ «تحویل گرفتم» را بزن.');
    if (deal.buyerId !== user.id) throw new Error('فقط خریدار معامله می‌تواند به فروشنده امتیاز بدهد.');
    if ((db.reviews || []).some((review) => review.dealId === dealId && review.buyerId === user.id)) throw new Error('برای این معامله قبلاً امتیاز ثبت کرده‌ای.');
    const row = {
      id: uid('rv'), dealId, sellerId: deal.sellerId, buyerId: user.id,
      rating: value, comment: String(comment || '').trim().slice(0, 400), createdAt: new Date().toISOString()
    };
    db.reviews = [row, ...(db.reviews || [])];
    demoNotice(db, deal.sellerId, `خریدار یک معامله به تو امتیاز ${value} از ۵ داد.`);
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return row;
  },
  async pledgeOrder({ listingId, quantity, message }) {
    const user = demoUser();
    if (!user) throw new Error('برای رزرو مقدار اول وارد حساب شو.');
    const value = Number(quantity);
    if (!Number.isFinite(value) || value <= 0) throw new Error('مقدار رزرو درست نیست.');
    const db = readDemo();
    const listing = db.listings.find((item) => item.id === listingId);
    if (!listing || listing.saleKind !== 'preharvest') throw new Error('پیش‌فروش گروهی فقط برای پیش‌فروش برداشت فعال است.');
    if (listing.ownerId === user.id) throw new Error('نمی‌توانی روی کالای خودت رزرو کنی.');
    const existing = (db.pledges || []).find((p) => p.listingId === listingId && p.buyerId === user.id && p.status === 'pledged');
    if (existing) {
      existing.quantity = value;
      existing.message = String(message || '').trim().slice(0, 300);
      writeDemo(db);
      window.dispatchEvent(new Event('bazaar-data'));
      return existing;
    }
    const row = {
      id: uid('gp'), listingId, buyerId: user.id, buyerName: user.name || 'کاربر بازار',
      quantity: value, message: String(message || '').trim().slice(0, 300), status: 'pledged', createdAt: new Date().toISOString()
    };
    db.pledges = [row, ...(db.pledges || [])];
    demoNotice(db, listing.ownerId, `پیش‌فروش گروهی «${listing.title}»: خریدار تازه‌ای ${value} ${listing.unit} رزرو کرد.`);
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return row;
  },
  async withdrawPledge({ listingId }) {
    const user = demoUser();
    if (!user) throw new Error('برای لغو رزرو اول وارد حساب شو.');
    const db = readDemo();
    const pledge = (db.pledges || []).find((p) => p.listingId === listingId && p.buyerId === user.id && p.status === 'pledged');
    if (!pledge) throw new Error('رزرو فعالی برای لغو نیست.');
    pledge.status = 'withdrawn';
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return pledge;
  },
  async addListing(input) {
    const db = readDemo();
    const row = {
      id: uid('l'), ownerId: demoUser()?.id || null, title: input.title, category: input.category, quantity: Number(input.quantity),
      unit: input.unit, price: Number(input.price), city: input.city, description: input.description || '',
      cover: input.cover || '', photo: input.photo || '',
      saleKind: input.saleKind || 'normal', sellerType: input.sellerType || 'individual',
      minOrder: input.minOrder ? Number(input.minOrder) : null,
      availableFrom: input.availableFrom || null, expiresAt: input.expiresAt || null,
      delivery: input.delivery || 'both',
      deliveryRangeKm: input.deliveryRangeKm ? Number(input.deliveryRangeKm) : null,
      features: Array.isArray(input.features) ? input.features : [],
      contentText: input.contentText || '', sample: Boolean(input.sample),
      ownerName: demoUser()?.name || 'کاربر نمایشی', createdAt: new Date().toISOString()
    };
    db.listings.unshift(row);
    db.notifications.unshift({ id: uid('n'), text: `کالای تازه در دستهٔ «${row.category}» ثبت شد: ${row.title}`, read: false, createdAt: new Date().toISOString() });
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return row;
  },
  async addRequest(input) {
    const db = readDemo();
    const row = {
      id: uid('r'), buyerId: demoUser()?.id || null, title: input.title, category: input.category, quantity: Number(input.quantity),
      unit: input.unit, budget: Number(input.budget), city: input.city, description: input.description || '',
      neededBy: input.neededBy || null,
      buyerName: demoUser()?.name || 'کاربر نمایشی', createdAt: new Date().toISOString()
    };
    db.requests.unshift(row);
    db.notifications.unshift({ id: uid('n'), text: `درخواست خرید تازه در دستهٔ «${row.category}» ثبت شد.`, read: false, createdAt: new Date().toISOString() });
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return row;
  },
  async addDeal({ listingId, requestId, unitPrice, quantity, message, sellerId, buyerId }) {
    const user = demoUser();
    if (!user) throw new Error('برای ارسال پیشنهاد اول وارد حساب شو.');
    const db = readDemo();
    const parties = demoPartyIds(listingId, requestId, sellerId, buyerId, user.id);
    if (parties.sellerId === parties.buyerId) throw new Error('نمی‌توانی با خودت معامله کنی.');
    if (![parties.sellerId, parties.buyerId].includes(user.id)) throw new Error('فقط یکی از طرفین می‌تواند پیشنهاد بفرستد.');
    const listing = db.listings.find((item) => item.id === listingId);
    const request = db.requests.find((item) => item.id === requestId);
    const limit = Math.min(listing?.quantity ?? Infinity, request?.quantity ?? Infinity);
    if (quantity <= 0 || quantity > limit || (listing?.minOrder && quantity < listing.minOrder)) throw new Error('مقدار باید در محدودهٔ موجودی، درخواست و حداقل سفارش باشد.');
    if (listing && request && (listing.category !== request.category || listing.unit !== request.unit)) throw new Error('کالا و درخواست باید دسته‌بندی و واحد یکسان داشته باشند.');
    const deal = {
      id: uid('d'), listingId: listingId || null, requestId: requestId || null,
      sellerId: parties.sellerId, buyerId: parties.buyerId, unitPrice: Number(unitPrice), quantity: Number(quantity),
      status: 'proposed', createdAt: new Date().toISOString(),
      offers: [{ id: uid('o'), offeredBy: user.id, unitPrice: Number(unitPrice), quantity: Number(quantity), message: String(message || '').trim(), status: 'pending', createdAt: new Date().toISOString() }]
    };
    db.deals.unshift(deal);
    const title = listing?.title || request?.title || 'کالا';
    demoNotice(db, user.id === parties.sellerId ? parties.buyerId : parties.sellerId, `پیشنهاد قیمت تازه برای «${title}» دریافت کردی: ${Number(unitPrice).toLocaleString('fa-IR')} تومان برای هر واحد.`);
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return deal;
  },
  async counterDeal({ dealId, unitPrice, quantity, message }) {
    const user = demoUser();
    if (!user) throw new Error('برای پاسخ به پیشنهاد وارد حساب شو.');
    const db = readDemo();
    const deal = db.deals.find((item) => item.id === dealId);
    const current = deal?.offers?.find((offer) => offer.status === 'pending');
    if (!deal || deal.status !== 'proposed' || !current) throw new Error('این پیشنهاد دیگر قابل مذاکره نیست.');
    if (![deal.sellerId, deal.buyerId].includes(user.id)) throw new Error('فقط طرفین معامله می‌توانند پاسخ دهند.');
    if (current.offeredBy === user.id) throw new Error('برای ارسال پیشنهاد متقابل باید منتظر پاسخ طرف مقابل بمانی.');
    const listing = db.listings.find((item) => item.id === deal.listingId);
    const request = db.requests.find((item) => item.id === deal.requestId);
    const limit = Math.min(listing?.quantity ?? Infinity, request?.quantity ?? Infinity);
    if (quantity <= 0 || quantity > limit || (listing?.minOrder && quantity < listing.minOrder)) throw new Error('مقدار باید در محدودهٔ موجودی، درخواست و حداقل سفارش باشد.');
    current.status = 'countered';
    deal.offers.push({ id: uid('o'), offeredBy: user.id, unitPrice: Number(unitPrice), quantity: Number(quantity), message: String(message || '').trim(), status: 'pending', createdAt: new Date().toISOString() });
    deal.unitPrice = Number(unitPrice);
    deal.quantity = Number(quantity);
    const title = listing?.title || request?.title || 'کالا';
    demoNotice(db, user.id === deal.sellerId ? deal.buyerId : deal.sellerId, `پیشنهاد قیمت متقابل برای «${title}»: ${Number(unitPrice).toLocaleString('fa-IR')} تومان برای هر واحد.`);
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return deal;
  },
  async acceptDeal(dealId) {
    return this.respondDeal(dealId, true);
  },
  async rejectDeal(dealId) {
    return this.respondDeal(dealId, false);
  },
  async respondDeal(dealId, accepted) {
    const user = demoUser();
    if (!user) throw new Error('برای پاسخ به پیشنهاد وارد حساب شو.');
    const db = readDemo();
    const deal = db.deals.find((item) => item.id === dealId);
    const current = deal?.offers?.find((offer) => offer.status === 'pending');
    if (!deal || deal.status !== 'proposed' || !current || ![deal.sellerId, deal.buyerId].includes(user.id)) throw new Error('این پیشنهاد دیگر قابل پاسخ نیست.');
    if (current.offeredBy === user.id) throw new Error('فقط دریافت‌کنندهٔ پیشنهاد می‌تواند پاسخ دهد.');
    current.status = accepted ? 'accepted' : 'rejected';
    deal.status = accepted ? 'accepted' : 'cancelled';
    if (accepted) Object.assign(deal, feeBreakdown(current.unitPrice, current.quantity));
    const listing = db.listings.find((item) => item.id === deal.listingId);
    const request = db.requests.find((item) => item.id === deal.requestId);
    const title = listing?.title || request?.title || 'کالا';
    const notice = accepted ? `پیشنهاد نهایی «${title}» پذیرفته شد؛ توافق ثبت شد اما پرداخت آنلاین فعال نیست.` : `پیشنهاد معاملهٔ «${title}» رد شد.`;
    demoNotice(db, deal.sellerId, notice);
    demoNotice(db, deal.buyerId, notice);
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return deal;
  },
  async markNotificationsRead() {
    const db = readDemo();
    const userId = demoUser()?.id;
    db.notifications = db.notifications.map((n) => (!n.userId || n.userId === userId ? { ...n, read: true } : n));
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
  },
  async confirmDelivery(dealId) {
    const user = demoUser();
    if (!user) throw new Error('برای تأیید تحویل اول وارد حساب شو.');
    const db = readDemo();
    const deal = db.deals.find((item) => item.id === dealId);
    if (!deal || deal.status !== 'accepted' || deal.buyerId !== user.id) throw new Error('فقط خریدار یک معاملهٔ پذیرفته‌شده می‌تواند تحویل را تأیید کند.');
    if (deal.deliveredAt) return { deliveredAt: deal.deliveredAt };
    deal.deliveredAt = new Date().toISOString();
    demoNotice(db, deal.sellerId, 'خریدار تحویل کالا را تأیید کرد.');
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
    return { deliveredAt: deal.deliveredAt };
  },
  async submitReport({ targetType, targetId, reason }) {
    const user = demoUser();
    if (!user) throw new Error('برای ثبت گزارش اول وارد حساب شو.');
    const text = String(reason || '').trim();
    if (text.length < 3 || text.length > 500) throw new Error('دلیل گزارش باید ۳ تا ۵۰۰ نویسه باشد.');
    const reports = readDemoMap(DEMO_REPORTS_KEY);
    reports[user.id] = reports[user.id] || [];
    if (reports[user.id].some((r) => r.targetType === targetType && r.targetId === targetId)) throw new Error('قبلاً این مورد را گزارش دادی.');
    reports[user.id].push({ targetType, targetId, reason: text, createdAt: new Date().toISOString() });
    writeDemoMap(DEMO_REPORTS_KEY, reports);
    return { ok: true };
  },
  /* جست‌وجوی صفحه‌به‌صفحهٔ بازار؛ در حالت نمایشی همان دادهٔ حافظهٔ مرورگر فیلتر و بریده می‌شود. */
  async searchListings({ search = '', category = null, city = null, saleKind = null, sellerType = null, limit = 20, offset = 0 } = {}) {
    const term = String(search || '').trim().toLowerCase();
    const rows = readDemo().listings.filter((x) =>
      (!category || x.category === category)
      && (!city || x.city === city)
      && (!saleKind || x.saleKind === saleKind)
      && (!sellerType || x.sellerType === sellerType)
      && (!term || `${x.title} ${x.description || ''} ${x.category} ${x.city} ${x.ownerName || ''}`.toLowerCase().includes(term)));
    return rows.slice(offset, offset + limit);
  },
  /* دستیار به سرور وصل نیست؛ پاسخ محلی در js/app.js ساخته می‌شود. */
  async askAssistantRemote() { return null; },
  /* صفحهٔ شروع: در حالت نمایشی همان تنظيم پیش‌فرض؛ با ذخیرهٔ دستی در مرورگر قابل آزمیشن. */
  async getHomeConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem('bazaar-houshmand-home-config') || 'null');
      if (saved && typeof saved === 'object') return mapHomeConfig(saved);
    } catch { /* بی‌اهمیت */ }
    return mapHomeConfig(null);
  },
  /* نقشهٔ بازار و حجره‌ها؛ در حالت نمایشی همان جای‌ها و حجره‌های ذخیره‌شده در مرورگر */
  async getBazaarMap() {
    return { plots: seedPlots(), stalls: Object.values(readDemoMap(DEMO_STALLS_KEY)) };
  },
  async claimStall({ plotId, ownerName, productTitle, category, productPhoto, accent }) {
    const user = demoUser();
    if (!user) throw new Error('برای راه‌اندازی حجره اول وارد حساب شو.');
    const stalls = readDemoMap(DEMO_STALLS_KEY);
    if (stalls[user.id]) throw new Error('این حساب قبلاً حجره دارد.');
    if (Object.values(stalls).some((item) => item.plotId === Number(plotId))) throw new Error('این جای بازار قبلاً گرفته شده است.');
    const row = {
      id: uid('st'), ownerId: user.id, plotId: Number(plotId),
      ownerName: String(ownerName || user.name || '').trim().slice(0, 40),
      productTitle: String(productTitle || '').trim().slice(0, 90),
      category: category || 'سایر', productPhoto: productPhoto || '', accent: accent || '#0f5c4d',
      createdAt: new Date().toISOString()
    };
    stalls[user.id] = row;
    writeDemoMap(DEMO_STALLS_KEY, stalls);
    window.dispatchEvent(new Event('bazaar-data'));
    return row;
  },
  /* اعلان گوشی در حالت نمایشی معنی ندارد. */
  async registerPush() { return null; },
  async uploadPhoto(dataUrl) { return isDataUrl(dataUrl) ? dataUrl : String(dataUrl || ''); },
  subscribe(cb) {
    let timer = null;
    const handler = () => { clearTimeout(timer); timer = setTimeout(cb, 300); };
    window.addEventListener('bazaar-data', handler);
    window.addEventListener('storage', handler);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('bazaar-data', handler);
      window.removeEventListener('storage', handler);
    };
  }
};

/* ---------- حالت Supabase ---------- */

const mapListing = (row) => ({
  id: row.id, title: row.title, category: row.category, quantity: Number(row.quantity), unit: row.unit,
  price: Number(row.price), city: row.city, description: row.description || '', ownerId: row.owner_id,
  ownerName: row.owner_name || 'کاربر بازار', createdAt: row.created_at,
  cover: row.cover || '', photo: row.photo || '',
  saleKind: row.sale_kind || 'normal', sellerType: row.seller_type || 'individual',
  minOrder: row.min_order == null ? null : Number(row.min_order),
  availableFrom: row.available_from || null, expiresAt: row.expires_at || null,
  delivery: row.delivery || 'both',
  deliveryRangeKm: row.delivery_range_km == null ? null : Number(row.delivery_range_km),
  features: Array.isArray(row.features) ? row.features : [],
  contentText: row.content || '', sample: row.sample === true
});
const mapRequest = (row) => ({
  id: row.id, title: row.title, category: row.category, quantity: Number(row.quantity), unit: row.unit,
  budget: row.max_budget == null ? null : Number(row.max_budget), city: row.city, buyerId: row.buyer_id,
  neededBy: row.needed_by || null,
  description: row.description || '', buyerName: row.buyer_name || 'کاربر بازار', createdAt: row.created_at
});
const mapNotification = (row) => ({ id: row.id, text: row.text, read: row.read, createdAt: row.created_at });
const mapOffer = (row) => ({
  id: row.id, offeredBy: row.offered_by, unitPrice: Number(row.unit_price), quantity: Number(row.quantity),
  message: row.message || '', status: row.status, createdAt: row.created_at
});
const mapDeal = (row) => ({
  id: row.id, listingId: row.listing_id, requestId: row.request_id,
  sellerId: row.seller_id, buyerId: row.buyer_id,
  unitPrice: Number(row.unit_price), quantity: Number(row.quantity),
  status: row.status, deliveredAt: row.delivered_at || null, createdAt: row.created_at,
  offers: (row.deal_offers || []).map(mapOffer).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
});
const mapReview = (row) => ({
  id: row.id, dealId: row.deal_id, sellerId: row.seller_id, buyerId: row.buyer_id,
  rating: Number(row.rating), comment: row.comment || '', createdAt: row.created_at
});
const mapPledge = (row) => ({
  id: row.id, listingId: row.listing_id, buyerId: row.buyer_id, buyerName: row.buyer_name || 'کاربر بازار',
  quantity: Number(row.quantity), message: row.message || '', status: row.status, createdAt: row.created_at
});
const mapProfile = (row) => ({ id: row.id, name: row.display_name || '', sellerPhoto: row.seller_photo || '' });
const mapPlot = (row) => ({
  id: row.id, alley: row.alley, side: row.side, slot: row.slot,
  traffic: Number(row.traffic), corner: row.corner === true, baseRent: Number(row.base_rent)
});
const mapStall = (row) => ({
  id: row.id, ownerId: row.owner_id, plotId: row.plot_id, ownerName: row.owner_name || 'حجره',
  productTitle: row.product_title || '', category: row.category || 'سایر',
  productPhoto: row.product_photo || '', accent: row.accent || '#0f5c4d'
});

const SERVER_ERRORS = [
  [/invalid login credentials/i, 'ایمیل یا رمز عبور درست نیست.'],
  [/email not confirmed/i, 'ایمیل هنوز تأیید نشده است؛ ایمیل تأیید را باز کن.'],
  [/already registered|already exists/i, 'این ایمیل قبلاً ثبت شده است.'],
  [/least 6|password should be/i, 'رمز عبور باید حداقل ۶ نویسه باشد.'],
  [/invalid email/i, 'نشانی ایمیل درست نیست.'],
  [/rate limit|too many/i, 'تعداد تلاش‌ها زیاد است؛ کمی صبر کن و دوباره امتحان کن.'],
  [/row-level security|permission denied/i, 'دسترسی برای این کار وجود ندارد.'],
  [/bazaar_stalls_plot_id_key/, 'این جای بازار قبلاً گرفته شده است.'],
  [/bazaar_stalls_owner_id_key/, 'این حساب قبلاً حجره دارد.'],
  [/bazaar_stalls_owner_name_check|bazaar_stalls_product_title_check/, 'نام حجره یا کالا درست نیست؛ کوتاه‌ترش کن.'],
  [/fetch|network/i, 'ارتباط با سرور برقرار نشد.']
];
function fail(error) {
  const message = String(error?.message || '');
  const hit = SERVER_ERRORS.find(([pattern]) => pattern.test(message));
  if (hit) throw new Error(hit[1]);
  if (/[آ-ی]/.test(message)) throw new Error(message);
  throw new Error('عملیات انجام نشد؛ دوباره تلاش کن.');
}

const supabaseApi = {
  async getUser() {
    const sb = await client();
    const { data, error } = await sb.auth.getUser();
    if (error) return null;
    if (!data?.user) return null;
    return {
      id: data.user.id,
      email: data.user.email,
      name: data.user.user_metadata?.display_name || String(data.user.email || '').split('@')[0]
    };
  },
  onAuth(cb) {
    let unsub = () => {};
    client().then((sb) => {
      const { data } = sb.auth.onAuthStateChange(() => { this.getUser().then(cb).catch(() => cb(null)); });
      unsub = () => data?.subscription?.unsubscribe?.();
    }).catch(() => {});
    return () => unsub();
  },
  async signUp({ email, password, name }) {
    const sb = await client();
    const { data, error } = await sb.auth.signUp({
      email, password, options: { emailRedirectTo: window.location.origin + window.location.pathname, data: { display_name: name || String(email).split('@')[0] } }
    });
    if (error) fail(error);
    if (!data?.session) {
      throw new Error('حساب ساخته شد؛ ایمیل تأیید را باز کن و سپس وارد شو.');
    }
    return data.user;
  },
  async signIn({ email, password }) {
    const sb = await client();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) fail(error);
    return data.user;
  },
  async signOut() {
    const sb = await client();
    await sb.auth.signOut();
  },
  async fetchData() {
    const sb = await client();
    const user = await this.getUser();
    const nowIso = new Date().toISOString();
    const listingColumns = 'id, title, category, quantity, unit, price, city, description, owner_id, owner_name, created_at, cover, photo, sale_kind, seller_type, min_order, available_from, expires_at, delivery, delivery_range_km, features, sample';
    const [listings, requests, notifications, deals, reviews, pledges, profiles, contact] = await Promise.all([
      sb.from('listings').select(listingColumns).eq('status', 'active')
        // ستون content سنگین است و فقط در صفحهٔ جزئیات لازم می‌شود؛ فهرست بدون آن می‌آید.
        .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
        .order('created_at', { ascending: false }).limit(200),
      sb.from('requests').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(200),
      user
        ? sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)
        : Promise.resolve({ data: [], error: null }),
      user
        ? sb.from('deals').select('*, deal_offers(*)').order('created_at', { ascending: false }).limit(100)
        : Promise.resolve({ data: [], error: null }),
      sb.from('seller_reviews').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('group_pledges').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('profiles').select('id, display_name, seller_photo').order('created_at', { ascending: false }).limit(500),
      user
        ? sb.from('delivery_contacts').select('*').eq('user_id', user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null })
    ]);
    if (listings.error) fail(listings.error);
    if (requests.error) fail(requests.error);
    if (notifications.error) fail(notifications.error);
    if (deals.error) fail(deals.error);
    // امتیاز، رزرو و پروفایل اختیاری‌اند؛ اگر جدولشان هنوز ساخته نشده باشد صفحه بدون آن‌ها بالا می‌آید.
    const optional = [reviews, pledges, profiles];
    for (const result of optional) if (result.error) console.warn('بخش اختیاری بارگذاری نشد:', result.error.message);
    return {
      listings: (listings.data || []).map(mapListing),
      requests: (requests.data || []).map(mapRequest),
      notifications: (notifications.data || []).map(mapNotification),
      deals: (deals.data || []).map(mapDeal).filter((deal) => deal.offers.length),
      reviews: reviews.error ? [] : (reviews.data || []).map(mapReview),
      pledges: pledges.error ? [] : (pledges.data || []).map(mapPledge),
      profiles: profiles.error ? {} : Object.fromEntries((profiles.data || []).map((row) => [row.id, mapProfile(row)])),
      contact: contact.error ? null : (contact.data ? { userId: contact.data.user_id, phone: contact.data.phone } : null)
    };
  },
  async updateProfile({ sellerPhoto }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ویرایش پروفایل اول وارد حساب شو.');
    // عکس انتخابی اول به Storage می‌رود؛ data URL در پایگاه‌داده ذخیره نمی‌شود.
    const photoUrl = await this.uploadPhoto(sellerPhoto);
    const { error } = await sb.from('profiles').update({ seller_photo: photoUrl }).eq('id', user.id);
    if (error) fail(error);
    return { id: user.id, sellerPhoto: photoUrl };
  },
  async uploadPhoto(dataUrl) {
    if (!isDataUrl(dataUrl)) return String(dataUrl || '');
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای آپلود عکس اول وارد حساب شو.');
    const blob = dataUrlToBlob(dataUrl);
    const path = `${user.id}/${Date.now()}-${Math.floor(Math.random() * 1000000)}.jpg`;
    const { error } = await sb.storage.from('listing-photos')
      .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
    if (error) throw new Error('آپلود عکس انجام نشد؛ دوباره تلاش کن یا بدون عکس ثبت کن.');
    const { data } = sb.storage.from('listing-photos').getPublicUrl(path);
    return data?.publicUrl || '';
  },
  async updateContact({ phone }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت شمارهٔ تماس اول وارد حساب شو.');
    const value = String(phone || '').trim();
    const { error } = await sb.from('delivery_contacts').upsert({ user_id: user.id, phone: value, updated_at: new Date().toISOString() });
    if (error) fail(error);
    return { userId: user.id, phone: value };
  },
  async getContact(userId) {
    const sb = await client();
    if (!userId) return null;
    const { data, error } = await sb.from('delivery_contacts').select('*').eq('user_id', userId).maybeSingle();
    if (error || !data) return null;
    return { userId: data.user_id, phone: data.phone };
  },
  async submitReview({ dealId, rating, comment, sellerId }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت امتیاز اول وارد حساب شو.');
    const value = Number(rating);
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new Error('امتیاز باید بین ۱ تا ۵ باشد.');
    if (!sellerId) throw new Error('فروشندهٔ معامله مشخص نیست.');
    const { data, error } = await sb.from('seller_reviews').insert({
      deal_id: dealId, seller_id: sellerId, buyer_id: user.id,
      rating: value, comment: String(comment || '').trim().slice(0, 400)
    }).select().single();
    if (error) fail(error);
    return mapReview(data);
  },
  async pledgeOrder({ listingId, quantity, message }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای رزرو مقدار اول وارد حساب شو.');
    const value = Number(quantity);
    if (!Number.isFinite(value) || value <= 0) throw new Error('مقدار رزرو درست نیست.');
    const { data, error } = await sb.from('group_pledges').insert({
      listing_id: listingId, buyer_id: user.id, buyer_name: user.name || '',
      quantity: value, message: String(message || '').trim().slice(0, 300)
    }).select().single();
    if (error) fail(error);
    return mapPledge(data);
  },
  async withdrawPledge({ listingId }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای لغو رزرو اول وارد حساب شو.');
    // لغو فقط از RPC امن انجام می‌شود؛ update مستقیم روی group_pledges بسته است.
    const { error } = await sb.rpc('withdraw_group_pledge', { p_listing_id: listingId });
    if (error) fail(error);
    return { listingId, status: 'withdrawn' };
  },
  async addListing(input) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت کالا اول وارد حساب شو.');
    // عکس فروشنده اول به Storage می‌رود و نشانی عمومی آن ذخیره می‌شود.
    const photo = await this.uploadPhoto(input.photo || '');
    const { data, error } = await sb.from('listings').insert({
      owner_id: user.id,
      owner_name: user.name,
      title: input.title, category: input.category, quantity: Number(input.quantity),
      unit: input.unit, price: Number(input.price), city: input.city, description: input.description || '',
      cover: input.cover || '', photo,
      sale_kind: input.saleKind || 'normal', seller_type: input.sellerType || 'individual',
      min_order: input.minOrder ? Number(input.minOrder) : null,
      available_from: input.availableFrom || null, expires_at: input.expiresAt || null,
      delivery: input.delivery || 'both',
      features: Array.isArray(input.features) ? input.features : [],
      content: input.contentText || ''
    }).select().single();
    if (error) fail(error);
    return mapListing(data);
  },
  async addRequest(input) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت درخواست اول وارد حساب شو.');
    const { data, error } = await sb.from('requests').insert({
      buyer_id: user.id,
      buyer_name: user.name,
      title: input.title, category: input.category, quantity: Number(input.quantity),
      unit: input.unit, max_budget: Number(input.budget), city: input.city, description: input.description || '',
      needed_by: input.neededBy || null
    }).select().single();
    if (error) fail(error);
    return mapRequest(data);
  },
  async addDeal({ listingId, requestId, unitPrice, quantity, message }) {
    const sb = await client();
    if (!(await this.getUser())) throw new Error('برای ارسال پیشنهاد اول وارد حساب شو.');
    const { data, error } = await sb.rpc('start_deal_negotiation', {
      p_listing_id: listingId || null,
      p_request_id: requestId || null,
      p_unit_price: Number(unitPrice),
      p_quantity: Number(quantity),
      p_message: String(message || '').trim()
    });
    if (error) fail(error);
    return data;
  },
  async counterDeal({ dealId, unitPrice, quantity, message }) {
    const sb = await client();
    const { data, error } = await sb.rpc('counter_deal_offer', {
      p_deal_id: dealId,
      p_unit_price: Number(unitPrice),
      p_quantity: Number(quantity),
      p_message: String(message || '').trim()
    });
    if (error) fail(error);
    return data;
  },
  async acceptDeal(dealId) {
    const sb = await client();
    const { data, error } = await sb.rpc('accept_deal_offer', { p_deal_id: dealId });
    if (error) fail(error);
    return data;
  },
  async rejectDeal(dealId) {
    const sb = await client();
    const { data, error } = await sb.rpc('reject_deal_offer', { p_deal_id: dealId });
    if (error) fail(error);
    return data;
  },
  async markNotificationsRead() {
    const sb = await client();
    const user = await this.getUser();
    if (!user) return;
    const { error } = await sb.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false);
    if (error) fail(error);
  },
  async confirmDelivery(dealId) {
    const sb = await client();
    const { data, error } = await sb.rpc('confirm_delivery', { p_deal_id: dealId });
    if (error) fail(error);
    return { deliveredAt: data };
  },
  async submitReport({ targetType, targetId, reason }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت گزارش اول وارد حساب شو.');
    const text = String(reason || '').trim();
    if (text.length < 3 || text.length > 500) throw new Error('دلیل گزارش باید ۳ تا ۵۰۰ نویسه باشد.');
    const { error } = await sb.from('reports').insert({ reporter_id: user.id, target_type: targetType, target_id: targetId, reason: text });
    if (error) {
      if (error.code === '23505' || /duplicate/i.test(String(error.message || ''))) throw new Error('قبلاً این مورد را گزارش دادی.');
      fail(error);
    }
    return { ok: true };
  },
  /* جست‌وجوی فارسی و صفحه‌بندی سمت پایگاه‌داده با RPC search_listings */
  async searchListings({ search = '', category = null, city = null, saleKind = null, sellerType = null, limit = 20, offset = 0 } = {}) {
    const sb = await client();
    const { data, error } = await sb.rpc('search_listings', {
      p_search: String(search || ''),
      p_category: category || null,
      p_city: city || null,
      p_sale_kind: saleKind || null,
      p_seller_type: sellerType || null,
      p_limit: limit,
      p_offset: offset
    });
    if (error) fail(error);
    return (data || []).map(mapListing);
  },
  /* دستیار از Edge Function؛ اگر کلید مدل زبانی تنظیم نشده باشد، پاسخ محلی می‌ماند. */
  async askAssistantRemote(messages) {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/assistant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ messages })
    });
    if (!response.ok) throw new Error('دستیار سرور پاسخ نداد.');
    const data = await response.json();
    if (!data?.answer) throw new Error('پاسخ دستیار خالی بود.');
    return { answer: String(data.answer), source: data.source === 'ai' ? 'ai' : 'local' };
  },
  /* تنظيم صفحهٔ شروع از جدول داشبودنی؛ اگر جدول ساخته نشده باشد، همان پیش‌فرض‌ها می‌ماند. */
  async getHomeConfig() {
    const sb = await client();
    const { data, error } = await sb.from('homepage_config').select('greeting, daily_notes, bazaar').eq('id', 1).maybeSingle();
    if (error) {
      console.warn('تنظيم صفحهٔ شروع بارگذاری نشد:', error.message);
      return mapHomeConfig(null);
    }
    return mapHomeConfig(data);
  },
  /* نقشهٔ بازار و حجره‌ها از جدول‌های bazaar_plots و bazaar_stalls (خواندن برای همه) */
  async getBazaarMap() {
    const sb = await client();
    const [plots, stalls] = await Promise.all([
      sb.from('bazaar_plots').select('*').order('id'),
      sb.from('bazaar_stalls').select('*').limit(60)
    ]);
    if (plots.error || stalls.error) {
      console.warn('نقشهٔ بازار بارگذاری نشد:', (plots.error || stalls.error).message);
      return { plots: seedPlots(), stalls: [] };
    }
    return { plots: plots.data.map(mapPlot), stalls: stalls.data.map(mapStall) };
  },
  /* ثبت حجره روی یک جای خالی؛ RLS فقط حجرهٔ خود کاربر را می‌پذیرد و یک جا فقط یک بار گرفته می‌شود */
  async claimStall({ plotId, ownerName, productTitle, category, productPhoto, accent }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای راه‌اندازی حجره اول وارد حساب شو.');
    const { data, error } = await sb.from('bazaar_stalls').insert({
      owner_id: user.id,
      plot_id: Number(plotId),
      owner_name: String(ownerName || user.name || '').trim().slice(0, 40),
      product_title: String(productTitle || '').trim().slice(0, 90),
      category: category || 'سایر',
      product_photo: productPhoto || '',
      accent: accent || '#0f5c4d'
    }).select().single();
    if (error) fail(error);
    return mapStall(data);
  },
  /* ثبت اشتراک اعلان گوشی برای همین کاربر (RLS فقط ردیف خودش را می‌پذیرد). */
  async registerPush(subscription) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای فعال‌کردن اعلان گوشی اول وارد حساب شو.');
    const { endpoint, keys } = subscription || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) throw new Error('اشتراک اعلان ساخته نشد؛ دوباره تلاش کن.');
    const { error } = await sb.from('push_subscriptions')
      .upsert({ user_id: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: 'endpoint' });
    if (error) fail(error);
    return { ok: true };
  },
  subscribe(cb) {
    // رویدادهای پشت‌سرهم یک بار بارگذاری می‌شوند، نه برای هر تغییر.
    let channel = null;
    let timer = null;
    const debounced = () => { clearTimeout(timer); timer = setTimeout(cb, 300); };
    client().then((sb) => {
      channel = sb.channel('bazaar-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'deals' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'deal_offers' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'seller_reviews' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'group_pledges' }, debounced)
        .subscribe();
    }).catch(() => {});
    return () => {
      clearTimeout(timer);
      if (channel) channel.unsubscribe();
    };
  }
};

export const api = mode === 'supabase' ? supabaseApi : demoApi;
