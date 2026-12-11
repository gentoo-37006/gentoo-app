-- Pit maps: pictures of an event's pit layout and venue floor plan, uploaded by
-- members and shown on the Competition screen.
--
-- The list of maps lives in app_settings ('pit_maps'), which approved members
-- can already write (0018), so only the bucket is new. It stores object PATHS,
-- as inventory photos do (0027): the bucket is private and the client mints a
-- short-lived signed URL per view.
insert into storage.buckets (id, name, public)
values ('pit-maps', 'pit-maps', false)
on conflict (id) do nothing;

-- Approved members only, matching the app's tables. One policy per verb because
-- storage.objects has no single "manage" action.
create policy "pit_maps_select_approved"
  on storage.objects for select
  using (bucket_id = 'pit-maps' and public.is_approved(auth.uid()));

create policy "pit_maps_insert_approved"
  on storage.objects for insert
  with check (bucket_id = 'pit-maps' and public.is_approved(auth.uid()));

create policy "pit_maps_update_approved"
  on storage.objects for update
  using (bucket_id = 'pit-maps' and public.is_approved(auth.uid()))
  with check (bucket_id = 'pit-maps' and public.is_approved(auth.uid()));

create policy "pit_maps_delete_approved"
  on storage.objects for delete
  using (bucket_id = 'pit-maps' and public.is_approved(auth.uid()));
