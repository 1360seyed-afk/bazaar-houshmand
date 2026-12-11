# تحلیل بهینه‌سازی بازار هوشمند + دستورهای آماده برای دیپ‌سیک

این سند دو بخش دارد: اول «شکاف‌ها و اولویت‌ها» بر اساس قابلیت‌های فعلی پشته (GitHub Actions + Supabase)، دوم دستورهای آمادهٔ کپی که می‌توانی بسته‌بسته به دیپ‌سیک بدهی. هر بسته مستقل است و می‌توانی جدا اجرایش کنی.

## محدودیت‌هایی که دیپ‌سیک باید رعایت کند (در هر دستور تکرار شده)

- اپ بدون مرحلهٔ build است؛ فقط ES Module و فایل خام. هیچ React/Vite/npm اضافه نکند.
- همهٔ متن‌ها فارسی و RTL. استایل‌ها در `styles.css` با همان متغیرهای رنگ (سبز #147d68، مینت، …).
- حالت نمایشی (demo) در `js/api.js` باید همیشه هم‌روند Supabase بماند؛ هر قابلیت تازه در هر دو حالت کار کند.
- تغییرات پایگاه‌داده فقط به‌صورت فایل جدید در `supabase/migrations/` با الگوی نام `YYYYMMDD_نام.sql`، بدون دست‌زدن به مهاجرت‌های قبلی.
- کارمزد ۲٪ (`FEE_RATE` در `js/config.js` و ستون‌های محاسباتی `schema.sql`) دست نخورد.
- بعد از هر بسته: بررسی‌های جدید به `scripts/qa.mjs` اضافه شود و مستندات `README.md` به‌روز شود. اجرای `node scripts/qa.mjs` باید سبز شود.

---

## ۱) شکاف‌های فنی که همین حالا اثر دارد (اولویت بالا)

| # | شکاف | راه‌حل با پشتهٔ فعلی | اثر |
|---|---|---|---|
| ۱ | عکس‌ها به‌صورت data-URL در ستون `photo` ذخیره می‌شوند؛ هر خواندن لیست، چند مگابایت JSON حمل می‌کند | **Supabase Storage**: باکت `listing-media` و آپلود عکس در آن، فقط نشانی در ستون ذخیره شود؛ عکس پروفایل هم در باکت `seller-media` | کم‌حجم‌شدن شدید پاسخ‌ها و سرعت بازار |
| ۲ | جست‌وجو فقط در مرورگر روی ۲۰۰ ردیف است | جست‌وجوی فارسی سمت پایگاه‌داده با `pg_trgm` + ایندکس GIN و یک RPC `search_listings` | جست‌وجوی سریع و بدون بار زیاد |
| ۳ | میانگین قیمت در مرورگر محاسبه می‌شود؛ با رشد داده نادرست/کند می‌شود | RPC `market_avg(category, city)` با ایندکس؛ چیپ کارت همان تابع را صدا بزند | آمار صحیح در هر مقیاس |
| ۴ | همهٔ آگهی‌ها با `limit(200)` می‌آیند؛ صفحه‌بندی نیست | RPC با صفحه‌بندی (cursor/offset) + دکمهٔ «بیشتر» در بازار | مقیاس‌پذیری |
| ۵ | مهلت فروش مازاد (`expires_at`) هیچ‌وقت پردازش نمی‌شود؛ آگهی گذشته برای همیشه «فوری» می‌ماند | `pg_cron` روزانه: آگهی‌های گذشته را `closed` کند و اعلان بفرستد | اعتماد به نشان «فوری» |
| ۶ | اعلان فقط درون‌برنامه‌ای است؛ روستایی اپ را باز نمی‌کند | **Web Push** برای PWA: سرویس‌کار push می‌گیرد، یک Edge Function با `web-push` اعلان می‌فرستد؛ کلیدهای VAPID به‌عنوان secret | بازگشت کاربر بدون SMS |
| ۷ | دستیار جست‌وجوی متنی ساده است | **Edge Function `assistant`** که مدل زبانی را صدا می‌زند؛ کلید در secret ها و در مرورگر لو نمی‌رود | ارتقای اصلی دستیار |
| ۸ | پاسخ به کارهای مخربی مثل آگهی تکراری/تقلبی نیست | جدول `listing_reports` + دکمهٔ «گزارش تخلف» + سقف ثبت روزانه با RPC | محافظت از اعتماد |
| ۹ | ورود فقط ایمیل/رمز؛ روستایی ایمیل ندارد | Auth شمارهٔ موبایل (OTP): از داشبورد فعال شود و فرم ورود دوگانه | جذب مخاطب اصلی |

## ۲) اولویت دوم (بعد از بالا)

- **Storage Transformations** برای بندانگشتی (thumbnail) از همان فایل Storage.
- **Materialized View آمار بازار** (تعداد کالا، میانگین دسته، پرتقاضاترین‌ها) با `REFRESH` شبانه در همان cron.
- **Rate limit سمت پایگاه‌داده** برای پیشنهاد قیمت (بیشتر از N پیشنهاد در ساعت به یک نفر ممنوع).
- **تسویه خودکار رزرو پیش‌فروش**: بعد از گذشتن `available_from` + X روز، اعلان «برداشت آماده شد» به فروشنده و خریداران.

---

# دستورهای آماده برای دیپ‌سیک

هر بخش را جدا کپی کن و بده. ترتیب پیشنهادی: ۱ ← ۲ ← ۳ (باقی اختیاری).

## دستور ۱ — جست‌وجوی فارسی سمت پایگاه‌داده و صفحه‌بندی

```text
در مخزن bazaar-houshmand این کارها را انجام بده (بدون تغییر مهاجرت‌های قبلی):

۱) فایل جدید supabase/migrations/20261214_search_pagination.sql بساز با این منطق:
   - create extension if not exists pg_trgm;
   - ایندکس GIN trigram روی listings(title, description) و requests(title):
     create index if not exists listings_title_trgm_idx on public.listings using gin (title gin_trgm_ops);
     create index if not exists listings_description_trgm_idx on public.listings using gin (description gin_trgm_ops);
   - تابع security definer به نام search_listings(p_search text, p_category text default null, p_city text default null, p_sale_kind text default null, p_limit int default 20, p_offset int default 0)
     که آگهی‌های status='active' را با similarity(title, p_search) مرتب کند و فقط ستون‌های لازم را برگرداند؛ از similarity >= 0.05 رد شود و برای جست‌وجوی خالی همه را بر اساس created_at بدهد.
   - revoke و grant تابع فقط برای authenticated و anon؛ search_path بسته.
   - فایل را طوری بنویس که اجرای دوباره‌اش خطا ندهد (drop policy if exists، create or replace function).

۲) در js/api.js:
   - متد searchListings({search, category, city, saleKind, limit, offset}) اضافه کن که rpc('search_listings', ...) را صدا بزند و همان شکل mapListing برگرداند.
   - fetchData همچنان قدیمی بماند تا بقیهٔ برنامه نشکند.
   - حالت نمایشی: همان جست‌وجوی سادهٔ فعلی با slice(offset, offset+limit).

۳) در js/app.js نمای بازار:
   - جست‌وجوی فعلی به‌جای فیلتر مرورگری، از api.searchListings استفاده کند (debounce ۳۰۰ میلی‌ثانیه).
   - دکمهٔ «بیشتر» در پایین لیست با offset=+۲۰ اضافه کند (loadMore). تعداد کل را از صفحهٔ اول (پارامتر p_total یا count) نشان نده؛ فقط اگر تعداد برگشتی = limit بود دکمه را نشان بده.

۴) بررسی‌های تازه در scripts/qa.mjs: وجود تابع search_listings در مهاجرت، وجود searchListings در api، وجود data-action="load-more" در app.
۵) README را در بخش «ساختار فایل‌ها» و جدول وضعیت به‌روز کن (سطر «جست‌وجوی فارسی سمت پایگاه‌داده»).
```

## دستور ۲ — عکس‌ها به Supabase Storage

```text
در مخزن bazaar-houshmand این کارها را انجام بده:

۱) مهاجرت جدید supabase/migrations/20261215_media_storage.sql:
   - ساخت دو باکت با insert into storage.buckets (id, name, public) values ('listing-media','listing-media', true) و ('seller-media','seller-media', true) روی conflict do nothing.
   - سیاست‌های storage.objects:
     * اجازهٔ insert فقط به کاربر واردشده و فقط در پوشهٔ uid خودش (name like auth.uid()::text || '/%')؛
     * select و download برای همه (باکت عمومی)؛
     * delete فقط صاحب فایل.
   - سقف حجم در سمت کلید: راهنما در کامنت (کلیت توسط editMedia در مرورگر تا ۱۰۰۰px فشرده می‌شود).

۲) در js/api.js متد uploadMedia(file, bucket) بساز:
   - فایل را با editMedia (js/content.js) به data-URL فشرده کن، به Blob تبدیل کن، با مسیر `${user.id}/${Date.now()}.jpg` آپلود کن و فقط publicUrl برگردان.
   - در addListing به‌جای ذخیرهٔ data-URL در photo/cover، نشانی Storage را ذخیره کن (ستون‌ها عوض نمی‌شوند؛ فقط محتوا).
   - حالت نمایشی: همان data-URL قبلی (حافظهٔ مرورگر).

۳) در js/app.js:
   - صفحهٔ حساب: عکس پروفایل فروشنده هم به‌جای data-URL در ستون profiles.seller_photo، آپلود در seller-media و ذخیرهٔ نشانی شود.
   - عکس قبلی (data-URL) که در پایگاه‌داده هست را بدون تغییر نمایش بده؛ فقط آپلودهای تازه به Storage بروند.

۴) بررسی‌های qa.mjs: وجود uploadMedia در api، وجود 'listing-media' در مهاجرت و سیاست storage پوشهٔ کاربر.
۵) supabase/README.md: توضیح بده که برای پروژهٔ موجود این مهاجرت باید اجرا شود.
```

## دستور ۳ — دستیار واقعی با Edge Function

```text
در مخزن bazaar-houshmand این کارها را انجام بده:

۱) پوشهٔ supabase/functions/assistant بسا با index.ts (Deno):
   - مدل: OpenAI gpt-4o-mini (یا مدل ارزان مشابه) با کلید از env (Deno.env.get('OPENAI_API_KEY')).
   - ورودی: {messages:[...]} از مرورگر؛ سقف طول پیام و پاسخ.
   - دادهٔ بازار: پیش از پاسخ، با service_role (env SUPABASE_SERVICE_ROLE_KEY که خود Edge Function دارد) از listings و requests حداکثر ۳۰ مورد مرتبط با دسته/شهر پرسش بخوان و به system prompt بچسبان تا پاسخ فقط از دادهٔ واقعی باشد.
   - CORS: فقط هدر Origin را echo کند (توکنی لازم نیست چون فقط خواندن می‌دهد؛ اما سقف نرخ داشته باش: در یک Map درون-حافظه‌ای بیش از ۲۰ پرسش در دقیقه از یک IP را با 429 پاس بده).
   - هرگز کلید را در پاسخ برنگردان.

۲) .github/workflows/deploy-functions.yml بساز: روی push به main، با supabase/setup-cli، دستور
   supabase functions deploy assistant --project-ref <ref>
   اجرا شود (secret های SUPABASE_ACCESS_TOKEN و OPENAI_API_KEY در GitHub Secrets).
   اگر secret ها خالی بود، job را skip کند نه fail.

۳) در js/api.js متد askAssistantRemote(messages) اضافه کن که به `${SUPABASE_URL}/functions/v1/assistant` با کلید anon به‌عنوان apikey درخواست بفرستد و متن پاسخ برگرداند؛ اگر خطا بود، همان پاسخ محلی فعلی (assistantAnswer در app.js) استفاده شود.

۴) در js/app.js صفحهٔ دستیار: اول askAssistantRemote امتحان شود؛ در صورت شکست یا حالت نمایشی، پاسخ محلی بماند. برچسب «پاسخ از دادهٔ واقعی + مدل زبانی» وقتی از سرور آمده.

۵) کلید‌ها: هیچ مقدار کلیدی داخل کد نباشد؛ در README بنویس OPENAI_API_KEY را در GitHub Secrets و در Supabase (Edge Function secrets) بگذارند.

۶) بررسی‌های qa.mjs: وجود supabase/functions/assistant/index.ts، وجود 'functions/v1/assistant' در api، وجود workflow جدید.
```

## دستور ۴ — انقضای آگهی‌ها با pg_cron + یادآوری برداشت

```text
در مخزن bazaar-houshmand:

۱) مهاجرت supabase/migrations/20261216_scheduled_jobs.sql:
   - create extension if not exists pg_cron;
   - تابع security definer close_expired_listings(): آگهی‌های sale_kind='surplus' و expires_at < now() و status='active' را closed کند و به هر فروشنده یک اعلان بدهد.
   - تابع remind_harvest_ready(): آگهی‌های sale_kind='preharvest' که available_from گذشته و هنوز به همهٔ خریدارانِ رزرو (group_pledges) اعلان «برداشت آماده شد» بدهد.
   - دو job با cron.schedule: روزانه ساعت ۳:۰۰ UTC برای هر تابع. از cron.unschedule با نام ثابت قبل از schedule استفاده کن تا idempotent باشد.
   - revoke اجرای مستقیم هر دو تابع از public, anon, authenticated.

۲) بررسی‌های qa.mjs: وجود pg_cron، دو تابع و دو cron.schedule در مهاجرت.
۳) supabase/README.md: توضیح که pg_cron در برخی پروژه‌ها باید از Database ← Extensions فعال شود.
```

## دستور ۵ — گزارش تخلف + سقف ارسال

```text
در مخزن bazaar-houshmand:

۱) مهاجرت supabase/migrations/20261217_abuse_guard.sql:
   - جدول listing_reports (listing_id, reporter_id unique با ایندکس واحد، reason از لیست ثابت ['تکراری','تقلبی','قیمت گمراه‌کننده','فروخته شده','سایر'], note, status default 'open').
   - RLS: insert فقط کاربر واردشده برای خودش و آگهی غیر از آگهی خودش؛ select فقط صاحب گزارش؛ update فقط با service (پیش‌فرض هیچ).
   - تابع count_recent_offers در همان مهاجرت لازم نیست؛ به‌جای آن یک check ساده در policy: insert با with check که در ۱۰ دقیقهٔ گذشته بیش از ۵ گزارش از همین کاربر نباشد (select count درون policy).

۲) js/api.js متد reportListing({listingId, reason, note}) و در حالت نمایشی همان در حافظه.
۳) js/app.js در کارت کالا یک دکمهٔ کم‌رنگ «گزارش» با مودال (شش گزینهٔ ثابت + یادداشت)؛ نمایش موفقیت با toast.
۴) سقف پیشنهاد قیمت: در policy یا تابع start_deal_negotiation (نسخهٔ جدید با create or replace در همین مهاجرت) اضافه کن که هر کاربر حداکثر ۳۰ پیشنهاد در ۲۴ ساعت بفرستد؛ پیام فارسی «پیشنهادهای زیاد؛ کمی صبر کن».
۵) بررسی‌های qa.mjs و به‌روزرسانی README.
```

## دستور ۶ — Web Push برای PWA (بعد از دستور ۳، همان الگوی Edge Function)

```text
در مخزن bazaar-houshmand:

۱) مهاجرت supabase/migrations/20261218_push_subscriptions.sql: جدول push_subscriptions(user_id, endpoint unique, p256dh, auth, created_at) با RLS insert/select/update فقط برای خود کاربر.
۲) service-worker.js: هندلر push و notificationclick اضافه شود (نمایش notification با متن پیام؛ کلیک → باز کردن index.html).
۳) js/app.js: در «حساب من» دکمهٔ «فعال‌کردن اعلان گوشی» با Notification.requestPermission و PushManager.subscribe(VAPID از config.js عمومی) و ثبت در جدول.
۴) Edge Function notify-push (Deno با کتابخانهٔ web-push): روی فراخوانی از تریگر پایگاه‌داده (یا RPC) برای هر اعلان جدید در notifications، به همهٔ subscription های همان کاربر push بفرستد؛ کلیدها از env: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
۵) هرگز اجازهٔ ارسال برای میهمان؛ همیشه از داخل پایگاه‌داده فراخوانی شود.
۶) qa.mjs و README به‌روز.
```

---

## کارهایی که خودت (خارج از کد) باید انجام بدهی

1. **Storage و cron**: بعد از اجرای دستور ۲ و ۴، در داشبورد Supabase بخش Database ← Extensions، `pg_cron` و `pg_trgm` را اگر فعال نیستند روشن کن.
2. **کلیدهای مدل زبانی**: OPENAI_API_KEY را در GitHub Secrets و در Supabase ← Edge Functions ← Secrets بگذار.
3. **ورود با شمارهٔ موبایل (OTP)**: بدون سرویس پیامک ممکن نیست؛ اگر خواستی، از کاوه‌نگار یا SMS.ir استفاده کن و برایم بگو تا دستورش را مثل بقیه بنویسم.
4. **Secret های GitHub**: در مخزن ← Settings ← Secrets and variables ← Actions، مقدارهای SUPABASE_ACCESS_TOKEN و (بعد از دستور ۳) OPENAI_API_KEY را وارد کن.
5. اعلان Issue خودکار: Issue شمارهٔ ۲ (مربوط به باگ قبلی QA که اصلاح شده) را می‌توانی در GitHub ببندی.


---

## وضعیت پیاده‌سازی

شش بستهٔ این سند پیاده و روی پروژهٔ Supabase اعمال شده است. فایل‌های تازه در `supabase/migrations/` و `supabase/functions/` هستند؛ شمارهٔ تاریخ فایل‌ها ممکن است با متن دستورها یکی نباشد.

| بسته | وضعیت | فایل‌ها |
|---|---|---|
| ۱ جست‌وجو و صفحه‌بندی | انجام شد | `20261214_search_pagination.sql` (RPC `search_listings` با ایندکس trigram)، `js/api.js`، `js/app.js` (تأخیر ۳۰۰ میلی‌ثانیه، دکمهٔ «بیشتر ببین»، ۲۰ کالا در هر صفحه) |
| ۲ عکس در Storage | انجام شد | باکت عمومی `listing-photos` در `20261214_security_storage_delivery.sql`، `uploadPhoto` در `js/api.js` |
| ۳ دستیار واقعی | انجام شد | `supabase/functions/assistant/index.ts`، `askAssistantRemote` در `js/api.js`، `.github/workflows/deploy-functions.yml` |
| ۴ pg_cron | انجام شد | jobهای `bazaar-expire-surplus` (هر ۱۵ دقیقه) و `remind-harvest-ready` (روزانه) در `20261216_scheduled_jobs.sql` |
| ۵ گزارش تخلف و سقف پیشنهاد | انجام شد | جدول `reports` و تریگر `limit_offer_rate` در `20261214_security_storage_delivery.sql` |
| ۶ Web Push | انجام شد | `20261217_push_subscriptions.sql`، `supabase/functions/notify-push/index.ts`، هندلر push در `service-worker.js`، دکمهٔ «فعال‌کردن اعلان گوشی» |

کلیدهایی که باید ثبت شوند: `OPENAI_API_KEY` (دستیار)، `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` و `WEBHOOK_SECRET` (اعلان گوشی). جزئیات در `README.md` بخش «کلیدها و secretها» و در `supabase/README.md`.
