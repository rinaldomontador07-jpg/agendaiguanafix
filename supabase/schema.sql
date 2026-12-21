-- =====================================================================
-- Agenda IguanaFix - estrutura do banco
-- Cole tudo no Supabase: SQL Editor > New query > Run
-- ATENÇÃO: este script recria as tabelas do zero (apaga os dados delas).
-- =====================================================================

drop table if exists public.push_inscricoes cascade;
drop table if exists public.eventos cascade;
drop table if exists public.visitas cascade;
drop table if exists public.perfis cascade;
drop function if exists public.minha_conta() cascade;
drop function if exists public.meu_employee_id() cascade;

-- ---------- Perfis: liga o login do app a uma conta da IguanaFix ----------
-- conta = nome curto usado no n8n (ex.: 'rinaldo', 'lucas'). Cada login vê só a sua conta.
create table public.perfis (
  user_id uuid primary key references auth.users on delete cascade,
  nome    text not null,
  conta   text not null
);

alter table public.perfis enable row level security;
create policy "ver proprio perfil" on public.perfis
  for select using (user_id = auth.uid());
revoke insert, update, delete on public.perfis from anon, authenticated;

-- Função auxiliar: conta de quem está logado
create function public.minha_conta()
returns text language sql stable security definer set search_path = public as $$
  select conta from public.perfis where user_id = auth.uid()
$$;

-- ---------- Visitas (trabalhos da agenda) ----------
create table public.visitas (
  job_id          bigint primary key,           -- jobId da IguanaFix (não muda ao reagendar)
  visit_id        bigint not null,
  conta           text   not null,              -- de qual conta da IguanaFix veio
  employee_id     bigint,                       -- colaborador em que o trabalho está registrado
  employee_nome   text,
  data            date   not null,
  periodo         text   not null,              -- MORNING | AFTERNOON
  hora_inicio     int,
  hora_fim        int,
  bairro          text,
  movel           text,
  titulo          text,
  endereco        text,
  codigo          text,
  lat             double precision,
  lng             double precision,
  valor_centavos  int,
  cliente_nome    text,
  telefone        text,
  complemento     text,
  descricao       text,
  status          text   not null default 'ativo'
                  check (status in ('ativo', 'removido', 'concluido')),
  dificuldade     text check (dificuldade in ('facil', 'facil_medio', 'medio', 'dificil')),
  data_anterior   date,
  reagendado_em   timestamptz,
  removido_em     timestamptz,
  historico_excluido_em timestamptz,    -- apagado da lista "serviços retirados"
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);

create index visitas_conta_data on public.visitas (conta, data);
create index visitas_conta_status on public.visitas (conta, status);

alter table public.visitas enable row level security;
create policy "ver visitas da minha conta" on public.visitas
  for select using (conta = public.minha_conta());
create policy "editar dificuldade" on public.visitas
  for update using (conta = public.minha_conta())
  with check (conta = public.minha_conta());

-- O app só pode alterar a coluna "dificuldade"; o resto só o servidor (sync) altera
revoke insert, update, delete on public.visitas from anon, authenticated;
grant update (dificuldade, historico_excluido_em) on public.visitas to authenticated;

-- ---------- Eventos (histórico: removidos / reagendados) ----------
create table public.eventos (
  id         bigint generated always as identity primary key,
  conta      text   not null,
  job_id     bigint not null,
  tipo       text   not null check (tipo in ('removido', 'reagendado')),
  descricao  text   not null,
  criado_em  timestamptz not null default now(),
  visto_em   timestamptz,           -- quando o aviso foi visto no app
  excluido_em timestamptz           -- quando o usuário apagou o aviso
);

create index eventos_conta on public.eventos (conta, criado_em desc);

alter table public.eventos enable row level security;
create policy "ver eventos da minha conta" on public.eventos
  for select using (conta = public.minha_conta());
revoke insert, update, delete on public.eventos from anon, authenticated;
create policy "marcar eventos da minha conta" on public.eventos
  for update using (conta = public.minha_conta()) with check (conta = public.minha_conta());

-- ---------- Inscrições de notificação push (uma por celular) ----------
create table public.push_inscricoes (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh     text not null,
  auth       text not null,
  criado_em  timestamptz not null default now()
);

alter table public.push_inscricoes enable row level security;
create policy "gerenciar proprias inscricoes" on public.push_inscricoes
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Permissões (projetos novos do Supabase não liberam tabelas sozinhos) ----------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

grant select on public.perfis, public.visitas, public.eventos to authenticated;
grant update (visto_em, excluido_em) on public.eventos to authenticated;
grant update (dificuldade, historico_excluido_em) on public.visitas to authenticated;
grant select, insert, update, delete on public.push_inscricoes to authenticated;
