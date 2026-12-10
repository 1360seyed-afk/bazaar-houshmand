-- بازار هوشمند · چانه‌زنی، پیشنهاد متقابل و اعمال تخفیف در معامله

create table if not exists public.deal_offers (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  offered_by uuid not null references auth.users(id) on delete cascade,
  unit_price numeric not null check (unit_price >= 0),
  quantity numeric not null check (quantity > 0),
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'countered')),
  created_at timestamptz not null default now()
);

create index if not exists deal_offers_deal_created_idx on public.deal_offers (deal_id, created_at);
create unique index if not exists deal_offers_one_pending_per_deal_idx on public.deal_offers (deal_id) where status = 'pending';

alter table public.deal_offers enable row level security;
revoke all on public.deal_offers from anon;
grant select on public.deal_offers to authenticated;

drop policy if exists deal_offers_read_parties on public.deal_offers;
create policy deal_offers_read_parties on public.deal_offers
  for select to authenticated
  using (exists (
    select 1 from public.deals d
    where d.id = deal_id and (auth.uid() = d.seller_id or auth.uid() = d.buyer_id)
  ));

drop trigger if exists deals_notify on public.deals;

create or replace function public.notify_deal_offer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller uuid;
  v_buyer uuid;
  v_title text;
  v_recipient uuid;
  v_summary text;
begin
  select d.seller_id, d.buyer_id, coalesce(l.title, r.title, 'معامله')
    into v_seller, v_buyer, v_title
  from public.deals d
  left join public.listings l on l.id = d.listing_id
  left join public.requests r on r.id = d.request_id
  where d.id = new.deal_id;

  v_recipient := case when new.offered_by = v_seller then v_buyer else v_seller end;
  v_summary := case when new.status = 'pending' then 'پیشنهاد قیمت تازه برای «' || v_title || '» دریافت کردی: '
                    else 'پیشنهاد قیمت برای «' || v_title || '» ثبت شد: ' end
    || to_char(new.unit_price, 'FM999,999,999,999') || ' تومان برای هر واحد.';
  if nullif(btrim(new.message), '') is not null then
    v_summary := v_summary || ' ' || left(btrim(new.message), 180);
  end if;
  insert into public.notifications (user_id, actor_id, text)
  values (v_recipient, new.offered_by, v_summary);
  return new;
end;
$$;

create trigger deal_offers_notify
  after insert on public.deal_offers
  for each row execute function public.notify_deal_offer();

