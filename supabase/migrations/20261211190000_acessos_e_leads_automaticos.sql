-- =============================================================================
-- CRM Bora Ali — acessos da equipe + leads automáticos
--
-- Reaproveita o funil já criado no banco (funil_etapas, negociacoes,
-- negociacao_historico), que é compartilhado com o app do Lovable.
-- Só ACRESCENTA: políticas novas, uma coluna nullable, funções e gatilhos.
-- Não muda a planilha, a página gestao/clientes nem os dados existentes.
-- =============================================================================

-- 1) Acessos: toda a equipe do CRM vê reservas e viagens anteriores -------------
--    (as políticas antigas dos `gestores` continuam valendo; políticas somam)
create policy "crm: equipe le reservas" on public.reservas
  for select to authenticated
  using ((select private.crm_papel()) is not null);
create policy "crm: gestao edita reservas" on public.reservas
  for update to authenticated
  using ((select private.crm_tem_papel(array['admin','gestor'])))
  with check ((select private.crm_tem_papel(array['admin','gestor'])));

create policy "crm: equipe le viagens anteriores" on public.viagens_anteriores
  for select to authenticated
  using ((select private.crm_papel()) is not null);
create policy "crm: equipe cadastra viagens anteriores" on public.viagens_anteriores
  for insert to authenticated
  with check ((select private.crm_papel()) is not null);
create policy "crm: equipe edita viagens anteriores" on public.viagens_anteriores
  for update to authenticated
  using ((select private.crm_papel()) is not null)
  with check ((select private.crm_papel()) is not null);
create policy "crm: gestao apaga viagens anteriores" on public.viagens_anteriores
  for delete to authenticated
  using ((select private.crm_tem_papel(array['admin','gestor'])));

-- 2) Ligação negociação ↔ reserva da planilha ------------------------------------
alter table public.negociacoes add column if not exists reserva_codigo text;
create unique index if not exists negociacoes_reserva_codigo_key
  on public.negociacoes (reserva_codigo) where reserva_codigo is not null;
create index if not exists negociacoes_cliente_idx on public.negociacoes (cliente_id);
create index if not exists negociacoes_responsavel_idx on public.negociacoes (responsavel_id);

-- 3) Distribuição automática de responsável ---------------------------------------
-- Rodízio entre usuários ativos com "recebe leads": quem recebeu há mais tempo
-- (ou nunca) recebe o próximo. Se houver vendedores, só eles entram no rodízio.
create or replace function private.crm_proximo_responsavel()
returns uuid
language sql stable security definer set search_path = '' as $$
  with cand as (
    select u.user_id, u.papel from public.crm_usuarios u where u.ativo and u.recebe_leads
  ), pref as (
    select * from cand where papel = 'vendedor'
    union all
    select * from cand where not exists (select 1 from cand where papel = 'vendedor')
  )
  select p.user_id
  from pref p
  left join lateral (
    select max(n.criado_em) as ultimo from public.negociacoes n where n.responsavel_id = p.user_id
  ) x on true
  order by x.ultimo nulls first, p.user_id
  limit 1
$$;

-- Etapa do funil a partir do status da reserva na planilha.
create or replace function private.etapa_da_reserva(p_status text)
returns smallint
language sql stable security definer set search_path = '' as $$
  select case
    when coalesce(p_status, '') ~* '(cancel|vencid|desist|perdid|estorn)' then
      (select id from public.funil_etapas where sistema_chave = 'perdido')
    when coalesce(p_status, '') ~* '(pago|confirm|quitad|conclu|embarc|realizad)' then
      (select id from public.funil_etapas where sistema_chave = 'ganho')
    else
      (select id from public.funil_etapas where tipo = 'aberta' order by ordem desc limit 1)
  end
$$;

revoke all on function private.crm_proximo_responsavel(), private.etapa_da_reserva(text) from public;
grant execute on function private.crm_proximo_responsavel(), private.etapa_da_reserva(text) to authenticated, service_role;

-- 4) Reserva da planilha → negociação ----------------------------------------------
-- Titular (ordem 1): cria/atualiza a negociação da reserva. Se o cliente já tinha
-- um lead aberto, o lead é convertido nessa reserva (não duplica).
-- Acompanhante novo: vira lead em "Novos Leads" (origem indicação) para a próxima viagem.
create or replace function private.reserva_para_negociacao()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_neg bigint;
  v_etapa smallint;
  v_qtd int;
  v_novos smallint;
