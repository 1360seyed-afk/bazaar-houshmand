-- بازار هوشمند · اعلان بسته‌شدن آگهی و یادآوری برداشت
-- بستن آگهی‌های مازادِ تاریخ‌گذشته در مهاجرت 20261214_security_storage_delivery.sql
-- با job پانزده‌دقیقه‌ای انجام می‌شود؛ این فایل همان کار را تکرار نمی‌کند و فقط:
-- ۱) مالک را از بسته‌شدن آگهی‌اش باخبر می‌کند،
-- ۲) روزی یک‌بار پیش‌فروش‌های رسیده را به فروشنده و خریداران رزرو یادآوری می‌کند.
-- اجرای دوبارهٔ مهاجرت خطا نمی‌دهد.

alter table public.listings add column if not exists harvest_reminded_at timestamptz;

-- ---------- ۱) اعلان بسته‌شدن آگهی (هر جا بسته شود: job یا خود فروشنده) ----------
create or replace function public.notify_listing_closed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'closed' and old.status = 'active' then
    insert into public.notifications (user_id, text)
    values (new.owner_id,
      'آگهی «' || new.title || '» بسته شد و دیگر در بازار دیده نمی‌شود؛ اگر موجودی داری، دوباره ثبتش کن.');
  end if;
  return new;
end;
$$;

drop trigger if exists listings_notify_closed on public.listings;
create trigger listings_notify_closed
  after update of status on public.listings
  for each row execute function public.notify_listing_closed();

-- ---------- ۲) یادآوری برداشت به فروشنده و خریداران رزرو ----------
create or replace function public.remind_harvest_ready()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing record;
  v_count int := 0;
begin
  for v_listing in
    select l.id, l.owner_id, l.title
    from public.listings l
    where l.status = 'active'
      and l.sale_kind = 'preharvest'
      and l.available_from is not null
      and l.available_from <= current_date
      and l.harvest_reminded_at is null
    for update
  loop
    insert into public.notifications (user_id, text)
    select p.buyer_id,
           'برداشت «' || v_listing.title || '» آماده شد؛ برای هماهنگی مقدار، قیمت و تحویل با فروشنده جمع کن.'
    from public.group_pledges p
    where p.listing_id = v_listing.id and p.status = 'pledged';

    insert into public.notifications (user_id, text)
    values (v_listing.owner_id, 'تاریخ برداشت «' || v_listing.title || '» رسید؛ با خریداران رزرو هماهنگ کن.');

    update public.listings set harvest_reminded_at = now() where id = v_listing.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- تابع تریگر و تابع زمان‌بندی فقط از تریگر و زمان‌بند صدا زده می‌شوند، نه از سمت کاربر.
revoke all on function public.notify_listing_closed() from public, anon, authenticated;
revoke all on function public.remind_harvest_ready() from public, anon, authenticated;
grant execute on function public.remind_harvest_ready() to service_role;

-- pg_cron در بعضی پروژه‌ها تا از داشبورد (Database ← Extensions) فعال نشود نصب نمی‌شود؛
-- در آن صورت مهاجرت نباید شکست بخورد و فقط پیام می‌دهد.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      execute 'create extension if not exists pg_cron';
    exception when others then
      raise notice 'pg_cron نصب نشد (%): بعد از فعال‌کردن Database ← Extensions این مهاجرت را دوباره اجرا کن.', sqlerrm;
    end;
  end if;

  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'یادآوری برداشت زمان‌بندی نشد؛ pg_cron فعال نیست.';
    return;
  end if;

  begin
    perform cron.unschedule('remind-harvest-ready');
  exception when others then
    null;
  end;

  perform cron.schedule('remind-harvest-ready', '15 3 * * *', 'select public.remind_harvest_ready();');
end;
$$;
