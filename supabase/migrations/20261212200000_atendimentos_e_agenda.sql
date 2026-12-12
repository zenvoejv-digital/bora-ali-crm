-- Etapa 2: atendimentos (histórico de contatos com o cliente) e agenda (retornos e lembretes da equipe).
-- Regras: toda a equipe do CRM vê e registra; cada um edita/apaga o que é seu; admin e gestor mexem em tudo.

-- 1) Atendimentos -------------------------------------------------------------
create table if not exists public.atendimentos (
  id              bigint generated always as identity primary key,
  cliente_id      bigint not null references public.clientes (id) on delete cascade,
  negociacao_id   bigint references public.negociacoes (id) on delete set null,
  canal           text not null default 'whatsapp'
                  check (canal in ('whatsapp', 'ligacao', 'presencial', 'email', 'instagram', 'outro')),
  resumo          text not null check (length(resumo) between 1 and 4000),
  proximo_passo   text check (length(proximo_passo) <= 500),
  retorno_em      date,
  autor_id        uuid not null default auth.uid() references public.crm_usuarios (user_id),
  criado_em       timestamptz not null default now()
);
create index if not exists atendimentos_cliente_idx on public.atendimentos (cliente_id, criado_em desc);
create index if not exists atendimentos_criado_idx on public.atendimentos (criado_em desc);
create index if not exists atendimentos_negociacao_idx on public.atendimentos (negociacao_id);
create index if not exists atendimentos_autor_idx on public.atendimentos (autor_id);

alter table public.atendimentos enable row level security;

create policy "crm: equipe ve atendimentos" on public.atendimentos
  for select to authenticated using ((select private.crm_papel()) is not null);
create policy "crm: equipe registra atendimentos" on public.atendimentos
  for insert to authenticated with check ((select private.crm_papel()) is not null and autor_id = (select auth.uid()));
create policy "crm: autor ou gestao edita atendimentos" on public.atendimentos
  for update to authenticated
  using (autor_id = (select auth.uid()) or (select private.crm_tem_papel(array['admin', 'gestor'])))
  with check (autor_id = (select auth.uid()) or (select private.crm_tem_papel(array['admin', 'gestor'])));
create policy "crm: autor ou gestao apaga atendimentos" on public.atendimentos
  for delete to authenticated
  using (autor_id = (select auth.uid()) or (select private.crm_tem_papel(array['admin', 'gestor'])));

-- 2) Agenda --------------------------------------------------------------------
create table if not exists public.agenda_itens (
  id              bigint generated always as identity primary key,
  titulo          text not null check (length(titulo) between 1 and 150),
  descricao       text check (length(descricao) <= 2000),
  quando          timestamptz not null,
  cliente_id      bigint references public.clientes (id) on delete cascade,
  negociacao_id   bigint references public.negociacoes (id) on delete set null,
  atendimento_id  bigint references public.atendimentos (id) on delete set null,
  responsavel_id  uuid not null default auth.uid() references public.crm_usuarios (user_id),
  concluido_em    timestamptz,
  criado_por      uuid default auth.uid() references auth.users (id),
  criado_em       timestamptz not null default now()
);
create index if not exists agenda_quando_idx on public.agenda_itens (quando) where concluido_em is null;
create index if not exists agenda_responsavel_idx on public.agenda_itens (responsavel_id, quando);
create index if not exists agenda_cliente_idx on public.agenda_itens (cliente_id);
create index if not exists agenda_negociacao_idx on public.agenda_itens (negociacao_id);
create index if not exists agenda_atendimento_idx on public.agenda_itens (atendimento_id);
create index if not exists agenda_criado_por_idx on public.agenda_itens (criado_por);

alter table public.agenda_itens enable row level security;

-- vendedor vê a própria agenda; admin e gestor veem a de todos
create policy "crm: ve agenda" on public.agenda_itens
  for select to authenticated
  using ((select private.crm_tem_papel(array['admin', 'gestor'])) or responsavel_id = (select auth.uid()));
-- vendedor só cria para si; admin e gestor podem criar para qualquer um da equipe
create policy "crm: cria agenda" on public.agenda_itens
  for insert to authenticated
  with check ((select private.crm_tem_papel(array['admin', 'gestor']))
              or ((select private.crm_papel()) is not null and responsavel_id = (select auth.uid())));
create policy "crm: edita agenda" on public.agenda_itens
  for update to authenticated
  using ((select private.crm_tem_papel(array['admin', 'gestor'])) or responsavel_id = (select auth.uid()))
  with check ((select private.crm_tem_papel(array['admin', 'gestor'])) or responsavel_id = (select auth.uid()));
create policy "crm: apaga agenda" on public.agenda_itens
  for delete to authenticated
  using ((select private.crm_tem_papel(array['admin', 'gestor'])) or responsavel_id = (select auth.uid()));

grant select, insert, update, delete on public.atendimentos, public.agenda_itens to authenticated;
