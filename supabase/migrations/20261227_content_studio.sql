-- بازار هوشمند سرقفلی‌دار · کتابخانهٔ عکس محتوا (زنجیرهٔ فایل صنعت‌ها) و ساخت محتوای پولی
-- ۱) زنجیرهٔ فایل: هر صنعت یک «فایل» در Storage دارد (industries/<sector>/<industry>/<slot>.jpg)
--    و هر فایل حداقل ۱۰۰ جایگاه عکس ۹:۱۶ دارد (پیش‌فرض ۱۰۰؛ در ستون image_target قابل تغییر).
-- ۲) قیمت‌گذاری: جدول sq_content_pricing (همهٔ مبالغ تومانی و از داشبورد قابل ویرایش‌اند).
-- ۳) کیف پول حجره‌دار: sq_content_wallets و دفترکل sq_content_wallet_ledger.
-- ۴) سفارش محتوا: sq_content_orders — پرداخت از کیف پول (با اجازهٔ صریح حجره‌دار) یا درگاه،
--    و پس از پرداخت از راه sq_content_dispatch به صف انتشار همان شبکه‌های تیک‌خورده می‌رود.

-- ---------- ۱) باکت عمومی عکس‌های محتوا ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sq-content-images', 'sq-content-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists sq_content_images_read on storage.objects;
create policy sq_content_images_read on storage.objects
  for select using (bucket_id = 'sq-content-images');

-- ---------- ۲) صنایع (زنجیرهٔ فایل) ----------
create table if not exists public.sq_content_industries (
  id int generated always as identity primary key,
  sector text not null,
  sector_fa text not null default '',
  slug text not null unique,
  title_fa text not null,
  title_en text not null default '',
  keywords text[] not null default '{}',
  image_target int not null default 100 check (image_target >= 100),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.sq_content_images (
  id bigserial primary key,
  industry_id int not null references public.sq_content_industries (id) on delete cascade,
  slot int not null,
  ratio text not null default '9:16',
  width int not null default 540,
  height int not null default 960,
  storage_path text not null default '',
  public_url text not null default '',   -- نشانی عکسِ کپی‌شده در باکت sq-content-images (پس از آماده‌شدن)
  source_url text not null default '',   -- نشانی منبع ۹:۱۶ که کارگر عکس‌ها از آن کپی می‌کند
  provider text not null default 'picsum',
  prompt text not null default '',
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed')),
  error text not null default '',
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  unique (industry_id, slot)
);
create index if not exists sq_content_images_status_idx on public.sq_content_images (status, industry_id, slot);
create index if not exists sq_content_images_industry_idx on public.sq_content_images (industry_id, status);

-- با افزودن هر صنعت، ۱۰۰ جایگاه عکس ۹:۱۶ (پیش‌فرض) خودکار ساخته می‌شود.
create or replace function public.sq_content_seed_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.sq_content_images (industry_id, slot, width, height, storage_path, source_url, prompt)
  select new.id,
         g,
         540,
         960,
         'industries/' || new.sector || '/' || new.slug || '/' || lpad(g::text, 3, '0') || '.jpg',
         'https://picsum.photos/seed/' || new.slug || '-' || g || '/540/960',
         'photorealistic ' || coalesce(nullif(new.title_en, ''), new.slug) || ' product photo, shot ' || g ||
           ', vertical 9:16, warm natural light, no text, no watermark, no logo'
  from generate_series(1, new.image_target) g
  on conflict (industry_id, slot) do nothing;
  return new;
end $$;

drop trigger if exists sq_content_seed_images on public.sq_content_industries;
create trigger sq_content_seed_images
  after insert on public.sq_content_industries
  for each row execute function public.sq_content_seed_images();

-- ---------- ۳) قیمت‌گذاری (تومان؛ از Table Editor قابل ویرایش) ----------
create table if not exists public.sq_content_pricing (
  key text primary key check (key in ('generate', 'image', 'publish')),
  title text not null,
  amount numeric not null check (amount >= 0),
  updated_at timestamptz not null default now()
);
insert into public.sq_content_pricing (key, title, amount) values
  ('generate', 'تولید متن محتوای حرفه‌ای برای کالا', 100000),
  ('image', 'انتخاب و آماده‌سازی عکس ۹:۱۶ از کتابخانهٔ صنعت', 150000),
  ('publish', 'انتشار محتوا در هر شبکهٔ اجتماعی', 150000)
on conflict (key) do nothing;

-- ---------- ۴) کیف پول حجره‌دار ----------
create table if not exists public.sq_content_wallets (
  stall_id int primary key references public.sq_stalls (id) on delete cascade,
  balance numeric not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.sq_content_wallet_ledger (
  id bigserial primary key,
  stall_id int not null references public.sq_stalls (id) on delete cascade,
  amount numeric not null,            -- مثبت: شارژ/بازگشت، منفی: کسر بابت سفارش
  reason text not null default '',
  order_id uuid,
  balance_after numeric not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists sq_content_wallet_ledger_stall_idx on public.sq_content_wallet_ledger (stall_id, created_at desc);

-- ---------- ۵) سفارش محتوا و انتشار ----------
create table if not exists public.sq_content_orders (
  id uuid primary key default gen_random_uuid(),
  stall_id int not null references public.sq_stalls (id) on delete cascade,
  product_id uuid references public.sq_products (id) on delete set null,
  industry_id int references public.sq_content_industries (id) on delete set null,
  networks text[] not null default '{}',
  with_image boolean not null default true,
  caption text not null default '',
  hashtags text not null default '',
  image_url text not null default '',
  quote jsonb not null default '{}'::jsonb,
  amount numeric not null default 0 check (amount >= 0),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'publishing', 'published', 'failed', 'cancelled')),
  pay_method text not null default 'gateway' check (pay_method in ('wallet', 'gateway')),
  wallet_consent boolean not null default false,
  payment_authority text not null default '',
  payment_ref text not null default '',
  campaign_id uuid references public.sq_campaigns (id) on delete set null,
  error text not null default '',
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists sq_content_orders_stall_idx on public.sq_content_orders (stall_id, created_at desc);

alter table public.sq_content_industries enable row level security;
alter table public.sq_content_images enable row level security;
alter table public.sq_content_pricing enable row level security;
alter table public.sq_content_wallets enable row level security;
alter table public.sq_content_wallet_ledger enable row level security;
alter table public.sq_content_orders enable row level security;

revoke all on public.sq_content_wallets from anon, authenticated;
revoke all on public.sq_content_wallet_ledger from anon, authenticated;
revoke all on public.sq_content_orders from anon, authenticated;
grant select on public.sq_content_industries to anon, authenticated;
grant select on public.sq_content_images to anon, authenticated;
grant select on public.sq_content_pricing to anon, authenticated;

