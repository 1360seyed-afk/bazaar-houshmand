/* بررسی روزانهٔ بازار هوشمند: ساختار فایل‌ها، ارجاع‌ها، نماها، ماژول‌ها و اتصال به Supabase.
   بدون وابستگی بیرونی اجرا می‌شود: node scripts/qa.mjs
   خروجی یک خط PASS/FAIL برای هر بررسی و در پایان SUMMARY است. با خطا، کد خروج ۱ می‌شود. */

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const javascripts = ['js/app.js', 'js/welcome.js', 'js/scene.js', 'js/api.js', 'js/content.js', 'js/config.js', 'js/nodes.js', 'js/showcase.js'];

function ok(message) {
  console.log(`PASS — ${message}`);
}
function fail(message) {
  failures.push(message);
  console.log(`FAIL — ${message}`);
}
async function read(file) {
  return readFile(path.join(root, file), 'utf8');
}
function has(file) {
  return existsSync(path.join(root, file));
}

/* ۱. فایل‌های لازم */
const required = [
  'index.html', 'styles.css', 'js/config.js', 'js/api.js', 'js/app.js', 'js/scene.js',
  'js/welcome.js', 'js/content.js', 'vendor/three.module.min.js', 'supabase/schema.sql',
  'supabase/migrations/20261211_deal_negotiation.sql', 'supabase/migrations/20261212_deal_negotiation_hardening.sql',
  'supabase/migrations/20261213_trust_logistics.sql', 'manifest.json', 'service-worker.js', 'icon.svg'
];
for (const file of required) {
  if (has(file)) ok(`فایل هست: ${file}`);
  else fail(`فایل نیست: ${file}`);
}

