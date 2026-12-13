-- louvorHup v1.0.15/1.0.16 — papel de LÍDER (1.0.16: líder também salva os relatórios dos cultos)
-- Cole tudo no Supabase → SQL Editor → Run. Pode rodar mais de uma vez sem problema.
-- Quem é líder fica em orgs.settings.lideres (lista de ids). Só o administrador muda essa lista.

-- 1) "É líder ou administrador?"
create or replace function public.is_org_lider(o text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.members m join public.orgs g on g.id = m.org_id
    where m.org_id = o and m.user_id = auth.uid() and m.approved
      and (m.admin or coalesce(g.settings->'lideres', '[]'::jsonb) ? m.id)
  );
$$;

-- 2) Músicas: líder cadastra, edita e apaga
drop policy if exists "lider insere" on public.songs;
drop policy if exists "lider altera" on public.songs;
drop policy if exists "lider apaga" on public.songs;
create policy "lider insere" on public.songs for insert with check (public.is_org_lider(org_id));
create policy "lider altera" on public.songs for update using (public.is_org_lider(org_id)) with check (public.is_org_lider(org_id));
create policy "lider apaga" on public.songs for delete using (public.is_org_lider(org_id));

-- 3) Cultos: líder só altera o repertório (ordem do culto) e a troca aprovada (quem está na escala).
--    Não cria, não apaga, não publica e não muda nome/data/hora.
drop policy if exists "lider altera" on public.events;
create policy "lider altera" on public.events for update using (public.is_org_lider(org_id)) with check (public.is_org_lider(org_id));
create or replace function public.guard_event_lider()
returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_org_admin(old.org_id) then
    if new.title is distinct from old.title or new.date is distinct from old.date or new.time is distinct from old.time
       or new.published is distinct from old.published or new.notes is distinct from old.notes or new.org_id is distinct from old.org_id then
      raise exception 'Somente o administrador pode alterar isso';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists t_guard_event_lider on public.events;
create trigger t_guard_event_lider before update on public.events for each row execute function public.guard_event_lider();

-- 4) Confirmações: ao aprovar a troca, o substituto entra como confirmado
drop policy if exists "lider insere" on public.event_status;
drop policy if exists "lider altera" on public.event_status;
drop policy if exists "lider apaga" on public.event_status;
create policy "lider insere" on public.event_status for insert with check (public.is_org_lider(org_id));
create policy "lider altera" on public.event_status for update using (public.is_org_lider(org_id)) with check (public.is_org_lider(org_id));
create policy "lider apaga" on public.event_status for delete using (public.is_org_lider(org_id));

-- 5) Ministério: líder só grava a decisão das trocas, o histórico de músicas tocadas e os relatórios dos cultos (settings.trocas, settings.hist e settings.relatorios). O resto continua só do admin.
drop policy if exists "lider altera" on public.orgs;
create policy "lider altera" on public.orgs for update using (public.is_org_lider(id)) with check (public.is_org_lider(id));
create or replace function public.guard_org_lider()
returns trigger language plpgsql set search_path to '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_org_admin(old.id) then
    if (to_jsonb(new) - 'settings' - 'updated_at') is distinct from (to_jsonb(old) - 'settings' - 'updated_at')
       or (coalesce(new.settings, '{}'::jsonb) - 'trocas' - 'hist' - 'relatorios') is distinct from (coalesce(old.settings, '{}'::jsonb) - 'trocas' - 'hist' - 'relatorios') then
      raise exception 'Somente o administrador pode alterar isso';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists t_guard_org_lider on public.orgs;
create trigger t_guard_org_lider before update on public.orgs for each row execute function public.guard_org_lider();

-- 6) Áudios (MP3) das músicas: líder envia, troca e apaga
drop policy if exists "lider envia" on storage.objects;
drop policy if exists "lider troca" on storage.objects;
drop policy if exists "lider apaga" on storage.objects;
create policy "lider envia" on storage.objects for insert with check (bucket_id = 'audios' and public.is_org_lider((storage.foldername(name))[1]));
create policy "lider troca" on storage.objects for update using (bucket_id = 'audios' and public.is_org_lider((storage.foldername(name))[1]));
create policy "lider apaga" on storage.objects for delete using (bucket_id = 'audios' and public.is_org_lider((storage.foldername(name))[1]));