drop policy if exists sq_content_industries_read on public.sq_content_industries;
create policy sq_content_industries_read on public.sq_content_industries for select using (true);
drop policy if exists sq_content_images_read_ready on public.sq_content_images;
create policy sq_content_images_read_ready on public.sq_content_images for select using (status = 'ready' or auth.role() = 'service_role');
drop policy if exists sq_content_pricing_read on public.sq_content_pricing;
create policy sq_content_pricing_read on public.sq_content_pricing for select using (true);

-- ---------- ۶) صنایع پوشش‌داده‌شده (بیش از ۱۲۰ صنعت/گروه کالا در ۱۸ بخش) ----------
insert into public.sq_content_industries (sector, sector_fa, slug, title_fa, title_en, keywords, sort) values
  ('food', 'خوراک و آشامیدنی', 'dates-dried-fruits', 'خرما و خشکبار', 'dates and dried fruits', array['خرما','کشمش','انجیر','خشکبار','dates','raisins','dried fruit'], 1),
  ('food', 'خوراک و آشامیدنی', 'saffron-spices', 'زعفران و ادویه', 'saffron and spices', array['زعفران','ادویه','فلفل','زردچوبه','دارچین','saffron','spices'], 2),
  ('food', 'خوراک و آشامیدنی', 'tea-coffee', 'چای و قهوه', 'tea and coffee', array['چای','قهوه','دمنوش','tea','coffee'], 3),
  ('food', 'خوراک و آشامیدنی', 'dairy-cheese', 'لبنیات و پنیر', 'dairy and cheese', array['شیر','پنیر','ماست','کره','لبنیات','milk','cheese','yogurt'], 4),
  ('food', 'خوراک و آشامیدنی', 'meat-poultry', 'گوشت و مرغ', 'meat and poultry', array['گوشت','مرغ','طیور','meat','chicken','poultry'], 5),
  ('food', 'خوراک و آشامیدنی', 'fish-seafood', 'ماهی و آبزیان', 'fish and seafood', array['ماهی','میگو','آبزیان','fish','seafood','shrimp'], 6),
  ('food', 'خوراک و آشامیدنی', 'bread-sweets', 'نان و شیرینی', 'bread and sweets', array['نان','شیرینی','کیک','باقلوا','bread','pastry','sweets'], 7),
  ('food', 'خوراک و آشامیدنی', 'rice-grains', 'برنج و غلات', 'rice and grains', array['برنج','غلات','حبوبات','عدس','rice','grains','lentils'], 8),
  ('food', 'خوراک و آشامیدنی', 'oils-ghee', 'روغن و دنبه', 'oil and ghee', array['روغن','دنبه','روغن زیتون','oil','ghee'], 9),
  ('food', 'خوراک و آشامیدنی', 'canned-pickles', 'کنسرو و ترشی', 'canned food and pickles', array['کنسرو','ترشی','مربا','canned','pickle','jam'], 10),
  ('food', 'خوراک و آشامیدنی', 'beverages-juice', 'نوشیدنی و آبمیوه', 'beverages and juice', array['نوشیدنی','آبمیوه','شربت','juice','beverage','soft drink'], 11),
  ('food', 'خوراک و آشامیدنی', 'honey', 'عسل', 'honey', array['عسل','honey'], 12),
  ('food', 'خوراک و آشامیدنی', 'snacks-confectionery', 'تنقلات و شکلات', 'snacks and chocolate', array['تنقلات','شکلات','چیپس','snacks','chocolate'], 13),
  ('food', 'خوراک و آشامیدنی', 'frozen-food', 'غذای منجمد', 'frozen food', array['منجمد','فریزر','frozen food'], 14),
  ('agriculture', 'کشاورزی', 'seeds-seedlings', 'بذر و نهال', 'seeds and seedlings', array['بذر','نهال','seed','seedling'], 20),
  ('agriculture', 'کشاورزی', 'fertilizers', 'کود و خاک', 'fertilizer and soil', array['کود','خاک','کمپوست','fertilizer','soil'], 21),
  ('agriculture', 'کشاورزی', 'pesticides', 'سموم و آفت‌کش', 'pesticides', array['سم','آفت‌کش','pesticide'], 22),
  ('agriculture', 'کشاورزی', 'farm-machinery', 'ماشین‌آلات کشاورزی', 'farm machinery', array['تراکتور','کمباین','کشاورزی','tractor','farm machinery'], 23),
  ('agriculture', 'کشاورزی', 'irrigation', 'آبیاری قطره‌ای', 'irrigation', array['آبیاری','قطره‌ای','نوار تیپ','irrigation'], 24),
  ('agriculture', 'کشاورزی', 'greenhouses', 'گلخانه', 'greenhouse', array['گلخانه','greenhouse'], 25),
  ('agriculture', 'کشاورزی', 'livestock-feed', 'خوراک دام و طیور', 'animal feed', array['خوراک دام','کنسانتره','feed'], 26),
  ('agriculture', 'کشاورزی', 'flowers-plants', 'گل و گیاه', 'flowers and plants', array['گل','گیاه','گلدان','flowers','plants'], 27),
  ('agriculture', 'کشاورزی', 'beekeeping', 'زنبورداری', 'beekeeping', array['زنبور','کندو','beekeeping'], 28),
  ('apparel', 'پوشاک و مد', 'menswear', 'پوشاک مردانه', 'menswear', array['مردانه','پیراهن','شلوار','menswear','shirt','trousers'], 40),
  ('apparel', 'پوشاک و مد', 'womenswear', 'پوشاک زنانه', 'womenswear', array['زنانه','مانتو','لباس زنانه','womenswear','dress'], 41),
  ('apparel', 'پوشاک و مد', 'kidswear', 'پوشاک کودک', 'kidswear', array['کودک','بچگانه','kidswear','kids clothes'], 42),
  ('apparel', 'پوشاک و مد', 'shoes', 'کفش', 'shoes', array['کفش','صندل','بوت','shoes','sneakers'], 43),
  ('apparel', 'پوشاک و مد', 'bags-leather', 'کیف و چرم', 'bags and leather', array['کیف','چرم','کوله','bag','leather'], 44),
  ('apparel', 'پوشاک و مد', 'fabrics', 'پارچه', 'fabrics', array['پارچه','نخ','fabric','textile'], 45),
  ('apparel', 'پوشاک و مد', 'sportswear', 'پوشاک ورزشی', 'sportswear', array['ورزشی','تیشرت','sportswear'], 46),
  ('apparel', 'پوشاک و مد', 'scarves-hats', 'شال و کلاه', 'scarves and hats', array['شال','روسری','کلاه','scarf','hat'], 47),
  ('apparel', 'پوشاک و مد', 'uniforms-workwear', 'لباس کار و فرم', 'workwear and uniforms', array['لباس کار','فرم','workwear','uniform'], 48),
  ('apparel', 'پوشاک و مد', 'tailoring-supplies', 'خیاطی و یراق', 'tailoring supplies', array['خیاطی','یراق','دکمه','tailoring','buttons'], 49),
  ('home', 'خانه و آشپزخانه', 'furniture', 'مبلمان', 'furniture', array['مبل','مبلمان','صندلی','furniture','sofa'], 60),
  ('home', 'خانه و آشپزخانه', 'kitchenware', 'ظروف و لوازم آشپزخانه', 'kitchenware', array['ظروف','آشپزخانه','قاشق','kitchenware','dishes'], 61),
  ('home', 'خانه و آشپزخانه', 'home-appliances', 'لوازم خانگی', 'home appliances', array['یخچال','لباسشویی','لوازم خانگی','appliance','refrigerator'], 62),
  ('home', 'خانه و آشپزخانه', 'home-decor', 'دکوراسیون', 'home decor', array['دکور','تزئینات','تابلو','decor','decoration'], 63),
  ('home', 'خانه و آشپزخانه', 'lighting', 'روشنایی و لوستر', 'lighting', array['چراغ','لوستر','لامپ','lighting','lamp'], 64),
  ('home', 'خانه و آشپزخانه', 'bedding', 'ملحفه و رختخواب', 'bedding', array['ملحفه','رختخواب','تشک','bedding','bed sheet'], 65),
  ('home', 'خانه و آشپزخانه', 'curtains', 'پرده', 'curtains', array['پرده','curtain'], 66),
  ('home', 'خانه و آشپزخانه', 'bathroom-fixtures', 'شیرآلات و لوازم حمام', 'bathroom fixtures', array['شیرآلات','حمام','سرویس بهداشتی','bathroom','shower'], 67),
  ('home', 'خانه و آشپزخانه', 'tiles-ceramics', 'کاشی و سرامیک', 'tiles and ceramics', array['کاشی','سرامیک','tile','ceramic'], 68),
  ('home', 'خانه و آشپزخانه', 'cleaning-products', 'لوازم نظافتی', 'cleaning products', array['نظافتی','شوینده','جارو','cleaning','detergent'], 69),
  ('beauty', 'زیبایی و بهداشت', 'cosmetics', 'لوازم آرایشی', 'cosmetics', array['آرایشی','رژ','کرم پودر','makeup','cosmetics'], 80),
  ('beauty', 'زیبایی و بهداشت', 'perfume', 'عطر و ادکلن', 'perfume', array['عطر','ادکلن','perfume','fragrance'], 81),
  ('beauty', 'زیبایی و بهداشت', 'skincare', 'مراقبت پوست', 'skincare', array['پوست','کرم','skincare'], 82),
  ('beauty', 'زیبایی و بهداشت', 'haircare', 'مراقبت مو', 'haircare', array['مو','شامپو','haircare','shampoo'], 83),
  ('beauty', 'زیبایی و بهداشت', 'hygiene', 'لوازم بهداشتی', 'personal hygiene', array['بهداشتی','صابون','hygiene','soap'], 84),
  ('beauty', 'زیبایی و بهداشت', 'beauty-tools', 'ابزار آرایشگاهی', 'salon tools', array['آرایشگاه','سشوار','salon','hairdryer'], 85),
  ('health', 'سلامت و پزشکی', 'supplements-vitamins', 'مکمل و ویتامین', 'supplements and vitamins', array['مکمل','ویتامین','supplement','vitamin'], 90),
  ('health', 'سلامت و پزشکی', 'medicine', 'دارو', 'medicine', array['دارو','قرص','medicine','pharmacy'], 91),
  ('health', 'سلامت و پزشکی', 'medical-equipment', 'تجهیزات پزشکی', 'medical equipment', array['تجهیزات پزشکی','medical equipment'], 92),
  ('health', 'سلامت و پزشکی', 'dental', 'دندان‌پزشکی', 'dental supplies', array['دندان','dental'], 93),
  ('health', 'سلامت و پزشکی', 'optical', 'عینک و بینایی', 'optical', array['عینک','بینایی','glasses','optical'], 94),
  ('health', 'سلامت و پزشکی', 'herbal-medicine', 'گیاهان دارویی', 'herbal medicine', array['گیاهان دارویی','طب سنتی','herbal'], 95),
  ('electronics', 'دیجیتال و الکترونیک', 'mobile-phones', 'موبایل و گوشی', 'mobile phones', array['موبایل','گوشی','smartphone','mobile'], 100),
  ('electronics', 'دیجیتال و الکترونیک', 'mobile-accessories', 'لوازم جانبی موبایل', 'mobile accessories', array['لوازم جانبی','قاب','گلس','mobile accessories','case'], 101),
  ('electronics', 'دیجیتال و الکترونیک', 'computers-laptops', 'کامپیوتر و لپ‌تاپ', 'computers and laptops', array['لپ‌تاپ','کامپیوتر','laptop','computer'], 102),
  ('electronics', 'دیجیتال و الکترونیک', 'audio-video', 'صوتی و تصویری', 'audio and video', array['هدفون','اسپیکر','صوتی','audio','speaker'], 103),
  ('electronics', 'دیجیتال و الکترونیک', 'cameras', 'دوربین', 'cameras', array['دوربین','لنز','camera','lens'], 104),
  ('electronics', 'دیجیتال و الکترونیک', 'gaming', 'بازی و کنسول', 'gaming', array['کنسول','بازی','gaming','console'], 105),
  ('electronics', 'دیجیتال و الکترونیک', 'smart-home', 'خانه هوشمند', 'smart home', array['خانه هوشمند','هوشمند','smart home'], 106),
  ('electronics', 'دیجیتال و الکترونیک', 'batteries-chargers', 'باتری و شارژر', 'batteries and chargers', array['باتری','شارژر','battery','charger'], 107),
  ('electronics', 'دیجیتال و الکترونیک', 'networking', 'شبکه و اینترنت', 'networking', array['مودم','روتر','شبکه','router','networking'], 108),
  ('industrial', 'صنعت و ماشین‌آلات', 'machinery', 'ماشین‌آلات صنعتی', 'industrial machinery', array['ماشین‌آلات','دستگاه صنعتی','machinery','industrial'], 120),
  ('industrial', 'صنعت و ماشین‌آلات', 'tools-hardware', 'ابزار و یراق', 'tools and hardware', array['ابزار','دریل','پیچ','tools','hardware'], 121),
  ('industrial', 'صنعت و ماشین‌آلات', 'pumps-valves', 'پمپ و شیر', 'pumps and valves', array['پمپ','شیر صنعتی','pump','valve'], 122),
  ('industrial', 'صنعت و ماشین‌آلات', 'pipes-fittings', 'لوله و اتصالات', 'pipes and fittings', array['لوله','اتصالات','pipe','fitting'], 123),
  ('industrial', 'صنعت و ماشین‌آلات', 'electrical-industrial', 'تجهیزات برقی صنعتی', 'industrial electrical', array['تابلو برق','کابل','برقی','electrical','cable'], 124),
  ('industrial', 'صنعت و ماشین‌آلات', 'welding', 'جوشکاری', 'welding', array['جوش','الکترود','welding'], 125),
  ('industrial', 'صنعت و ماشین‌آلات', 'steel-metals', 'فولاد و فلزات', 'steel and metals', array['فولاد','آهن','فلز','steel','metal'], 126),
  ('industrial', 'صنعت و ماشین‌آلات', 'safety-equipment', 'تجهیزات ایمنی', 'safety equipment', array['ایمنی','کلاه ایمنی','safety','helmet'], 127),
  ('construction', 'ساختمان', 'cement-bricks', 'سیمان و آجر', 'cement and bricks', array['سیمان','آجر','cement','brick'], 140),
  ('construction', 'ساختمان', 'stone-marble', 'سنگ و مرمر', 'stone and marble', array['سنگ','مرمر','گرانیت','stone','marble'], 141),
  ('construction', 'ساختمان', 'paint-coating', 'رنگ و پوشش', 'paint and coating', array['رنگ','پوشش','paint','coating'], 142),
  ('construction', 'ساختمان', 'doors-windows', 'در و پنجره', 'doors and windows', array['در','پنجره','door','window'], 143),
  ('construction', 'ساختمان', 'structure-steel', 'سازه فلزی', 'steel structure', array['سازه','تیرآهن','steel structure'], 144),
  ('construction', 'ساختمان', 'concrete', 'بتن', 'concrete', array['بتن','concrete'], 145),
  ('construction', 'ساختمان', 'insulation', 'عایق', 'insulation', array['عایق','ایزوگام','insulation'], 146),
  ('construction', 'ساختمان', 'glass', 'شیشه', 'glass', array['شیشه','glass'], 147),
  ('auto', 'خودرو و حمل‌ونقل', 'cars', 'خودرو', 'cars', array['خودرو','ماشین','car','vehicle'], 160),
  ('auto', 'خودرو و حمل‌ونقل', 'auto-parts', 'قطعات یدکی خودرو', 'auto parts', array['قطعات','یدکی','auto parts'], 161),
  ('auto', 'خودرو و حمل‌ونقل', 'tires', 'لاستیک', 'tires', array['لاستیک','tire'], 162),
  ('auto', 'خودرو و حمل‌ونقل', 'car-accessories', 'لوازم جانبی خودرو', 'car accessories', array['لوازم خودرو','car accessories'], 163),
  ('auto', 'خودرو و حمل‌ونقل', 'lubricants', 'روغن و مواد مصرفی خودرو', 'lubricants', array['روغن موتور','گریس','motor oil','lubricant'], 164),
  ('auto', 'خودرو و حمل‌ونقل', 'motorcycles-bicycles', 'موتور و دوچرخه', 'motorcycles and bicycles', array['موتور','دوچرخه','motorcycle','bicycle'], 165),
  ('auto', 'خودرو و حمل‌ونقل', 'heavy-vehicles', 'ماشین‌آلات سنگین', 'heavy vehicles', array['کامیون','جرثقیل','truck','crane'], 166),
  ('crafts', 'صنایع دستی و هنر', 'persian-rugs', 'فرش دستباف', 'Persian rugs', array['فرش','گلیم','قالی','carpet','rug'], 180),
  ('crafts', 'صنایع دستی و هنر', 'pottery', 'سفال و کاشی سنتی', 'pottery', array['سفال','کاشی سنتی','pottery'], 181),
  ('crafts', 'صنایع دستی و هنر', 'copper-metalwork', 'مس و فلزکاری سنتی', 'copper crafts', array['مس','فلزکاری','copper'], 182),
  ('crafts', 'صنایع دستی و هنر', 'woodwork', 'چوب و منبت', 'woodwork', array['منبت','چوب','woodwork'], 183),
  ('crafts', 'صنایع دستی و هنر', 'miniature-painting', 'مینیاتور و نقاشی', 'Persian miniature painting', array['مینیاتور','نقاشی','miniature','painting'], 184),
  ('crafts', 'صنایع دستی و هنر', 'calligraphy', 'خوشنویسی', 'calligraphy', array['خوشنویسی','خطاطی','calligraphy'], 185),
  ('crafts', 'صنایع دستی و هنر', 'musical-instruments', 'آلات موسیقی', 'musical instruments', array['سنتور','تار','موسیقی','musical instrument'], 186),
  ('crafts', 'صنایع دستی و هنر', 'handmade-gifts', 'صنایع دستی و سوغات', 'handmade gifts', array['صنایع دستی','سوغات','handicraft','gift'], 187),
  ('jewelry', 'طلا و جواهر', 'gold-jewelry', 'طلا و جواهر', 'gold and jewelry', array['طلا','جواهر','انگشتر','gold','jewelry'], 200),
  ('jewelry', 'طلا و جواهر', 'silver', 'نقره', 'silver', array['نقره','silver'], 201),
  ('jewelry', 'طلا و جواهر', 'gemstones', 'سنگ قیمتی', 'gemstones', array['سنگ قیمتی','فیروزه','gemstone'], 202),
  ('jewelry', 'طلا و جواهر', 'watches', 'ساعت', 'watches', array['ساعت','watch'], 203),
  ('jewelry', 'طلا و جواهر', 'luxury-gifts', 'هدایای لوکس', 'luxury gifts', array['هدیه لوکس','luxury gift'], 204),
  ('packaging', 'بسته‌بندی و چاپ', 'cartons-boxes', 'کارتن و جعبه', 'cartons and boxes', array['کارتن','جعبه','box','carton'], 220),
  ('packaging', 'بسته‌بندی و چاپ', 'plastic-packaging', 'بسته‌بندی پلاستیکی', 'plastic packaging', array['بسته‌بندی','پلاستیک','packaging','plastic'], 221),
  ('packaging', 'بسته‌بندی و چاپ', 'labels', 'لیبل و برچسب', 'labels', array['لیبل','برچسب','label'], 222),
  ('packaging', 'بسته‌بندی و چاپ', 'printing', 'چاپ', 'printing', array['چاپ','بنر','printing','banner'], 223),
  ('packaging', 'بسته‌بندی و چاپ', 'stationery', 'لوازم التحریر', 'stationery', array['التحریر','دفتر','مداد','stationery','notebook'], 224),
  ('kids', 'کودک و نوزاد', 'baby-clothing', 'لباس نوزاد', 'baby clothing', array['نوزاد','سیسمونی','baby clothes'], 240),
  ('kids', 'کودک و نوزاد', 'baby-care', 'لوازم بهداشتی نوزاد', 'baby care', array['پوشک','بهداشتی نوزاد','diaper','baby care'], 241),
  ('kids', 'کودک و نوزاد', 'strollers', 'کالسکه', 'strollers', array['کالسکه','stroller'], 242),
  ('kids', 'کودک و نوزاد', 'toys', 'اسباب‌بازی', 'toys', array['اسباب‌بازی','عروسک','toy','doll'], 243),
  ('kids', 'کودک و نوزاد', 'kids-furniture', 'اتاق کودک', 'kids furniture', array['اتاق کودک','kids furniture'], 244),
  ('sports', 'ورزش و سفر', 'sports-equipment', 'تجهیزات ورزشی', 'sports equipment', array['ورزشی','توپ','sports equipment','ball'], 260),
  ('sports', 'ورزش و سفر', 'fitness', 'بدنسازی', 'fitness', array['بدنسازی','دمبل','fitness','dumbbell'], 261),
  ('sports', 'ورزش و سفر', 'camping', 'کمپینگ', 'camping', array['کمپینگ','چادر','camping','tent'], 262),
  ('sports', 'ورزش و سفر', 'cycling', 'دوچرخه و لوازم', 'cycling', array['دوچرخه','کلاه دوچرخه','cycling','bike'], 263),
  ('sports', 'ورزش و سفر', 'fishing', 'ماهیگیری', 'fishing', array['ماهیگیری','چوب ماهیگیری','fishing','rod'], 264),
  ('sports', 'ورزش و سفر', 'travel-luggage', 'چمدان و کوله', 'luggage', array['چمدان','کوله','سفر','luggage','backpack'], 265),
  ('pets', 'حیوانات خانگی', 'pet-food', 'غذای حیوانات', 'pet food', array['غذای حیوان','پت','pet food'], 280),
  ('pets', 'حیوانات خانگی', 'pet-accessories', 'لوازم حیوانات خانگی', 'pet accessories', array['پت','قلاده','pet accessories'], 281),
  ('pets', 'حیوانات خانگی', 'veterinary', 'دامپزشکی', 'veterinary', array['دامپزشکی','واکسن','veterinary'], 282),
  ('pets', 'حیوانات خانگی', 'aquarium', 'آکواریوم', 'aquarium', array['آکواریوم','ماهی زینتی','aquarium'], 283),
  ('office', 'اداری و آموزشی', 'office-furniture', 'مبلمان اداری', 'office furniture', array['مبلمان اداری','office furniture'], 300),
  ('office', 'اداری و آموزشی', 'books', 'کتاب', 'books', array['کتاب','book'], 301),
  ('office', 'اداری و آموزشی', 'office-equipment', 'تجهیزات اداری', 'office equipment', array['اداری','پرینتر','office','printer'], 302),
  ('office', 'اداری و آموزشی', 'school-supplies', 'لوازم مدرسه', 'school supplies', array['مدرسه','تحریر','school supplies'], 303),
  ('energy', 'انرژی و آب', 'solar', 'پنل خورشیدی', 'solar panels', array['خورشیدی','پنل','solar panel'], 320),
  ('energy', 'انرژی و آب', 'generators', 'دیزل ژنراتور', 'generators', array['ژنراتور','دیزل','generator'], 321),
  ('energy', 'انرژی و آب', 'water-treatment', 'تصفیه آب', 'water treatment', array['تصفیه آب','فیلتر','water treatment'], 322),
  ('energy', 'انرژی و آب', 'heaters', 'بخاری و شوفاژ', 'heaters', array['بخاری','شوفاژ','پکیج','heater','boiler'], 323),
  ('energy', 'انرژی و آب', 'energy-batteries', 'باتری ذخیره‌ای', 'energy storage', array['باتری','ذخیره انرژی','battery storage'], 324),
  ('general', 'عمومی و متفرقه', 'general', 'کالاهای عمومی و متفرقه', 'general products', array['عمومی','متفرقه','general','miscellaneous'], 900)