/* ۲. ارجاع‌های محلی صفحه‌ها */
const pages = ['index.html', 'voicetest.html', 'design-lab.html'].filter(has);
const pageText = {};
for (const page of pages) pageText[page] = await read(page);
for (const page of pages) {
  const refs = [...pageText[page].matchAll(/(?:src|href)="([^"#][^"]*)"/g)]
    .map((match) => match[1])
    .filter((ref) => !/^(https?:|data:|\/\/)/.test(ref));
  for (const ref of new Set(refs)) {
    if (has(path.join(path.dirname(page), ref))) ok(`ارجاع ${page} → ${ref} پیدا شد`);
    else fail(`ارجاع ${page} → ${ref} پیدا نشد`);
  }
}

/* ۳. شناسه‌های HTML که جاوااسکریپت به آن‌ها دست می‌زند */
const scriptText = {};
for (const file of javascripts.filter(has)) scriptText[file] = await read(file);
const allMarkup = [...Object.values(pageText), ...Object.values(scriptText)].join('\n');
const ids = new Map();
for (const [file, text] of Object.entries(scriptText)) {
  for (const match of text.matchAll(/getElementById\('([^']+)'\)/g)) ids.set(match[1], file);
  for (const match of text.matchAll(/querySelector\('#([A-Za-z0-9_-]+)'\)/g)) ids.set(match[1], file);
}
for (const [id, file] of ids) {
  if (new RegExp(`id="${id}"`).test(allMarkup)) ok(`عنصر #${id} برای ${file} هست`);
  else fail(`عنصر #${id} در هیچ HTMLای نیست ولی ${file} از آن استفاده می‌کند`);
}

/* ۴. هر نمای نویگیشن، renderer دارد */
const appText = scriptText['js/app.js'] || '';
const renderers = appText.match(/const renderers = \{[\s\S]*?\};/)?.[0] || '';
const views = new Set([...renderers.matchAll(/([A-Za-z0-9_]+):/g)].map((match) => match[1]));
if (views.size) ok(`renderers پیدا شد: ${[...views].join('، ')}`);
else fail('فهرست renderers در js/app.js پیدا نشد');
for (const view of new Set([...(pageText['index.html'] || '').matchAll(/data-view="([^"]+)"/g)].map((match) => match[1]))) {
  if (views.has(view)) ok(`نمای «${view}» renderer دارد`);
  else fail(`نمای «${view}» در نویگیشن هست ولی renderer ندارد`);
}

/* ۵. importهای نسبی ماژول‌ها */
for (const [file, text] of Object.entries(scriptText)) {
  for (const match of text.matchAll(/(?:from|import\()\s*'(\.{1,2}\/[^']+)'/g)) {
    const target = path.normalize(path.join(path.dirname(file), match[1]));
    if (has(target)) ok(`import «${match[1]}» در ${file} پیدا شد`);
    else fail(`import «${match[1]}» در ${file} پیدا نشد`);
  }
}

/* ۶. تابع‌های کلیدی که بقیهٔ کد صدا می‌زند */
const keyFunctions = {
  'js/content.js': ['buildCover', 'buildContent', 'editMedia', 'inferCategory'],
  'js/app.js': ['askAssistant', 'speakPlatformReport', 'platformReport', 'toggleVoice'],
  'js/welcome.js': ['initWelcome'],
  'js/scene.js': ['mountHeroScene']
};
for (const [file, names] of Object.entries(keyFunctions)) {
  const text = scriptText[file] || '';
  for (const name of names) {
    if (new RegExp(`function ${name}\\(`).test(text) || new RegExp(`export function ${name}\\(`).test(text)) ok(`تابع ${name}() در ${file} هست`);
    else fail(`تابع ${name}() در ${file} نیست`);
  }
}

/* ۷. کارمزد ۲٪ در هر دو جا یکسان است */
const configText = scriptText['js/config.js'] || '';
if (/FEE_RATE\s*=\s*0\.02/.test(configText)) ok('نرخ کارمزد در js/config.js برابر ۰٫۰۲ است');
else fail('نرخ کارمزد در js/config.js برابر ۰٫۰۲ نیست');
const schemaText = has('supabase/schema.sql') ? await read('supabase/schema.sql') : '';
if (/round\(unit_price \* quantity \* 0\.02, 0\)/.test(schemaText)) ok('کارمزد در supabase/schema.sql برابر ۲٪ است');
else fail('کارمزد در supabase/schema.sql برابر ۲٪ نیست');

/* ۸. مهاجرت و مسیرهای چانه‌زنی و ثبت قیمت توافقی */
const negotiationFile = 'supabase/migrations/20261211_deal_negotiation.sql';
const negotiationText = has(negotiationFile) ? await read(negotiationFile) : '';
for (const name of ['start_deal_negotiation', 'counter_deal_offer', 'accept_deal_offer', 'reject_deal_offer']) {
  if (new RegExp(`create or replace function public\\.${name}\\(`).test(negotiationText)) ok(`RPC چانه‌زنی ${name}() در مهاجرت هست`);
  else fail(`RPC چانه‌زنی ${name}() در مهاجرت نیست`);
}
const hardeningText = has('supabase/migrations/20261212_deal_negotiation_hardening.sql') ? await read('supabase/migrations/20261212_deal_negotiation_hardening.sql') : '';
if (/revoke all on function public\.notify_deal_offer\(\) from public, anon, authenticated/i.test(hardeningText) && /select auth\.uid\(\)/.test(hardeningText)) ok('تابع اعلان امن و سیاست RLS بهینه‌شده‌اند');
else fail('مهاجرت ایمن‌سازی اعلان‌ها یا سیاست RLS ناقص است');
const apiText = scriptText['js/api.js'] || '';
if (/deal_offers/.test(apiText) && /async counterDeal/.test(apiText) && /async acceptDeal/.test(apiText) && /async rejectDeal/.test(apiText)) ok('API تاریخچه، پیشنهاد متقابل، پذیرش و رد معامله را دارد');
else fail('بخشی از API چانه‌زنی معامله وجود ندارد');
if (/deals:\s*renderDeals/.test(appText) && /data-action="counter-deal"/.test(appText) && /dealComparison/.test(appText)) ok('نمای معاملات، پیشنهاد متقابل و محاسبهٔ تخفیف در رابط کاربری هست');
else fail('بخشی از رابط چانه‌زنی و تخفیف معامله وجود ندارد');

/* ۸ب. اعتماد فروشنده، هماهنگی ارسال و پیش‌فروش گروهی */
const trustFile = 'supabase/migrations/20261213_trust_logistics.sql';
const trustText = has(trustFile) ? await read(trustFile) : '';
for (const table of ['seller_reviews', 'delivery_contacts', 'group_pledges']) {
  if (new RegExp(`create table if not exists public\\.${table}`).test(trustText)) ok(`جدول ${table} در مهاجرت اعتماد هست`);
  else fail(`جدول ${table} در مهاجرت اعتماد نیست`);
}
for (const policy of ['seller_reviews_insert_buyer', 'delivery_contacts_read', 'group_pledges_insert_buyer']) {
  if (trustText.includes(policy)) ok(`سیاست RLS ${policy} در مهاجرت هست`);
  else fail(`سیاست RLS ${policy} در مهاجرت نیست`);
}
if (/grant select on public\.seller_reviews to anon, authenticated/.test(trustText) && /grant select on public\.group_pledges to anon, authenticated/.test(trustText)) ok('خواندن امتیاز و رزرو برای میهمان آزاد و نوشتن فقط برای کاربر است');
else fail('مجوز خواندن anon برای seller_reviews یا group_pledges کامل نیست');
if (/revoke all on function public\.notify_seller_review\(\) from public, anon, authenticated/.test(trustText)
  && /revoke all on function public\.notify_group_pledge\(\) from public, anon, authenticated/.test(trustText)) ok('تابع‌های تریگر امتیاز و رزرو از اجرای مستقیم بسته‌اند');
else fail('تابع‌های تریگر امتیاز و رزرو ایمن‌سازی نشده‌اند');
if (/async submitReview/.test(apiText) && /async pledgeOrder/.test(apiText) && /async getContact/.test(apiText) && /async updateContact/.test(apiText) && /marketStats/.test(apiText)) ok('API امتیاز، رزرو گروهی، شمارهٔ تماس و میانگین بازار را دارد');
else fail('بخشی از API اعتماد و پیش‌فروش گروهی وجود ندارد');
if (/groupPledgeBlock/.test(appText) && /data-action="pledge"/.test(appText) && /shareRow/.test(appText) && /data-action="share-listing"/.test(appText)
  && /dealCoordinationHtml/.test(appText) && /data-action="get-contact"/.test(appText) && /openReviewModal/.test(appText) && /voice-field/.test(appText)
  && /marketAverageChip/.test(appText) && /sellerTrustChip/.test(appText)) ok('رابط کاربری امتیاز، پیش‌فروش گروهی، اشتراک‌گذاری، هماهنگی ارسال، میانگین بازار و ثبت صوتی هست');
else fail('بخشی از رابط کاربری اعتماد و پیش‌فروش گروهی وجود ندارد');
if (/service-worker.js/.test(appText)) ok('ثبت سرویس‌کار (نصب روی گوشی و کار آفلاین) در app.js هست');
else fail('ثبت سرویس‌کار در app.js نیست');
const indexText = pageText['index.html'] || '';
if (/rel="manifest"/.test(indexText) && /property="og:title"/.test(indexText)) ok('manifest و تگ‌های OG در index.html وصل شده‌اند');
else fail('manifest یا تگ‌های OG در index.html نیست');
const swText = has('service-worker.js') ? await read('service-worker.js') : '';
if (/Supabase/.test(swText) && /origin !== self\.location\.origin/.test(swText)) ok('سرویس‌کار درخواست‌های سرور (Supabase) را کش نمی‌کند');
else fail('سرویس‌کار باید درخواست‌های سرور را از کش خارج کند');

/* ۹. صفحهٔ فارسی و RTL است */
if (/<html[^>]+lang="fa"/.test(pageText['index.html'] || '')) ok('زبان صفحهٔ اصلی فارسی است');
else fail('زبان صفحهٔ اصلی فارسی نیست');
if (/<html[^>]+dir="rtl"/.test(pageText['index.html'] || '')) ok('جهت صفحهٔ اصلی RTL است');
else fail('جهت صفحهٔ اصلی RTL نیست');

/* ۱۰. سرور و پایگاه‌داده پاسخ می‌دهند */
const url = configText.match(/SUPABASE_URL\s*=\s*'([^']+)'/)?.[1];
const key = configText.match(/SUPABASE_ANON_KEY\s*=\s*'([^']+)'/)?.[1];
if (!url || !key) {
  fail('نشانی یا کلید عمومی Supabase در js/config.js نیست');
} else {
  try {
    const response = await fetch(`${url}/rest/v1/listings?select=id,title&limit=3`, {
      headers: { apikey: key, authorization: `Bearer ${key}` }
    });
    if (response.ok) {
      const rows = await response.json();
      ok(`سرور Supabase پاسخ داد و ${rows.length} کالا برگشت`);
      if (rows.every((row) => row.id && row.title)) ok('هر کالای برگشتی شناسه و نام دارد');
      else fail('کالای برگشتی بدون شناسه یا نام است');
    } else {
      fail(`سرور Supabase پاسخ ${response.status} داد`);
    }
  } catch (error) {
    fail(`ارتباط با Supabase برقرار نشد: ${error.message}`);
  }
}

console.log('');
if (failures.length) {
  console.log(`SUMMARY: ${failures.length} خطا`);
  for (const message of failures) console.log(`- ${message}`);
  process.exit(1);
}
console.log('SUMMARY: همهٔ بررسی‌ها قبول');
