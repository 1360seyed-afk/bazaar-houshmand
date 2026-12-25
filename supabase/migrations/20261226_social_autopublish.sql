-- بازار هوشمند سرقفلی‌دار · انتشار خودکار در شبکه‌های اجتماعی با اجازهٔ مالک حجره
-- این مهاجرت روی جدول‌های sq_* (اپ سرقفلی‌دار) در همان پروژهٔ Supabase ساخته می‌شود:
--   sq_publish_terms     متن شرایط انتشار (نسخه‌دار؛ کاربر هنگام دادن اجازه آن را می‌پذیرد)
--   sq_publish_rules     قوانین و سقف هر شبکه (اینستاگرام، تلگرام، واتس‌اپ، بله، ایتا)
--   sq_publish_consents  اجازهٔ صریح مالک حجره برای هر شبکه (قابل لغو)
--   sq_autopublish       زمان‌بندی انتشار خودکار هر حجره
--   sq_publish_events    دفتر رویدادها (ثبت اجازه، لغو، صف، ارسال، خطا)
--
-- توابع:
--   sq_publish_consent_active   بررسی اجازهٔ فعال
--   sq_owner_consents           فهرست شبکه‌ها + وضعیت اجازه + قوانین (برای رابط کاربر)
--   sq_owner_grant_consent      ثبت اجازهٔ مالک برای چند شبکه (با پذیرش نسخهٔ شرایط)
--   sq_owner_revoke_consent     لغو اجازه + لغو کارهای در صف همان شبکه
--   sq_owner_autopublish        خواندن زمان‌بندی انتشار خودکار
--   sq_set_autopublish          روشن/خاموش کردن انتشار خودکار (فقط با اجازهٔ فعال)
--   sq_queue_campaign_jobs      صف کردن کارها؛ فقط شبکه‌های دارای اجازه و حساب ثبت‌شده
--   sq_pay_campaign             نسخهٔ اصلاح‌شده: پیش از صف کردن، اجازه را بررسی می‌کند
--   sq_due_autopublish          اجرای زمان‌بندی‌شده با pg_cron (هر ۱۵ دقیقه)
--
-- اصل: بدون اجازهٔ ثبت‌شده و فعال مالک، هیچ کاری در صف انتشار قرار نمی‌گیرد؛
-- کارگر انتشار (publish-worker) هم پیش از ارسال دوباره اجازه را بررسی می‌کند.

-- ۱) شرایط انتشار (نسخه‌دار)
create table if not exists public.sq_publish_terms (
  version text primary key,
  title text not null,
  body text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.sq_publish_terms (version, title, body, is_active) values (
  'v1',
  'شرایط انتشار خودکار در شبکه‌های اجتماعی',
  '۱) این اجازه فقط برای انتشار محتوای حجرهٔ خودم (نام کالا، قیمت، موجودی و لینک حجره) در شبکه‌هایی است که انتخاب می‌کنم.
۲) محتوا به‌صورت خودکار از کالاهای فعال حجره ساخته می‌شود و در زمان‌بندی‌ای که خودم تعیین می‌کنم منتشر می‌شود؛ هر لحظه می‌توانم آن را متوقف کنم.
۳) این اجازه را هر لحظه می‌توانم لغو کنم؛ با لغو، کارهای در صف آن شبکه لغو می‌شود و دیگر چیزی در آن شبکه منتشر نمی‌شود.
۴) قوانین هر شبکه را می‌پذیرم: تلگرام، بله و ایتا فقط از طریق ربات رسمی و در کانال یا گروهی که مدیرش هستم؛ اینستاگرام فقط با حساب تجاری یا سازندهٔ متصل به صفحهٔ فیسبوک از طریق Graph API؛ واتس‌اپ فقط با WhatsApp Business و قالب پیام تأییدشده و برای شماره‌هایی که رضایت داده‌اند.
۵) هیچ پیام مستقیم انبوه، پسند خودکار، فالو خودکار یا ارسال به افرادی که رضایت ندارند انجام نمی‌شود.
۶) محتوای خلاف قوانین (کالای ممنوعه، ادعای دروغ، قیمت گمراه‌کننده) منتشر نمی‌شود و پلتفرم می‌تواند آن را رد کند.
۷) صحت قیمت و موجودی کالا با فروشنده است و اگر کالا فروخته شد یا غیرفعال شد، پیش از انتشار از فهرست حذف می‌شود.
۸) این اجازه، اجازهٔ دسترسی به رمز حساب من نیست؛ اتصال از طریق ربات یا توکن رسمی خود پلتفرم انجام می‌شود و توکن‌ها روی سرور نگه‌داری می‌شوند.',
  true
) on conflict (version) do nothing;

