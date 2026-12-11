-- بازار هوشمند · جست‌وجوی فارسی سمت پایگاه‌داده و صفحه‌بندی بازار
-- هدف: جست‌وجو با ایندکس trigram انجام شود و بازار به‌جای آوردن ۲۰۰ ردیف در هر بار،
-- صفحه‌به‌صفحه بیاید تا با رشد داده کند نشود.

create extension if not exists pg_trgm;

create index if not exists listings_title_trgm_idx on public.listings using gin (title gin_trgm_ops);
create index if not exists listings_description_trgm_idx on public.listings using gin (description gin_trgm_ops);
create index if not exists requests_title_trgm_idx on public.requests using gin (title gin_trgm_ops);
create index if not exists listings_active_created_idx on public.listings (status, created_at desc);

-- فقط خواندن دادهٔ عمومی است، پس تابع با دسترسی خودِ کاربر اجرا می‌شود و RLS جدول listings
-- دقیقاً همان‌طور که برای select معمولی حاکم است، اینجا هم حاکم است.
create or replace function public.search_listings(
  p_search text default '',
  p_category text default null,
  p_city text default null,
  p_sale_kind text default null,
  p_seller_type text default null,
  p_limit int default 20,
  p_offset int default 0
)
returns setof public.listings
language sql
stable
set search_path = public
as $$
  select l.*
  from public.listings l
  where l.status = 'active'
    and (p_category is null or l.category = p_category)
    and (p_city is null or l.city = p_city)
    and (p_sale_kind is null or l.sale_kind = p_sale_kind)
    and (p_seller_type is null or l.seller_type = p_seller_type)
    and (
      coalesce(btrim(p_search), '') = ''
      or l.title ilike '%' || btrim(p_search) || '%'
      or l.description ilike '%' || btrim(p_search) || '%'
      or similarity(l.title, btrim(p_search)) >= 0.05
    )
  order by
    case when coalesce(btrim(p_search), '') = '' then 0 else similarity(l.title, btrim(p_search)) end desc,
    l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 50))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke all on function public.search_listings(text, text, text, text, text, int, int) from public;
grant execute on function public.search_listings(text, text, text, text, text, int, int) to anon, authenticated, service_role;
