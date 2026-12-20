-- =====================================================================
-- Agenda IguanaFix - estrutura do banco
-- Cole tudo no Supabase: SQL Editor > New query > Run
-- =====================================================================

-- ---------- Perfis: liga o login do app ao montador da IguanaFix ----------
create table if not exists public.perfis (
  user_id     uuid primary key references auth.users on delete cascade,
  nome        text   not null,
  employee_id bigint not null unique   -- id do "assignedEmployee" na API da IguanaFix
);

alter table public.perfis enable row level security;
drop policy if exists "ver proprio perfil" on public.perfis;
create policy "ver proprio perfil" on public.perfis
  for select using (user_id = auth.uid());
revoke insert, update, delete on public.perfis from anon, authenticated;

-- Função auxiliar: employee_id de quem está logado
create or replace function public.meu_employee_id()
returns bigint language sql stable security definer set search_path = public as $$
  select employee_id from public.perfis where user_id = auth.uid()
$$;

-- ---------- Visitas (trabalhos da agenda) ----------
create table if not exists public.visitas (
  job_id          bigint primary key,           -- jobId da IguanaFix (não muda ao reagendar)
  visit_id        bigint not null,
  conta           text   not null,              -- qual conta/token trouxe esse trabalho
  employee_id     bigint,
  employee_nome   text,
  data            date   not null,
  periodo         text   not null,              -- MORNING | AFTERNOON | ...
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
  status          text   not null default 'ativo'
                  check (status in ('ativo', 'removido', 'concluido')),
  dificuldade     text check (dificuldade in ('facil', 'facil_medio', 'medio', 'dificil')),
  data_anterior   date,
  reagendado_em   timestamptz,
  removido_em     timestamptz,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);

create index if not exists visitas_employee_data on public.visitas (employee_id, data);
create index if not exists visitas_conta_status on public.visitas (conta, status);

alter table public.visitas enable row level security;
drop policy if exists "ver proprias visitas" on public.visitas;
create policy "ver proprias visitas" on public.visitas
  for select using (employee_id = public.meu_employee_id());
drop policy if exists "editar dificuldade" on public.visitas;
create policy "editar dificuldade" on public.visitas
  for update using (employee_id = public.meu_employee_id())
  with check (employee_id = public.meu_employee_id());

-- O app só pode alterar a coluna "dificuldade"; o resto só o servidor (sync) altera
revoke insert, update, delete on public.visitas from anon, authenticated;
grant update (dificuldade) on public.visitas to authenticated;

-- ---------- Eventos (histórico: removidos / reagendados) ----------
create table if not exists public.eventos (
  id          bigint generated always as identity primary key,
  employee_id bigint not null,
  job_id      bigint not null,
  tipo        text   not null check (tipo in ('removido', 'reagendado')),
  descricao   text   not null,
  criado_em   timestamptz not null default now()
);

create index if not exists eventos_employee on public.eventos (employee_id, criado_em desc);

alter table public.eventos enable row level security;
drop policy if exists "ver proprios eventos" on public.eventos;
create policy "ver proprios eventos" on public.eventos
  for select using (employee_id = public.meu_employee_id());
revoke insert, update, delete on public.eventos from anon, authenticated;

-- ---------- Inscrições de notificação push (um por celular) ----------
create table if not exists public.push_inscricoes (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh     text not null,
  auth       text not null,
  criado_em  timestamptz not null default now()
);

alter table public.push_inscricoes enable row level security;
drop policy if exists "gerenciar proprias inscricoes" on public.push_inscricoes;
create policy "gerenciar proprias inscricoes" on public.push_inscricoes
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
