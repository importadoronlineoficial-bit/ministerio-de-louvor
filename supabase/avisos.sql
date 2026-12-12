-- louvorHup v1.0.18 — avisos com o app FECHADO (Web Push)
-- Só é preciso quando for ligar a "parte 2" dos avisos. Antes disso o app funciona normal sem isto.
-- Cole tudo no Supabase → SQL Editor → Run. Pode rodar mais de uma vez sem problema.

-- Cada celular que ligou os avisos ganha uma linha aqui (endereço de entrega do navegador).
create table if not exists public.push_subs (
  endpoint text primary key,
  sub jsonb not null,
  member_id text not null,
  org_id text not null,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;

-- Cada pessoa só vê e grava o próprio celular, e só como membro aprovado do ministério.
drop policy if exists "dono le" on public.push_subs;
drop policy if exists "dono grava" on public.push_subs;
drop policy if exists "dono altera" on public.push_subs;
drop policy if exists "dono apaga" on public.push_subs;
create policy "dono le" on public.push_subs for select using (user_id = auth.uid());
create policy "dono grava" on public.push_subs for insert with check (
  user_id = auth.uid() and exists (select 1 from public.members m where m.id = member_id and m.org_id = push_subs.org_id and m.user_id = auth.uid() and m.approved));
create policy "dono altera" on public.push_subs for update using (user_id = auth.uid()) with check (
  user_id = auth.uid() and exists (select 1 from public.members m where m.id = member_id and m.org_id = push_subs.org_id and m.user_id = auth.uid() and m.approved));
create policy "dono apaga" on public.push_subs for delete using (user_id = auth.uid());
-- A função "avisar" lê todos com a chave de serviço (que fica só no servidor).
