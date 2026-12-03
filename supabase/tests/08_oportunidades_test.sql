-- Oportunidades: etapas, valor pelos itens, perda com motivo, ganho ligado à compra, RLS e catálogo.
-- Região Sudoeste Goiano: vendedor A joao.exemplo · vendedor B bruno.ficticio · chefe tiago.ficticio.chefe
-- Outra região: vendedora elisa.exemplo
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text, true);
end $$;
create function tests.id(p_email text) returns uuid
language sql security definer set search_path = '' as $$ select id from public.usuarios where email = p_email $$;
create function tests.cliente_de(p_email text) returns uuid
language sql security definer set search_path = '' as $$
  select c.id from public.clientes c join public.usuarios u on u.id = c.vendedor_id
  where u.email = p_email order by c.codigo_erp limit 1 $$;
create function tests.etapa(p_nome text) returns uuid
language sql security definer set search_path = '' as $$ select id from public.etapas_funil where nome = p_nome $$;
create function tests.op(p_titulo text) returns public.oportunidades
language sql security definer set search_path = '' as $$ select * from public.oportunidades where titulo = p_titulo $$;
create function tests.total_ops() returns bigint
language sql security definer set search_path = '' as $$ select count(*) from public.oportunidades $$;
grant execute on all functions in schema tests to anon, authenticated;

-- ---------- básico ----------
select is((select count(*) from public.etapas_funil), 5::bigint, 'cinco etapas padrão');
select is((select string_agg(nome, ' → ' order by ordem) from public.etapas_funil),
  'Prospecção → Proposta → Negociação → Ganho → Perdido', 'etapas na ordem do funil');
select is(public.safra_de('2026-12-03'), '2026/27', 'safra: dezembro de 2026 é 2026/27');
select is(public.safra_de('2026-03-01'), '2025/26', 'safra: março de 2026 é 2025/26');
select throws_ok($$ insert into public.etapas_funil (nome, ordem, tipo) values ('Ganho 2', 95, 'ganho') $$,
  '23505', null, 'só existe uma etapa de ganho');

-- ---------- vendedor A cria uma oportunidade com itens ----------
select tests.logar('joao.exemplo@example.com');
set local role authenticated;

select lives_ok($$
  insert into public.oportunidades (cliente_id, vendedor_id, titulo, etapa_id, data_prevista)
  values (tests.cliente_de('joao.exemplo@example.com'), auth.uid(), 'T-A', tests.etapa('Proposta'), '2026-12-20') $$,
  'vendedor cria oportunidade para cliente da carteira');
select is((tests.op('T-A')).safra, '2026/27', 'safra preenchida pela data prevista');
select lives_ok($$
  insert into public.itens_oportunidade (oportunidade_id, descricao, quantidade, preco_unitario, desconto_pct)
  values ((tests.op('T-A')).id, 'Item 1', 10, 100, 0), ((tests.op('T-A')).id, 'Item 2', 2, 50, 10) $$,
  'vendedor adiciona itens');
select is((tests.op('T-A')).valor_previsto, 1090.00::numeric, 'valor previsto = soma dos itens com desconto');

select throws_ok($$ update public.oportunidades set etapa_id = tests.etapa('Perdido') where titulo = 'T-A' $$,
  '23514', 'Informe o motivo da perda', 'perda sem motivo é recusada');
select throws_ok($$ update public.oportunidades set etapa_id = tests.etapa('Perdido'), motivo_perda = 'outro' where titulo = 'T-A' $$,
  '23514', 'Descreva o motivo da perda', 'motivo "outro" pede descrição');
select lives_ok($$ update public.oportunidades set etapa_id = tests.etapa('Perdido'), motivo_perda = 'preco' where titulo = 'T-A' $$,
  'perda com motivo');
