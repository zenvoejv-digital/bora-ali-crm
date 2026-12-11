-- Testes de permissão da etapa 1. Rode no SQL Editor do Supabase.
-- Tudo acontece dentro de transações com ROLLBACK: nada é gravado.
-- Rode um bloco por vez (o editor mostra só o resultado do último SELECT).

-- 1) Visitante (anon): vê a marca, não vê a equipe.
begin;
set local role anon;
select 'anon vê marca' as teste, count(*) = 1 as ok from public.crm_config;
rollback;

begin;
set local role anon;
select count(*) from public.crm_usuarios;  -- esperado: ERRO "permission denied"
rollback;

-- 2) Gestora (admin): papel admin e continua vendo clientes e reservas.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select user_id from public.gestores limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
select 'papel'            as teste, private.crm_papel() as valor
union all select 'usuarios', count(*)::text from public.crm_usuarios
union all select 'clientes', count(*)::text from public.clientes
union all select 'reservas', count(*)::text from public.reservas;
rollback;

-- 3) Conta logada sem cadastro no CRM: não vê nada da equipe.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
set local role authenticated;
select 'sem cadastro' as teste,
       private.crm_papel() is null as sem_papel,
       (select count(*) from public.crm_usuarios) = 0 as nao_ve_equipe;
rollback;
