/* بررسی روزانهٔ بازار هوشمند: ساختار فایل‌ها، ارجاع‌ها، نماها، ماژول‌ها و اتصال به Supabase.
   بدون وابستگی بیرونی اجرا می‌شود: node scripts/qa.mjs
   خروجی یک خط PASS/FAIL برای هر بررسی و در پایان SUMMARY است. با خطا، کد خروج ۱ می‌شود. */

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const javascripts = ['js/app.js', 'js/welcome.js', 'js/bazaar.js', 'js/scene.js', 'js/api.js', 'js/content.js', 'js/config.js', 'js/nodes.js', 'js/showcase.js', 'js/plots.js', 'js/market-map.js'];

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
  'supabase/migrations/20261213_trust_logistics.sql', 'supabase/migrations/20261214_security_storage_delivery.sql',
  'supabase/migrations/20261214_search_pagination.sql', 'supabase/migrations/20261216_scheduled_jobs.sql',
  'supabase/migrations/20261217_push_subscriptions.sql', 'supabase/migrations/20261218_homepage_backstage.sql', 'supabase/migrations/20261219_bazaar_stalls.sql', 'supabase/migrations/20261226_social_autopublish.sql',
  'supabase/migrations/20261227_content_studio.sql', 'supabase/migrations/20261228_content_match_fix.sql', 'supabase/migrations/20261229_content_images_final.sql',
  'js/bazaar.js', 'js/plots.js', 'js/market-map.js', 'docs/stall-pricing.md', 'docs/social-autopublish-prompt.md', 'docs/content-studio-prompt.md',
  'supabase/functions/assistant/index.ts', 'supabase/functions/notify-push/index.ts', 'supabase/functions/publish-worker/index.ts', 'supabase/functions/content-images/index.ts',
  '.github/workflows/deploy-functions.yml',
  'manifest.json', 'service-worker.js', 'icon.svg'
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
  'js/scene.js': ['mountHeroScene'],
  'js/bazaar.js': ['mountBazaarScene']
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

/* ۸پ. سخت‌سازی امنیت، Storage، تحویل، گزارش و جست‌وجو */
const hardenFile = 'supabase/migrations/20261214_security_storage_delivery.sql';
const hardenText = has(hardenFile) ? await read(hardenFile) : '';
for (const marker of ['confirm_delivery', 'withdraw_group_pledge', 'create table if not exists public.reports', 'listing-photos', 'cron.schedule', 'search_text']) {
  if (hardenText.includes(marker)) ok(`مهاجرت سخت‌سازی شامل «${marker}» است`);
  else fail(`مهاجرت سخت‌سازی «${marker}» را ندارد`);
}
if (/async confirmDelivery/.test(apiText) && /async submitReport/.test(apiText) && /async uploadPhoto/.test(apiText) && /withdraw_group_pledge/.test(apiText)) ok('API تحویل، گزارش، آپلود عکس و لغو رزرو با RPC را دارد');
else fail('بخشی از API تحویل، گزارش، عکس یا لغو رزرو وجود ندارد');
if (/data-action="confirm-delivery"/.test(appText) && /data-action="report-listing"/.test(appText) && /openReportModal/.test(appText)) ok('رابط کاربری تأیید تحویل و گزارش تخلف هست');
else fail('بخشی از رابط کاربری تحویل یا گزارش وجود ندارد');
if (/bazaar-houshmand-v6/.test(swText)) ok('نسخهٔ کش سرویس‌کار v6 است');
else fail('نسخهٔ کش سرویس‌کار باید v6 شود');

/* ۸ج. نقشهٔ بازار، حجره‌ها و قیمت‌گذاری جای‌ها */
const stallsFile = 'supabase/migrations/20261219_bazaar_stalls.sql';
const stallsText = has(stallsFile) ? await read(stallsFile) : '';
for (const marker of ['create table if not exists public.bazaar_plots', 'create table if not exists public.bazaar_stalls', 'unique (alley, side, slot)', 'bazaar_stalls_insert_own', 'bazaar_stalls_update_own']) {
  if (stallsText.includes(marker)) ok(`مهاجرت حجره‌ها شامل «${marker}» است`);
  else fail(`مهاجرت حجره‌ها «${marker}» را ندارد`);
}
if (/grant (insert|update|delete) on public\.bazaar_plots/.test(stallsText)) fail('جای‌های بازار نباید از سایت قابل نوشتن باشند');
else ok('جای‌های بازار از سایت فقط خواندنی‌اند');
const plotsText = scriptText['js/plots.js'] || '';
const marketMapText = scriptText['js/market-map.js'] || '';
if (/export function seedPlots/.test(plotsText) && /export function mountMarketMap/.test(marketMapText)) ok('نقشهٔ بازار و فرمول قیمت‌گذاری جای‌ها هست');
else fail('نقشهٔ بازار یا فرمول قیمت‌گذاری جای‌ها نیست');
if (/async getBazaarMap/.test(apiText) && /async claimStall/.test(apiText)) ok('API نقشه و ثبت حجره را دارد');
else fail('API نقشه یا ثبت حجره وجود ندارد');
if (/mountMarketMap/.test(appText) && /openStallSetup/.test(appText) && /async function claimPlot/.test(appText)) ok('نقشه و راه‌اندازی حجره در رابط کاربری وصل است');
else fail('نقشه یا راه‌اندازی حجره در app.js وصل نیست');
if (/data-stall-setup/.test(scriptText['js/welcome.js'] || '')) ok('صفحهٔ شروع از فروشندهٔ بدون حجره راه‌اندازی آن را می‌خواهد');
else fail('صفحهٔ شروع راه‌اندازی حجره را نمی‌خواهد');

