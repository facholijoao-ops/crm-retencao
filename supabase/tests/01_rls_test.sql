-- RLS por perfil: o que cada um lê, o que edita e o que é negado.
-- Usuários do seed (scripts/gerar_seed.py): região Sudoeste Goiano
--   vendedor A joao.exemplo@example.com · vendedor B bruno.ficticio@example.com
--   chefe tiago.ficticio.chefe@example.com · outra região: vendedora elisa.exemplo@example.com
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create schema tests;
grant usage on schema tests to anon, authenticated;

-- "loga" como o usuário do e-mail (simula o JWT que o Supabase manda para o Postgres)
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text,
    true);
end $$;

-- leituras de apoio que ignoram a RLS
create function tests.id(p_email text) returns uuid
language sql security definer set search_path = '' as $$ select id from public.usuarios where email = p_email $$;
create function tests.cliente_de(p_email text) returns uuid
language sql security definer set search_path = '' as $$
  select c.id from public.clientes c join public.usuarios u on u.id = c.vendedor_id
  where u.email = p_email order by c.codigo_erp limit 1 $$;
create function tests.cliente(p_id uuid) returns public.clientes
language sql security definer set search_path = '' as $$ select * from public.clientes where id = p_id $$;
create function tests.total_clientes_regiao(p_email text) returns bigint
language sql security definer set search_path = '' as $$
  select count(*) from public.clientes c join public.usuarios u on u.regiao_id = c.regiao_id where u.email = p_email $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ======================= vendedor A =======================
select tests.logar('joao.exemplo@example.com');
set local role authenticated;

select is(public.meu_perfil(), 'vendedor'::public.perfil, 'vendedor: meu_perfil() = vendedor');
select ok((select count(*) from public.clientes) > 0, 'vendedor: vê a própria carteira');
select ok((select bool_and(vendedor_id = auth.uid()) from public.clientes), 'vendedor: só vê clientes com vendedor_id = ele');
select is((select count(*) from public.clientes where id = tests.cliente_de('bruno.ficticio@example.com')), 0::bigint,
  'vendedor: cliente de outro vendedor da mesma região não aparece (nem pela URL)');
select is((select count(*) from public.clientes where id = tests.cliente_de('elisa.exemplo@example.com')), 0::bigint,
  'vendedor: cliente de outra região não aparece');
select ok((select count(*) from public.compras) > 0, 'vendedor: vê compras dos próprios clientes');
select is((select count(*) from public.compras p where not exists (select 1 from public.clientes c where c.id = p.cliente_id)), 0::bigint,
  'vendedor: não vê compras de clientes alheios');
select is((select count(*) from public.usuarios), 1::bigint, 'vendedor: em usuarios só enxerga a si mesmo');
select is((select count(*) from public.regras_regua), 1::bigint, 'vendedor: lê as regras da régua');

select lives_ok($$ update public.clientes set telefone = '00911112222' where id = tests.cliente_de('joao.exemplo@example.com') $$,
  'vendedor: edita telefone do próprio cliente');
select is((tests.cliente(tests.cliente_de('joao.exemplo@example.com'))).telefone, '00911112222', 'vendedor: telefone gravado');
select throws_ok($$ update public.clientes set status = 'ativo' where id = tests.cliente_de('joao.exemplo@example.com') $$,
  '42501', 'Sem permissão para alterar código, região, status ou dados de compra do cliente', 'vendedor: não muda status');
select throws_ok($$ update public.clientes set ciclo_dias = 10 where id = tests.cliente_de('joao.exemplo@example.com') $$,
  '42501', null, 'vendedor: não muda ciclo_dias');
select throws_ok($$ update public.clientes set vendedor_id = tests.id('bruno.ficticio@example.com') where id = tests.cliente_de('joao.exemplo@example.com') $$,
  '42501', null, 'vendedor: não troca o vendedor do cliente');

update public.clientes set telefone = '00000000000' where id = tests.cliente_de('bruno.ficticio@example.com');
select isnt((tests.cliente(tests.cliente_de('bruno.ficticio@example.com'))).telefone, '00000000000',
  'vendedor: update em cliente alheio não altera nada');
delete from public.clientes where id = tests.cliente_de('joao.exemplo@example.com');
select ok((tests.cliente(tests.cliente_de('joao.exemplo@example.com'))).id is not null, 'vendedor: não apaga cliente');
select throws_ok($$ insert into public.clientes (codigo_erp, nome, regiao_id) values ('X1', 'X', public.minha_regiao()) $$,
  '42501', null, 'vendedor: não cria cliente');
select throws_ok($$ insert into public.compras (cliente_id, data, valor) values (tests.cliente_de('joao.exemplo@example.com'), current_date, 1) $$,
  '42501', null, 'vendedor: não lança compra');

select lives_ok($$ insert into public.contatos (cliente_id, usuario_id, tipo, resultado)
  values (tests.cliente_de('joao.exemplo@example.com'), auth.uid(), 'ligacao', 'conversou') $$,
  'vendedor: registra contato com o próprio cliente');
