-- Horários da viagem mostrados no site (detalhes da viagem)
alter table public.viagens
  add column if not exists horario_saida text check (horario_saida is null or char_length(horario_saida) <= 120),
  add column if not exists horario_retorno text check (horario_retorno is null or char_length(horario_retorno) <= 120);
comment on column public.viagens.horario_saida is 'Saída do ônibus, mostrada no site (ex.: 05:00 de Sorocaba)';
comment on column public.viagens.horario_retorno is 'Retorno previsto, mostrado no site';
