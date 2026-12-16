-- Junta clientes repetidos: mantém o cadastro MAIS ANTIGO, completa com o que só
-- os repetidos têm, move viagens/reservas/atendimentos/agenda e apaga os repetidos.
-- Só admin e gestor. Usado pelo botão "Juntar repetidos" em /clientes/novo.

create or replace function public.juntar_clientes_repetidos(p_ids bigint[])
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manter bigint;
  v_apagar bigint[];
  r public.clientes;
begin
  if not private.crm_tem_papel(array['admin', 'gestor']) then
    raise exception 'Só admin ou gestor pode juntar cadastros.' using errcode = '42501';
  end if;
  if coalesce(array_length(p_ids, 1), 0) < 2 then
    raise exception 'Informe pelo menos dois clientes.';
  end if;

  select id into v_manter from public.clientes where id = any(p_ids) order by criado_em, id limit 1;
  select array_agg(id) into v_apagar from public.clientes where id = any(p_ids) and id <> v_manter;
  if v_manter is null or v_apagar is null then
    raise exception 'Clientes não encontrados.';
  end if;

  -- Completa o mais antigo com dados que só os repetidos têm (do mais antigo para o mais novo).
  for r in select * from public.clientes where id = any(v_apagar) order by criado_em, id loop
    -- CPF é único: tira do repetido antes de passar para o mantido.
    update public.clientes set cpf = null where id = r.id;
    update public.clientes c set
      cpf = coalesce(c.cpf, r.cpf),
      nascimento = coalesce(c.nascimento, r.nascimento),
      rg = coalesce(c.rg, r.rg),
      telefone = coalesce(nullif(c.telefone, ''), r.telefone),
      email = coalesce(nullif(c.email, ''), r.email),
      cidade = coalesce(nullif(c.cidade, ''), r.cidade),
      endereco = coalesce(nullif(c.endereco, ''), r.endereco),
      cep = coalesce(c.cep, r.cep), rua = coalesce(c.rua, r.rua), numero = coalesce(c.numero, r.numero),
      complemento = coalesce(c.complemento, r.complemento), bairro = coalesce(c.bairro, r.bairro),
      emg_nome = coalesce(c.emg_nome, r.emg_nome), emg_tel = coalesce(c.emg_tel, r.emg_tel),
      observacoes = case
        when r.observacoes is null or r.observacoes = '' or coalesce(c.observacoes, '') like '%' || r.observacoes || '%' then c.observacoes
        when c.observacoes is null or c.observacoes = '' then r.observacoes
        else c.observacoes || E'\n' || r.observacoes end
    where c.id = v_manter;
  end loop;

  -- Viagens: move só as que o mantido ainda não tem (mesmo destino e data).
  update public.viagens_anteriores v set cliente_id = v_manter
  where v.cliente_id = any(v_apagar)
    and not exists (
      select 1 from public.viagens_anteriores m
      where m.cliente_id = v_manter and upper(trim(m.destino)) = upper(trim(v.destino)) and m.data_viagem is not distinct from v.data_viagem
    );

  update public.reservas set cliente_id = v_manter where cliente_id = any(v_apagar);
  update public.atendimentos set cliente_id = v_manter where cliente_id = any(v_apagar);
  update public.agenda_itens set cliente_id = v_manter where cliente_id = any(v_apagar);
  -- Leads: se o mantido já tem negociação, as dos repetidos eram leads em dobro e somem junto.
  update public.negociacoes set cliente_id = v_manter
  where cliente_id = any(v_apagar) and not exists (select 1 from public.negociacoes where cliente_id = v_manter);

  delete from public.clientes where id = any(v_apagar);
  return v_manter;
end;
$$;

revoke all on function public.juntar_clientes_repetidos(bigint[]) from public, anon;
grant execute on function public.juntar_clientes_repetidos(bigint[]) to authenticated;
