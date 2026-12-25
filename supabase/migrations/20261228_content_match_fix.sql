-- بازار هوشمند · اصلاح تطبیق کالا با فایل صنعت (وزن نام و دسته بیشتر از توضیح)
-- «فرش دستباف ... رنگ گیاهی» نباید به‌خاطر واژهٔ «گیاهی» در توضیح، به صنعت «گل و گیاه» برود.

create or replace function public.sq_content_match_industry(p_name text, p_category text, p_description text)
returns int
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_title text := lower(coalesce(p_name, '') || ' ' || coalesce(p_category, ''));
  v_all text := lower(coalesce(p_name, '') || ' ' || coalesce(p_category, '') || ' ' || coalesce(p_description, ''));
  v_id int;
begin
  select i.id into v_id
  from public.sq_content_industries i
  where i.active
    and (
      select count(*) from unnest(i.keywords) k
      where v_all like '%' || lower(k) || '%'
    ) > 0
  order by (
    3 * (select count(*) from unnest(i.keywords) k where v_title like '%' || lower(k) || '%')
    + (select count(*) from unnest(i.keywords) k where v_all like '%' || lower(k) || '%')
    + case when lower(i.title_fa) <> '' and v_title like '%' || lower(i.title_fa) || '%' then 5 else 0 end
  ) desc, i.sort, i.id
  limit 1;
  if v_id is null then
    select id into v_id from public.sq_content_industries where slug = 'general';
  end if;
  return v_id;
end $$;

