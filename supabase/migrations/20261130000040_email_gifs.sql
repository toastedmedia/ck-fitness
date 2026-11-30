-- 0040: pictures in emails may be animated GIFs. Storage setting only; safe to run twice.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping';
    return;
  end if;
  update storage.buckets
     set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']
   where id = 'program-thumbnails';
end $$;
