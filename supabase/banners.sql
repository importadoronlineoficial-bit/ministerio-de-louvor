-- louvorHup 1.2.0 — banner e página pública do evento
-- Cria o armazenamento PÚBLICO "banners" (imagens dos flyers + o arquivo da página do evento).
-- Qualquer pessoa com o link consegue VER; só o administrador da igreja envia, troca ou apaga
-- (dentro da pasta da própria igreja: banners/<id da igreja>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('banners', 'banners', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/json'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "banners admin ve" on storage.objects;
drop policy if exists "banners admin envia" on storage.objects;
drop policy if exists "banners admin troca" on storage.objects;
drop policy if exists "banners admin apaga" on storage.objects;
create policy "banners admin ve" on storage.objects for select to authenticated
  using (bucket_id = 'banners' and public.is_org_admin((storage.foldername(name))[1]));
create policy "banners admin envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'banners' and public.is_org_admin((storage.foldername(name))[1]));
create policy "banners admin troca" on storage.objects for update to authenticated
  using (bucket_id = 'banners' and public.is_org_admin((storage.foldername(name))[1]))
  with check (bucket_id = 'banners' and public.is_org_admin((storage.foldername(name))[1]));
create policy "banners admin apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'banners' and public.is_org_admin((storage.foldername(name))[1]));
