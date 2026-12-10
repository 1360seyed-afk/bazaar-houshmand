-- بازار هوشمند · طرح اولیهٔ پایگاه‌داده برای Supabase (PostgreSQL)
-- این فایل را یک‌بار در SQL Editor پروژهٔ Supabase اجرا کن.
-- کارمزد: ۲٪ از فروشنده و ۲٪ از خریدار (همان مقدار FEE_RATE در js/config.js).

create extension if not exists pgcrypto;

-- پروفایل کاربر (همراه با ساخت حساب ساخته می‌شود)
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default '',
  kind text not null default 'individual' check (kind in ('individual', 'business')),
  city text,
  created_at timestamptz not null default now()
);

-- کالاهای قابل فروش
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  owner_name text not null default '',
  title text not null,
  category text not null,
  quantity numeric not null check (quantity > 0),
  unit text not null default 'عدد',
  price numeric not null check (price >= 0),
  city text not null,
  description text default '',
  cover text default '',
  photo text default '',
  features jsonb not null default '[]'::jsonb,
  content text not null default '',
  sample boolean not null default false,
  -- نوع عرضه: عادی، مازاد/فوری (مهلت‌دار)، پیش‌فروش (برداشت آینده)
  sale_kind text not null default 'normal' check (sale_kind in ('normal', 'surplus', 'preharvest')),
  seller_type text not null default 'individual' check (seller_type in ('producer', 'business', 'shop', 'individual')),
  min_order numeric check (min_order is null or min_order > 0),
  available_from date,
  expires_at timestamptz,
  delivery text not null default 'both' check (delivery in ('pickup', 'local', 'shipping', 'both')),
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now()
);

-- درخواست‌های خرید
create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users on delete cascade,
  buyer_name text not null default '',
  title text not null,
  category text not null,
  quantity numeric not null check (quantity > 0),
  unit text not null default 'عدد',
  max_budget numeric check (max_budget >= 0),
  city text not null,
  description text default '',
  needed_by date,
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  created_at timestamptz not null default now()
);

-- معاملات: مبلغ و کارمزد دو طرف همان لحظهٔ ثبت محاسبه و ذخیره می‌شود
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings on delete set null,
  request_id uuid references public.requests on delete set null,
  seller_id uuid not null references auth.users on delete cascade,
  buyer_id uuid not null references auth.users on delete cascade,
  unit_price numeric not null check (unit_price >= 0),
  quantity numeric not null check (quantity > 0),
  amount numeric generated always as (unit_price * quantity) stored,
  seller_fee numeric generated always as (round(unit_price * quantity * 0.02, 0)) stored,
  buyer_fee numeric generated always as (round(unit_price * quantity * 0.02, 0)) stored,
  seller_payout numeric generated always as (round(unit_price * quantity * 0.98, 0)) stored,
  buyer_total numeric generated always as (round(unit_price * quantity * 1.02, 0)) stored,
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'cancelled')),
  created_at timestamptz not null default now()
);

-- اعلان‌ها
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  actor_id uuid references auth.users on delete set null,
  text text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists listings_category_idx on public.listings (category, city, created_at desc);
create index if not exists listings_sale_kind_idx on public.listings (sale_kind, expires_at);
create index if not exists listings_seller_type_idx on public.listings (seller_type);
create index if not exists requests_needed_by_idx on public.requests (needed_by);
create index if not exists requests_category_idx on public.requests (category, city, created_at desc);
create index if not exists notifications_user_idx on public.notifications (user_id, read, created_at desc);

-- ---------- دسترسی‌ها ----------
revoke all on public.deals from anon;
revoke all on public.notifications from anon;

grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.listings, public.requests to anon, authenticated;
grant insert, update, delete on public.listings, public.requests to authenticated;
grant select, insert on public.deals to authenticated;
grant select, insert, update on public.notifications to authenticated;

-- ---------- امنیت سطح سطر (RLS) ----------
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.requests enable row level security;
alter table public.deals enable row level security;
alter table public.notifications enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (true);
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles for insert with check (id = auth.uid());
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists listings_read on public.listings;
create policy listings_read on public.listings for select using (status = 'active' or owner_id = auth.uid());
drop policy if exists listings_insert_own on public.listings;
create policy listings_insert_own on public.listings for insert with check (owner_id = auth.uid());
drop policy if exists listings_update_own on public.listings;
create policy listings_update_own on public.listings for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists listings_delete_own on public.listings;
create policy listings_delete_own on public.listings for delete using (owner_id = auth.uid());

