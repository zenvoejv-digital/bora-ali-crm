-- Lembretes criados sozinhos pelo CRM (cobrar restante, decidir prazo vencido, conferir comprovante):
-- a chave evita repetir o mesmo lembrete e deixa o CRM concluir quando a situação se resolve.
alter table public.agenda_itens add column if not exists chave text;
create unique index if not exists agenda_itens_chave_idx on public.agenda_itens (chave) where chave is not null;