on conflict (slug) do nothing;

-- ---------- ۷) محاسبهٔ قیمت و بررسی شبکه‌های تیک‌خورده ----------
create or replace function public.sq_content_quote_amount(p_with_image boolean, p_networks int)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((select amount from public.sq_content_pricing where key = 'generate'), 0)
    + case when coalesce(p_with_image, false)
        then coalesce((select amount from public.sq_content_pricing where key = 'image'), 0)
        else 0 end
    + greatest(coalesce(p_networks, 0), 0) * coalesce((select amount from public.sq_content_pricing where key = 'publish'), 0);
$$;

create or replace function public.sq_content_check_networks(p_stall_id int, p_networks text[], p_with_image boolean)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_net text;
  v_rules public.sq_publish_rules;
  v_out text[] := '{}';
begin
  if coalesce(array_length(p_networks, 1), 0) = 0 then
    raise exception 'دست‌کم یک شبکه را برای انتشار تیک بزنید';
  end if;
  foreach v_net in array p_networks loop
    if v_net not in ('instagram', 'telegram', 'whatsapp', 'bale', 'eitaa') then
      raise exception 'شبکهٔ «%» پشتیبانی نمی‌شود', v_net;
    end if;
    if not exists (
      select 1 from public.sq_publish_consents c
      where c.stall_id = p_stall_id and c.network = v_net
        and c.granted and c.revoked_at is null
    ) then
      raise exception 'برای شبکهٔ «%» اول در بخش شبکه‌های حجره اجازهٔ انتشار را ثبت کنید', v_net;
    end if;
    select * into v_rules from public.sq_publish_rules where network = v_net;
    if v_rules is null or not v_rules.auto_allowed then
      raise exception 'شبکهٔ «%» برای انتشار مجاز نیست', v_net;
    end if;
    if v_rules.needs_media and not coalesce(p_with_image, false) then
      raise exception 'شبکهٔ «%» بدون عکس منتشر نمی‌شود؛ گزینهٔ «با عکس» را روشن کنید', v_net;
    end if;
    if not exists (
      select 1 from public.sq_social_links l
      where l.stall_id = p_stall_id and l.network = v_net and coalesce(l.handle, '') <> ''
    ) then
      raise exception 'حساب شبکهٔ «%» برای حجره ثبت نشده است', v_net;
    end if;
    if not v_net = any(v_out) then v_out := array_append(v_out, v_net); end if;
  end loop;
  return v_out;