create or replace function public.sq_content_match_industry(p_text text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select public.sq_content_match_industry(p_text, '', '');
$$;

create or replace function public.sq_content_skill(p_code text, p_phone text, p_product uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls; v_prod public.sq_products; v_ind public.sq_content_industries;
  v_images jsonb; v_ready int; v_total int; v_caption text; v_hashtags text; v_owner text;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_prod from public.sq_products where id = p_product and stall_id = v_stall.id;
  if v_prod is null then raise exception 'کالا پیدا نشد'; end if;
  v_owner := coalesce(nullif(v_stall.owner_name, ''), v_stall.code);
  select * into v_ind from public.sq_content_industries
    where id = public.sq_content_match_industry(v_prod.name, v_prod.category, v_prod.description);
  if v_ind is null then raise exception 'فایل صنعت برای این کالا پیدا نشد'; end if;
  select count(*), count(*) filter (where status = 'ready') into v_total, v_ready
    from public.sq_content_images where industry_id = v_ind.id;
  select coalesce(jsonb_agg(x order by x->>'slot'), '[]'::jsonb) into v_images
  from (
    select jsonb_build_object(
      'id', i.id, 'slot', i.slot,
      'url', coalesce(nullif(i.public_url, ''), i.source_url),
      'ratio', i.ratio, 'width', i.width, 'height', i.height,
      'status', i.status, 'ready', i.status = 'ready'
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
    'images', v_images, 'caption', v_caption, 'hashtags', v_hashtags,
    'product', jsonb_build_object('id', v_prod.id, 'name', v_prod.name, 'category', v_prod.category, 'price', v_prod.price, 'unit', v_prod.unit),
    'pricing', jsonb_build_object(
      'generate', (select amount from public.sq_content_pricing where key = 'generate'),
      'image', (select amount from public.sq_content_pricing where key = 'image'),
      'publish', (select amount from public.sq_content_pricing where key = 'publish')
    )
  );
end $$;

create or replace function public.sq_content_order_create(
  p_code text, p_phone text, p_product uuid, p_networks text[], p_with_image boolean,
  p_caption text, p_hashtags text, p_image_url text, p_pay_method text default 'gateway',
  p_wallet_consent boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls; v_prod public.sq_products; v_nets text[]; v_ind_id int;
  v_caption text := btrim(coalesce(p_caption, '')); v_hashtags text := btrim(coalesce(p_hashtags, ''));
  v_image text := btrim(coalesce(p_image_url, '')); v_amount numeric;
  v_order public.sq_content_orders; v_wallet numeric;
  v_method text := case when p_pay_method = 'wallet' then 'wallet' else 'gateway' end;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_prod from public.sq_products where id = p_product and stall_id = v_stall.id;
  if v_prod is null then raise exception 'کالا پیدا نشد'; end if;
  v_nets := public.sq_content_check_networks(v_stall.id, p_networks, coalesce(p_with_image, false));
  if char_length(v_caption) < 10 then raise exception 'متن محتوا کوتاه است'; end if;
  v_ind_id := public.sq_content_match_industry(v_prod.name, v_prod.category, v_prod.description);
  if p_with_image and v_image = '' then
    select coalesce(nullif(i.public_url, ''), i.source_url) into v_image
    from public.sq_content_images i
    where i.industry_id = v_ind_id
    order by (i.status = 'ready') desc, i.slot limit 1;
  end if;
  if p_with_image and v_image = '' then raise exception 'برای این صنعت هنوز عکسی آماده نشده است'; end if;
  v_amount := public.sq_content_quote_amount(coalesce(p_with_image, false), coalesce(array_length(v_nets, 1), 0));

  insert into public.sq_content_orders
    (stall_id, product_id, industry_id, networks, with_image, caption, hashtags, image_url, amount, pay_method, status, quote)
  values
    (v_stall.id, v_prod.id, v_ind_id, v_nets, coalesce(p_with_image, false), left(v_caption, 2000),
     left(v_hashtags, 500), v_image, v_amount, v_method, 'awaiting_payment',
     jsonb_build_object(
       'generate', (select amount from public.sq_content_pricing where key = 'generate'),
       'image', case when coalesce(p_with_image, false) then (select amount from public.sq_content_pricing where key = 'image') else 0 end,
       'publish', coalesce(array_length(v_nets, 1), 0) * (select amount from public.sq_content_pricing where key = 'publish'),
       'networks', v_nets, 'total', v_amount))
  returning * into v_order;

  if v_method = 'wallet' then
    if not coalesce(p_wallet_consent, false) then raise exception 'برای کسر از کیف پول، اجازهٔ صریح حجره‌دار لازم است'; end if;
    insert into public.sq_content_wallets (stall_id, balance) values (v_stall.id, 0) on conflict (stall_id) do nothing;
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

grant execute on function public.sq_content_match_industry(text, text, text) to anon, authenticated;
grant execute on function public.sq_content_match_industry(text) to anon, authenticated;

-- تأیید پرداخت درگاه از سمت اپ: سفارش awaiting_payment را paid می‌کند و در صف انتشار می‌گذارد.
create or replace function public.sq_content_order_confirm_payment(p_order uuid, p_code text, p_phone text, p_payment_ref text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_stall public.sq_stalls; v_order public.sq_content_orders;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_order from public.sq_content_orders where id = p_order and stall_id = v_stall.id for update;
  if v_order is null then raise exception 'سفارش پیدا نشد'; end if;
  if v_order.status <> 'awaiting_payment' then raise exception 'این سفارش در انتظار پرداخت نیست'; end if;
  if btrim(coalesce(p_payment_ref, '')) = '' then raise exception 'کد پیگیری پرداخت خالی است'; end if;
  update public.sq_content_orders
    set status = 'paid', pay_method = 'gateway', paid_at = now(), updated_at = now(),
        payment_ref = left(p_payment_ref, 120)
    where id = p_order;
  perform public.sq_content_dispatch(p_order);
  select * into v_order from public.sq_content_orders where id = p_order;
  return jsonb_build_object('order_id', v_order.id, 'status', v_order.status, 'campaign_id', v_order.campaign_id, 'error', v_order.error);
end $$;

grant execute on function public.sq_content_order_confirm_payment(uuid, text, text, text) to anon, authenticated;
