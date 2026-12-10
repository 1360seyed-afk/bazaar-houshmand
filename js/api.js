import { SUPABASE_URL, SUPABASE_ANON_KEY, FEE_RATE } from './config.js';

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
  deals: []
};

function readDemo() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
    return saved ? { ...structuredClone(demoSeed), ...saved } : structuredClone(demoSeed);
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
function slug(text) { return String(text || '').slice(0, 12); }
const uid = (prefix) => `${prefix}${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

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
    const user = { id: 'demo-user', email, name: name || slug(email) };
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
    window.dispatchEvent(new Event('bazaar-auth'));
    return user;
  },
  async signIn({ email, password }) {
    if (!email || !password) throw new Error('ایمیل و رمز عبور لازم است.');
    const user = { id: 'demo-user', email, name: demoUser()?.name || slug(email) };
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
    return { listings: db.listings, requests: db.requests, notifications: db.notifications };
  },
  async addListing(input) {
    const db = readDemo();
    const row = {
      id: uid('l'), title: input.title, category: input.category, quantity: Number(input.quantity),
      unit: input.unit, price: Number(input.price), city: input.city, description: input.description || '',
      cover: input.cover || '', photo: input.photo || '',
      saleKind: input.saleKind || 'normal', sellerType: input.sellerType || 'individual',
      minOrder: input.minOrder ? Number(input.minOrder) : null,
      availableFrom: input.availableFrom || null, expiresAt: input.expiresAt || null,
      delivery: input.delivery || 'both',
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
      id: uid('r'), title: input.title, category: input.category, quantity: Number(input.quantity),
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
  async addDeal({ listingId, requestId, unitPrice, quantity }) {
    const db = readDemo();
    const deal = { id: uid('d'), listingId, requestId, ...feeBreakdown(unitPrice, quantity), createdAt: new Date().toISOString() };
    db.deals.unshift(deal);
    writeDemo(db);
    return deal;
  },
  async markNotificationsRead() {
    const db = readDemo();
    db.notifications = db.notifications.map((n) => ({ ...n, read: true }));
    writeDemo(db);
    window.dispatchEvent(new Event('bazaar-data'));
  },
  subscribe(cb) {
    const handler = () => cb();
    window.addEventListener('bazaar-data', handler);
    window.addEventListener('storage', handler);
    return () => {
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

const SERVER_ERRORS = [
  [/invalid login credentials/i, 'ایمیل یا رمز عبور درست نیست.'],
  [/email not confirmed/i, 'ایمیل هنوز تأیید نشده است؛ ایمیل تأیید را باز کن.'],
  [/already registered|already exists/i, 'این ایمیل قبلاً ثبت شده است.'],
  [/least 6|password should be/i, 'رمز عبور باید حداقل ۶ نویسه باشد.'],
  [/invalid email/i, 'نشانی ایمیل درست نیست.'],
  [/rate limit|too many/i, 'تعداد تلاش‌ها زیاد است؛ کمی صبر کن و دوباره امتحان کن.'],
  [/row-level security|permission denied/i, 'دسترسی برای این کار وجود ندارد.'],
  [/fetch|network/i, 'ارتباط با سرور برقرار نشد.']
];
function fail(error) {
  const message = String(error?.message || '');
  const hit = SERVER_ERRORS.find(([pattern]) => pattern.test(message));
  throw new Error(hit ? hit[1] : 'عملیات انجام نشد؛ دوباره تلاش کن.');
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
    const [listings, requests, notifications] = await Promise.all([
      sb.from('listings').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(200),
      sb.from('requests').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(200),
      user
        ? sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)
        : Promise.resolve({ data: [], error: null })
    ]);
    if (listings.error) fail(listings.error);
    if (requests.error) fail(requests.error);
    if (notifications.error) fail(notifications.error);
    return {
      listings: (listings.data || []).map(mapListing),
      requests: (requests.data || []).map(mapRequest),
      notifications: (notifications.data || []).map(mapNotification)
    };
  },
  async addListing(input) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت کالا اول وارد حساب شو.');
    const { data, error } = await sb.from('listings').insert({
      owner_id: user.id,
      owner_name: user.name,
      title: input.title, category: input.category, quantity: Number(input.quantity),
      unit: input.unit, price: Number(input.price), city: input.city, description: input.description || '',
      cover: input.cover || '', photo: input.photo || '',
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
  async addDeal({ listingId, requestId, unitPrice, quantity, sellerId, buyerId }) {
    const sb = await client();
    const user = await this.getUser();
    if (!user) throw new Error('برای ثبت معامله اول وارد حساب شو.');
    const { data, error } = await sb.from('deals').insert({
      listing_id: listingId || null,
      request_id: requestId || null,
      seller_id: sellerId || user.id,
      buyer_id: buyerId || user.id,
      unit_price: Number(unitPrice),
      quantity: Number(quantity)
    }).select().single();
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
  subscribe(cb) {
    let channel = null;
    client().then((sb) => {
      channel = sb.channel('bazaar-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, cb)
        .subscribe();
    }).catch(() => {});
    return () => { if (channel) channel.unsubscribe(); };
  }
};

export const api = mode === 'supabase' ? supabaseApi : demoApi;
