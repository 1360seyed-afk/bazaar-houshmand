-- بازار هوشمند · سخت‌سازی امنیت، عکس در Storage، تحویل، گزارش و انقضای خودکار
-- بعد از همهٔ migrationهای قبلی اجرا شود.

-- ---------- ۱) بستن ساخت مستقیم معامله از کلاینت ----------
-- معامله فقط از RPC start_deal_negotiation ساخته شود (که پیشنهاد اولیه هم می‌سازد).
drop policy if exists deals_insert_parties on public.deals;
revoke insert on public.deals from authenticated;

-- ---------- ۲) اعلان فقط از تریگرها ----------
drop policy if exists notifications_insert_own on public.notifications;
revoke insert on public.notifications from authenticated;

-- ---------- ۳) رزرو پیش‌فروش: لغو فقط از راه RPC ----------
revoke update on public.group_pledges from authenticated;

create or replace function public.withdraw_group_pledge(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'برای لغو رزرو وارد حساب شو.'; end if;
  update public.group_pledges set status = 'withdrawn'
  where listing_id = p_listing_id and buyer_id = auth.uid() and status = 'pledged';
end;
$$;

revoke all on function public.withdraw_group_pledge(uuid) from public, anon;
grant execute on function public.withdraw_group_pledge(uuid) to authenticated;

-- ---------- ۴) ستون‌های حساس پروفایل فقط خواندنی برای کاربر ----------
revoke update on public.profiles from authenticated;
grant update (display_name, city, seller_photo) on public.profiles to authenticated;

alter table public.profiles add column if not exists verified boolean not null default false;

-- ---------- ۵) تحویل: خریدار تأیید می‌کند؛ امتیاز بعد از تحویل ----------
alter table public.deals add column if not exists delivered_at timestamptz;

create or replace function public.confirm_delivery(p_deal_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_deal public.deals%rowtype;
  v_now timestamptz := now();
begin
  if v_user is null then raise exception 'برای تأیید تحویل وارد حساب شو.'; end if;
  select * into v_deal from public.deals where id = p_deal_id for update;
  if not found or v_deal.status <> 'accepted' or v_user <> v_deal.buyer_id then
    raise exception 'فقط خریدار یک معاملهٔ پذیرفته‌شده می‌تواند تحویل را تأیید کند.';
  end if;
  if v_deal.delivered_at is not null then return v_deal.delivered_at; end if;
  update public.deals set delivered_at = v_now where id = p_deal_id;
  insert into public.notifications (user_id, actor_id, text)
  values (v_deal.seller_id, v_user, 'خریدار تحویل کالا را تأیید کرد.');
  return v_now;
end;
$$;

revoke all on function public.confirm_delivery(uuid) from public, anon;
grant execute on function public.confirm_delivery(uuid) to authenticated;

drop policy if exists seller_reviews_insert_buyer on public.seller_reviews;
create policy seller_reviews_insert_buyer on public.seller_reviews
  for insert to authenticated
  with check (
    auth.uid() = buyer_id
    and exists (
      select 1 from public.deals d
      where d.id = deal_id and d.buyer_id = auth.uid() and d.seller_id = seller_id
        and d.status = 'accepted' and d.delivered_at is not null
    )
  );

-- ---------- ۶) گزارش تخلف ----------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users on delete cascade,
  target_type text not null check (target_type in ('listing', 'user', 'deal')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

create unique index if not exists reports_one_per_reporter_idx on public.reports (reporter_id, target_type, target_id);

alter table public.reports enable row level security;
revoke all on public.reports from anon;
grant insert on public.reports to authenticated;

drop policy if exists reports_insert_own on public.reports;
create policy reports_insert_own on public.reports
  for insert to authenticated with check (reporter_id = auth.uid());

-- ---------- ۷) عکس‌ها در Storage (به‌جای base64 در ردیف) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists listing_photos_read on storage.objects;
create policy listing_photos_read on storage.objects
  for select using (bucket_id = 'listing-photos');

drop policy if exists listing_photos_insert_own on storage.objects;
create policy listing_photos_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists listing_photos_delete_own on storage.objects;
create policy listing_photos_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- ۸) انقضای خودکار مازاد (هر ۱۵ دقیقه) ----------
-- اگر pg_cron فعال نبود، اول از Database ← Extensions فعالش کن.
create extension if not exists pg_cron;

-- اگر job قبلاً ساخته شده بود، اول بردار تا دوباره ساخته شود.
select cron.unschedule('bazaar-expire-surplus')
where exists (select 1 from cron.job where jobname = 'bazaar-expire-surplus');

select cron.schedule('bazaar-expire-surplus', '*/15 * * * *', $cron$
  update public.listings set status = 'closed'
  where sale_kind = 'surplus' and status = 'active'
    and expires_at is not null and expires_at < now();
$cron$);

-- ---------- ۹) محدودیت نرخ پیشنهاد: هر کاربر در یک ساعت حداکثر ۳۰ پیشنهاد ----------
-- auth.uid() در تریگر همان کاربر فراخوان است، پس شمارش فقط پیشنهادهای خود او را می‌گیرد.
create or replace function public.limit_offer_rate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.deal_offers o
      where o.offered_by = new.offered_by
        and o.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'تعداد پیشنهاد در یک ساعت زیاد است؛ کمی بعد دوباره امتحان کن.';
  end if;
  return new;
end;
$$;

revoke all on function public.limit_offer_rate() from public, anon, authenticated;

drop trigger if exists deal_offers_rate_limit on public.deal_offers;
create trigger deal_offers_rate_limit
  before insert on public.deal_offers
  for each row execute function public.limit_offer_rate();

-- ---------- ۱۰) جست‌وجوی متنی ----------
alter table public.listings add column if not exists search_text tsvector
  generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(category, '') || ' ' || coalesce(city, ''))
  ) stored;

create index if not exists listings_search_idx on public.listings using gin (search_text);
