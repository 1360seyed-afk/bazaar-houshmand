# پرامپت اجرایی — اسکیل ساخت محتوا از کتابخانهٔ عکس صنایع (با پرداخت حجره‌دار)

> این فایل کامل و خودبسنده است.
>
> **طرز استفاده:** این خط را به هوش سازندهٔ اپ بده و بقیه را به خودش واگذار:
>
> > فایل `docs/content-studio-prompt.md` را کامل بخوان و بخش ۰ آن را دستور کار بگیر: کل رودمپ بخش ۵ را روی اپ انجام بده، بعد از هر مرحله تست کن، در پایان کامیت و پوش کن. در گزارش پایانی، چک‌لیست بخش ۹ را تیک‌به‌تیک جواب بده.
>
> اگر آن هوش به مخزن دسترسی ندارد، کل متن این فایل را در چت برایش بچسبان.

---

## ۰) متن دستور (از اینجا تا انتهای فایل را بده)

> تو مهندس مسئول اپ **بازار هوشمند سرقفلی‌دار** هستی. بخش پایگاه‌دادهٔ «کتابخانهٔ عکس محتوا + اسکیل ساخت محتوا + کیف پول و پرداخت + صف انتشار» در Supabase آماده و اعمال شده است. کار تو ساختن رابط کاربری و اتصال اپ به همین توابع است؛ جدول یا تابع تازه‌ای برای این قابلیت نساز و SQL جدید اجرا نکن مگر برای رفع باگ.
>
> **قواعد کار:** از من تأییدی نپرس. زبان رابط و پیام‌ها فارسی و RTL است؛ نام متغیر و تابع انگلیسی. هیچ وابستگی تازه‌ای اضافه نکن. هیچ کلید یا توکنی در کد مرورگر نگذار. تماس با توابع از مسیر `rpc` با `anon key` و الگوی `stall code + owner phone` است (همان `sq_assert_owner` فعلی). **پیش از هر ویرایش، فایل را دوباره بخوان.**

---

## ۱) وضعیت فعلی که در Supabase آماده است

پروژهٔ Supabase: `ttvappzrovxxmkrckmkz`.

| موضوع | واقعیت |
|---|---|
| کتابخانهٔ صنایع | جدول `sq_content_industries` — **۱۳۰ صنعت/گروه کالا** در ۱۸ بخش (خوراکی، کشاورزی، پوشاک، خانه، زیبایی، سلامت، الکترونیک، صنعت، ساختمان، خودرو، صنایع دستی، طلا و جواهر، بسته‌بندی، کودک، ورزش، حیوانات، اداری، انرژی، عمومی). هر صنعت یک **فایل** دارد با مسیر `industries/<sector>/<slug>/` |
| جایگاه‌های عکس | جدول `sq_content_images` — برای هر صنعت **۱۰۰ جایگاه عکس ۹:۱۶** (۳۶۰×۶۴۰) با `storage_path` زنجیرهٔ فایل، `source_url` (منبع ۹:۱۶) و `prompt` انگلیسی برای تولید اختصاصی. جمعاً ۱۳٬۰۰۰ جایگاه |
| آماده‌سازی عکس در Storage | باکت عمومی `sq-content-images` + کارگر `content-images` (هر ۲ دقیقه ۸۰ عکس را از منبع می‌گیرد و در باکت ذخیره می‌کند و ردیف را `ready` می‌کند). تا وقتی عکسی `ready` نشده، همان `source_url` معتبر و ۹:۱۶ است. فهرست کامل ۱۰۰ عکس هر صنعت با `sq_content_industry_images(industry_id, limit)` |
| قیمت‌گذاری | جدول `sq_content_pricing` با کلیدهای `generate` (پیش‌فرض ۱۰۰٬۰۰۰ تومان)، `image` (۱۵۰٬۰۰۰)، `publish` (به‌ازای هر شبکه، ۱۵۰٬۰۰۰). قابل ویرایش از Table Editor |
| کیف پول | `sq_content_wallets` (موجودی هر حجره) + دفترکل `sq_content_wallet_ledger`. شارژ از سمت سرور با `sq_content_wallet_credit(stall_id, amount, reason)` (فقط service_role) |
| سفارش محتوا | `sq_content_orders` — وضعیت‌ها: `awaiting_payment`، `paid`، `publishing`، `published`، `failed`، `cancelled` |
| انتشار | پس از پرداخت، سفارش با `sq_content_dispatch` به یک ردیف `sq_campaigns` (status=`paid`) و صف `sq_publish_jobs` تبدیل می‌شود؛ کارگر `publish-worker` آن را در شبکه‌های تیک‌خورده (با اجازهٔ فعال مالک) می‌فرستد و با موفقیت، سفارش را `published` می‌کند |
| قوانین قبلی | اجازهٔ انتشار مالک در `sq_publish_consents` (از فایل `docs/social-autopublish-prompt.md`)، شبکه‌های ثبت‌شده در `sq_social_links` |

