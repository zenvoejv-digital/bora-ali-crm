-- Etapa 3: contratos assinados, comprovantes e autorizações ficam no CRM.
-- Bucket privado: só o servidor (chave secreta) lê e grava; o CRM entrega com login ou com a chave da reserva.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf', 'text/html'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf', 'text/html'];
