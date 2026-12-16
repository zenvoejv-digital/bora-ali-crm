-- Etapa 2: reservas do site entram pelo CRM; status muda no CRM e vai para a planilha.
-- Token CRM↔planilha no Vault (criado fora deste arquivo): planilha_token.

-- Só o servidor (chave secreta) lê o token: o CRM e a planilha (que usa a mesma chave secreta).
create or replace function public.planilha_token()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'planilha_token' limit 1;
$$;
revoke all on function public.planilha_token() from public, anon, authenticated;
grant execute on function public.planilha_token() to service_role;

-- A cópia da planilha (a cada 10 min) não apaga o que é só do CRM:
-- • chaves "_crm..." em `dados` continuam;
-- • status mudado no CRM e ainda não confirmado pela planilha (_crm_status_pendente) fica valendo.
-- O CRM sempre grava pelo menos uma chave "_crm..." em `dados`; a planilha nunca.
create or replace function private.reserva_preserva_crm()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  k text;
  veio_da_planilha boolean;
begin
  if old.dados is null then return new; end if;
  select not exists (select 1 from jsonb_object_keys(coalesce(new.dados, '{}'::jsonb)) j(chave) where j.chave like '\_crm%')
    into veio_da_planilha;
  if not veio_da_planilha then return new; end if;
  for k in select j.chave from jsonb_object_keys(old.dados) j(chave) where j.chave like '\_crm%' loop
    new.dados := jsonb_set(coalesce(new.dados, '{}'::jsonb), array[k], old.dados -> k, true);
  end loop;
  if old.dados ? '_crm_status_pendente' then
    new.status := old.status;
    new.dados := jsonb_set(new.dados, '{Status}', to_jsonb(old.status), true);
  end if;
  return new;
end;
$$;

drop trigger if exists reservas_preserva_crm on public.reservas;
create trigger reservas_preserva_crm before update on public.reservas
  for each row execute function private.reserva_preserva_crm();

create index if not exists reservas_crm_pendente_idx on public.reservas ((dados ->> '_crm_planilha')) where dados ? '_crm_planilha';

-- A cada 5 minutos: reenvia para a planilha o que ficou pendente (reserva ou status).
select cron.unschedule('crm-planilha-pendentes') where exists (select 1 from cron.job where jobname = 'crm-planilha-pendentes');
select cron.schedule(
  'crm-planilha-pendentes',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://crm.boraaliexcursoes.com.br/api/cron/planilha',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_token' limit 1)
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);
