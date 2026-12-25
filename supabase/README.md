# راه‌اندازی Supabase برای بازار هوشمند

## ۱. ساخت پروژه
1. در [supabase.com](https://supabase.com) حساب بساز و **New project** بزن.
2. نام پروژه و رمز پایگاه‌داده را وارد کن. منطقه (Region) را نزدیک‌ترین گزینه به ایران انتخاب کن (مثلاً Frankfurt).
3. بعد از ساخته‌شدن پروژه، از **Project Settings ← API** این دو مقدار را بردار:
   - `Project URL`
   - `anon public` key

## ۲. اجرای طرح پایگاه‌داده
1. در داشبورد، **SQL Editor ← New query** را باز کن.
2. کل محتوای [`schema.sql`](./schema.sql) را بچسبان و **Run** بزن.
3. سپس فایل‌های پوشهٔ [`migrations`](./migrations) را به‌ترتیب نام در queryهای جداگانه اجرا کن؛ این مرحله برای پایگاه‌دادهٔ موجود هم لازم است. مهاجرت `20261214_security_storage_delivery.sql` را اگر `create extension pg_cron` خطا داد، بعد از فعال‌کردن pg_cron از **Database ← Extensions** دوباره اجرا کن. دو مهاجرت جست‌وجو و سخت‌سازی هر دو با تاریخ `20261214` شروع می‌شوند؛ اول `20261214_search_pagination.sql` و بعد `20261214_security_storage_delivery.sql` را اجرا کن (یا از `supabase db push` استفاده کن که خودش ترتیب را می‌آورد).
4. در **Table Editor** باید جدول‌های `profiles`، `listings`، `requests`، `deals`، `deal_offers`، `seller_reviews`، `delivery_contacts`، `group_pledges`، `reports`، `push_subscriptions`، `homepage_config` و `notifications` را ببینی. در **Storage** باید bucket عمومی `listing-photos` ساخته شده باشد و در **Database ← Cron** دو job با نام‌های `bazaar-expire-surplus` و `remind-harvest-ready` دیده شود.

## ۳. اتصال برنامه
فایل `js/config.js` را باز کن و دو مقدار را بگذار:

```js
export const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
```

کلید `anon` برای استفاده در مرورگر ساخته شده و عمومی است؛ امنیت داده‌ها از راه RLS و همین کلید تأمین می‌شود. هیچ‌وقت کلید `service_role` را در کد مرورگر نگذار.

## ۴. تنظیمات لازم برای ورود
- در **Authentication ← Providers ← Email**، گزینهٔ **Confirm email** را خاموش کن تا بعد از ثبت‌نام مستقیم وارد شوی. (اینترنت ایمیل در ایران همیشه مطمئن نیست.)
- در **Authentication ← URL Configuration**، نشانی سایت را در `Site URL` بگذار.

## ۵. Edge Functionها و کلیدها
دو تابع در [`functions`](./functions) هست و هیچ کلیدی در کد یا مرورگر نیست:

```bash
supabase functions deploy assistant --project-ref <ref>
supabase functions deploy notify-push --project-ref <ref>
supabase secrets set OPENAI_API_KEY=... VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... \
  VAPID_SUBJECT=mailto:you@example.com WEBHOOK_SECRET=... --project-ref <ref>
```

- `assistant` پاسخ مدل زبانی را با دادهٔ زندهٔ بازار می‌سازد (سقف ۲۰ پرسش در دقیقه برای هر IP). تا ثبت نشدن `OPENAI_API_KEY`، برنامه همان پاسخ محلی را نشان می‌دهد.
- `notify-push` اعلان گوشی را برای همهٔ دستگاه‌های همان کاربر می‌فرستد. برای فعال‌شدن، در **Database ← Webhooks** یک webhook روی `notifications` برای `INSERT` بساز که به `https://<ref>.supabase.co/functions/v1/notify-push` با هدر `x-webhook-secret` برابر با همان `WEBHOOK_SECRET` برود. کلید عمومی VAPID باید در `js/config.js` هم باشد (`npx web-push generate-vapid-keys`).
- همین دو کار از GitHub هم انجام می‌شود: `.github/workflows/deploy-functions.yml` با secretهای `SUPABASE_ACCESS_TOKEN` و `SUPABASE_PROJECT_REF` (و کلیدهای بالا) تابع‌ها را مستقر و secretها را ثبت می‌کند؛ اگر secretها خالی باشند job رد می‌شود.

## ۵. بررسی
1. سایت را باز کن. نوار بالای صفحه باید سبز و «متصل به Supabase» شود.
2. از «حساب من» ثبت‌نام کن.
3. یک کالا و یک درخواست هم‌دسته ثبت کن؛ در صفحهٔ «اعلان‌ها» باید اعلان فوری بیاید.
4. از حساب فروشنده یا خریدار برای یک معامله پیشنهاد قیمت بفرست؛ حساب طرف مقابل باید اعلان بگیرد و بتواند پیشنهاد را بپذیرد، رد کند یا متقابل قیمت بدهد.
5. پس از پذیرش، در **Table Editor ← deals** مبلغ و ستون‌های `seller_fee`، `buyer_fee` و `buyer_total` را بررسی کن؛ مبلغ باید بر اساس قیمت پذیرفته‌شده باشد.
6. برای اعتماد و پیش‌فروش گروهی: پس از پذیرش، حساب خریدار در «چانه‌زنی و معاملات» ابتدا دکمهٔ «تحویل گرفتم» را می‌بیند؛ تا تحویل تأیید نشود، دکمهٔ «ثبت امتیاز و نظر» نمایش داده نمی‌شود. پس از تأیید تحویل، امتیاز در `seller_reviews` ثبت می‌شود. یک آگهی «پیش‌فروش برداشت آینده» بساز و از حساب دیگر «پیوستن به پیش‌فروش گروهی» بزن؛ رزرو باید در `group_pledges` بیاید و جمع آن در نوار پیشرفت کارت دیده شود. شمارهٔ تماس در `delivery_contacts` ذخیره می‌شود و فقط بعد از یک معاملهٔ پذیرفته‌شده برای طرف مقابل خواندنی است.
7. سخت‌سازی معاملات: با حساب خریدار در **SQL Editor** این را اجرا کن؛ باید خطای RLS بدهد و ردیفی ساخته نشود (لینک مستقیم معامله از کلاینت بسته است):
   `insert into public.deals (seller_id, buyer_id, unit_price, quantity, status) select owner_id, auth.uid(), 1000, 1, 'accepted' from public.listings limit 1;`
8. تحویل و امتیاز: ثبت مستقیم امتیاز پیش از تأیید تحویل باید با خطای RLS رد شود؛ پس از زدن «تحویل گرفتم» (`deals.delivered_at`)، امتیاز در `seller_reviews` ثبت می‌شود.
9. گزارش تخلف: روی کارت کالا «گزارش» را بزن و دلیل بنویس؛ ردیف در `reports` می‌آید. همان کالا را با همان حساب دوباره گزارش کن؛ پیام «قبلاً این مورد را گزارش دادی» می‌آید.
10. جست‌وجو و صفحه‌بندی: در بازار واژهٔ «خرم» را بنویس؛ نتیجه از RPC `search_listings` می‌آید. در **SQL Editor** این را هم امتحان کن و باید چند ردیف برگرداند: `select title, city from public.search_listings('خرم', null, null, null, null, 5, 0);`
11. دستیار: اگر `OPENAI_API_KEY` ثبت شده باشد، در صفحهٔ دستیار پاسخ با برچسب «از مدل زبانی» می‌آید؛ اگر نباشد، پاسخ محلی می‌ماند و صفحه خطا نمی‌دهد.
12. اعلان گوشی: در «حساب من» دکمهٔ «فعال‌کردن اعلان گوشی» را بزن (نیاز به کلید VAPID و نصب PWA روی نشانی https دارد)؛ ردیف در `push_subscriptions` بیاید و با یک اعلان تازه پیام روی گوشی بیاید.
13. اعلان بسته‌شدن آگهی: یک آگهی «فروش فوری مازاد» با مهلت گذشته بساز؛ job `bazaar-expire-surplus` آن را `closed` می‌کند و در «اعلان‌ها» پیام بسته‌شدن می‌آید.
14. صفحهٔ شروع زنده: با حساب فروشنده‌ای که امروز یک کالا ثبت کرده، صفحه را از نو باز کن؛ در صفحهٔ شروع باید خوش‌آمدگویی «خدا برکت بده بهت … آقا»، تابلوی سه‌بعدی «حجره <نام خانوادگی>» و یادداشت روزانه را ببینی. اگر برای دستهٔ همان کالا درخواست خریدی از حساب دیگری ثبت شده باشد، مشتری پشت در ایستاده و درخواستش در باکس ابری نشان داده می‌شود؛ با لمس آن، مودال پیشنهاد قیمت (پنل فروش) باز می‌شود. برای عوض‌کردن متن‌ها، در **Table Editor ← homepage_config** ستون‌های `greeting` (مثلاً `template`)، `daily_notes` و `bazaar` را ویرایش کن؛ از سمت سایت خواندنی است و نوشتن از سایت بسته است.
15. کتابخانهٔ عکس محتوا: در **Table Editor** جدول‌های `sq_content_industries` (۱۳۰ صنعت) و `sq_content_images` (۱۰۰ جایگاه ۹:۱۶ برای هر صنعت) را ببین و در **Storage** باکت `sq-content-images` را. کرون‌های `content-images-fill` (هر ۲ دقیقه، ۸۰ عکس) و `publish-worker-every-5min` باید فعال باشند. با `select public.sq_content_skill('<کد حجره>', '<شماره مالک>', '<uuid کالا>');` اسکیل ساخت محتوا را ببین. کیف پول با `select public.sq_content_wallet_credit(<stall_id>, 500000, 'شارژ آزمون');` شارژ می‌شود و سفارش با `sq_content_order_create(..., 'wallet', true)` یا مسیر درگاه (`sq_content_order_gateway_start` و سپس `sq_content_order_confirm_payment`) ثبت می‌شود؛ نتیجه در `sq_content_orders` و صف `sq_publish_jobs` دیده می‌شود.

## نکته‌های امنیتی
- RLS روی جدول‌ها فعال است: مهمان فقط کالا و درخواست فعال را می‌خواند، و پیشنهادها و معامله را فقط دو طرف آن می‌بینند.
- ثبت و پاسخ به پیشنهاد از RPCهای `security definer` انجام می‌شود؛ کلاینت نمی‌تواند تاریخچه یا وضعیت پیشنهاد را مستقیم دستکاری کند و `search_path` هم بسته شده است.
- معامله و اعلان از کلاینت مستقیم ساخته نمی‌شوند: insert روی `deals` و `notifications` برای کاربران گرفته شده و فقط RPCها و تریگرها می‌نویسند.
- لغو رزرو پیش‌فروش از RPC `withdraw_group_pledge` انجام می‌شود و update مستقیم روی `group_pledges` بسته است.
- تأیید تحویل با RPC `confirm_delivery` انجام می‌شود و امتیاز فروشنده فقط پس از آن (`deals.delivered_at`) قابل ثبت است.
- عکس کالا و عکس پروفایل به‌جای ذخیرهٔ base64 در ردیف، در bucket عمومی `listing-photos` (Storage) آپلود می‌شود؛ هر کاربر فقط در پوشهٔ هم‌نام شناسهٔ خودش می‌نویسد، حداکثر ۱ مگابایت و فقط تصویر.
- انقضای آگهی‌های مازاد با job روزانهٔ pg_cron (`bazaar-expire-surplus`) در خود پایگاه‌داده بسته می‌شود و فیلتر زمان انقضا هم در `fetchData` هست.
- کارمزد در پایگاه‌داده با ستون‌های محاسباتی (generated) محاسبه می‌شود، پس کاربر نمی‌تواند آن را دستی تغییر دهد. نرخ ۲٪ در سه جا باید یکی بماند: `schema.sql`، `js/config.js` و متن‌های حقوقی.
