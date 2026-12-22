-- Dados editados no CRM (telefone, nome, e-mail, documentos, endereço…) ficam em dados._crm_editado
-- e valem por cima da cópia da planilha (a cada 10 min), para o WhatsApp e o contrato não voltarem ao antigo.
create or replace function private.reserva_preserva_crm()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  k text;
  veio_da_planilha boolean;
  ed jsonb;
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
  ed := old.dados -> '_crm_editado';
  if ed is not null and jsonb_typeof(ed) = 'object' then
    new.dados := new.dados || ed;
    if ed ? 'Telefone' then new.telefone := ed ->> 'Telefone'; end if;
    if ed ? 'Nome' then new.nome := ed ->> 'Nome'; end if;
    if ed ? 'E-mail' then new.email := ed ->> 'E-mail'; end if;
    if ed ? 'CPF' then new.cpf := ed ->> 'CPF'; end if;
    if ed ? 'Nascimento' then new.nascimento := ed ->> 'Nascimento'; end if;
    if ed ? 'Embarque' then new.embarque := ed ->> 'Embarque'; end if;
  end if;
  return new;
end;
$$;
