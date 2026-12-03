-- Public storage for the short how-to videos on the in-app Help page (/help).
-- Anyone can watch; only owners, admins and content managers upload. Idempotent.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping bucket setup';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('help-videos', 'help-videos', true, 20971520, array['video/mp4'])
  on conflict (id) do update set public = true, file_size_limit = 20971520, allowed_mime_types = array['video/mp4'];
  execute 'drop policy if exists "help videos: editors write" on storage.objects';
  execute $p$create policy "help videos: editors write" on storage.objects for all
    using (bucket_id = 'help-videos' and public.has_staff_role(array['owner','admin','content_manager']))
    with check (bucket_id = 'help-videos' and public.has_staff_role(array['owner','admin','content_manager']))$p$;
end $$;