begin
  if new.cliente_id is null or coalesce(new.codigo, '') = '' then
    return new;
  end if;

  select count(*) into v_qtd from public.reservas r where r.codigo = new.codigo;
  v_qtd := least(greatest(v_qtd, 1), 999);

  if new.ordem = 1 then
    v_etapa := private.etapa_da_reserva(new.status);
    select n.id into v_neg from public.negociacoes n where n.reserva_codigo = new.codigo;

    if v_neg is null then
      -- converte um lead aberto do mesmo cliente, se houver
      select n.id into v_neg
      from public.negociacoes n
      join public.funil_etapas e on e.id = n.etapa_id
      where n.cliente_id = new.cliente_id and n.reserva_codigo is null and e.tipo = 'aberta'
      order by n.criado_em desc
      limit 1;

      if v_neg is not null then
        update public.negociacoes set
          reserva_codigo = new.codigo,
          etapa_id = v_etapa,
          destino = coalesce(left(new.destino, 150), destino),
          num_pessoas = v_qtd,
          valor_estimado = coalesce(new.total_reserva, valor_estimado)
        where id = v_neg;
        insert into public.negociacao_historico (negociacao_id, tipo, descricao)
        values (v_neg, 'nota', 'Reserva ' || new.codigo || ' feita pelo site (' || coalesce(new.status, 'sem status') || ').');
      else
        insert into public.negociacoes
          (cliente_id, etapa_id, titulo, destino, num_pessoas, valor_estimado, origem, responsavel_id, reserva_codigo)
        values
          (new.cliente_id, v_etapa,
           left('Reserva ' || new.codigo || ' · ' || coalesce(nullif(btrim(new.destino), ''), 'viagem'), 150),
           left(new.destino, 150), v_qtd, new.total_reserva, 'site',
           private.crm_proximo_responsavel(), new.codigo)
        on conflict (reserva_codigo) where reserva_codigo is not null do nothing
        returning id into v_neg;
        if v_neg is not null then
          insert into public.negociacao_historico (negociacao_id, tipo, descricao)
          values (v_neg, 'nota', 'Gerada automaticamente da reserva ' || new.codigo || ' (' || coalesce(new.status, 'sem status') || ').');
        end if;
      end if;
    else
      update public.negociacoes set
        num_pessoas = v_qtd,
        valor_estimado = coalesce(new.total_reserva, valor_estimado),
        destino = coalesce(left(new.destino, 150), destino),
        etapa_id = case
          when tg_op = 'UPDATE' and new.status is distinct from old.status then v_etapa
          else etapa_id end
      where id = v_neg
        and (num_pessoas is distinct from v_qtd
          or valor_estimado is distinct from coalesce(new.total_reserva, valor_estimado)
          or destino is distinct from coalesce(left(new.destino, 150), destino)
          or (tg_op = 'UPDATE' and new.status is distinct from old.status and etapa_id is distinct from v_etapa));
    end if;

  else
    update public.negociacoes set num_pessoas = v_qtd
    where reserva_codigo = new.codigo and num_pessoas is distinct from v_qtd;

    if tg_op = 'INSERT'
       and not exists (select 1 from public.negociacoes n where n.cliente_id = new.cliente_id) then
      select id into v_novos from public.funil_etapas where sistema_chave = 'novos_leads';
      insert into public.negociacoes (cliente_id, etapa_id, titulo, origem, mensagem, responsavel_id)
      values (new.cliente_id, v_novos,
              left('Próxima viagem · ' || coalesce(btrim(new.nome), 'acompanhante'), 150),
              'indicacao',
              left('Viajou como acompanhante na reserva ' || new.codigo ||
                   coalesce(' (' || nullif(btrim(new.destino), '') || ')', '') || '.', 4000),
              private.crm_proximo_responsavel())
      returning id into v_neg;
      insert into public.negociacao_historico (negociacao_id, tipo, descricao)
      values (v_neg, 'nota', 'Lead gerado automaticamente: acompanhante da reserva ' || new.codigo || '.');
    end if;
  end if;

  return new;
end $$;

create trigger reservas_negociacao
  after insert or update on public.reservas
  for each row execute function private.reserva_para_negociacao();

