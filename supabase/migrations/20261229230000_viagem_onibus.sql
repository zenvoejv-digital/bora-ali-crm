-- Divisão dos passageiros em 1 ou 2 ônibus na lista de embarque (46 lugares cada). Só o servidor do CRM lê e grava.
create table if not exists public.viagem_onibus (
  viagem_id text primary key references public.viagens (id) on update cascade on delete cascade,
  quantidade smallint not null default 1 check (quantidade in (1, 2)),
  -- "BA-ABC123-1" (reserva-passageiro) → 1 ou 2
  lugares jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
alter table public.viagem_onibus enable row level security;
revoke all on public.viagem_onibus from anon, authenticated;
grant select, insert, update, delete on public.viagem_onibus to service_role;