end $$;

-- ---------- ۸) تطبیق کالا با صنعت (فایل عکس مربوطه) ----------
create or replace function public.sq_content_match_industry(p_text text)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_text text := lower(coalesce(p_text, ''));
  v_id int;
begin
  select i.id into v_id
  from public.sq_content_industries i
  where i.active
    and (
      select count(*) from unnest(i.keywords) k
      where v_text like '%' || lower(k) || '%'
    ) > 0
  order by (
    select count(*) from unnest(i.keywords) k
    where v_text like '%' || lower(k) || '%'
  ) desc, i.sort, i.id
  limit 1;
  if v_id is null then
    select id into v_id from public.sq_content_industries where slug = 'general';
  end if;
  return v_id;
end $$;

-- ---------- ۹) اسکیل ساخت محتوا: صنعت، عکس‌های ۹:۱۶، متن پیشنهادی و قیمت ----------
create or replace function public.sq_content_skill(p_code text, p_phone text, p_product uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_prod public.sq_products;
  v_ind public.sq_content_industries;
  v_images jsonb;
  v_ready int;
  v_total int;
  v_caption text;
  v_hashtags text;
  v_owner text;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_prod from public.sq_products
    where id = p_product and stall_id = v_stall.id;
  if v_prod is null then raise exception 'کالا پیدا نشد'; end if;
  v_owner := coalesce(nullif(v_stall.owner_name, ''), v_stall.code);

  select * into v_ind from public.sq_content_industries
    where id = public.sq_content_match_industry(v_prod.name || ' ' || coalesce(v_prod.category, '') || ' ' || coalesce(v_prod.description, ''));
  if v_ind is null then raise exception 'فایل صنعت برای این کالا پیدا نشد'; end if;

  select count(*), count(*) filter (where status = 'ready') into v_total, v_ready
    from public.sq_content_images where industry_id = v_ind.id;

  select coalesce(jsonb_agg(x order by x->>'slot'), '[]'::jsonb) into v_images
  from (
    select jsonb_build_object(
      'id', i.id,
      'slot', i.slot,
      'url', coalesce(nullif(i.public_url, ''), i.source_url),
      'ratio', i.ratio,
      'width', i.width,
      'height', i.height,
      'status', i.status,
      'ready', i.status = 'ready'
    ) as x
    from public.sq_content_images i
    where i.industry_id = v_ind.id
    order by (i.status = 'ready') desc, i.slot
    limit 8
  ) t;

  v_caption := 'حجرهٔ ' || v_owner || ' در بازار هوشمند' || E'\n'
    || '✨ ' || v_prod.name || E'\n'
    || case when coalesce(v_prod.description, '') <> '' then left(v_prod.description, 160) || E'\n' else '' end
    || 'قیمت: ' || to_char(v_prod.price, 'FM999,999,999') || ' تومان'
    || case when coalesce(v_prod.unit, '') <> '' then ' برای هر ' || v_prod.unit else '' end || E'\n'
    || 'برای دیدن و خرید، به حجره سر بزنید.';
  v_hashtags := '#بازار_هوشمند #' || replace(v_owner, ' ', '_')
    || case when coalesce(v_prod.category, '') <> '' then ' #' || replace(v_prod.category, ' ', '_') else '' end;

  return jsonb_build_object(
    'skill', 'content-studio',
    'industry', jsonb_build_object(
      'id', v_ind.id, 'sector', v_ind.sector, 'sector_fa', v_ind.sector_fa,
      'slug', v_ind.slug, 'title_fa', v_ind.title_fa, 'title_en', v_ind.title_en,
      'file', 'industries/' || v_ind.sector || '/' || v_ind.slug
    ),
    'file_counts', jsonb_build_object('total', v_total, 'ready', v_ready, 'target', v_ind.image_target),
    'images', v_images,
    'caption', v_caption,
    'hashtags', v_hashtags,
    'product', jsonb_build_object('id', v_prod.id, 'name', v_prod.name, 'category', v_prod.category, 'price', v_prod.price, 'unit', v_prod.unit),
    'pricing', jsonb_build_object(
      'generate', (select amount from public.sq_content_pricing where key = 'generate'),
      'image', (select amount from public.sq_content_pricing where key = 'image'),
      'publish', (select amount from public.sq_content_pricing where key = 'publish')
    )
  );
end $$;

-- ---------- ۱۰) کیف پول ----------
create or replace function public.sq_owner_wallet(p_code text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_balance numeric;
  v_entries jsonb;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select coalesce(w.balance, 0) into v_balance from public.sq_content_wallets w where w.stall_id = v_stall.id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'amount', l.amount, 'reason', l.reason, 'balance_after', l.balance_after, 'at', l.created_at
         ) order by l.created_at desc), '[]'::jsonb) into v_entries
    from (select * from public.sq_content_wallet_ledger where stall_id = v_stall.id order by created_at desc limit 20) l;
  return jsonb_build_object('balance', coalesce(v_balance, 0), 'entries', v_entries);
