-- Reserva excluída que ainda está na planilha é barrada por reservas_nao_volta, mas este gatilho roda antes
-- e recriava a ficha do cliente a cada sincronização. Agora ele ignora reserva excluída.
do $mig$
declare
  v_def text := pg_get_functiondef('private.reserva_para_cliente'::regproc);
  v_antes text := '  e := private.partes_endereco(new.dados->>''Endereço'');';
  v_guarda text := '  if tg_op = ''INSERT'' and exists (select 1 from public.reservas_excluidas x where x.codigo = new.codigo) then return new; end if;';
begin
  if position('reservas_excluidas' in v_def) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, v_antes, ''))) <> length(v_antes) then
    raise exception 'reserva_para_cliente mudou: revisar antes de aplicar';
  end if;
  execute replace(v_def, v_antes, v_guarda || chr(10) || v_antes);
end
$mig$;
