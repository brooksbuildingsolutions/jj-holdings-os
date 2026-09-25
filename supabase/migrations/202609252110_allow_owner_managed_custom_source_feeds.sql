drop policy if exists source_feeds_insert_own on public.source_feeds;
create policy source_feeds_insert_own on public.source_feeds
for insert to authenticated
with check (owner_user_id = auth.uid());

drop policy if exists source_feeds_update_own on public.source_feeds;
create policy source_feeds_update_own on public.source_feeds
for update to authenticated
using (owner_user_id = auth.uid())
with check (owner_user_id = auth.uid());

drop policy if exists source_feeds_delete_own on public.source_feeds;
create policy source_feeds_delete_own on public.source_feeds
for delete to authenticated
using (owner_user_id = auth.uid());
