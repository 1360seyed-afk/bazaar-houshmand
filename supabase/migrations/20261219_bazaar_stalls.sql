-- بازار هوشمند · حجره‌ها و نقشهٔ بازار
-- بازار سه دالان دارد؛ هر دالان دو سمت و شش جای در هر سمت (جمعاً ۳۶ جای).
-- دید و اجارهٔ پیشنهادی هر جای همین‌جا محاسبه و در bazaar_plots ذخیره می‌شود:
--   traffic   = میزان عبور مشتری (جای وسط دالان بیشتر، دالان اصلی از بقیه بیشتر)
--   base_rent = اجارهٔ ماهانهٔ پیشنهادی (گوشه‌ها ۰٫۱ امتیاز بیشتر)
-- این عددها را می‌شود از داشبورد Supabase تغییر داد؛ سایت فقط می‌خواند.
-- هر فروشنده یک حجره دارد و هر جای بازار فقط به یک حجره داده می‌شود.

create table if not exists public.bazaar_plots (
  id int primary key,
  alley int not null check (alley between 1 and 3),
  side text not null check (side in ('left', 'right')),
  slot int not null check (slot between 1 and 6),
  traffic numeric not null,
  corner boolean not null default false,
  base_rent numeric not null,
  unique (alley, side, slot)
);

insert into public.bazaar_plots (id, alley, side, slot, traffic, corner, base_rent)
select row_number() over (order by g.alley, g.side, g.slot)::int,
  g.alley, g.side, g.slot,
  round((1 - abs(g.slot - 3.5) / 4.0) * case when g.alley = 2 then 1.0 else 0.8 end, 2),
  g.slot in (1, 6),
  round((round((1 - abs(g.slot - 3.5) / 4.0) * case when g.alley = 2 then 1.0 else 0.8 end, 2) + case when g.slot in (1, 6) then 0.1 else 0 end) * 2000000, -4)
from (
  select a.alley, s.side, sl.slot
  from generate_series(1, 3) as a(alley)
  cross join unnest(array['left', 'right']) as s(side)
  cross join generate_series(1, 6) as sl(slot)
) as g
on conflict (id) do nothing;

create table if not exists public.bazaar_stalls (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users on delete cascade,
  plot_id int not null unique references public.bazaar_plots (id),
  owner_name text not null check (char_length(owner_name) between 1 and 40),
  product_title text not null default '' check (char_length(product_title) <= 90),
  category text not null default 'سایر',
  product_photo text not null default '',
  accent text not null default '#0f5c4d',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bazaar_plots enable row level security;
alter table public.bazaar_stalls enable row level security;

grant select on public.bazaar_plots to anon, authenticated;
grant select on public.bazaar_stalls to anon, authenticated;
grant insert, update, delete on public.bazaar_stalls to authenticated;

drop policy if exists bazaar_plots_read on public.bazaar_plots;
create policy bazaar_plots_read on public.bazaar_plots for select using (true);

drop policy if exists bazaar_stalls_read on public.bazaar_stalls;
create policy bazaar_stalls_read on public.bazaar_stalls for select using (true);

drop policy if exists bazaar_stalls_insert_own on public.bazaar_stalls;
create policy bazaar_stalls_insert_own on public.bazaar_stalls for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists bazaar_stalls_update_own on public.bazaar_stalls;
create policy bazaar_stalls_update_own on public.bazaar_stalls for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

drop policy if exists bazaar_stalls_delete_own on public.bazaar_stalls;
create policy bazaar_stalls_delete_own on public.bazaar_stalls for delete to authenticated
  using (owner_id = (select auth.uid()));