-- ۲) قوانین و سقف هر شبکه
create table if not exists public.sq_publish_rules (
  network text primary key check (network in ('instagram', 'telegram', 'whatsapp', 'bale', 'eitaa')),
  label text not null,
  caption_max int not null default 1000,
  hashtags_max int not null default 20,
  daily_cap int not null default 3,
  min_gap_hours int not null default 2,
  needs_media boolean not null default false,
  auto_allowed boolean not null default true,
  terms_text text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.sq_publish_rules (network, label, caption_max, hashtags_max, daily_cap, min_gap_hours, needs_media, auto_allowed, terms_text) values
  ('instagram', 'اینستاگرام', 2200, 30, 3, 4, true, true,
   'انتشار خودکار فقط روی حساب تجاری یا سازندهٔ متصل به صفحهٔ فیسبوک و از طریق Graph API با مجوز instagram_content_publish انجام می‌شود؛ پست باید عکس عمومی (https) داشته باشد؛ پیام مستقیم خودکار، پسند و فالو خودکار ممنوع است؛ سقف رسمی متا ۲۵ پست در ۲۴ ساعت است و سقف ما کمتر.'),
  ('telegram', 'تلگرام', 4096, 20, 5, 2, false, true,
   'ارسال فقط از طریق Bot API رسمی تلگرام و در کانالی که ربات مدیر آن است؛ متن حداکثر ۴۰۹۶ نویسه و زیرنویس عکس حداکثر ۱۰۲۴ نویسه؛ ارسال انبوه یا پیام خصوصی به کاربران بدون درخواست خودشان ممنوع است.'),
  ('whatsapp', 'واتس‌اپ', 1000, 5, 2, 12, false, true,
   'ارسال فقط با WhatsApp Business Cloud API و قالب پیام (template) تأییدشدهٔ متا؛ گیرنده باید قبلاً رضایت (opt-in) داده باشد و می‌تواند هر زمان لغو کند؛ پیام تبلیغاتی بدون قالب و رضایت ممنوع است؛ ارسال انبوه از حساب شخصی خلاف قوانین واتس‌اپ است.'),
  ('bale', 'بله', 4096, 20, 5, 2, false, true,
   'ارسال فقط از طریق Bot API رسمی بله (tapi.bale.ai) و در کانال یا گروهی که ربات مدیر آن است؛ محتوای خلاف قوانین پیام‌رسان ممنوع است.'),
  ('eitaa', 'ایتا', 4096, 20, 5, 2, false, true,
   'ارسال فقط از طریق سرویس ایتایار (eitaayar.ir) و در کانالی که ربات یا حساب ارسال‌کننده مدیر آن است؛ ارسال انبوه یا تبلیغات ناخواسته ممنوع است.')
on conflict (network) do update set
  label = excluded.label,
  caption_max = excluded.caption_max,
  hashtags_max = excluded.hashtags_max,
  daily_cap = excluded.daily_cap,
  min_gap_hours = excluded.min_gap_hours,
  needs_media = excluded.needs_media,
  auto_allowed = excluded.auto_allowed,
  terms_text = excluded.terms_text,
  updated_at = now();

-- ۳) اجازهٔ مالک حجره برای هر شبکه
create table if not exists public.sq_publish_consents (
  stall_id int not null references public.sq_stalls (id) on delete cascade,
  network text not null references public.sq_publish_rules (network),
  granted boolean not null default false,
  terms_version text not null default 'v1',
  accepted_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (stall_id, network)
);

