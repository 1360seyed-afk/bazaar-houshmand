-- بازار هوشمند · اعتماد فروشنده، هماهنگی ارسال و پیش‌فروش گروهی
-- هدف: خریدار محلی بتواند به فروشنده اعتماد کند (امتیاز و نظر)،
-- پس از توافق، ارسال و تحویل هماهنگ شود، و چند خریدار روی یک برداشت پیش‌فروش جمع شوند.

alter table public.profiles add column if not exists seller_photo text not null default '';
alter table public.listings add column if not exists delivery_range_km numeric check (delivery_range_km is null or delivery_range_km > 0);

-- ---------- امتیاز و نظر خریدار دربارهٔ فروشنده ----------
create table if not exists public.seller_reviews (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals on delete cascade,
  seller_id uuid not null references auth.users on delete cascade,
  buyer_id uuid not null references auth.users on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 400),
  created_at timestamptz not null default now()
);

create index if not exists seller_reviews_seller_idx on public.seller_reviews (seller_id, created_at desc);
create unique index if not exists seller_reviews_one_per_deal_idx on public.seller_reviews (deal_id);

alter table public.seller_reviews enable row level security;
revoke all on public.seller_reviews from anon;
grant select on public.seller_reviews to anon, authenticated;
grant insert on public.seller_reviews to authenticated;

drop policy if exists seller_reviews_read on public.seller_reviews;
create policy seller_reviews_read on public.seller_reviews
  for select using (true);

drop policy if exists seller_reviews_insert_buyer on public.seller_reviews;
create policy seller_reviews_insert_buyer on public.seller_reviews
  for insert to authenticated
  with check (
    auth.uid() = buyer_id
    and exists (
      select 1 from public.deals d
      where d.id = deal_id and d.buyer_id = auth.uid() and d.seller_id = seller_id and d.status = 'accepted'
    )
  );

-- ---------- شمارهٔ تماس برای هماهنگی ارسال ----------
-- شماره عمومی نیست؛ فقط طرف مقابلِ یک معاملهٔ پذیرفته‌شده آن را می‌بیند.
create table if not exists public.delivery_contacts (
  user_id uuid primary key references auth.users on delete cascade,
  phone text not null default '' check (char_length(phone) <= 20),
  updated_at timestamptz not null default now()
);

alter table public.delivery_contacts enable row level security;
revoke all on public.delivery_contacts from anon;
grant select, insert, update on public.delivery_contacts to authenticated;

drop policy if exists delivery_contacts_read on public.delivery_contacts;
create policy delivery_contacts_read on public.delivery_contacts
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.deals d
      where d.status = 'accepted'
        and ((d.seller_id = auth.uid() and d.buyer_id = user_id) or (d.buyer_id = auth.uid() and d.seller_id = user_id))
    )
  );

drop policy if exists delivery_contacts_write_own on public.delivery_contacts;
create policy delivery_contacts_write_own on public.delivery_contacts
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists delivery_contacts_update_own on public.delivery_contacts;
create policy delivery_contacts_update_own on public.delivery_contacts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- پیش‌فروش گروهی: رزرو مقدار روی یک برداشت آینده ----------
create table if not exists public.group_pledges (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings on delete cascade,
  buyer_id uuid not null references auth.users on delete cascade,
  buyer_name text not null default '',
  quantity numeric not null check (quantity > 0),
  message text not null default '' check (char_length(message) <= 300),
  status text not null default 'pledged' check (status in ('pledged', 'withdrawn')),
  created_at timestamptz not null default now()
);

create index if not exists group_pledges_listing_idx on public.group_pledges (listing_id, status, created_at);

alter table public.group_pledges enable row level security;
revoke all on public.group_pledges from anon;
grant select on public.group_pledges to anon, authenticated;
grant insert, update on public.group_pledges to authenticated;

drop policy if exists group_pledges_read on public.group_pledges;
create policy group_pledges_read on public.group_pledges
  for select to authenticated using (true);

drop policy if exists group_pledges_insert_buyer on public.group_pledges;
create policy group_pledges_insert_buyer on public.group_pledges
  for insert to authenticated
  with check (
    auth.uid() = buyer_id
    and exists (
      select 1 from public.listings l
      where l.id = listing_id and l.status = 'active' and l.sale_kind = 'preharvest' and l.owner_id <> auth.uid()
    )
  );

drop policy if exists group_pledges_withdraw_own on public.group_pledges;
create policy group_pledges_withdraw_own on public.group_pledges
  for update to authenticated
  using (buyer_id = auth.uid()) with check (buyer_id = auth.uid());

-- ---------- اعلان‌ها ----------
create or replace function public.notify_seller_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, actor_id, text)
  values (new.seller_id, new.buyer_id,
    'خریدار یک معامله به تو امتیاز ' || new.rating || ' از ۵ داد'
    || case when nullif(btrim(new.comment), '') is not null then ': ' || left(btrim(new.comment), 160) else '.' end);
  return new;
end;
$$;

create or replace function public.notify_group_pledge()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_title text;
begin
  select l.owner_id, l.title into v_owner, v_title
  from public.listings l where l.id = new.listing_id;
  if v_owner is not null and v_owner <> new.buyer_id then
    insert into public.notifications (user_id, actor_id, text)
    values (v_owner, new.buyer_id,
      'پیش‌فروش گروهی «' || v_title || '»: خریدار تازه‌ای ' || to_char(new.quantity, 'FM999,999,999')
      || ' واحد رزرو کرد.');
  end if;
  return new;
end;
$$;

create trigger seller_reviews_notify
  after insert on public.seller_reviews
  for each row execute function public.notify_seller_review();

create trigger group_pledges_notify
  after insert on public.group_pledges
  for each row execute function public.notify_group_pledge();

-- تابع‌های تریگر فقط برای تریگر؛ اجرای مستقیم از سمت کاربر بسته است.
revoke all on function public.notify_seller_review() from public, anon, authenticated;
revoke all on function public.notify_group_pledge() from public, anon, authenticated;

alter publication supabase_realtime add table public.seller_reviews;
alter publication supabase_realtime add table public.group_pledges;