select throws_ok($$ insert into public.contatos (cliente_id, usuario_id, tipo)
  values (tests.cliente_de('bruno.ficticio@example.com'), auth.uid(), 'ligacao') $$,
  '42501', null, 'vendedor: não registra contato com cliente alheio');
select throws_ok($$ insert into public.contatos (cliente_id, usuario_id, tipo)
  values (tests.cliente_de('joao.exemplo@example.com'), tests.id('bruno.ficticio@example.com'), 'ligacao') $$,
  '42501', null, 'vendedor: não registra contato em nome de outro');

update public.regras_regua set prazo_vendedor_dias = 99;
select is((select prazo_vendedor_dias from public.regras_regua), 3, 'vendedor: não altera as regras da régua');
select throws_ok($$ select public.importar_erp('[]', '[]') $$, '42501', null, 'vendedor: não importa');

-- ======================= chefe =======================
select tests.logar('tiago.ficticio.chefe@example.com');

select is(public.meu_perfil(), 'chefe'::public.perfil, 'chefe: meu_perfil() = chefe');
select is((select count(*) from public.clientes), tests.total_clientes_regiao('tiago.ficticio.chefe@example.com'),
  'chefe: vê todos os clientes da região');
select ok((select bool_and(regiao_id = public.minha_regiao()) from public.clientes), 'chefe: só clientes da própria região');
select is((select count(*) from public.clientes where id = tests.cliente_de('elisa.exemplo@example.com')), 0::bigint,
  'chefe: cliente de outra região não aparece');
select ok((select bool_and(regiao_id = public.minha_regiao()) from public.usuarios), 'chefe: só usuários da própria região');

select lives_ok($$ update public.clientes set vendedor_id = tests.id('bruno.ficticio@example.com')
  where id = tests.cliente_de('joao.exemplo@example.com') $$, 'chefe: reatribui vendedor dentro da região');
select throws_ok($$ update public.clientes set vendedor_id = tests.id('elisa.exemplo@example.com')
  where id = tests.cliente_de('bruno.ficticio@example.com') $$,
  '23514', null, 'chefe: não atribui vendedor de outra região');
select throws_ok($$ update public.clientes set vendedor_id = tests.id('tiago.ficticio.chefe@example.com')
  where id = tests.cliente_de('bruno.ficticio@example.com') $$,
  '23514', null, 'chefe: não atribui cliente a quem não é vendedor');
select throws_ok($$ update public.clientes set status = 'inativo' where id = tests.cliente_de('bruno.ficticio@example.com') $$,
  '42501', null, 'chefe: não muda status');
select throws_ok($$ update public.clientes set regiao_id = (select id from public.regioes where nome = 'Norte Mato-grossense')
  where id = tests.cliente_de('bruno.ficticio@example.com') $$,
  '42501', null, 'chefe: não muda a região do cliente');
update public.clientes set vendedor_id = null where id = tests.cliente_de('elisa.exemplo@example.com');
select ok((tests.cliente(tests.cliente_de('elisa.exemplo@example.com'))).vendedor_id is not null,
  'chefe: update em cliente de outra região não altera nada');
select throws_ok($$ select public.importar_erp('[]', '[]') $$, '42501', null, 'chefe: não importa');
update public.regras_regua set prazo_vendedor_dias = 99;
select is((select prazo_vendedor_dias from public.regras_regua), 3, 'chefe: não altera as regras da régua');

-- ======================= gerência =======================
select tests.logar('gerencia@example.com');

select is((select count(*) from public.usuarios where perfil = 'chefe'), 8::bigint, 'gerência: vê os usuários de todas as regiões');
select ok((select count(*) from public.clientes) >= 190 and (select count(distinct regiao_id) from public.clientes) = 8,
  'gerência: vê os clientes das 8 regiões');
select lives_ok($$ update public.regras_regua set prazo_vendedor_dias = 4 $$, 'gerência: altera as regras da régua');
select is((select prazo_vendedor_dias from public.regras_regua), 4, 'gerência: nova regra gravada');
select throws_ok($$ update public.clientes set vendedor_id = tests.id('elisa.exemplo@example.com')
  where id = tests.cliente_de('bruno.ficticio@example.com') $$,
  '23514', null, 'gerência: também não põe vendedor de outra região no cliente');

-- ======================= usuário desativado e anônimo =======================
reset role;
update public.usuarios set ativo = false where email = 'bruno.ficticio@example.com';
select tests.logar('bruno.ficticio@example.com');
set local role authenticated;
select is((select count(*) from public.clientes), 0::bigint, 'usuário desativado não vê nenhum cliente');

reset role;
set local role anon;
select throws_ok($$ select * from public.clientes $$, '42501', null, 'anônimo: sem acesso às tabelas');

reset role;
select * from finish();
rollback;