### توابع آماده (همه با `rpc` و `anon key`، مگر آن‌که گفته شده)

```
sq_content_skill(p_code text, p_phone text, p_product uuid)
  → jsonb {
      skill: 'content-studio',
      industry: { id, sector, sector_fa, slug, title_fa, title_en, file },
      file_counts: { total, ready, target },       -- ۱۰۰ جایگاه، چند آماده
      images: [ { id, slot, url (۹:۱۶), ratio, width, height, status, ready }, ... ۸ مورد ],
      caption, hashtags,                            -- پیشنهاد متن و هشتگ
      product: { id, name, category, price, unit },
      pricing: { generate, image, publish }
    }
  * کالا باید مال همین حجره باشد؛ تطبیق صنعت خودکار از روی نام و دسته و توضیح کالا انجام می‌شود.

sq_content_order_create(p_code, p_phone, p_product uuid, p_networks text[],
                        p_with_image boolean, p_caption text, p_hashtags text,
                        p_image_url text, p_pay_method text, p_wallet_consent boolean)
  → jsonb { order_id, status, pay_method, amount, quote, networks, campaign_id, error }
  * p_pay_method: 'wallet' یا 'gateway'
  * اگر 'wallet': باید p_wallet_consent = true باشد (اجازهٔ صریح حجره‌دار) و موجودی کافی.
    در همین لحظه کسر می‌شود، سفارش paid و بی‌درنگ در صف انتشار می‌رود.
  * اگر 'gateway': سفارش awaiting_payment می‌ماند؛ بعد از پرداخت، تأییدیه بفرست.
  * هر شبکهٔ تیک‌خورده باید سه شرط داشته باشد: اجازهٔ فعال (sq_publish_consents)، حساب ثبت‌شده (sq_social_links)، و اگر شبکه عکس لازم دارد (اینستاگرام) p_with_image=true.

sq_content_order_confirm_payment(p_order uuid, p_code text, p_phone text, p_payment_ref text)
  → jsonb { order_id, status, campaign_id, error }       -- تأیید پرداخت درگاه از سمت اپ (با کد پیگیری)
sq_content_order_pay_wallet(p_order uuid, p_code text, p_phone text, p_wallet_consent boolean)
  → jsonb { order_id, status, campaign_id, error }       -- پرداخت یک سفارش awaiting_payment از کیف پول
sq_content_order_gateway_start(p_order uuid, p_code text, p_phone text)
  → jsonb { order_id, amount, description, phone }        -- مبلغ و مشخصات لازم برای شروع پرداخت درگاه

sq_owner_wallet(p_code text, p_phone text)
  → jsonb { balance, entries: [ { amount, reason, balance_after, at } ] }

sq_content_industry_images(p_industry int, p_limit int default 100)
  → jsonb { industry: { id, slug, title_fa, sector, file }, target, images: [ ۹:۱۶ ... تا ۱۰۰ عکس ] }
  * برای انتخاب عکس از کل فایل صنعت (نه فقط ۸ پیشنهادی اسکیل)
sq_owner_content_orders(p_code text, p_phone text)
  → ردیف‌ها: id, product_name, industry_fa, networks, amount, status, pay_method, image_url, caption, error, created_at, paid_at

sq_content_order_mark_paid(p_order uuid, p_payment_ref text)   -- فقط از سرور (service_role/دروازهٔ پرداخت)
```

برای خواندن فهرست صنایع و عکس‌های آماده از خود جدول‌ها هم `select` مجاز است (فقط‌خواندنی برای anon): `sq_content_industries`، `sq_content_images` (فقط `status='ready'`)، `sq_content_pricing`.

---

## ۲) قواعد محصول (بدون ابهام)

