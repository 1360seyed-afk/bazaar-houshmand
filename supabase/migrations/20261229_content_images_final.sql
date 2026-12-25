-- بازار هوشمند سرقفلی‌دار · تکمیل کتابخانهٔ عکس و تنظیم نهایی اندازه و زمان‌بندی
-- ۱) تابع فهرست کامل عکس‌های یک صنعت (تا ۱۰۰ عکس ۹:۱۶ با انتخاب حجره‌دار)
-- ۲) اندازهٔ عکس‌های ۹:۱۶ به ۳۶۰×۶۴۰ (حجم کمتر در باکت و همچنان نسبت ۹:۱۶)
-- ۳) کرون پرکردن باکت هر ۲ دقیقه با ۸۰ عکس

create or replace function public.sq_content_industry_images(p_industry int, p_limit int default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ind public.sq_content_industries;
  v_out jsonb;
begin
  select * into v_ind from public.sq_content_industries where id = p_industry and active;
  if v_ind is null then raise exception 'صنعت پیدا نشد'; end if;
  select coalesce(jsonb_agg(x order by x->>'slot'), '[]'::jsonb) into v_out
  from (
    select jsonb_build_object(
      'id', i.id, 'slot', i.slot,
      'url', coalesce(nullif(i.public_url, ''), i.source_url),
      'ratio', i.ratio, 'width', i.width, 'height', i.height,
      'status', i.status, 'ready', i.status = 'ready'
    ) as x
    from public.sq_content_images i
    where i.industry_id = p_industry
    order by (i.status = 'ready') desc, i.slot
    limit greatest(1, least(coalesce(p_limit, 100), 100))
  ) t;
  return jsonb_build_object(
    'industry', jsonb_build_object('id', v_ind.id, 'slug', v_ind.slug, 'title_fa', v_ind.title_fa, 'sector', v_ind.sector, 'file', 'industries/' || v_ind.sector || '/' || v_ind.slug),
    'target', v_ind.image_target,
    'images', v_out
  );
end $$;

grant execute on function public.sq_content_industry_images(int, int) to anon, authenticated;

alter table public.sq_content_images alter column width set default 360;
alter table public.sq_content_images alter column height set default 640;
update public.sq_content_images
  set width = 360, height = 640,
      source_url = regexp_replace(source_url, '/540/960$', '/360/640')
  where source_url like '%/540/960';

create or replace function public.sq_content_seed_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.sq_content_images (industry_id, slot, width, height, storage_path, source_url, prompt)
  select new.id, g, 360, 640,
         'industries/' || new.sector || '/' || new.slug || '/' || lpad(g::text, 3, '0') || '.jpg',
         'https://picsum.photos/seed/' || new.slug || '-' || g || '/360/640',
         'photorealistic ' || coalesce(nullif(new.title_en, ''), new.slug) || ' product photo, shot ' || g ||
           ', vertical 9:16, warm natural light, no text, no watermark, no logo'
  from generate_series(1, new.image_target) g
  on conflict (industry_id, slot) do nothing;
  return new;
end $$;

do $$
begin
  perform cron.unschedule('content-images-fill');
exception when others then
  null;
end $$;
select cron.schedule('content-images-fill', '*/2 * * * *', $cron$
  select net.http_post(
    url := 'https://ttvappzrovxxmkrckmkz.supabase.co/functions/v1/content-images',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-key', (select value from public.sq_server_config where key = 'worker_key')),
    body := '{"limit": 80}'::jsonb
  ) as invoke;
$cron$);
