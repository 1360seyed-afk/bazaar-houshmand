-- بازار هوشمند · صفحهٔ شروع زنده و قابل ویرایش از داشبورد
-- صفحهٔ خوش‌آمد: خوش‌آمدگویی نام‌دار (مثل «خدا برکت بده بهت محسن آقا»)، یادداشت روزانهٔ
-- چرخشی و تنظيم صحنهٔ سه‌بعدی حجره — همه از همین یک ردیف خوانده می‌شوند.
-- ویرایش فقط از داشبورد/سرور (service role) انجام می‌شود؛ کاربر سایت فقط می‌خواند.

create table if not exists public.homepage_config (
  id int primary key,
  -- خوش‌آمدگویی: {name} با نام نمایشی کاربر جایگزین می‌شود.
  -- requireListingToday=true یعنی فقط کسی که امروز کالا ثبت کرده این پیام را می‌بیند.
  greeting jsonb not null default '{"enabled":true,"template":"خدا برکت بده بهت {name} آقا","requireListingToday":true}'::jsonb,
  -- یادداشت روزانه؛ برنامه بر اساس شمارهٔ روز یکی را انتخاب و نشان می‌دهد.
  daily_notes jsonb not null default '[
    "حجرهٔ کوچکِ امروز، بازار بزرگِ فردا را می‌سازد.",
    "قیمت شفاف، خریدار همیشگی می‌آورد.",
    "امروز یک درخواست خرید تازه داری؟ در حجره را روشن نگه دار.",
    "کالای تازه‌ات را ثبت کن؛ خریدار همان دسته منتظر است."
  ]'::jsonb,
  -- تنظيم صحنهٔ سه‌بعدی بازار: رنگ‌ها برای تم مینیمال و گرم (بازار اصفهان).
  bazaar jsonb not null default '{"sign":"حجره","sky":"#f4e8d4","wall":"#d9a86c","wood":"#8a5a2b","accent":"#0f5c4d","lantern":"#ffd98a","ground":"#d8c3a0","persons":["#2f4858","#7d5ba6","#0f5c4d"]}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.homepage_config (id) values (1) on conflict (id) do nothing;

-- خواندن برای همه (مهمان و کاربر)، نوشتن از سایت ممنوع: فقط داشبورد Supabase ویرایش می‌کند.
alter table public.homepage_config enable row level security;
revoke all on public.homepage_config from anon;
grant select on public.homepage_config to anon, authenticated;

drop policy if exists homepage_config_read on public.homepage_config;
create policy homepage_config_read on public.homepage_config for select using (true);