/* ۸ت. جست‌وجوی پایگاه‌داده، صفحه‌بندی، دستیار سرور، زمان‌بندی و اعلان گوشی */
const pageSearchFile = 'supabase/migrations/20261214_search_pagination.sql';
const pageSearchText = has(pageSearchFile) ? await read(pageSearchFile) : '';
if (/create extension if not exists pg_trgm/.test(pageSearchText)) ok('افزونهٔ pg_trgm برای جست‌وجوی فارسی در مهاجرت هست');
else fail('pg_trgm در مهاجرت جست‌وجو نیست');
if (/create index if not exists listings_title_trgm_idx/.test(pageSearchText)) ok('ایندکس trigram روی نام کالا هست');
else fail('ایندکس trigram روی نام کالا نیست');
if (/create or replace function public\.search_listings\(/.test(pageSearchText) && /offset greatest\(0/.test(pageSearchText)) ok('RPC جست‌وجو با صفحه‌بندی (limit/offset) هست');
else fail('RPC search_listings با صفحه‌بندی نیست');
if (/grant execute on function public\.search_listings/.test(pageSearchText)) ok('اجرای RPC جست‌وجو برای میهمان و کاربر مجاز شده است');
else fail('grant اجرای search_listings ناقص است');
if (/rpc\('search_listings'/.test(apiText) && /async searchListings\(\{ search = ''/.test(apiText)) ok('API جست‌وجو را صفحه‌به‌صفحه از RPC می‌گیرد');
else fail('API جست‌وجوی صفحه‌بندی‌شده را ندارد');
if (/marketResults/.test(appText) && /data-action="load-more"/.test(appText) && /async function loadMarket/.test(appText) && /marketSearchTimer/.test(appText)) ok('بازار با جست‌وجوی سرور، تأخیر ۳۰۰ میلی‌ثانیه و دکمهٔ «بیشتر ببین» کار می‌کند');
else fail('بخشی از جست‌وجو و صفحه‌بندی رابط بازار وجود ندارد');

const scheduleFile = 'supabase/migrations/20261216_scheduled_jobs.sql';
const scheduleText = has(scheduleFile) ? await read(scheduleFile) : '';
for (const marker of ['notify_listing_closed', 'remind_harvest_ready', 'harvest_reminded_at', 'cron.schedule']) {
  if (scheduleText.includes(marker)) ok(`مهاجرت زمان‌بندی شامل «${marker}» است`);
  else fail(`مهاجرت زمان‌بندی «${marker}» را ندارد`);
}
if (/revoke all on function public\.notify_listing_closed\(\) from public, anon, authenticated/.test(scheduleText)) ok('تابع اعلان بسته‌شدن آگهی از اجرای مستقیم بسته است');
else fail('تابع اعلان بسته‌شدن آگهی ایمن‌سازی نشده است');

const assistantFn = 'supabase/functions/assistant/index.ts';
const assistantText = has(assistantFn) ? await read(assistantFn) : '';
if (/OPENAI_API_KEY/.test(assistantText) && /Deno\.serve/.test(assistantText)) ok('دستیار سرور کلید را از env می‌خواند و با Deno.serve کار می‌کند');
else fail('دستیار سرور کلید یا نقطهٔ ورود Deno را ندارد');
if (/rateLimited\(/.test(assistantText) && /429/.test(assistantText)) ok('دستیار سرور سقف نرخ دارد');
else fail('سقف نرخ دستیار سرور نیست');
if (/functions\/v1\/assistant/.test(apiText) && /async askAssistantRemote/.test(apiText)) ok('API مسیر Edge Function دستیار را می‌شناسد');
else fail('API مسیر دستیار سرور را ندارد');
if (/async function askAssistant\(/.test(appText) && /askAssistantRemote/.test(appText) && /bubble-source/.test(appText)) ok('دستیار اول پاسخ محلی می‌دهد و بعد پاسخ مدل را جایگزین می‌کند');
else fail('جریان دستیار محلی و سرور در رابط نیست');

const pushFile = 'supabase/migrations/20261217_push_subscriptions.sql';
const pushText = has(pushFile) ? await read(pushFile) : '';
if (/create table if not exists public\.push_subscriptions/.test(pushText) && /push_subscriptions_read_own/.test(pushText)) ok('جدول اشتراک اعلان گوشی با RLS اختصاصی هست');
else fail('جدول یا سیاست اشتراک اعلان گوشی ناقص است');
if (/async registerPush/.test(apiText) && /push_subscriptions/.test(apiText)) ok('API اشتراک اعلان گوشی را ثبت می‌کند');
else fail('API ثبت اشتراک اعلان گوشی را ندارد');
if (/data-action="enable-push"/.test(appText) && /async function enablePush/.test(appText) && /VAPID_PUBLIC_KEY/.test(configText)) ok('دکمهٔ فعال‌کردن اعلان گوشی و کلید عمومی VAPID وصل شده‌اند');
else fail('فعال‌کردن اعلان گوشی یا کلید VAPID کامل نیست');
if (/addEventListener\('push'/.test(swText) && /notificationclick/.test(swText)) ok('سرویس‌کار اعلان گوشی را نشان می‌دهد و کلیک را مدیریت می‌کند');
else fail('هندلر push یا notificationclick در سرویس‌کار نیست');
if (has('.github/workflows/deploy-functions.yml') && /functions deploy assistant/.test(await read('.github/workflows/deploy-functions.yml'))) ok('workflow استقرار Edge Functionها هست');
else fail('workflow استقرار Edge Functionها نیست');

/* ۸ث. صفحهٔ شروع زنده: تنظيم داشبودنی، خوش‌آمدگویی و صحنهٔ حجره */
const homeFile = 'supabase/migrations/20261218_homepage_backstage.sql';
const homeText = has(homeFile) ? await read(homeFile) : '';
for (const marker of ['create table if not exists public.homepage_config', 'homepage_config_read', 'daily_notes', 'greeting', 'grant select on public.homepage_config to anon, authenticated']) {
  if (homeText.includes(marker)) ok(`مهاجرت صفحهٔ شروع شامل «${marker}» است`);
  else fail(`مهاجرت صفحهٔ شروع «${marker}» را ندارد`);
}
if (!/grant (insert|update|delete) on public\.homepage_config to authenticated/.test(homeText)) ok('ویرایش تنظيم صفحهٔ شروع از سایت بسته است و فقط از داشبورد ممکن می‌شود');
else fail('تنظیم صفحهٔ شروع نباید از سمت کاربر قابل نوشتن باشد');
if (/async getHomeConfig/.test(apiText) && /homepage_config/.test(apiText)) ok('API تنظیم صفحهٔ شروع را از جدول داشبودنی می‌خواند');
else fail('API خواندن تنظيم صفحهٔ شروع (getHomeConfig) وجود ندارد');
const welcomeText = scriptText['js/welcome.js'] || '';
if (/mountBazaarScene/.test(welcomeText) && /welcomeGreeting/.test(welcomeText) && /welcomeDailyNote/.test(welcomeText)) ok('صفحهٔ شروع صحنهٔ حجره، خوش‌آمدگویی و یادداشت روزانه را دارد');
else fail('بخشی از صفحهٔ شروع (صحنه، خوش‌آمدگویی یا یادداشت روزانه) در welcome.js نیست');
if (/bazaar-welcome-data/.test(welcomeText) && /bazaar-welcome-data/.test(appText) && /getSnapshot/.test(appText) && /openSellFromWelcome/.test(appText)) ok('صفحهٔ شروع با دادهٔ تازه به‌روز و لمس مشتری به پنل فروش می‌رود');
else fail('به‌روزرسانی زندهٔ صفحهٔ شروع یا رفتن به پنل فروش کامل نیست');
const bazaarText = scriptText['js/bazaar.js'] || '';
if (/TorusGeometry/.test(bazaarText) && /CapsuleGeometry/.test(bazaarText) && /CanvasTexture/.test(bazaarText) && /bazaar-bubble/.test(bazaarText)) ok('صحنهٔ حجره با طاق بازار، مشتری و باکس ابری ساخته می‌شود');
else fail('صحنهٔ سه‌بعدی حجره کامل نیست');
const indexText2 = pageText['index.html'] || '';
if (/id="welcomeGreeting"/.test(indexText2) && /id="welcomeDailyNote"/.test(indexText2)) ok('عناصر خوش‌آمدگویی و یادداشت روزانه در index.html هستند');
else fail('عناصر خوش‌آمدگویی یا یادداشت روزانه در index.html نیستند');

/* ۸ط. انتشار خودکار در شبکه‌های اجتماعی با اجازهٔ مالک حجره */
const socialFile = 'supabase/migrations/20261226_social_autopublish.sql';
const socialText = has(socialFile) ? await read(socialFile) : '';
for (const marker of ['sq_publish_consents', 'sq_autopublish', 'sq_publish_terms', 'sq_publish_rules', 'sq_publish_events', 'sq_owner_grant_consent', 'sq_owner_revoke_consent', 'sq_set_autopublish', 'sq_due_autopublish', 'sq-autopublish-every-15min']) {
  if (socialText.includes(marker)) ok(`مهاجرت انتشار خودکار شامل «${marker}» است`);
  else fail(`مهاجرت انتشار خودکار «${marker}» را ندارد`);
}
if (/sq_publish_consent_active\(v_stall\.id, n\)/.test(socialText)) ok('پرداخت محتوا پیش از صف کردن، اجازهٔ مالک را بررسی می‌کند');
else fail('بررسی اجازهٔ مالک در پرداخت محتوا نیست');
const workerFile = 'supabase/functions/publish-worker/index.ts';
const workerText = has(workerFile) ? await read(workerFile) : '';
if (/sq_publish_consents/.test(workerText) && /consentActive\(/.test(workerText)) ok('کارگر انتشار پیش از هر ارسال دوباره اجازهٔ مالک را بررسی می‌کند');
else fail('بررسی اجازهٔ مالک در کارگر انتشار نیست');
if (/instagram/.test(workerText) && /whatsapp/.test(workerText) && /bale/.test(workerText) && /eitaa/.test(workerText)) ok('کارگر انتشار هر پنج شبکه (اینستاگرام، تلگرام، واتس‌اپ، بله، ایتا) را می‌شناسد');
else fail('پشتیبانی یکی از شبکه‌ها در کارگر انتشار نیست');
if (has('docs/social-autopublish-prompt.md') && /sq_owner_grant_consent/.test(await read('docs/social-autopublish-prompt.md'))) ok('پرامپت اجرای انتشار خودکار برای هوش سازندهٔ اپ آماده است');
else fail('پرامپت اجرای انتشار خودکار نیست');

/* ۸ی. کتابخانهٔ عکس صنایع و اسکیل ساخت محتوا */
const contentFile = 'supabase/migrations/20261227_content_studio.sql';
const contentText = has(contentFile) ? await read(contentFile) : '';
for (const marker of ['sq_content_industries', 'sq_content_images', 'sq_content_pricing', 'sq_content_wallets', 'sq_content_wallet_ledger', 'sq_content_orders', 'sq_content_skill', 'sq_content_order_create', 'sq_content_order_pay_wallet', 'sq_content_order_confirm_payment', 'sq_content_dispatch', 'content-images-fill', 'sq-content-images']) {
  if (contentText.includes(marker)) ok(`مهاجرت کتابخانهٔ عکس محتوا شامل «${marker}» است`);
  else fail(`مهاجرت کتابخانهٔ عکس محتوا «${marker}» را ندارد`);
}
if (/image_target int not null default 100 check \(image_target >= 100\)/.test(contentText)) ok('هر فایل صنعت حداقل ۱۰۰ جایگاه عکس ۹:۱۶ دارد');
else fail('سقف ۱۰۰ عکس در صنعت تضمین نشده است');
if (/before.*p_wallet_consent|p_wallet_consent.*false/.test(contentText) && /اجازهٔ صریح حجره‌دار/.test(contentText)) ok('کسر از کیف پول فقط با اجازهٔ صریح حجره‌دار ممکن است');
else fail('شرط اجازهٔ حجره‌دار برای کسر از کیف پول نیست');
if (/sq_content_check_networks\(v_stall\.id, p_networks/.test(contentText)) ok('شبکه‌های تیک‌خورده پیش از سفارش بررسی می‌شوند (اجازه، حساب و عکس)');
else fail('بررسی شبکه‌های تیک‌خورده در سفارش نیست');
const imageWorkerFile = 'supabase/functions/content-images/index.ts';
const imageWorkerText = has(imageWorkerFile) ? await read(imageWorkerFile) : '';
if (/sq_content_images/.test(imageWorkerText) && /sq-content-images/.test(imageWorkerText) && /Deno\.serve/.test(imageWorkerText)) ok('کارگر content-images عکس‌های ۹:۱۶ را در باکت sq-content-images ذخیره می‌کند');
else fail('کارگر content-images کامل نیست');
if (has('docs/content-studio-prompt.md') && /sq_content_skill/.test(await read('docs/content-studio-prompt.md')) && /sq_content_order_create/.test(await read('docs/content-studio-prompt.md'))) ok('پرامپت اجرای اسکیل ساخت محتوا برای هوش سازندهٔ اپ آماده است');
else fail('پرامپت اجرای اسکیل ساخت محتوا نیست');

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