create or replace function public.start_deal_negotiation(
  p_listing_id uuid,
  p_request_id uuid,
  p_unit_price numeric,
  p_quantity numeric,
  p_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_listing public.listings%rowtype;
  v_request public.requests%rowtype;
  v_seller uuid;
  v_buyer uuid;
  v_deal_id uuid;
begin
  if v_user is null then raise exception 'برای ارسال پیشنهاد وارد حساب شو.'; end if;
  if p_listing_id is null and p_request_id is null then raise exception 'کالا یا درخواست خرید باید مشخص باشد.'; end if;
  if p_unit_price is null or p_unit_price < 0 or p_quantity is null or p_quantity <= 0 then
    raise exception 'قیمت و مقدار پیشنهاد درست نیست.';
  end if;

  if p_listing_id is not null then
    select * into v_listing from public.listings where id = p_listing_id and status = 'active';
    if not found then raise exception 'این کالا دیگر برای معامله فعال نیست.'; end if;
  end if;
  if p_request_id is not null then
    select * into v_request from public.requests where id = p_request_id and status = 'active';
    if not found then raise exception 'این درخواست خرید دیگر فعال نیست.'; end if;
  end if;

  v_seller := coalesce(v_listing.owner_id, v_user);
  v_buyer := coalesce(v_request.buyer_id, v_user);
  if v_seller = v_buyer then raise exception 'نمی‌توانی با خودت معامله کنی.'; end if;
  if v_user <> v_seller and v_user <> v_buyer then raise exception 'فقط یکی از طرفین می‌تواند پیشنهاد معامله بفرستد.'; end if;

  if p_listing_id is not null and (p_quantity > v_listing.quantity or (v_listing.min_order is not null and p_quantity < v_listing.min_order)) then
    raise exception 'مقدار باید در محدودهٔ موجودی و حداقل سفارش باشد.';
  end if;
  if p_request_id is not null and p_quantity > v_request.quantity then
    raise exception 'مقدار پیشنهاد از مقدار درخواست‌شده بیشتر است.';
  end if;
  if p_listing_id is not null and p_request_id is not null
     and (v_listing.category <> v_request.category or v_listing.unit <> v_request.unit) then
    raise exception 'کالا و درخواست باید دسته‌بندی و واحد یکسان داشته باشند.';
  end if;

  insert into public.deals (listing_id, request_id, seller_id, buyer_id, unit_price, quantity, status)
  values (p_listing_id, p_request_id, v_seller, v_buyer, p_unit_price, p_quantity, 'proposed')
  returning id into v_deal_id;

  insert into public.deal_offers (deal_id, offered_by, unit_price, quantity, message)
  values (v_deal_id, v_user, p_unit_price, p_quantity, left(coalesce(btrim(p_message), ''), 500));
  return v_deal_id;
end;
$$;

create or replace function public.counter_deal_offer(
  p_deal_id uuid,
  p_unit_price numeric,
  p_quantity numeric,
  p_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_deal public.deals%rowtype;
  v_offer public.deal_offers%rowtype;
  v_listing public.listings%rowtype;
  v_request public.requests%rowtype;
  v_offer_id uuid;
begin
  if v_user is null then raise exception 'برای پاسخ به پیشنهاد وارد حساب شو.'; end if;
  if p_unit_price is null or p_unit_price < 0 or p_quantity is null or p_quantity <= 0 then
    raise exception 'قیمت و مقدار پیشنهاد درست نیست.';
  end if;
  select * into v_deal from public.deals where id = p_deal_id for update;
  if not found then raise exception 'این معامله پیدا نشد.'; end if;
  if v_deal.status <> 'proposed' or v_user not in (v_deal.seller_id, v_deal.buyer_id) then
    raise exception 'این معامله دیگر قابل مذاکره نیست.';
  end if;
  select * into v_offer from public.deal_offers where deal_id = p_deal_id and status = 'pending' for update;
  if not found then raise exception 'پیشنهاد فعالی برای پاسخ وجود ندارد.'; end if;
  if v_offer.offered_by = v_user then raise exception 'برای ارسال پیشنهاد متقابل باید منتظر پاسخ طرف مقابل بمانی.'; end if;

  if v_deal.listing_id is not null then
    select * into v_listing from public.listings where id = v_deal.listing_id;
    if p_quantity > v_listing.quantity or (v_listing.min_order is not null and p_quantity < v_listing.min_order) then
      raise exception 'مقدار باید در محدودهٔ موجودی و حداقل سفارش باشد.';
    end if;
  end if;
  if v_deal.request_id is not null then
    select * into v_request from public.requests where id = v_deal.request_id;
    if p_quantity > v_request.quantity then raise exception 'مقدار پیشنهاد از مقدار درخواست‌شده بیشتر است.'; end if;
  end if;

  update public.deal_offers set status = 'countered' where id = v_offer.id;
  insert into public.deal_offers (deal_id, offered_by, unit_price, quantity, message)
  values (p_deal_id, v_user, p_unit_price, p_quantity, left(coalesce(btrim(p_message), ''), 500))
  returning id into v_offer_id;
  update public.deals set unit_price = p_unit_price, quantity = p_quantity where id = p_deal_id;
  return v_offer_id;
end;
$$;

create or replace function public.accept_deal_offer(p_deal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_deal public.deals%rowtype;
  v_offer public.deal_offers%rowtype;
  v_title text;
begin
  if v_user is null then raise exception 'برای پذیرش پیشنهاد وارد حساب شو.'; end if;
  select * into v_deal from public.deals where id = p_deal_id for update;
  if not found or v_deal.status <> 'proposed' or v_user not in (v_deal.seller_id, v_deal.buyer_id) then
    raise exception 'این پیشنهاد دیگر قابل پذیرش نیست.';
  end if;
  select * into v_offer from public.deal_offers where deal_id = p_deal_id and status = 'pending' for update;
  if not found then raise exception 'پیشنهاد فعالی برای پذیرش وجود ندارد.'; end if;
  if v_offer.offered_by = v_user then raise exception 'نمی‌توانی پیشنهاد خودت را بپذیری؛ طرف مقابل باید پاسخ دهد.'; end if;

  update public.deal_offers set status = 'accepted' where id = v_offer.id;
  update public.deals set status = 'accepted', unit_price = v_offer.unit_price, quantity = v_offer.quantity where id = p_deal_id;
  select coalesce(l.title, r.title, 'معامله') into v_title
  from public.deals d
  left join public.listings l on l.id = d.listing_id
  left join public.requests r on r.id = d.request_id
  where d.id = p_deal_id;
  insert into public.notifications (user_id, actor_id, text)
  values
    (v_deal.seller_id, v_user, 'پیشنهاد نهایی «' || v_title || '» پذیرفته شد؛ توافق ثبت شد اما پرداخت آنلاین هنوز فعال نیست.'),
    (v_deal.buyer_id, v_user, 'پیشنهاد نهایی «' || v_title || '» پذیرفته شد؛ توافق ثبت شد اما پرداخت آنلاین هنوز فعال نیست.');
  return p_deal_id;
end;
$$;

create or replace function public.reject_deal_offer(p_deal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_deal public.deals%rowtype;
  v_offer public.deal_offers%rowtype;
  v_title text;
begin
  if v_user is null then raise exception 'برای پاسخ به پیشنهاد وارد حساب شو.'; end if;
  select * into v_deal from public.deals where id = p_deal_id for update;
  if not found or v_deal.status <> 'proposed' or v_user not in (v_deal.seller_id, v_deal.buyer_id) then
    raise exception 'این پیشنهاد دیگر قابل رد نیست.';
  end if;
  select * into v_offer from public.deal_offers where deal_id = p_deal_id and status = 'pending' for update;
  if not found then raise exception 'پیشنهاد فعالی برای پاسخ وجود ندارد.'; end if;
  if v_offer.offered_by = v_user then raise exception 'فقط دریافت‌کننده می‌تواند پیشنهاد را رد کند.'; end if;

  update public.deal_offers set status = 'rejected' where id = v_offer.id;
  update public.deals set status = 'cancelled' where id = p_deal_id;
  select coalesce(l.title, r.title, 'معامله') into v_title
  from public.deals d
  left join public.listings l on l.id = d.listing_id
  left join public.requests r on r.id = d.request_id
  where d.id = p_deal_id;
  insert into public.notifications (user_id, actor_id, text)
  values
    (v_deal.seller_id, v_user, 'پیشنهاد معاملهٔ «' || v_title || '» رد شد.'),
    (v_deal.buyer_id, v_user, 'پیشنهاد معاملهٔ «' || v_title || '» رد شد.');
  return p_deal_id;
end;
$$;

revoke all on function public.start_deal_negotiation(uuid, uuid, numeric, numeric, text) from public, anon;
revoke all on function public.counter_deal_offer(uuid, numeric, numeric, text) from public, anon;
revoke all on function public.accept_deal_offer(uuid) from public, anon;
revoke all on function public.reject_deal_offer(uuid) from public, anon;
grant execute on function public.start_deal_negotiation(uuid, uuid, numeric, numeric, text) to authenticated;
grant execute on function public.counter_deal_offer(uuid, numeric, numeric, text) to authenticated;
grant execute on function public.accept_deal_offer(uuid) to authenticated;
grant execute on function public.reject_deal_offer(uuid) to authenticated;

alter publication supabase_realtime add table public.deals;
alter publication supabase_realtime add table public.deal_offers;