drop policy if exists requests_read on public.requests;
create policy requests_read on public.requests for select using (status = 'active' or buyer_id = auth.uid());
drop policy if exists requests_insert_own on public.requests;
create policy requests_insert_own on public.requests for insert with check (buyer_id = auth.uid());
drop policy if exists requests_update_own on public.requests;
create policy requests_update_own on public.requests for update using (buyer_id = auth.uid()) with check (buyer_id = auth.uid());
drop policy if exists requests_delete_own on public.requests;
create policy requests_delete_own on public.requests for delete using (buyer_id = auth.uid());

drop policy if exists deals_read_parties on public.deals;
create policy deals_read_parties on public.deals for select using (auth.uid() = seller_id or auth.uid() = buyer_id);
drop policy if exists deals_insert_parties on public.deals;
create policy deals_insert_parties on public.deals for insert with check (auth.uid() = seller_id or auth.uid() = buyer_id);

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications for select using (user_id = auth.uid());
drop policy if exists notifications_insert_own on public.notifications;
create policy notifications_insert_own on public.notifications for insert with check (actor_id = auth.uid());
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- ساخت پروفایل هنگام ثبت‌نام ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- اعلان فوری: کالای تازه → خریداران درخواست هم‌دسته ----------
create or replace function public.notify_matching_requests()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, actor_id, text)
  select r.buyer_id, new.owner_id,
         'کالای تازه‌ای در دستهٔ «' || new.category || '» ثبت شد: ' || new.title || ' در ' || new.city
  from public.requests r
  where r.status = 'active'
    and r.category = new.category
    and r.buyer_id <> new.owner_id;
  return new;
end;
$$;

drop trigger if exists listings_notify_requests on public.listings;
create trigger listings_notify_requests
  after insert on public.listings
  for each row execute function public.notify_matching_requests();

-- ---------- اعلان فوری: درخواست تازه → فروشندگان کالای هم‌دسته ----------
create or replace function public.notify_matching_listings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, actor_id, text)
  select l.owner_id, new.buyer_id,
         'درخواست خرید تازه‌ای در دستهٔ «' || new.category || '» ثبت شد: ' || new.title || ' در ' || new.city
  from public.listings l
  where l.status = 'active'
    and l.category = new.category
    and l.owner_id <> new.buyer_id;
  return new;
end;
$$;

drop trigger if exists requests_notify_listings on public.requests;
create trigger requests_notify_listings
  after insert on public.requests
  for each row execute function public.notify_matching_listings();

-- ---------- اعلان معامله برای دو طرف ----------
create or replace function public.notify_new_deal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  summary text := 'معامله‌ای با مبلغ ' || to_char(new.amount, 'FM999,999,999') || ' تومان ثبت شد؛ کارمزد هر طرف ۲٪.';
begin
  if new.seller_id <> new.buyer_id then
    insert into public.notifications (user_id, actor_id, text)
    values (new.seller_id, new.buyer_id, summary || ' دریافتی تو: ' || to_char(new.seller_payout, 'FM999,999,999') || ' تومان.');
    insert into public.notifications (user_id, actor_id, text)
    values (new.buyer_id, new.seller_id, summary || ' پرداختی تو: ' || to_char(new.buyer_total, 'FM999,999,999') || ' تومان.');
  else
    insert into public.notifications (user_id, actor_id, text)
    values (new.buyer_id, new.seller_id, summary);
  end if;
  return new;
end;
$$;

drop trigger if exists deals_notify on public.deals;
create trigger deals_notify
  after insert on public.deals
  for each row execute function public.notify_new_deal();

-- ---------- به‌روزرسانی زندهٔ صفحه ----------
alter publication supabase_realtime add table public.listings;
alter publication supabase_realtime add table public.requests;
alter publication supabase_realtime add table public.notifications;

-- ---------- دادهٔ نمونه (اختیاری) ----------
-- بعد از ثبت‌نام، شناسهٔ کاربر را از Authentication ← Users بردار و اینجا بگذار:
-- insert into public.listings (owner_id, owner_name, title, category, quantity, unit, price, city, description)
-- values ('<USER_ID>', 'تأمین بسته‌بندی آریا', 'کارتن سه‌لایه سایز متوسط', 'بسته‌بندی', 2000, 'عدد', 8500, 'تهران', 'تحویل از انبار تهران');



-- پس از اجرای این طرح پایه، فایل‌های supabase/migrations/ را به‌ترتیب نام اجرا کن.
