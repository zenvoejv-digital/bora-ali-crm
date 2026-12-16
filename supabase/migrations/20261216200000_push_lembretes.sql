-- Avisos no celular/computador com o CRM fechado (Web Push).
-- As chaves (VAPID) e o token do agendamento ficam no Vault do Supabase,
-- criados fora deste arquivo: push_vapid_publica, push_vapid_privada, push_cron_token.

create table if not exists public.push_inscricoes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  aparelho    text,
  criado_em   timestamptz not null default now(),
  usado_em    timestamptz
);
create index if not exists push_inscricoes_user_idx on public.push_inscricoes (user_id);
alter table public.push_inscricoes enable row level security;

-- Cada pessoa da equipe só vê e mexe nos próprios aparelhos.
create policy "crm: ve os proprios aparelhos" on public.push_inscricoes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "crm: inscreve o proprio aparelho" on public.push_inscricoes
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.crm_papel()) is not null);
create policy "crm: atualiza o proprio aparelho" on public.push_inscricoes
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "crm: remove o proprio aparelho" on public.push_inscricoes
  for delete to authenticated using (user_id = (select auth.uid()));

-- Registro do que já foi avisado (para não repetir). Só o servidor usa.
create table if not exists public.push_enviados (
  user_id    uuid not null references auth.users (id) on delete cascade,
  chave      text not null,          -- "v:<id do lembrete>" ou "d:<AAAA-MM-DD>" (resumo do dia)
  enviado_em timestamptz not null default now(),
  primary key (user_id, chave)
);
alter table public.push_enviados enable row level security;
revoke all on public.push_enviados from anon, authenticated;

-- Chave pública (precisa estar no navegador para inscrever o aparelho).
create or replace function public.push_chave_publica()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_publica' limit 1;
$$;
revoke all on function public.push_chave_publica() from public, anon;
grant execute on function public.push_chave_publica() to authenticated;

-- Tudo o que o envio precisa: só o servidor (chave secreta) pode ler.
create or replace function public.push_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_object_agg(name, decrypted_secret)
  from vault.decrypted_secrets
  where name in ('push_vapid_publica', 'push_vapid_privada', 'push_cron_token');
$$;
revoke all on function public.push_config() from public, anon, authenticated;
grant execute on function public.push_config() to service_role;

-- A cada 5 minutos o Supabase chama o CRM, que manda os avisos que venceram.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

select cron.unschedule('crm-lembretes-push') where exists (select 1 from cron.job where jobname = 'crm-lembretes-push');
select cron.schedule(
  'crm-lembretes-push',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://crm.boraaliexcursoes.com.br/api/cron/lembretes',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_token' limit 1)
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    );
  $job$
);