end $$;

create or replace function public.sq_content_wallet_credit(p_stall_id int, p_amount numeric, p_reason text default 'شارژ کیف پول')
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance numeric;
begin
  if coalesce(p_amount, 0) <= 0 then raise exception 'مبلغ شارژ باید بیشتر از صفر باشد'; end if;
  insert into public.sq_content_wallets (stall_id, balance) values (p_stall_id, 0)
    on conflict (stall_id) do nothing;
  update public.sq_content_wallets
    set balance = balance + p_amount, updated_at = now()
    where stall_id = p_stall_id
    returning balance into v_balance;
  insert into public.sq_content_wallet_ledger (stall_id, amount, reason, balance_after)
    values (p_stall_id, p_amount, coalesce(p_reason, 'شارژ کیف پول'), v_balance);
  return v_balance;
end $$;

-- ---------- ۱۱) سفارش محتوا ----------
create or replace function public.sq_content_order_create(
  p_code text,
  p_phone text,
  p_product uuid,
  p_networks text[],
  p_with_image boolean,
  p_caption text,
  p_hashtags text,
  p_image_url text,
  p_pay_method text default 'gateway',
  p_wallet_consent boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_prod public.sq_products;
  v_nets text[];
  v_ind_id int;
  v_caption text := btrim(coalesce(p_caption, ''));
  v_hashtags text := btrim(coalesce(p_hashtags, ''));
  v_image text := btrim(coalesce(p_image_url, ''));
  v_amount numeric;
  v_order public.sq_content_orders;
  v_wallet numeric;
  v_method text := case when p_pay_method = 'wallet' then 'wallet' else 'gateway' end;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_prod from public.sq_products where id = p_product and stall_id = v_stall.id;
  if v_prod is null then raise exception 'کالا پیدا نشد'; end if;
  v_nets := public.sq_content_check_networks(v_stall.id, p_networks, coalesce(p_with_image, false));
  if char_length(v_caption) < 10 then raise exception 'متن محتوا کوتاه است'; end if;
  if p_with_image and v_image = '' then
    select coalesce(nullif(i.public_url, ''), i.source_url) into v_image
    from public.sq_content_images i
    where i.industry_id = public.sq_content_match_industry(v_prod.name || ' ' || coalesce(v_prod.category, '') || ' ' || coalesce(v_prod.description, ''))
    order by (i.status = 'ready') desc, i.slot
    limit 1;
  end if;
  if p_with_image and v_image = '' then
    raise exception 'برای این صنعت هنوز عکسی آماده نشده است';
  end if;
  v_ind_id := public.sq_content_match_industry(v_prod.name || ' ' || coalesce(v_prod.category, '') || ' ' || coalesce(v_prod.description, ''));
  v_amount := public.sq_content_quote_amount(coalesce(p_with_image, false), coalesce(array_length(v_nets, 1), 0));

  insert into public.sq_content_orders
    (stall_id, product_id, industry_id, networks, with_image, caption, hashtags, image_url, amount, pay_method, status,
     quote)
  values
    (v_stall.id, v_prod.id, v_ind_id, v_nets, coalesce(p_with_image, false), left(v_caption, 2000),
     left(v_hashtags, 500), v_image, v_amount, v_method, 'awaiting_payment',
     jsonb_build_object(
       'generate', (select amount from public.sq_content_pricing where key = 'generate'),
       'image', case when coalesce(p_with_image, false) then (select amount from public.sq_content_pricing where key = 'image') else 0 end,
       'publish', coalesce(array_length(v_nets, 1), 0) * (select amount from public.sq_content_pricing where key = 'publish'),
       'networks', v_nets,
       'total', v_amount
     ))
  returning * into v_order;

  if v_method = 'wallet' then
    if not coalesce(p_wallet_consent, false) then
      raise exception 'برای کسر از کیف پول، اجازهٔ صریح حجره‌دار لازم است';
    end if;
    insert into public.sq_content_wallets (stall_id, balance) values (v_stall.id, 0)
      on conflict (stall_id) do nothing;
    select balance into v_wallet from public.sq_content_wallets where stall_id = v_stall.id for update;
    if coalesce(v_wallet, 0) < v_amount then
      raise exception 'موجودی کیف پول کافی نیست (موجودی: % تومان، هزینه: % تومان)؛ از درگاه پرداخت استفاده کنید یا کیف پول را شارژ کنید',
        to_char(coalesce(v_wallet, 0), 'FM999,999,999'), to_char(v_amount, 'FM999,999,999');
    end if;
    update public.sq_content_wallets
      set balance = balance - v_amount, updated_at = now()
      where stall_id = v_stall.id returning balance into v_wallet;
    insert into public.sq_content_wallet_ledger (stall_id, amount, reason, order_id, balance_after)
      values (v_stall.id, -v_amount, 'سفارش محتوای «' || left(v_prod.name, 60) || '»', v_order.id, v_wallet);
    update public.sq_content_orders
      set status = 'paid', wallet_consent = true, paid_at = now(), updated_at = now()
      where id = v_order.id returning * into v_order;
    perform public.sq_content_dispatch(v_order.id);
    select * into v_order from public.sq_content_orders where id = v_order.id;
  end if;

  return jsonb_build_object(
    'order_id', v_order.id, 'status', v_order.status, 'pay_method', v_order.pay_method,
    'amount', v_order.amount, 'quote', v_order.quote, 'networks', v_order.networks,
    'campaign_id', v_order.campaign_id, 'error', v_order.error
  );
end $$;

create or replace function public.sq_content_order_pay_wallet(p_order uuid, p_code text, p_phone text, p_wallet_consent boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_order public.sq_content_orders;
  v_wallet numeric;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_order from public.sq_content_orders where id = p_order and stall_id = v_stall.id for update;
  if v_order is null then raise exception 'سفارش پیدا نشد'; end if;
  if v_order.status <> 'awaiting_payment' then raise exception 'این سفارش در انتظار پرداخت نیست'; end if;
  if not coalesce(p_wallet_consent, false) then
    raise exception 'برای کسر از کیف پول، اجازهٔ صریح حجره‌دار لازم است';
  end if;
  insert into public.sq_content_wallets (stall_id, balance) values (v_stall.id, 0)
    on conflict (stall_id) do nothing;
  select balance into v_wallet from public.sq_content_wallets where stall_id = v_stall.id for update;
  if coalesce(v_wallet, 0) < v_order.amount then
    raise exception 'موجودی کیف پول کافی نیست (موجودی: % تومان، هزینه: % تومان)',
      to_char(coalesce(v_wallet, 0), 'FM999,999,999'), to_char(v_order.amount, 'FM999,999,999');
  end if;
  update public.sq_content_wallets
    set balance = balance - v_order.amount, updated_at = now()
    where stall_id = v_stall.id returning balance into v_wallet;
  insert into public.sq_content_wallet_ledger (stall_id, amount, reason, order_id, balance_after)
    values (v_stall.id, -v_order.amount, 'سفارش محتوا', v_order.id, v_wallet);
  update public.sq_content_orders
    set status = 'paid', pay_method = 'wallet', wallet_consent = true, paid_at = now(), updated_at = now()
    where id = v_order.id;
  perform public.sq_content_dispatch(v_order.id);
  select * into v_order from public.sq_content_orders where id = v_order.id;
  return jsonb_build_object('order_id', v_order.id, 'status', v_order.status, 'campaign_id', v_order.campaign_id, 'error', v_order.error);
end $$;

create or replace function public.sq_content_order_gateway_start(p_order uuid, p_code text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_order public.sq_content_orders;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_order from public.sq_content_orders where id = p_order and stall_id = v_stall.id;
  if v_order is null then raise exception 'سفارش پیدا نشد'; end if;
  if v_order.status <> 'awaiting_payment' then raise exception 'این سفارش در انتظار پرداخت نیست'; end if;
  return jsonb_build_object(
    'order_id', v_order.id,
    'amount', v_order.amount,
    'description', 'سفارش محتوای بازار هوشمند',
    'phone', public.sq_norm_phone(p_phone)
  );
end $$;

create or replace function public.sq_content_order_set_authority(p_order uuid, p_authority text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.sq_content_orders
    set payment_authority = left(coalesce(p_authority, ''), 100), updated_at = now()
    where id = p_order and status = 'awaiting_payment';
end $$;

create or replace function public.sq_content_order_mark_paid(p_order uuid, p_payment_ref text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.sq_content_orders;
begin
  select * into v_order from public.sq_content_orders where id = p_order for update;
  if v_order is null then raise exception 'سفارش پیدا نشد'; end if;
  if v_order.status = 'awaiting_payment' then
    update public.sq_content_orders
      set status = 'paid', pay_method = 'gateway', paid_at = now(), updated_at = now(),
          payment_ref = left(coalesce(p_payment_ref, ''), 120)
      where id = p_order;
    perform public.sq_content_dispatch(p_order);
  end if;
  select * into v_order from public.sq_content_orders where id = p_order;
  return jsonb_build_object('order_id', v_order.id, 'status', v_order.status, 'campaign_id', v_order.campaign_id, 'error', v_order.error);
end $$;

-- پس از پرداخت: ساخت محتوا و صف انتشار در همان شبکه‌های تیک‌خورده
create or replace function public.sq_content_dispatch(p_order uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.sq_content_orders;
  v_stall public.sq_stalls;
  v_campaign public.sq_campaigns;
  v_queued int := 0;
begin
  select * into v_order from public.sq_content_orders where id = p_order for update;
  if v_order is null or v_order.status <> 'paid' then return; end if;
  select * into v_stall from public.sq_stalls where id = v_order.stall_id;

  insert into public.sq_campaigns
    (stall_id, status, kind, caption, headline, hashtags, image_path, networks, price, payment_ref, provider)
  values
    (v_order.stall_id, 'paid', case when v_order.with_image then 'both' else 'text' end,
     v_order.caption, split_part(v_order.caption, E'\n', 1), v_order.hashtags, v_order.image_url,
     v_order.networks, v_order.amount, 'content:' || v_order.id, 'content-studio')
  returning * into v_campaign;

  update public.sq_content_orders
    set campaign_id = v_campaign.id, status = 'publishing', updated_at = now()
    where id = v_order.id;

  v_queued := public.sq_queue_campaign_jobs(v_campaign.id);
  if coalesce(v_queued, 0) = 0 then
    update public.sq_content_orders
      set status = 'failed', error = 'هیچ شبکه‌ای آمادهٔ انتشار نبود؛ اجازه و حساب شبکه‌ها را بررسی کنید', updated_at = now()
      where id = v_order.id;
    update public.sq_campaigns set status = 'failed', error = 'صف انتشار خالی ماند', updated_at = now()
      where id = v_campaign.id;
  else
    perform public.sq_push_notice(public.sq_norm_phone(v_stall.owner_phone), 'campaign',
      'سفارش محتوا پرداخت شد و در صف انتشار است',
      'پس از انتشار در شبکه‌های انتخاب‌شده، نتیجه به شما اعلام می‌شود.', v_stall.code, v_campaign.id);
  end if;
end $$;

create or replace function public.sq_content_sync_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'published' then
    update public.sq_content_orders
      set status = 'published', updated_at = now(), error = ''
      where campaign_id = new.id and status in ('publishing', 'paid');
  elsif new.status = 'failed' then
    update public.sq_content_orders
      set status = 'failed', updated_at = now(), error = coalesce(nullif(new.error, ''), 'انتشار ناموفق بود')
      where campaign_id = new.id and status in ('publishing', 'paid');
  end if;
  return new;
end $$;
drop trigger if exists sq_content_sync_order_status on public.sq_campaigns;
create trigger sq_content_sync_order_status
  after update of status on public.sq_campaigns
  for each row execute function public.sq_content_sync_order_status();

create or replace function public.sq_owner_content_orders(p_code text, p_phone text)
returns table (
  id uuid, product_name text, industry_fa text, networks text[], amount numeric,
  status text, pay_method text, image_url text, caption text, error text,
  created_at timestamptz, paid_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare v_stall public.sq_stalls;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  return query
    select o.id, coalesce(p.name, ''), coalesce(i.title_fa, ''), o.networks, o.amount,
           o.status, o.pay_method, o.image_url, o.caption, o.error, o.created_at, o.paid_at
    from public.sq_content_orders o
    left join public.sq_products p on p.id = o.product_id
    left join public.sq_content_industries i on i.id = o.industry_id
    where o.stall_id = v_stall.id
    order by o.created_at desc
    limit 30;
end $$;

-- دسترسی‌ها
revoke all on function public.sq_content_quote_amount(boolean, int) from public, anon, authenticated;
grant execute on function public.sq_content_quote_amount(boolean, int) to service_role;
revoke all on function public.sq_content_check_networks(int, text[], boolean) from public, anon, authenticated;
grant execute on function public.sq_content_check_networks(int, text[], boolean) to service_role;
revoke all on function public.sq_content_match_industry(text) from public, anon, authenticated;
grant execute on function public.sq_content_match_industry(text) to service_role;
revoke all on function public.sq_content_dispatch(uuid) from public, anon, authenticated;
grant execute on function public.sq_content_dispatch(uuid) to service_role;
revoke all on function public.sq_content_order_set_authority(uuid, text) from public, anon, authenticated;
grant execute on function public.sq_content_order_set_authority(uuid, text) to service_role;
revoke all on function public.sq_content_order_mark_paid(uuid, text) from public, anon, authenticated;
grant execute on function public.sq_content_order_mark_paid(uuid, text) to service_role;
revoke all on function public.sq_content_wallet_credit(int, numeric, text) from public, anon, authenticated;
grant execute on function public.sq_content_wallet_credit(int, numeric, text) to service_role;
grant execute on function public.sq_content_skill(text, text, uuid) to anon, authenticated;
grant execute on function public.sq_owner_wallet(text, text) to anon, authenticated;
grant execute on function public.sq_content_order_create(text, text, uuid, text[], boolean, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.sq_content_order_pay_wallet(uuid, text, text, boolean) to anon, authenticated;
grant execute on function public.sq_content_order_gateway_start(uuid, text, text) to anon, authenticated;
grant execute on function public.sq_owner_content_orders(text, text) to anon, authenticated;

-- ---------- ۱۲) پر کردن تدریجی عکس‌ها (کارگر content-images هر ۵ دقیقه) ----------
do $$
begin
  perform cron.unschedule('content-images-fill');
exception when others then
  null;
end $$;
select cron.schedule('content-images-fill', '*/5 * * * *', $cron$
  select net.http_post(
    url := 'https://ttvappzrovxxmkrckmkz.supabase.co/functions/v1/content-images',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-key', (select value from public.sq_server_config where key = 'worker_key')),
    body := '{"limit": 40}'::jsonb
  ) as invoke;
$cron$);