-- ۴) زمان‌بندی انتشار خودکار
create table if not exists public.sq_autopublish (
  stall_id int primary key references public.sq_stalls (id) on delete cascade,
  enabled boolean not null default false,
  networks text[] not null default '{}',
  with_image boolean not null default true,
  every_hours int not null default 24 check (every_hours between 6 and 168),
  quiet_from int not null default 23 check (quiet_from between 0 and 23),
  quiet_to int not null default 8 check (quiet_to between 0 and 23),
  last_run_at timestamptz,
  next_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ۵) دفتر رویدادها
create table if not exists public.sq_publish_events (
  id bigint generated by default as identity primary key,
  stall_id int,
  campaign_id uuid,
  network text not null default '',
  event text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists sq_publish_events_stall_idx on public.sq_publish_events (stall_id, created_at desc);
create index if not exists sq_publish_jobs_stall_network_idx on public.sq_publish_jobs (stall_id, network, created_at desc);

-- امنیت: این جدول‌ها فقط از راه توابع security definer خوانده/نوشته می‌شوند
alter table public.sq_publish_terms enable row level security;
alter table public.sq_publish_rules enable row level security;
alter table public.sq_publish_consents enable row level security;
alter table public.sq_autopublish enable row level security;
alter table public.sq_publish_events enable row level security;

revoke all on public.sq_publish_consents from anon, authenticated;
revoke all on public.sq_autopublish from anon, authenticated;
revoke all on public.sq_publish_events from anon, authenticated;

-- شرایط و قوانین برای نمایش در رابط کاربر عمومی است (فقط خواندن)
grant select on public.sq_publish_terms to anon, authenticated;
grant select on public.sq_publish_rules to anon, authenticated;
drop policy if exists sq_publish_terms_read on public.sq_publish_terms;
create policy sq_publish_terms_read on public.sq_publish_terms for select using (true);
drop policy if exists sq_publish_rules_read on public.sq_publish_rules;
create policy sq_publish_rules_read on public.sq_publish_rules for select using (true);

-- ۶) آیا برای این حجره و این شبکه اجازهٔ فعال هست؟
create or replace function public.sq_publish_consent_active(p_stall_id int, p_network text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sq_publish_consents c
    where c.stall_id = p_stall_id and c.network = p_network
      and c.granted and c.revoked_at is null
  );
$$;

-- ۷) فهرست شبکه‌ها + وضعیت اجازه + قوانین (برای رابط کاربر)
create or replace function public.sq_owner_consents(p_code text, p_phone text)
returns table (
  network text,
  label text,
  granted boolean,
  accepted_at timestamptz,
  revoked_at timestamptz,
  terms_version text,
  caption_max int,
  hashtags_max int,
  daily_cap int,
  min_gap_hours int,
  needs_media boolean,
  auto_allowed boolean,
  terms_text text
)
language plpgsql
security definer
set search_path = public
as $$
declare v_stall public.sq_stalls;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  return query
    select r.network,
           r.label,
           coalesce(c.granted, false),
           c.accepted_at,
           c.revoked_at,
           coalesce(c.terms_version, ''),
           r.caption_max,
           r.hashtags_max,
           r.daily_cap,
           r.min_gap_hours,
           r.needs_media,
           r.auto_allowed,
           r.terms_text
    from public.sq_publish_rules r
    left join public.sq_publish_consents c
      on c.stall_id = v_stall.id and c.network = r.network
    order by case r.network
      when 'instagram' then 1
      when 'telegram' then 2
      when 'whatsapp' then 3
      when 'bale' then 4
      when 'eitaa' then 5
      else 9
    end;
end $$;

