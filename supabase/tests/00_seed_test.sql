-- Confere que o seed está carregado (os outros testes dependem dele).
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);
select is((select count(*) from public.regioes), 8::bigint, 'seed: 8 regiões');
select ok((select count(*) from public.clientes) >= 190, 'seed: ~200 clientes');
select ok((select count(*) from public.usuarios where perfil = 'chefe') = 8, 'seed: 1 chefe por região');
select * from finish();
rollback;