select ok((tests.op('T-A')).fechada_em is not null, 'perda marca a data de fechamento');
select throws_ok($$ insert into public.itens_oportunidade (oportunidade_id, descricao, quantidade, preco_unitario)
  values ((tests.op('T-A')).id, 'Depois', 1, 1) $$, '23514', null, 'itens travados com a oportunidade fechada');
select lives_ok($$ update public.oportunidades set etapa_id = tests.etapa('Negociação') where titulo = 'T-A' $$, 'reabrir');
select ok((tests.op('T-A')).fechada_em is null and (tests.op('T-A')).motivo_perda is null, 'reabrir limpa data e motivo');

select throws_ok($$ update public.oportunidades set compra_id = (select id from public.compras limit 1) where titulo = 'T-A' $$,
  '42501', null, 'ninguém liga compra à mão');

select throws_ok($$
  insert into public.oportunidades (cliente_id, vendedor_id, titulo, etapa_id)
  values (tests.cliente_de('joao.exemplo@example.com'), tests.id('bruno.ficticio@example.com'), 'T-X', tests.etapa('Proposta')) $$,
  '42501', null, 'vendedor não cria em nome de outro');
select throws_ok($$
  insert into public.oportunidades (cliente_id, vendedor_id, titulo, etapa_id)
  values (tests.cliente_de('bruno.ficticio@example.com'), auth.uid(), 'T-Y', tests.etapa('Proposta')) $$,
  '42501', null, 'vendedor não cria para cliente de outra carteira');
select ok((select bool_and(vendedor_id = auth.uid()) from public.oportunidades), 'vendedor só vê as próprias oportunidades');
select lives_ok($$ update public.oportunidades set etapa_id = tests.etapa('Ganho') where titulo = 'T-A' $$, 'ganhar vira pedido');
select throws_ok($$ insert into public.produtos (codigo_erp, nome) values ('X1', 'X') $$, '42501', null, 'vendedor não mexe no catálogo');
select throws_ok($$ select public.importar_produtos('[]') $$, '42501', null, 'vendedor não importa catálogo');
reset role;

-- ---------- chefe ----------
select tests.logar('tiago.ficticio.chefe@example.com');
set local role authenticated;
select ok((select count(*) from public.oportunidades) > 0
  and (select bool_and(c.regiao_id = public.minha_regiao()) from public.oportunidades o join public.clientes c on c.id = o.cliente_id),
  'chefe vê as oportunidades da região, só elas');
select ok((select count(*) from public.oportunidades) < tests.total_ops(), 'chefe não vê outras regiões');
reset role;

-- ---------- compra importada liga ao pedido ganho ----------
select tests.logar('gerencia@example.com');
set local role authenticated;
select is((public.importar_erp('[]'::jsonb, jsonb_build_array(jsonb_build_object('linha', 2,
  'codigo_erp_cliente', (select codigo_erp from public.clientes where id = tests.cliente_de('joao.exemplo@example.com')),
  'data', to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), 'valor', 1090.00))) ->> 'compras_novas')::int, 1,
  'gerência importa a compra');
select ok((tests.op('T-A')).compra_id is not null, 'compra do ERP ligada ao pedido ganho');

select is((public.importar_produtos('[
  {"linha":2,"codigo_erp":"P1001","nome":"Semente nova","categoria":"semente","unidade":"sc","preco_tabela":"450,00"},
  {"linha":3,"codigo_erp":"N1","nome":"Novo","categoria":"outro","preco_tabela":"12,5"},
  {"linha":4,"codigo_erp":"N2","nome":"Ruim","categoria":"brinquedo","preco_tabela":"1"}
]'::jsonb)) - 'erros', '{"produtos_criados":1,"produtos_atualizados":1}'::jsonb, 'catálogo: cria e atualiza por codigo_erp');
select is((select preco_tabela from public.produtos where codigo_erp = 'P1001'), 450.00::numeric, 'preço atualizado');
select is((select count(*) from public.produtos where codigo_erp = 'N2'), 0::bigint, 'categoria inválida não entra');
reset role;

select * from finish();
rollback;