-- ۸) ثبت اجازهٔ مالک برای چند شبکه (با پذیرش نسخهٔ فعال شرایط)
create or replace function public.sq_owner_grant_consent(
  p_code text,
  p_phone text,
  p_networks text[],
  p_terms_version text default 'v1'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_terms text;
  v_net text;
  v_granted text[] := '{}';
  v_skipped text[] := '{}';
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select version into v_terms from public.sq_publish_terms
    where version = p_terms_version and is_active;
  if v_terms is null then
    raise exception 'نسخهٔ شرایط انتشار پیدا نشد یا فعال نیست';
  end if;
  foreach v_net in array coalesce(p_networks, '{}') loop
    if not exists (select 1 from public.sq_publish_rules where network = v_net and auto_allowed) then
      v_skipped := array_append(v_skipped, v_net);
      continue;
    end if;
    insert into public.sq_publish_consents (stall_id, network, granted, terms_version, accepted_at, revoked_at, updated_at)
      values (v_stall.id, v_net, true, v_terms, now(), null, now())
    on conflict (stall_id, network) do update set
      granted = true,
      terms_version = excluded.terms_version,
      accepted_at = now(),
      revoked_at = null,
      updated_at = now();
    v_granted := array_append(v_granted, v_net);
    insert into public.sq_publish_events (stall_id, network, event, detail)
      values (v_stall.id, v_net, 'consent_granted', 'terms ' || v_terms);
  end loop;
  return jsonb_build_object('granted', to_jsonb(v_granted), 'skipped', to_jsonb(v_skipped));
end $$;

-- ۹) لغو اجازه: کارهای در صف همان شبکه هم لغو می‌شوند
create or replace function public.sq_owner_revoke_consent(p_code text, p_phone text, p_network text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_cancelled int := 0;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  update public.sq_publish_consents
    set granted = false, revoked_at = now(), updated_at = now()
    where stall_id = v_stall.id and network = p_network;
  if not found then
    raise exception 'برای این شبکه اجازه‌ای ثبت نشده است';
  end if;
  update public.sq_publish_jobs
    set status = 'cancelled', error = 'اجازهٔ انتشار مالک لغو شد'
    where stall_id = v_stall.id and network = p_network and status = 'queued';
  get diagnostics v_cancelled = row_count;
  update public.sq_autopublish
    set networks = array_remove(networks, p_network), updated_at = now()
    where stall_id = v_stall.id;
  insert into public.sq_publish_events (stall_id, network, event, detail)
    values (v_stall.id, p_network, 'consent_revoked', 'cancelled ' || v_cancelled || ' queued jobs');
  return jsonb_build_object('revoked', p_network, 'cancelled_jobs', v_cancelled);
end $$;

-- ۱۰) خواندن زمان‌بندی انتشار خودکار
create or replace function public.sq_owner_autopublish(p_code text, p_phone text)
returns public.sq_autopublish
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_row public.sq_autopublish;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_row from public.sq_autopublish where stall_id = v_stall.id;
  if v_row is null then
    return row(
      v_stall.id, false, '{}'::text[], true, 24, 23, 8,
      null::timestamptz, null::timestamptz, now(), now()
    )::public.sq_autopublish;
  end if;
  return v_row;
end $$;

