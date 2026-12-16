-- Etapa 1 da troca da planilha: a agenda de viagens (datas, preços, vagas) passa a morar no CRM.
-- O site lê daqui (via /api/publico/agenda) e a planilha também (lerLinhasAgenda_ lê do Supabase).

create table if not exists public.viagens (
  -- código da viagem: novas no CRM saem como "ilhabela-jan-02"; as da planilha mantêm a escrita original
  id                   text primary key check (length(btrim(id)) between 1 and 80 and position('/' in id) = 0),
  data_ida             date not null,
  data_volta           date check (data_volta is null or data_volta >= data_ida),
  data_texto           text,            -- como aparece no card (ex.: "30 e 31/01"); vazio = automático
  dia                  text,            -- dia da semana; vazio = automático
  destino              text not null check (length(destino) between 2 and 120),
  categoria            text not null default 'passeios' check (categoria in ('fds', 'praia', 'parques', 'natureza', 'passeios')),
  valor                numeric(10, 2) not null default 0 check (valor >= 0),
  obs                  text,
  selo                 text,
  mes                  text,            -- grupo do mês no site (ex.: "Janeiro"); vazio = automático
  cena                 text,            -- animação do card
  vagas                integer check (vagas is null or vagas between 1 and 500),
  ativo                boolean not null default true,
  local                text,
  embarques            text[] not null default '{}',
  criancas_isenta_ate  integer check (criancas_isenta_ate is null or criancas_isenta_ate between 0 and 17),
  criancas_faixas      jsonb not null default '[]'::jsonb,
  criancas_aviso       text,
  fotos                text[] not null default '{}',
  descricao            text,
  inclusos             text,
  nao_inclusos         text,
  grupo_minimo         integer check (grupo_minimo is null or grupo_minimo between 1 and 500),
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now(),
  criado_por           uuid references auth.users (id) on delete set null
);
create index if not exists viagens_data_idx on public.viagens (data_ida);
create index if not exists viagens_criado_por_idx on public.viagens (criado_por);

create trigger viagens_atualizado before update on public.viagens
  for each row execute function private.tocar_atualizado();

alter table public.viagens enable row level security;

-- Toda a equipe vê; só admin e gestor cadastram, mudam preço ou apagam.
create policy "crm: ve viagens" on public.viagens
  for select to authenticated using ((select private.crm_papel()) is not null);
create policy "crm: cria viagens" on public.viagens
  for insert to authenticated with check ((select private.crm_tem_papel(array['admin', 'gestor'])));
create policy "crm: edita viagens" on public.viagens
  for update to authenticated
  using ((select private.crm_tem_papel(array['admin', 'gestor'])))
  with check ((select private.crm_tem_papel(array['admin', 'gestor'])));
create policy "crm: apaga viagens" on public.viagens
  for delete to authenticated using ((select private.crm_tem_papel(array['admin', 'gestor'])));

-- Fotos das viagens (públicas, aparecem no site).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('viagens', 'viagens', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "crm: envia fotos de viagem" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'viagens' and (select private.crm_tem_papel(array['admin', 'gestor'])));
create policy "crm: troca fotos de viagem" on storage.objects
  for update to authenticated
  using (bucket_id = 'viagens' and (select private.crm_tem_papel(array['admin', 'gestor'])))
  with check (bucket_id = 'viagens' and (select private.crm_tem_papel(array['admin', 'gestor'])));
create policy "crm: apaga fotos de viagem" on storage.objects
  for delete to authenticated
  using (bucket_id = 'viagens' and (select private.crm_tem_papel(array['admin', 'gestor'])));
create policy "crm: ve fotos de viagem" on storage.objects
  for select to authenticated using (bucket_id = 'viagens');
