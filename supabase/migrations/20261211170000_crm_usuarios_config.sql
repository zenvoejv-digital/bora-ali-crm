-- =============================================================================
-- CRM Bora Ali — Etapa 1: usuários do CRM (papéis) e configuração de marca
-- Só ACRESCENTA objetos. Não altera gestores, clientes, reservas,
-- viagens_anteriores, clientes_resumo nem buscar_cliente.
-- =============================================================================

-- 1) Usuários do CRM e seus papéis --------------------------------------------
create table if not exists public.crm_usuarios (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  nome          text not null,
  email         text not null,
  papel         text not null default 'vendedor'
                check (papel in ('admin', 'gestor', 'vendedor')),
  telefone      text,
  ativo         boolean not null default true,
  recebe_leads  boolean not null default true,   -- entra na distribuição automática
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create trigger crm_usuarios_atualizado before update on public.crm_usuarios
  for each row execute function private.tocar_atualizado();

-- 2) Funções auxiliares (schema private: não exposto na API) ------------------
-- SECURITY DEFINER para poder ler crm_usuarios dentro das políticas da própria
-- tabela sem recursão. Só devolve dados do usuário logado (auth.uid()).
create or replace function private.crm_papel()
returns text
language sql stable security definer set search_path = '' as $$
  select u.papel from public.crm_usuarios u
  where u.user_id = (select auth.uid()) and u.ativo
$$;

create or replace function private.crm_tem_papel(papeis text[])
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.crm_papel() = any (papeis), false)
$$;

revoke all on function private.crm_papel(), private.crm_tem_papel(text[]) from public;
grant execute on function private.crm_papel(), private.crm_tem_papel(text[]) to authenticated, service_role;

-- 3) Configuração de marca (linha única) ---------------------------------------
create table if not exists public.crm_config (
  id              smallint primary key default 1 check (id = 1),
  nome_empresa    text not null default 'Bora Ali Excursões',
  cor_primaria    text not null default '#0A4D8C' check (cor_primaria  ~ '^#[0-9A-Fa-f]{6}$'),
  cor_secundaria  text not null default '#F47B20' check (cor_secundaria ~ '^#[0-9A-Fa-f]{6}$'),
  logo_url        text,
  atualizado_em   timestamptz not null default now()
);

create trigger crm_config_atualizado before update on public.crm_config
  for each row execute function private.tocar_atualizado();

-- 4) RLS e permissões ----------------------------------------------------------
alter table public.crm_usuarios enable row level security;
alter table public.crm_config   enable row level security;

revoke all on public.crm_usuarios, public.crm_config from anon, authenticated;
grant select, insert, update, delete on public.crm_usuarios to authenticated;
grant select, update on public.crm_config to authenticated;
grant select on public.crm_config to anon;   -- cores/logo aparecem na tela de login
grant all on public.crm_usuarios, public.crm_config to service_role;

-- Equipe: qualquer usuário ativo do CRM vê a equipe (para escolher responsável).
create policy "crm: equipe ve usuarios" on public.crm_usuarios
  for select to authenticated
  using ((select private.crm_papel()) is not null);

-- Só admin cria, edita e remove usuários.
create policy "crm: admin cria usuarios" on public.crm_usuarios
  for insert to authenticated
  with check ((select private.crm_tem_papel(array['admin'])));
create policy "crm: admin edita usuarios" on public.crm_usuarios
  for update to authenticated
  using ((select private.crm_tem_papel(array['admin'])))
  with check ((select private.crm_tem_papel(array['admin'])));
create policy "crm: admin remove usuarios" on public.crm_usuarios
  for delete to authenticated
  using ((select private.crm_tem_papel(array['admin'])));

-- Marca: leitura livre (não é dado pessoal); só admin altera.
create policy "crm: marca visivel" on public.crm_config
  for select to anon, authenticated
  using (true);
create policy "crm: admin altera marca" on public.crm_config
  for update to authenticated
  using ((select private.crm_tem_papel(array['admin'])))
  with check ((select private.crm_tem_papel(array['admin'])));

-- 5) Dados iniciais -------------------------------------------------------------
insert into public.crm_config (id) values (1) on conflict (id) do nothing;

-- Quem já é gestor do site vira admin do CRM.
insert into public.crm_usuarios (user_id, nome, email, papel)
select g.user_id, coalesce(nullif(g.nome, ''), 'Gestora Bora Ali'), g.email, 'admin'
from public.gestores g
on conflict (user_id) do nothing;