-- ۱۱) روشن/خاموش کردن انتشار خودکار؛ هر شبکه باید اجازهٔ فعال داشته باشد
create or replace function public.sq_set_autopublish(
  p_code text,
  p_phone text,
  p_enabled boolean,
  p_networks text[],
  p_with_image boolean default true,
  p_every_hours int default 24,
  p_quiet_from int default 23,
  p_quiet_to int default 8
)
returns public.sq_autopublish
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_net text;
  v_nets text[] := '{}';
  v_row public.sq_autopublish;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  if coalesce(p_enabled, false) then
    foreach v_net in array coalesce(p_networks, '{}') loop
      if not exists (select 1 from public.sq_publish_rules where network = v_net and auto_allowed) then
        raise exception 'شبکهٔ «%» برای انتشار خودکار پشتیبانی نمی‌شود', v_net;
      end if;
      if not public.sq_publish_consent_active(v_stall.id, v_net) then
        raise exception 'برای شبکهٔ «%» اول اجازهٔ انتشار را ثبت کنید', v_net;
      end if;
      v_nets := array_append(v_nets, v_net);
    end loop;
    if coalesce(array_length(v_nets, 1), 0) = 0 then
      raise exception 'برای انتشار خودکار، دست‌کم یک شبکه انتخاب کنید';
    end if;
    if p_every_hours is null or p_every_hours < 6 or p_every_hours > 168 then
      raise exception 'فاصلهٔ انتشار باید بین ۶ تا ۱۶۸ ساعت باشد';
    end if;
  end if;
  insert into public.sq_autopublish
    (stall_id, enabled, networks, with_image, every_hours, quiet_from, quiet_to, next_run_at, updated_at)
  values
    (v_stall.id, coalesce(p_enabled, false), coalesce(v_nets, '{}'), coalesce(p_with_image, true),
     coalesce(p_every_hours, 24), coalesce(p_quiet_from, 23), coalesce(p_quiet_to, 8),
     case when coalesce(p_enabled, false) then now() + interval '10 minutes' else null end, now())
  on conflict (stall_id) do update set
    enabled = excluded.enabled,
    networks = excluded.networks,
    with_image = excluded.with_image,
    every_hours = excluded.every_hours,
    quiet_from = excluded.quiet_from,
    quiet_to = excluded.quiet_to,
    next_run_at = case when excluded.enabled
      then coalesce(public.sq_autopublish.next_run_at, now() + interval '10 minutes')
      else null end,
    updated_at = now()
  returning * into v_row;
  insert into public.sq_publish_events (stall_id, event, detail)
    values (v_stall.id,
      case when coalesce(p_enabled, false) then 'autopublish_enabled' else 'autopublish_disabled' end,
      array_to_string(v_nets, ','));
  return v_row;
end $$;

-- ۱۲) صف کردن کارهای یک محتوا: فقط شبکه‌های دارای اجازه + حساب ثبت‌شده + رسانهٔ لازم
create or replace function public.sq_queue_campaign_jobs(p_campaign_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.sq_campaigns;
  v_link public.sq_social_links;
  v_rules public.sq_publish_rules;
  v_net text;
  v_queued int := 0;
  v_caption text;
begin
  select * into v_c from public.sq_campaigns where id = p_campaign_id;
  if v_c is null then return 0; end if;
  v_caption := concat_ws(E'\n', v_c.caption, nullif(v_c.hashtags, ''));
  foreach v_net in array v_c.networks loop
    if not public.sq_publish_consent_active(v_c.stall_id, v_net) then
      insert into public.sq_publish_events (stall_id, campaign_id, network, event, detail)
        values (v_c.stall_id, v_c.id, v_net, 'skipped_no_consent', 'اجازهٔ انتشار مالک برای این شبکه ثبت نشده است');
      continue;
    end if;
    select * into v_rules from public.sq_publish_rules where network = v_net;
    if v_rules is null or not v_rules.auto_allowed then
      insert into public.sq_publish_events (stall_id, campaign_id, network, event, detail)
        values (v_c.stall_id, v_c.id, v_net, 'skipped_rule', 'این شبکه برای انتشار خودکار مجاز نیست');
      continue;
    end if;
    if v_rules.needs_media and coalesce(v_c.image_path, '') = '' then
      insert into public.sq_publish_events (stall_id, campaign_id, network, event, detail)
        values (v_c.stall_id, v_c.id, v_net, 'skipped_needs_media', 'این شبکه بدون عکس منتشر نمی‌شود');
      continue;
    end if;
    select * into v_link from public.sq_social_links
      where stall_id = v_c.stall_id and network = v_net;
    if v_link is null or coalesce(v_link.handle, '') = '' then
      insert into public.sq_publish_events (stall_id, campaign_id, network, event, detail)
        values (v_c.stall_id, v_c.id, v_net, 'skipped_no_handle', 'حساب شبکه برای حجره ثبت نشده است');
      continue;
    end if;
    insert into public.sq_publish_jobs (campaign_id, stall_id, network, handle, caption, image_url)
      values (v_c.id, v_c.stall_id, v_net, v_link.handle, v_caption, coalesce(v_c.image_path, ''));
    insert into public.sq_publish_events (stall_id, campaign_id, network, event, detail)
      values (v_c.stall_id, v_c.id, v_net, 'queued', 'در صف انتشار');
    v_queued := v_queued + 1;
  end loop;
  return v_queued;
end $$;

-- ۱۳) نسخهٔ اصلاح‌شدهٔ پرداخت محتوا: پیش از صف کردن، اجازهٔ مالک بررسی می‌شود
create or replace function public.sq_pay_campaign(p_id uuid, p_code text, p_phone text, p_payment_ref text)
returns public.sq_campaigns
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stall public.sq_stalls;
  v_c public.sq_campaigns;
  v_queued int := 0;