1. هر حجره‌دار فقط کالاهای خودش را محتوا می‌کند (کد حجره + شمارهٔ مالک، مثل بقیهٔ توابع اپ).
2. **اسکیل ساخت محتوا** یعنی: کالا را انتخاب کن → `sq_content_skill` را صدا بزن → صنعتِ تطبیق‌یافته و فایل عکس آن و عکس‌های ۹:۱۶ و متن پیشنهادی را نشان بده → حجره‌دار متن را ویرایش کند، یکی از عکس‌ها را انتخاب کند و شبکه‌ها را تیک بزند.
3. **هزینه اجباری است.** هیچ محتوایی بدون پرداخت منتشر نمی‌شود. مبلغ از `sq_content_pricing` خوانده می‌شود: `generate` + (اگر با عکس) `image` + به‌ازای هر شبکهٔ تیک‌خورده `publish`. همهٔ مبالغ تومان است و همیشه قبل از پرداخت به حجره‌دار نمایش داده شود (تفکیک‌شده و جمع کل).
4. **دو راه پرداخت:**
   - **کیف پول:** فقط وقتی حجره‌دار تیک «کسر از کیف پول» را بزند و دکمهٔ پرداخت را تأیید کند؛ این همان اجازهٔ صریح است (`p_wallet_consent = true`). اگر موجودی کم بود، خطای تابع را نشان بده و پیشنهاد گرانهٔ درگاه بده. موجودی کیف پول همیشه در داشبورد حجره‌دار با آخرین گردش‌ها (`sq_owner_wallet`) نمایش داده شود.
   - **درگاه پرداخت:** با `sq_content_order_gateway_start` مبلغ بگیر، سفارش را `awaiting_payment` بساز، به درگاه ببر و بعد از تأیید، `sq_content_order_confirm_payment` را با کد پیگیری صدا بزن (یا سرور از `sq_content_order_mark_paid` استفاده کند).
5. **شبکه‌های تیک‌خورده همان‌هایی هستند که منتشر می‌شود** — نه کمتر و نه بیشتر. اگر شبکه‌ای اجازهٔ فعال ندارد یا حسابش ثبت نشده، همان خطای فارسیِ تابع را نشان بده و راهنمایی کن به بخش «شبکه‌های حجره» برود.
6. **اینستاگرام بدون عکس ممکن نیست** (`needs_media`)، پس وقتی اینستاگرام تیک دارد گزینهٔ «با عکس» روشن باشد.
7. **عکس‌ها:** همیشه اولویت با عکس‌های `ready` (ذخیره‌شده در باکت خودمان) است؛ اگر هنوز آماده نشده `url` برگشتی (منبع ۹:۱۶) هم معتبر است. هیچ عکس دیگری (از گوشی یا جای دیگر) به‌جای کتابخانه نگذار مگر اپ قابلیت آپلودش را داشته باشد؛ در آن صورت فقط همان `p_image_url` را بفرست.
8. **پی‌گیری وضعیت:** بعد از پرداخت، سفارش را در «سفارش‌های محتوا» با وضعیت `publishing` و سپس `published` (یا `failed` با متن `error`) نشان بده.
9. **شفافیت:** هنگام ساخت محتوا بنویس که عکس از فایل کدام صنعت (`industry.file`) آمده و چند عکس آماده است.

---

## ۳) مسیرهای پیشنهادی رابط کاربری

- **دکمهٔ «ساخت محتوا» روی هر کالا** در پنل حجره‌دار (کنار ویرایش قیمت/عکس).
- **صفحه/مودال ساخت محتوا:**
  1. اطلاعات کالا و صنعتِ تطبیق‌یافته + فایل صنعت (`industries/food/dates-dried-fruits`)
  2. نوار پیشرفت عکس‌های آماده (`file_counts.ready` از `target`)
  3. انتخاب عکس (شبکهٔ ۸ عکس ۹:۱۶ با نسبت درست)
  4. کادر متن (پیش‌پر از `caption`) + هشتگ‌ها (`hashtags`)
  5. تیک شبکه‌ها (فقط شبکه‌هایی که اجازه و حساب دارند، با راهنما برای بقیه)
  6. خلاصهٔ هزینه (تفکیک‌شده + جمع کل)
  7. انتخاب پرداخت: «کیف پول (موجودی: … تومان)» یا «درگاه پرداخت»
  8. دکمهٔ «پرداخت و انتشار»
- **داشبورد کیف پول حجره‌دار:** موجودی + جدول گردش‌ها (`sq_owner_wallet`).
- **«سفارش‌های محتوا»:** فهرست `sq_owner_content_orders` با وضعیت و خطای احتمالی.

---

## ۴) آنچه نباید تغییر کند

