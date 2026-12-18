-- Curiosidades sobre o destino, mostradas nos detalhes da viagem no site
alter table public.viagens add column if not exists curiosidades text check (curiosidades is null or char_length(curiosidades) <= 2000);
comment on column public.viagens.curiosidades is 'Curiosidades sobre o destino, mostradas nos detalhes da viagem no site';
