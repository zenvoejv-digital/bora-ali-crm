-- Reserva perdida: o gestor exclui do CRM. A planilha (cópia de segurança) guarda a linha como "Cancelada",
-- e a cópia da planilha para o banco (a cada 10 min) não traz a reserva de volta.
create table if not exists public.reservas_excluidas (
  codigo text primary key,
  excluida_em timestamptz not null default now(),
  por text,
  motivo text,
  resumo jsonb
);
alter table public.reservas_excluidas enable row level security;
revoke all on public.reservas_excluidas from anon, authenticated;

create or replace function private.reserva_nao_volta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.reservas_excluidas e where e.codigo = new.codigo) then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists reservas_nao_volta on public.reservas;
create trigger reservas_nao_volta before insert on public.reservas
  for each row execute function private.reserva_nao_volta();