- امضای توابع بالا، جدول‌های `sq_*` موجود، نرخ کارمزد ۲٪+۲٪، و منطق اجازهٔ انتشار مالک.
- متن خطاهای توابع را ترجمه یا کوتاه نکن؛ همان را نشان بده.
- هیچ SQL یا جدول تازه‌ای نساز.

---

## ۵) رودمپ پیاده‌سازی

### مرحلهٔ ۰ — آماده‌سازی
1. فایل‌های پنل حجره‌دار را بخوان (بخش کالاها، شبکه‌های حجره و محتواهای قبلی).
2. در لایهٔ API این توابع را اضافه کن (فقط `rpc`): `contentSkill`، `contentOrderCreate`، `contentOrderConfirmPayment`، `contentOrderPayWallet`، `contentOrderGatewayStart`، `ownerWallet`، `ownerContentOrders`.

### مرحلهٔ ۱ — اسکیل ساخت محتوا
3. دکمهٔ «ساخت محتوا» روی هر کالای فعال.
4. با `sq_content_skill` اطلاعات صنعت، عکس‌های ۹:۱۶، متن و قیمت را بگیر و در یک مودال نشان بده.
5. انتخاب عکس و ویرایش متن/هشتگ را ممکن کن.

### مرحلهٔ ۲ — شبکه‌ها و هزینه
6. فهرست `sq_owner_consents` را بخوان: شبکه‌های دارای `granted` را قابل تیک کن؛ بقیه را با راهنمای «اول اجازه بده» غیرفعال نشان بده. (برای اینستاگرام اگر «با عکس» خاموش است، تیک آن را غیرفعال کن.)
7. هزینه را از `pricing` و تعداد شبکه‌ها محاسبه و تفکیک‌شده نشان بده. (می‌توانی `quote` برگشتی از سفارش را هم نشان بدهی.)
8. موجودی کیف پول را با `sq_owner_wallet` بگیر؛ اگر از هزینه کمتر بود، گزینهٔ کیف پول را با متن «موجودی کافی نیست» غیرفعال یا هشدار بگذار و درگاه را پیش‌فرض کن.

### مرحلهٔ ۳ — پرداخت و انتشار
9. **کیف پول:** `sq_content_order_create(..., p_pay_method='wallet', p_wallet_consent=true)` — چک‌باکس «اجازه می‌دهم این مبلغ از کیف پول کسر شود» را قبل از دکمه نشان بده و مقدارش را به `p_wallet_consent` بده.
10. **درگاه:** `sq_content_order_create(..., p_pay_method='gateway')` → `sq_content_order_gateway_start(order_id, code, phone)` → شروع پرداخت درگاه موجود اپ با `amount` و `description` → بعد از برگشت موفق، `sq_content_order_confirm_payment(order_id, code, phone, payment_ref)`.
11. بعد از پرداخت، وضعیت را نشان بده: `publishing` (در صف)، `published` (منتشر شد)، یا `failed` با متن `error`.

### مرحلهٔ ۴ — داشبورد
12. کیف پول حجره‌دار: موجودی و گردش‌ها.
13. فهرست سفارش‌های محتوا با تصویر، متن، شبکه‌ها، مبلغ و وضعیت.
14. در یکی از صفحه‌های راهنما بند کوتاهی دربارهٔ کتابخانهٔ عکس صنایع و اسکیل ساخت محتوا اضافه کن.

### مرحلهٔ ۵ — تست و پایان
15. تست دستی با یک حجرهٔ فروخته‌شده و کالای فعال آن: `sq_content_skill` را صدا بزن و بررسی کن صنعتِ درست و عکس‌های ۹:۱۶ برگردد.
16. تست پرداخت از کیف پول: پس از شارژ کیف پول از داشبورد Supabase (`sq_content_wallet_credit`)، سفارش را بساز و بررسی کن فلسفهٔ صفر شدن برای همان کالا ساخته نشود (کیف‌پول یک بار کم شود)، سفارش در `sq_content_orders` با وضعیت `publishing` باشد و `sq_publish_jobs` یک ردیف برای شبکهٔ تیک‌خورده داشته باشد.
17. تست خطا: کسر از کیف پول بدون اجازه، موجودی کم، شبکه بدون اجازه، اینستاگرام بدون عکس. پیام‌های فارسی درست نمایش داده شوند.
18. اسکریپت QA پروژه (اگر هست) را اجرا کن تا چیزی نشکند.
19. کامیت و پوش کن. در گزارش پایانی چک‌لیست بخش ۹ را تیک بزن.

---

