-- Site: cliente que já viajou digita CPF ou RG + data de nascimento e o formulário vem preenchido.
-- Junta o cadastro (clientes) com a reserva mais recente da pessoa (RG, e-mail, endereço, emergência, embarque).
-- Mesmo limite de tentativas da busca antiga (5 erradas por IP em 15 min, 5 por documento em 1 hora).
create or replace function public.buscar_cadastro(p_doc text, p_nascimento date)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text := coalesce(h->>'cf-connecting-ip', btrim(split_part(h->>'x-forwarded-for', ',', 1)), 'desconhecido');
  v_doc text := upper(regexp_replace(coalesce(p_doc, ''), '[^0-9A-Za-z]', '', 'g'));
  v_nasc_br text := to_char(p_nascimento, 'DD/MM/YYYY');
  c public.clientes;
  r public.reservas;
  d jsonb;
  e text[];
  v_ok boolean;
begin
  delete from private.buscas_cliente where em < now() - interval '1 day';
  if (select count(*) from private.buscas_cliente where ip = v_ip and not ok and em > now() - interval '15 minutes') >= 5
     or (select count(*) from private.buscas_cliente where cpf = v_doc and not ok and em > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('status', 'limite');
  end if;
  if length(v_doc) < 5 or p_nascimento is null then return jsonb_build_object('status', 'nao_encontrado'); end if;

  select * into c from public.clientes
   where nascimento = p_nascimento
     and (cpf = v_doc or upper(regexp_replace(coalesce(rg, ''), '[^0-9A-Za-z]', '', 'g')) = v_doc)
   order by criado_em limit 1;

  select * into r from public.reservas x
   where coalesce(x.dados->>'Nascimento', '') = v_nasc_br
     and (regexp_replace(coalesce(x.cpf, x.dados->>'CPF', ''), '\D', '', 'g') = v_doc
          or upper(regexp_replace(coalesce(x.dados->>'RG', ''), '[^0-9A-Za-z]', '', 'g')) = v_doc
          or (c.cpf is not null and regexp_replace(coalesce(x.cpf, x.dados->>'CPF', ''), '\D', '', 'g') = c.cpf))
   order by (x.tipo ilike 'Contratante%') desc, x.recebido_em desc limit 1;

  v_ok := c.id is not null or r.id is not null;
  insert into private.buscas_cliente (ip, cpf, ok) values (v_ip, v_doc, v_ok);
  if not v_ok then return jsonb_build_object('status', 'nao_encontrado'); end if;

  d := coalesce(r.dados, '{}'::jsonb);
  -- "Rua X, 12 - apto 3 - Bairro, Cidade - CEP 00000-000"
  e := regexp_match(coalesce(d->>'Endereço', ''), '^(.*?),\s*([^,]+?)(?:\s+-\s+(.*?))?\s+-\s+([^,]+),\s*(.*?)\s+-\s+CEP\s*([0-9.-]+)\s*$');

  return jsonb_strip_nulls(jsonb_build_object(
    'status', 'ok',
    'nome', coalesce(nullif(c.nome, ''), nullif(d->>'Nome', ''), r.nome),
    'cpf', coalesce(c.cpf, nullif(regexp_replace(coalesce(r.cpf, d->>'CPF', ''), '\D', '', 'g'), '')),
    'rg', coalesce(nullif(c.rg, ''), nullif(d->>'RG', '')),
    'telefone', coalesce(nullif(c.telefone, ''), nullif(d->>'Telefone', '')),
    'email', coalesce(nullif(c.email, ''), nullif(d->>'E-mail', '')),
    'cep', coalesce(nullif(c.cep, ''), e[6]),
    'rua', coalesce(nullif(c.rua, ''), e[1]),
    'numero', coalesce(nullif(c.numero, ''), e[2]),
    'complemento', coalesce(nullif(c.complemento, ''), e[3]),
    'bairro', coalesce(nullif(c.bairro, ''), e[4]),
    'cidade', coalesce(nullif(c.cidade, ''), e[5]),
    'emg_nome', coalesce(nullif(c.emg_nome, ''), nullif(d->>'Emergência (nome)', '')),
    'emg_tel', coalesce(nullif(c.emg_tel, ''), nullif(d->>'Emergência (tel.)', '')),
    'embarque', nullif(d->>'Embarque', '')
  ));
end $$;

revoke all on function public.buscar_cadastro(text, date) from public;
grant execute on function public.buscar_cadastro(text, date) to anon, authenticated;