-- 5) Cliente antigo cadastrado na gestão → lead ------------------------------------
-- Só origem "cadastro": os da planilha são tratados pela reserva e os do site
-- (API de orçamento) já chegam com a negociação criada.
create or replace function private.cliente_antigo_para_lead()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_neg bigint;
begin
  if new.origem <> 'cadastro'
     or exists (select 1 from public.negociacoes n where n.cliente_id = new.id) then
    return new;
  end if;
  insert into public.negociacoes (cliente_id, etapa_id, titulo, origem, mensagem, responsavel_id, criado_por)
  values (new.id,
          (select id from public.funil_etapas where sistema_chave = 'novos_leads'),
          left('Cliente antigo · ' || btrim(new.nome), 150),
          'manual',
          left(nullif(btrim(coalesce(new.observacoes, '')), ''), 4000),
          private.crm_proximo_responsavel(),
          new.criado_por)
  returning id into v_neg;
  insert into public.negociacao_historico (negociacao_id, tipo, descricao)
  values (v_neg, 'nota', 'Lead gerado automaticamente: cliente antigo cadastrado na gestão.');
  return new;
end $$;

create trigger clientes_lead_antigo
  after insert on public.clientes
  for each row execute function private.cliente_antigo_para_lead();

revoke all on function private.reserva_para_negociacao(), private.cliente_antigo_para_lead() from public;

-- 6) Gera os leads do que já existe -------------------------------------------------
-- 6a) Reservas (titulares) → negociação na etapa conforme o status
with ins as (
  insert into public.negociacoes
    (cliente_id, etapa_id, titulo, destino, num_pessoas, valor_estimado, origem, responsavel_id, reserva_codigo, criado_em)
  select r.cliente_id,
         private.etapa_da_reserva(r.status),
         left('Reserva ' || r.codigo || ' · ' || coalesce(nullif(btrim(r.destino), ''), 'viagem'), 150),
         left(r.destino, 150),
         least(greatest((select count(*) from public.reservas x where x.codigo = r.codigo), 1), 999),
         r.total_reserva, 'site', private.crm_proximo_responsavel(), r.codigo,
         coalesce(r.recebido_em, now())
  from public.reservas r
  where r.ordem = 1 and r.cliente_id is not null
    and not exists (select 1 from public.negociacoes n where n.reserva_codigo = r.codigo)
  returning id, reserva_codigo
)
insert into public.negociacao_historico (negociacao_id, tipo, descricao)
select id, 'nota', 'Gerada automaticamente da reserva ' || reserva_codigo || ' (dados já existentes).' from ins;

-- 6b) Acompanhantes sem negociação → lead "Próxima viagem"
with acomp as (
  select distinct on (r.cliente_id) r.cliente_id, r.nome, r.codigo, r.destino
  from public.reservas r
  where r.ordem > 1 and r.cliente_id is not null
    and not exists (select 1 from public.negociacoes n where n.cliente_id = r.cliente_id)
  order by r.cliente_id, r.recebido_em desc nulls last
), ins as (
  insert into public.negociacoes (cliente_id, etapa_id, titulo, origem, mensagem, responsavel_id)
  select a.cliente_id,
         (select id from public.funil_etapas where sistema_chave = 'novos_leads'),
         left('Próxima viagem · ' || coalesce(btrim(a.nome), 'acompanhante'), 150),
         'indicacao',
         left('Viajou como acompanhante na reserva ' || a.codigo ||
              coalesce(' (' || nullif(btrim(a.destino), '') || ')', '') || '.', 4000),
         private.crm_proximo_responsavel()
  from acomp a
  returning id, mensagem
)
insert into public.negociacao_historico (negociacao_id, tipo, descricao)
select id, 'nota', 'Lead gerado automaticamente (dados já existentes): ' || mensagem from ins;

-- 6c) Clientes antigos (cadastro) sem negociação → lead
with ins as (
  insert into public.negociacoes (cliente_id, etapa_id, titulo, origem, mensagem, responsavel_id)
  select c.id,
         (select id from public.funil_etapas where sistema_chave = 'novos_leads'),
         left('Cliente antigo · ' || btrim(c.nome), 150),
         'manual',
         left(nullif(btrim(coalesce(c.observacoes, '')), ''), 4000),
         private.crm_proximo_responsavel()
  from public.clientes c
  where c.origem = 'cadastro'
    and not exists (select 1 from public.negociacoes n where n.cliente_id = c.id)
  returning id
)
insert into public.negociacao_historico (negociacao_id, tipo, descricao)
select id, 'nota', 'Lead gerado automaticamente: cliente antigo (dados já existentes).' from ins;