## ۶) نمونهٔ فراخوانی‌ها

```js
// اسکیل ساخت محتوا برای یک کالا
const { data: skill } = await sb.rpc('sq_content_skill', { p_code, p_phone, p_product });

// سفارش با پرداخت از کیف پول (با اجازهٔ صریح)
const { data: order } = await sb.rpc('sq_content_order_create', {
  p_code, p_phone, p_product,
  p_networks: ['telegram', 'instagram'],
  p_with_image: true,
  p_caption: skill.caption,
  p_hashtags: skill.hashtags,
  p_image_url: skill.images[0].url,
  p_pay_method: 'wallet',
  p_wallet_consent: true
});

// سفارش با درگاه پرداخت
const { data: pending } = await sb.rpc('sq_content_order_create', { /* ... */ p_pay_method: 'gateway' });
const { data: payInfo } = await sb.rpc('sq_content_order_gateway_start', {
  p_order: pending.order_id, p_code, p_phone
});
// ... پرداخت درگاه با payInfo.amount و payInfo.description ...
await sb.rpc('sq_content_order_confirm_payment', {
  p_order: pending.order_id, p_code, p_phone, p_payment_ref: 'شماره پیگیری یا RefID'
});
```

---

## ۷) خطاهای رایج و پاسخ درست

| پیام | علت | کار درست |
|---|---|---|
| «برای شبکهٔ … اول … اجازهٔ انتشار را ثبت کنید» | `sq_publish_consents` فعال ندارد | پیوند به بخش «شبکه‌های حجره» |
| «حساب شبکهٔ … برای حجره ثبت نشده است» | `sq_social_links.handle` خالی | ثبت حساب شبکه در فرم فعلی |
| «شبکهٔ … بدون عکس منتشر نمی‌شود» | اینستاگرام + `p_with_image=false` | گزینهٔ «با عکس» را روشن کن |
| «موجودی کیف پول کافی نیست (موجودی: … هزینه: …)» | کیف پول کم است | درگاه را پیشنهاد بده یا کیف پول را شارژ کن |
| «برای کسر از کیف پول، اجازهٔ صریح حجره‌دار لازم است» | `p_wallet_consent=false` | چک‌باکس اجازه را بده |
| «متن محتوا کوتاه است» | متن < ۱۰ نویسه | متن را کامل‌تر کن |
| «این سفارش در انتظار پرداخت نیست» | سفارش قبلاً پرداخت شده | وضعیت را تازه بخوان |

---

## ۸) کلیدها و کارگرها

| مورد | توضیح |
|---|---|
| کرون `content-images-fill` | هر ۲ دقیقه ۸۰ عکس را در باکت `sq-content-images` ذخیره می‌کند |
| کرون `publish-worker-every-5min` | صف انتشار شبکه‌ها را می‌فرستد |
| کارگر `content-images` | با هدر `x-worker-key` (مقدار `worker_key` در `sq_server_config`)؛ بدنهٔ `{"limit": n, "industry": id}` اختیاری |
| شارژ کیف پول | `select public.sq_content_wallet_credit(stall_id, amount, 'شارژ کیف پول')` از داشبورد/سرور |

---

## ۹) چک‌لیست گزارش پایانی

- [ ] دکمهٔ «ساخت محتوا» روی کالاهای حجره‌دار هست و `sq_content_skill` را صدا می‌زند.
- [ ] عکس‌های ۹:۱۶ از فایل صنعت نشان داده می‌شوند و انتخاب‌پذیرند.
- [ ] متن و هشتگ پیشنهادی قابل ویرایش است.
- [ ] فهرست شبکه‌ها با وضعیت اجازه و حساب درست نمایش داده می‌شود.
- [ ] هزینه پیش از پرداخت تفکیک‌شده نمایش داده می‌شود.
- [ ] پرداخت از کیف پول فقط با اجازهٔ صریح و موجودی کافی انجام می‌شود.
- [ ] پرداخت درگاه و تأیید آن کار می‌کند.
- [ ] پس از پرداخت، سفارش در صف انتشار می‌رود و وضعیت‌ها (`publishing`/`published`/`failed`) دیده می‌شوند.
- [ ] کیف پول و سفارش‌های محتوا در داشبورد حجره‌دار هستند.
- [ ] هیچ SQL/جدول تازه‌ای ساخته نشده و کلیدی در کد مرورگر نیست.
- [ ] تست‌های مرحلهٔ ۵ گزارش شده‌اند و شمارهٔ کامیت نوشته شده است.
