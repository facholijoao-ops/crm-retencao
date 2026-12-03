-- importar_erp(): upsert por codigo_erp, compras duplicadas ignoradas, erros por linha, recálculo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

create schema tests;
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text, true);
end $$;
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

create temp table r (n int primary key, res jsonb);
grant all on r to authenticated;

-- planilha de teste (como o navegador envia depois de ler o .xlsx)
create temp table planilha as select
  $$[
    {"linha": 2, "codigo_erp": "T0001", "nome": "Fazenda Teste Um", "cidade": "Rio Verde", "uf": "go",
     "cultura": "Soja", "telefone": "(00) 91234-5678", "email_vendedor": "JOAO.EXEMPLO@example.com", "regiao": "sudoeste goiano"},
    {"linha": 3, "codigo_erp": "T0002", "nome": "Sítio Teste Dois", "regiao": "Sudoeste Goiano"},
    {"linha": 4, "codigo_erp": "T0003", "nome": "Região errada", "regiao": "Atlântida"},
    {"linha": 5, "codigo_erp": "T0004", "nome": "Vendedor de outra região", "regiao": "Sudoeste Goiano",
     "email_vendedor": "elisa.exemplo@example.com"},
    {"linha": 6, "codigo_erp": "T0005", "nome": "Vendedor inexistente", "regiao": "Sudoeste Goiano",
     "email_vendedor": "ninguem@example.com"},
    {"linha": 7, "codigo_erp": "", "nome": "Sem código", "regiao": "Sudoeste Goiano"},
    {"linha": 8, "codigo_erp": "T0001", "nome": "Código repetido", "regiao": "Sudoeste Goiano"},
    {"linha": 9, "codigo_erp": "T0006", "nome": "UF ruim", "uf": "Goiás", "regiao": "Sudoeste Goiano"},
    {"linha": 10, "codigo_erp": "C00001", "nome": "Cliente do seed renomeado", "regiao": "Sudoeste Goiano"}
  ]$$::jsonb as clientes,
  $$[
    {"linha": 2, "codigo_erp_cliente": "T0001", "data": "10/01/2025", "valor": "1.000,50"},
    {"linha": 3, "codigo_erp_cliente": "T0001", "data": "10/03/2025", "valor": 2000},
    {"linha": 4, "codigo_erp_cliente": "T0001", "data": "2025-06-08", "valor": "3000,00"},
    {"linha": 5, "codigo_erp_cliente": "T0001", "data": "10/03/2025", "valor": "2000"},
    {"linha": 6, "codigo_erp_cliente": "T0002", "data": "31/02/2025", "valor": "10"},
    {"linha": 7, "codigo_erp_cliente": "T0002", "data": "01/02/2025", "valor": "dez reais"},
    {"linha": 8, "codigo_erp_cliente": "NAOEXISTE", "data": "01/02/2025", "valor": "10"},
    {"linha": 9, "codigo_erp_cliente": "T0002", "data": "01/01/2999", "valor": "10"},
    {"linha": 10, "codigo_erp_cliente": "T0002", "data": "01/02/2025", "valor": "0"},
    {"linha": 11, "codigo_erp_cliente": "T0002", "data": "15/05/2025", "valor": "500"}
  ]$$::jsonb as compras;
grant select on planilha to authenticated;

select tests.logar('gerencia@example.com');
set local role authenticated;

insert into r select 1, public.importar_erp(clientes, compras) from planilha;

select is((select res -> 'clientes_criados' from r where n = 1), '2'::jsonb, '1ª importação: 2 clientes criados');
select is((select res -> 'clientes_atualizados' from r where n = 1), '1'::jsonb, '1ª importação: 1 cliente do seed atualizado');
select is((select res -> 'compras_novas' from r where n = 1), '4'::jsonb, '1ª importação: 4 compras novas');
select is((select res -> 'compras_ignoradas' from r where n = 1), '1'::jsonb, '1ª importação: compra repetida na planilha ignorada');
select is((select jsonb_array_length(res -> 'erros') from r where n = 1), 11, '1ª importação: 11 linhas com erro');

select is((select array_agg(e ->> 'linha' order by e ->> 'aba', (e ->> 'linha')::int)
             from r, jsonb_array_elements(res -> 'erros') e where n = 1 and e ->> 'aba' = 'clientes'),
          array['4','5','6','7','8','9'], 'erros de clientes nas linhas certas');
select is((select array_agg(e ->> 'linha' order by (e ->> 'linha')::int)
             from r, jsonb_array_elements(res -> 'erros') e where n = 1 and e ->> 'aba' = 'compras'),
          array['6','7','8','9','10'], 'erros de compras nas linhas certas');
select ok((select bool_and(length(e ->> 'motivo') > 5) from r, jsonb_array_elements(res -> 'erros') e where n = 1),
  'todo erro tem motivo');
select ok((select e ->> 'motivo' from r, jsonb_array_elements(res -> 'erros') e
           where n = 1 and e ->> 'aba' = 'clientes' and e ->> 'linha' = '4') like '%Atlântida%',
  'motivo cita a região não encontrada');

