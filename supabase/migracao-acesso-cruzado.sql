-- =====================================================================
-- Acesso cruzado: cada pessoa vê a própria agenda e a do outro.
-- Rode no Supabase: SQL Editor > New query > Run. Não apaga dados.
-- Pode rodar mais de uma vez.
-- =====================================================================

-- Quem pode abrir qual conta (e o nome do botão no app)
create table if not exists public.acessos (
  user_id uuid not null references auth.users on delete cascade,
  conta   text not null,
  rotulo  text not null,
  primary key (user_id, conta)
);

alter table public.acessos enable row level security;
drop policy if exists "ver meus acessos" on public.acessos;
create policy "ver meus acessos" on public.acessos
  for select using (user_id = auth.uid());
revoke insert, update, delete on public.acessos from anon, authenticated;
grant select on public.acessos to authenticated;
grant all on public.acessos to service_role;

-- Preenche: cada login acessa a própria conta e a de todos os outros logins
insert into public.acessos (user_id, conta, rotulo)
select p.user_id, p.conta, 'Minha agenda' from public.perfis p
union all
select a.user_id, b.conta, 'Agenda do ' || b.nome
from public.perfis a join public.perfis b on a.user_id <> b.user_id
on conflict (user_id, conta) do update set rotulo = excluded.rotulo;

-- Contas que o usuário logado pode ver
create or replace function public.contas_permitidas()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(conta), '{}'::text[]) from public.acessos where user_id = auth.uid()
$$;

-- Regras de acesso: agora valem para todas as contas permitidas
drop policy if exists "ver visitas da minha conta" on public.visitas;
create policy "ver visitas da minha conta" on public.visitas
  for select using (conta = any(public.contas_permitidas()));

drop policy if exists "editar dificuldade" on public.visitas;
create policy "editar dificuldade" on public.visitas
  for update using (conta = any(public.contas_permitidas()))
  with check (conta = any(public.contas_permitidas()));

drop policy if exists "ver eventos da minha conta" on public.eventos;
create policy "ver eventos da minha conta" on public.eventos
  for select using (conta = any(public.contas_permitidas()));

drop policy if exists "marcar eventos da minha conta" on public.eventos;
create policy "marcar eventos da minha conta" on public.eventos
  for update using (conta = any(public.contas_permitidas()))
  with check (conta = any(public.contas_permitidas()));
