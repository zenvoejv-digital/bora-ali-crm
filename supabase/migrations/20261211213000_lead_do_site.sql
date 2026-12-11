-- =============================================================================
-- CRM Bora Ali — Etapa 3: pedidos de orçamento do site viram leads
-- Chamado só pelo servidor do CRM (chave secreta / service_role), depois de
-- validar os dados, o anti-spam e o Turnstile. Só ACRESCENTA objetos.
-- =============================================================================

-- Origem do anúncio e consentimento LGPD guardados na negociação
alter table public.negociacoes
  add column if not exists utm_source   text check (length(utm_source)   <= 150),
  add column if not exists utm_medium   text check (length(utm_medium)   <= 150),
  add column if not exists utm_campaign text check (length(utm_campaign) <= 150),
  add column if not exists utm_term     text check (length(utm_term)     <= 150),
  add column if not exists utm_content  text check (length(utm_content)  <= 150),
  add column if not exists pagina_origem text check (length(pagina_origem) <= 500),
  add column if not exists consentimento_lgpd_em timestamptz;

-- Telefone no formato nacional (DDD + número), sem o 55.
create or replace function private.tel_nacional(p text)
returns text
language sql immutable set search_path = '' as $$
  select case
    when d is null or d = '' then null
    when length(d) in (12, 13) and left(d, 2) = '55' then substr(d, 3)
    else d
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

create or replace function public.registrar_lead_site(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_nome     text := left(btrim(p->>'nome'), 120);
  v_tel_nac  text := private.tel_nacional(p->>'telefone');
  v_email    text := lower(nullif(btrim(coalesce(p->>'email', '')), ''));
  v_destino  text := left(nullif(btrim(coalesce(p->>'destino', '')), ''), 150);
  v_cliente  bigint;
  v_neg      bigint;
  v_novos    smallint;
  v_detalhes text;
begin
  if coalesce(v_nome, '') = '' or v_tel_nac is null or length(v_tel_nac) not between 10 and 11 then
    raise exception 'dados_invalidos' using errcode = '22023';
  end if;

  -- 1) cliente: reaproveita por e-mail ou telefone; senão cadastra (origem site)
  select c.id into v_cliente
  from public.clientes c
  where (v_email is not null and lower(c.email) = v_email)
     or private.tel_nacional(c.telefone) = v_tel_nac
  order by (v_email is not null and lower(c.email) = v_email) desc, c.id
  limit 1;

  if v_cliente is null then
    insert into public.clientes (nome, telefone, email, cidade, aceita_novidades, origem)
    values (v_nome,
            p->>'telefone',
            v_email,
            left(nullif(btrim(coalesce(p->>'cidade', '')), ''), 100),
            coalesce((p->>'aceita_novidades')::boolean, false),
            'site')
    returning id into v_cliente;
  else
    update public.clientes c set
      email = coalesce(c.email, v_email),
      telefone = coalesce(c.telefone, p->>'telefone'),
      cidade = coalesce(c.cidade, left(nullif(btrim(coalesce(p->>'cidade', '')), ''), 100)),
      aceita_novidades = c.aceita_novidades or coalesce((p->>'aceita_novidades')::boolean, false)
    where c.id = v_cliente;
  end if;

  -- 2) envio repetido em 10 minutos = o mesmo pedido (não duplica)
  select n.id into v_neg
  from public.negociacoes n
  where n.cliente_id = v_cliente and n.origem = 'site' and n.reserva_codigo is null
    and n.criado_em > now() - interval '10 minutes'
  order by n.criado_em desc
  limit 1;
  if v_neg is not null then
    return jsonb_build_object('negociacao_id', v_neg, 'cliente_id', v_cliente, 'duplicado', true);
  end if;

  -- 3) negociação em Novos Leads, com responsável por rodízio
  select id into v_novos from public.funil_etapas where sistema_chave = 'novos_leads';

  insert into public.negociacoes (
    cliente_id, etapa_id, titulo, destino, data_viagem, num_pessoas, mensagem, origem, responsavel_id,
    utm_source, utm_medium, utm_campaign, utm_term, utm_content, pagina_origem, consentimento_lgpd_em)
  values (
    v_cliente, v_novos,
    left('Orçamento · ' || coalesce(v_destino, 'viagem'), 150),
    v_destino,
    nullif(p->>'data_viagem', '')::date,
    nullif(p->>'num_pessoas', '')::int,
    left(nullif(btrim(coalesce(p->>'mensagem', '')), ''), 4000),
    'site',
    private.crm_proximo_responsavel(),
    left(nullif(p->>'utm_source', ''), 150),
    left(nullif(p->>'utm_medium', ''), 150),
    left(nullif(p->>'utm_campaign', ''), 150),
    left(nullif(p->>'utm_term', ''), 150),
    left(nullif(p->>'utm_content', ''), 150),
    left(nullif(p->>'pagina', ''), 500),
    case when (p->>'consentimento_lgpd')::boolean then now() end)
  returning id into v_neg;

  -- 4) primeiro registro no histórico
  v_detalhes := concat_ws(' · ',
    'Pedido de orçamento pelo site',
    case when v_destino is not null then 'destino: ' || v_destino end,
    case when nullif(p->>'data_viagem', '') is not null then 'data: ' || to_char((p->>'data_viagem')::date, 'DD/MM/YYYY') end,
    case when nullif(p->>'num_pessoas', '') is not null then (p->>'num_pessoas') || ' pessoa(s)' end,
    case when nullif(p->>'utm_source', '') is not null then
      'veio de: ' || concat_ws(' / ', p->>'utm_source', nullif(p->>'utm_medium', ''), nullif(p->>'utm_campaign', '')) end);
  insert into public.negociacao_historico (negociacao_id, tipo, descricao)
  values (v_neg, 'nota', left(v_detalhes, 4000));

  return jsonb_build_object('negociacao_id', v_neg, 'cliente_id', v_cliente, 'duplicado', false);
end $$;

revoke all on function public.registrar_lead_site(jsonb) from public, anon, authenticated;
grant execute on function public.registrar_lead_site(jsonb) to service_role;
revoke all on function private.tel_nacional(text) from public;
grant execute on function private.tel_nacional(text) to service_role, authenticated;