-- dados gravados
select is((select uf from public.clientes where codigo_erp = 'T0001'), 'GO', 'uf em maiúsculas');
select is((select telefone from public.clientes where codigo_erp = 'T0001'), '00912345678', 'telefone só com dígitos');
select is((select cultura from public.clientes where codigo_erp = 'T0001'), 'soja', 'cultura em minúsculas');
select is((select u.email from public.clientes c join public.usuarios u on u.id = c.vendedor_id where codigo_erp = 'T0001'),
  'joao.exemplo@example.com', 'vendedor encontrado pelo e-mail, sem diferenciar maiúsculas');
select ok((select vendedor_id is null from public.clientes where codigo_erp = 'T0002'), 'cliente sem e-mail fica sem vendedor');
select is((select sum(valor) from public.compras p join public.clientes c on c.id = p.cliente_id where codigo_erp = 'T0001'),
  6000.50::numeric, 'valores com vírgula e ponto de milhar lidos certo');
select is((select ultima_compra from public.clientes where codigo_erp = 'T0001'), '2025-06-08'::date, 'ultima_compra recalculada');
-- 10/01 → 10/03 → 08/06/2025: 149 dias em 2 intervalos = 74,5 → 75
select is((select ciclo_dias from public.clientes where codigo_erp = 'T0001'), 75, 'ciclo_dias = média entre compras');
select is((select ciclo_dias from public.clientes where codigo_erp = 'T0002'), 90, 'uma compra só: ciclo 90');
select is((select nome from public.clientes where codigo_erp = 'C00001'), 'Cliente do seed renomeado', 'cliente existente atualizado');

-- 2ª importação da mesma planilha: nada duplica
insert into r select 2, public.importar_erp(clientes, compras) from planilha;
select is((select res -> 'clientes_criados' from r where n = 2), '0'::jsonb, '2ª importação: 0 criados');
select is((select res -> 'clientes_atualizados' from r where n = 2), '0'::jsonb, '2ª importação: 0 atualizados');
select is((select res -> 'compras_novas' from r where n = 2), '0'::jsonb, '2ª importação: 0 compras novas');
select is((select res -> 'compras_ignoradas' from r where n = 2), '5'::jsonb, '2ª importação: todas as compras ignoradas');
select is((select count(*) from public.compras p join public.clientes c on c.id = p.cliente_id where codigo_erp = 'T0001'),
  3::bigint, 'nenhuma compra duplicada');

-- e-mail vazio mantém o vendedor que o chefe atribuiu no app
update public.clientes set vendedor_id = (select id from public.usuarios where email = 'bruno.ficticio@example.com')
  where codigo_erp = 'T0002';
select lives_ok($i$ select public.importar_erp('[{"linha":2,"codigo_erp":"T0002","nome":"Sítio Teste Dois","regiao":"Sudoeste Goiano"}]', '[]') $i$,
  'reimporta cliente sem e-mail de vendedor');
select is((select u.email from public.clientes c join public.usuarios u on u.id = c.vendedor_id where codigo_erp = 'T0002'),
  'bruno.ficticio@example.com', 'e-mail vazio na planilha não apaga o vendedor atual');

-- compra nova: cliente volta para ativo e as tarefas abertas são concluídas
reset role;
update public.clientes set status = 'em_risco' where codigo_erp = 'T0001';
insert into public.tarefas (cliente_id, responsavel_id, nivel, prazo)
  select c.id, c.vendedor_id, 'vendedor', current_date + 3 from public.clientes c where codigo_erp = 'T0001';
set local role authenticated;
select lives_ok($i$ select public.importar_erp('[]', '[{"linha":2,"codigo_erp_cliente":"T0001","data":"01/09/2025","valor":"10"}]') $i$,
  'importa compra nova');
select is((select status from public.clientes where codigo_erp = 'T0001'), 'ativo'::public.status_cliente, 'compra nova volta o cliente para ativo');
select is((select t.status from public.tarefas t join public.clientes c on c.id = t.cliente_id where codigo_erp = 'T0001'),
  'concluida'::public.status_tarefa, 'compra nova conclui a tarefa aberta');
select ok((select t.concluida_em is not null from public.tarefas t join public.clientes c on c.id = t.cliente_id where codigo_erp = 'T0001'),
  'concluida_em preenchido');

-- compra antiga (anterior à última) não reativa
reset role;
update public.clientes set status = 'inativo' where codigo_erp = 'T0001';
set local role authenticated;
select lives_ok($i$ select public.importar_erp('[]', '[{"linha":2,"codigo_erp_cliente":"T0001","data":"01/01/2024","valor":"10"}]') $i$,
  'importa compra antiga');
select is((select status from public.clientes where codigo_erp = 'T0001'), 'inativo'::public.status_cliente,
  'compra mais antiga que a última não muda o status');

reset role;
select * from finish();
rollback;