begin
  v_stall := public.sq_assert_owner(p_code, p_phone);
  select * into v_c from public.sq_campaigns where id = p_id and stall_id = v_stall.id for update;
  if v_c is null then raise exception 'محتوا پیدا نشد'; end if;
  if v_c.status in ('paid', 'published') then raise exception 'این محتوا قبلاً پرداخت شده است'; end if;
  if v_c.status <> 'approved' then raise exception 'اول محتوا را تأیید کنید، بعد پرداخت'; end if;
  if not exists (
    select 1 from unnest(v_c.networks) n
    where public.sq_publish_consent_active(v_stall.id, n)
  ) then
    raise exception 'برای انتشار در شبکه‌های انتخابی، اول در بخش «شبکه‌های حجره» اجازهٔ انتشار را ثبت کنید';
  end if;
  update public.sq_campaigns
    set status = 'paid', payment_ref = coalesce(p_payment_ref, 'manual'), updated_at = now()
    where id = v_c.id returning * into v_c;
  v_queued := public.sq_queue_campaign_jobs(v_c.id);
  perform public.sq_push_notice(public.sq_norm_phone(p_phone), 'campaign',
    'محتوا پرداخت شد و در صف انتشار است',
    case when v_queued > 0 then 'پس از انتشار در شبکه‌های متصل، نتیجه به شما اعلام می‌شود.'
         else 'اجازهٔ انتشار یا حساب شبکه برای هیچ‌کدام از شبکه‌های انتخابی کامل نیست؛ در «شبکه‌های حجره» کامل کنید.' end,
    v_stall.code, v_c.id);
  return v_c;
end $$;

-- ۱۴) اجرای زمان‌بندی‌شده: حجره‌های سررسیده را محتوا می‌سازد و در شبکه‌های مجاز صف می‌کند
create or replace function public.sq_due_autopublish()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.sq_autopublish;
  v_stall public.sq_stalls;
  v_net text;
  v_rules public.sq_publish_rules;
  v_nets text[] := '{}';
  v_hour int := extract(hour from (now() at time zone 'Asia/Tehran'))::int;
  v_today_start timestamptz;
  v_count int;
  v_last timestamptz;
  v_quiet boolean;
  v_campaign public.sq_campaigns;
  v_photo text;
  v_created int := 0;
