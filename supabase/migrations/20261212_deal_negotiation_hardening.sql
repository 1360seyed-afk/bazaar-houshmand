-- بهینه‌سازی و محدودسازی تابع اعلان پیشنهادها پس از بازبینی امنیتی
create index if not exists deal_offers_offered_by_idx on public.deal_offers (offered_by);

drop policy if exists deal_offers_read_parties on public.deal_offers;
create policy deal_offers_read_parties on public.deal_offers
  for select to authenticated
  using (exists (
    select 1 from public.deals d
    where d.id = deal_id and ((select auth.uid()) = d.seller_id or (select auth.uid()) = d.buyer_id)
  ));

revoke all on function public.notify_deal_offer() from public, anon, authenticated;