begin
  v_today_start := date_trunc('day', now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
  for v_row in
    select * from public.sq_autopublish
    where enabled and (next_run_at is null or next_run_at <= now())
    order by next_run_at nulls first
    limit 50
  loop
    select * into v_stall from public.sq_stalls where id = v_row.stall_id;
    if v_stall is null or v_stall.status <> 'sold' then
      update public.sq_autopublish set enabled = false, next_run_at = null, updated_at = now()
        where stall_id = v_row.stall_id;
      continue;
    end if;
    -- ساعت‌های آرام (به وقت تهران)
    v_quiet := case when v_row.quiet_from <= v_row.quiet_to
      then v_hour >= v_row.quiet_from and v_hour < v_row.quiet_to
      else v_hour >= v_row.quiet_from or v_hour < v_row.quiet_to end;
    if v_quiet then
      update public.sq_autopublish set next_run_at = now() + interval '30 minutes', updated_at = now()
        where stall_id = v_row.stall_id;
      continue;
    end if;
    -- شبکه‌های مجاز: اجازهٔ فعال + سقف روزانه + فاصلهٔ حداقلی
    v_nets := '{}';
    foreach v_net in array v_row.networks loop
      if not public.sq_publish_consent_active(v_stall.id, v_net) then continue; end if;
      select * into v_rules from public.sq_publish_rules where network = v_net;
      if v_rules is null or not v_rules.auto_allowed then continue; end if;
      select count(*) into v_count from public.sq_publish_jobs
        where stall_id = v_stall.id and network = v_net and created_at >= v_today_start;
      if v_count >= v_rules.daily_cap then continue; end if;
      select max(created_at) into v_last from public.sq_publish_jobs
        where stall_id = v_stall.id and network = v_net;
      if v_last is not null and v_last > now() - make_interval(hours => v_rules.min_gap_hours) then continue; end if;
      v_nets := array_append(v_nets, v_net);
    end loop;
    if coalesce(array_length(v_nets, 1), 0) = 0 then
      update public.sq_autopublish
        set next_run_at = now() + make_interval(hours => v_row.every_hours), updated_at = now()
        where stall_id = v_row.stall_id;
      continue;
    end if;
    begin
      v_campaign := public.sq_create_campaign(v_stall.code, v_stall.owner_phone, v_row.with_image, v_nets);
      v_campaign := public.sq_approve_campaign(
        v_campaign.id, v_stall.code, v_stall.owner_phone,
        concat_ws(E'\n', v_campaign.caption, nullif(v_campaign.hashtags, ''))
      );
      if v_row.with_image then
        select photo_path into v_photo from public.sq_products
          where stall_id = v_stall.id and is_active and photo_path <> ''
          order by created_at desc limit 1;
        if coalesce(v_photo, '') <> '' then
          update public.sq_campaigns set image_path = v_photo, kind = 'both', updated_at = now()
            where id = v_campaign.id;
        end if;
      end if;
      update public.sq_campaigns
        set status = 'paid', price = 0, provider = 'autopublish', payment_ref = 'autopublish', updated_at = now()
        where id = v_campaign.id;
      perform public.sq_queue_campaign_jobs(v_campaign.id);
      update public.sq_autopublish
        set last_run_at = now(), next_run_at = now() + make_interval(hours => v_row.every_hours), updated_at = now()
        where stall_id = v_row.stall_id;
      insert into public.sq_publish_events (stall_id, campaign_id, event, detail)
        values (v_stall.id, v_campaign.id, 'autopublish', array_to_string(v_nets, ','));
      perform public.sq_push_notice(public.sq_norm_phone(v_stall.owner_phone), 'campaign',
        'انتشار خودکار انجام شد',
        'محتوای حجره در شبکه‌های انتخاب‌شده در صف انتشار قرار گرفت.',
        v_stall.code, v_campaign.id);
      v_created := v_created + 1;
    exception when others then
      insert into public.sq_publish_events (stall_id, event, detail)
        values (v_stall.id, 'autopublish_error', sqlerrm);
      update public.sq_autopublish
        set next_run_at = now() + interval '6 hours', updated_at = now()
        where stall_id = v_row.stall_id;
    end;
  end loop;
  return v_created;
end $$;

-- دسترسی توابع
revoke all on function public.sq_due_autopublish() from public, anon, authenticated;
grant execute on function public.sq_due_autopublish() to service_role;
grant execute on function public.sq_publish_consent_active(int, text) to anon, authenticated, service_role;
grant execute on function public.sq_owner_consents(text, text) to anon, authenticated;
grant execute on function public.sq_owner_grant_consent(text, text, text[], text) to anon, authenticated;
grant execute on function public.sq_owner_revoke_consent(text, text, text) to anon, authenticated;
grant execute on function public.sq_owner_autopublish(text, text) to anon, authenticated;
grant execute on function public.sq_set_autopublish(text, text, boolean, text[], boolean, int, int, int) to anon, authenticated;
grant execute on function public.sq_queue_campaign_jobs(uuid) to anon, authenticated, service_role;
grant execute on function public.sq_pay_campaign(uuid, text, text, text) to anon, authenticated;

-- ۱۵) زمان‌بندی: هر ۱۵ دقیقه حجره‌های سررسیده بررسی شوند
do $$
begin
  perform cron.unschedule('sq-autopublish-every-15min');
exception when others then
  null;
end $$;
select cron.schedule('sq-autopublish-every-15min', '*/15 * * * *', 'select public.sq_due_autopublish();');
