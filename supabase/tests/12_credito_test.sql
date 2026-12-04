-- Crédito do cliente: limite, títulos, situação, alerta na proposta, importação e prioridade na régua.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

create schema tests;
grant usage on schema tests to anon, authenticated;
create function tests.logar(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id from public.usuarios where email = p_email), 'role', 'authenticated')::text, true);
end $$;
create function tests.cli(p_codigo text) returns uuid
language sql security definer set search_path = '' as $$ select id from public.clientes where codigo_erp = p_codigo $$;
grant execute on all functions in schema tests to authenticated;

-- estes testes cobrem a escalada sem supervisor (representante → gerente regional); a com supervisor está em 13_hierarquia
update public.usuarios set supervisor_id = null where email = 'joao.exemplo@example.com';

create temp table hoje as select (now() at time zone 'America/Sao_Paulo')::date as d;
grant select on hoje to authenticated;

-- clientes de teste do vendedor joao.exemplo (Sudoeste Goiano)
insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id, limite_credito)
select 'CR-' || n, 'Crédito ' || n, u.regiao_id, u.id, case n when 4 then null when 5 then 0 else 10000 end
from public.usuarios u, generate_series(1, 6) n where u.email = 'joao.exemplo@example.com';

-- CR-1: três pagos em dia e um em aberto ainda a vencer
insert into public.titulos (cliente_id, documento, vencimento, valor, pago_em)
select tests.cli('CR-1'), 'NF-' || n, h.d - 100 * n, 1000, h.d - 100 * n - 2 from hoje h, generate_series(1, 3) n;
insert into public.titulos (cliente_id, documento, vencimento, valor)
select tests.cli('CR-1'), 'NF-ABERTO', d + 20, 4000 from hoje;
-- CR-2: em aberto acima do limite
insert into public.titulos (cliente_id, documento, vencimento, valor)
select tests.cli('CR-2'), 'NF-1', d + 30, 10500 from hoje;
-- CR-3: 95% do limite usado, com pagamento parcial
insert into public.titulos (cliente_id, documento, vencimento, valor, valor_pago)
select tests.cli('CR-3'), 'NF-1', d + 30, 10000, 500 from hoje;
-- CR-6: um título vencido há 3 dias (dentro da tolerância de 5)
insert into public.titulos (cliente_id, documento, vencimento, valor, pago_em)
select tests.cli('CR-6'), 'NF-' || n, h.d - 60 * n, 800, h.d - 60 * n from hoje h, generate_series(1, 3) n;
insert into public.titulos (cliente_id, documento, vencimento, valor)
select tests.cli('CR-6'), 'NF-ATRASO', d - 3, 800 from hoje;

select null from public.recalcular_credito();
select set_config('crm.interno', '', true); -- a função liga a flag até o fim da transação

-- ---------- cálculo ----------
select is((select usado from public.credito_de(tests.cli('CR-1'))), 4000.00, 'usado = títulos em aberto');
select is((select disponivel from public.credito_de(tests.cli('CR-1'))), 6000.00, 'disponível = limite − usado');
select is((select a_vencer from public.credito_de(tests.cli('CR-1'))), 4000.00, 'a vencer');
select is((select pagos_24m || '/' || pagos_em_dia_24m from public.credito_de(tests.cli('CR-1'))), '3/3',
  'histórico: 3 pagos, 3 em dia');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-1'), 'ok', 'CR-1 em dia');
select ok((select bom_pagador from public.clientes where codigo_erp = 'CR-1'), 'CR-1 é bom pagador');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-2'), 'estourado', 'acima do limite: estourado');
select is((select usado from public.credito_de(tests.cli('CR-3'))), 9500.00, 'pagamento parcial abate do usado');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-3'), 'atencao', '95% do limite: atenção');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-4'), 'sem_dados', 'sem limite e sem títulos');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-5'), 'atencao', 'limite zero: atenção');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-6'), 'atencao',
  'vencido dentro da tolerância: atenção');
select ok((select bom_pagador from public.clientes where codigo_erp = 'CR-6'), 'atraso dentro da tolerância não tira o bom pagador');
select is((select vencido || ' em ' || vencidos || ', ' || maior_atraso_dias || ' dias' from public.credito_de(tests.cli('CR-6'))),
  '800.00 em 1, 3 dias', 'vencidos e maior atraso');

-- passa da tolerância: inadimplente e deixa de ser bom pagador
insert into public.titulos (cliente_id, documento, vencimento, valor)
select tests.cli('CR-1'), 'NF-VENCIDO', d - 10, 500 from hoje;
select null from public.recalcular_credito();
select set_config('crm.interno', '', true); -- a função liga a flag até o fim da transação
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-1'), 'inadimplente',
  'vencido há 10 dias: inadimplente');
select ok(not (select bom_pagador from public.clientes where codigo_erp = 'CR-1'), 'inadimplente não é bom pagador');
select is((select situacao from public.credito_de(tests.cli('CR-6'), (select d + 30 from hoje))), 'inadimplente',
  'com o passar dos dias o atraso vira inadimplência');

-- ---------- acesso ----------
select tests.logar('joao.exemplo@example.com');
set local role authenticated;
select is((select count(*) from public.titulos where cliente_id = tests.cli('CR-1')), 5::bigint,
  'vendedor vê os títulos do cliente dele');
select is((select count(*) from public.credito_de(tests.cli('CR-2'))), 1::bigint, 'vendedor calcula o crédito do cliente dele');
select throws_ok($$ update public.clientes set limite_credito = 999999 where codigo_erp = 'CR-2' $$,
  '42501', null, 'vendedor não altera o limite');
select throws_ok($$ update public.clientes set situacao_credito = 'ok' where codigo_erp = 'CR-2' $$,
  '42501', null, 'ninguém altera a situação à mão');
select throws_ok($$ insert into public.titulos (cliente_id, documento, vencimento, valor)
  values (tests.cli('CR-4'), 'X', current_date, 1) $$, '42501', null, 'vendedor não lança título');
select is((select count(*) from public.titulos t join public.clientes c on c.id = t.cliente_id
           where c.vendedor_id <> auth.uid()), 0::bigint, 'vendedor não vê títulos de outra carteira');

-- ---------- proposta com crédito ruim ----------
select throws_ok($$
  insert into public.oportunidades (cliente_id, vendedor_id, titulo, etapa_id)
  values (tests.cli('CR-1'), auth.uid(), 'CR-OP1', (select id from public.etapas_funil where nome = 'Proposta')) $$,
  '23514', 'Confira a situação de crédito do cliente antes de fazer a proposta',
  'inadimplente: proposta sem conferir o crédito é recusada');
select lives_ok($$
  insert into public.oportunidades (cliente_id, vendedor_id, titulo, etapa_id, credito_conferido_em)
  values (tests.cli('CR-1'), auth.uid(), 'CR-OP1', (select id from public.etapas_funil where nome = 'Proposta'), now()) $$,
  'depois de conferir, a proposta entra');
select is((select credito_situacao from public.oportunidades where titulo = 'CR-OP1'), 'inadimplente',
  'a oportunidade guarda a situação que o vendedor viu');
select lives_ok($$
  insert into public.oportunidades (cliente_id, vendedor_id, titulo, etapa_id)
  values (tests.cli('CR-3'), auth.uid(), 'CR-OP3', (select id from public.etapas_funil where nome = 'Proposta')) $$,
  'atenção não trava a proposta');
update public.oportunidades set credito_situacao = 'ok', credito_conferido_em = null where titulo = 'CR-OP1';
select is((select credito_situacao || ' ' || (credito_conferido_em is not null) from public.oportunidades where titulo = 'CR-OP1'),
  'inadimplente true', 'o registro do crédito visto não muda');
reset role;

-- ---------- importação ----------
select tests.logar('gerencia@example.com');
set local role authenticated;
create temp table ri as select public.importar_credito(
  $$[{"linha": 2, "codigo_erp": "CR-4", "limite_credito": "25.000,00"},
     {"linha": 3, "codigo_erp": "CR-NAO", "limite_credito": "10"},
     {"linha": 4, "codigo_erp": "CR-5", "limite_credito": "muito"}]$$::jsonb,
  (select jsonb_build_array(
     jsonb_build_object('linha', 2, 'codigo_erp_cliente', 'CR-4', 'documento', 'NF-9', 'emissao', d - 40,
                        'vencimento', d - 10, 'valor', '1.200,50', 'pagamento', d - 12),
     jsonb_build_object('linha', 3, 'codigo_erp_cliente', 'CR-4', 'documento', 'NF-10', 'vencimento', d + 20,
                        'valor', 3000),
     jsonb_build_object('linha', 4, 'codigo_erp_cliente', 'CR-4', 'documento', 'NF-11', 'vencimento', d + 20,
                        'valor', 100, 'pagamento', d + 1),
     jsonb_build_object('linha', 5, 'codigo_erp_cliente', 'CR-NAO', 'documento', 'NF-1', 'vencimento', d, 'valor', 1),
     jsonb_build_object('linha', 6, 'codigo_erp_cliente', 'CR-1', 'documento', 'NF-VENCIDO', 'vencimento', d - 10,
                        'valor', 500, 'pagamento', d)) from hoje)
) as res;
reset role;
select is((select res -> 'limites_atualizados' from ri), '1'::jsonb, 'importação atualiza o limite');
select is((select limite_credito from public.clientes where codigo_erp = 'CR-4'), 25000.00, 'limite no padrão brasileiro');
select is((select (res -> 'titulos_novos')::int || '+' || (res -> 'titulos_atualizados')::int from ri), '2+1',
  'títulos novos e atualizados');
select is((select jsonb_array_length(res -> 'erros') from ri), 4, 'linhas com erro voltam no relatório');
select ok((select res -> 'erros' from ri) @> '[{"aba": "titulos", "linha": 4}]'::jsonb, 'pagamento no futuro é recusado');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-4'), 'ok', 'importação recalcula a situação');
select is((select situacao_credito from public.clientes where codigo_erp = 'CR-1'), 'ok',
  'título quitado na importação tira o cliente da inadimplência');
select tests.logar('gerencia@example.com');
set local role authenticated;
select is((select (public.importar_credito('[]'::jsonb, (select jsonb_build_array(
     jsonb_build_object('linha', 3, 'codigo_erp_cliente', 'CR-4', 'documento', 'NF-10', 'vencimento', d + 20,
                        'valor', 3000)) from hoje))) -> 'titulos_atualizados'), '0'::jsonb, 'reimportar igual não muda nada');
select tests.logar('joao.exemplo@example.com');
select throws_ok($$ select public.importar_credito('[]'::jsonb, '[]'::jsonb) $$, '42501', null, 'só a gerência importa');
reset role;

-- ---------- régua: bom pagador sumido é prioridade máxima ----------
delete from public.tarefas;
insert into public.clientes (codigo_erp, nome, regiao_id, vendedor_id)
select 'CR-' || x, 'Sumido ' || x, u.regiao_id, u.id
from public.usuarios u, unnest(array['BOM', 'RUIM']) x where u.email = 'joao.exemplo@example.com';
insert into public.compras (cliente_id, data, valor)
select tests.cli('CR-' || x), h.d - 200 - 60 * n, 5000 from hoje h, unnest(array['BOM', 'RUIM']) x, generate_series(0, 3) n;
select count(public.recalcular_cliente(tests.cli('CR-' || x))) > 0 from unnest(array['BOM', 'RUIM']) x;
insert into public.titulos (cliente_id, documento, vencimento, valor, pago_em)
select tests.cli('CR-BOM'), 'NF-' || n, h.d - 200 - 60 * n + 30, 5000, h.d - 200 - 60 * n + 28 from hoje h, generate_series(0, 3) n;
insert into public.titulos (cliente_id, documento, vencimento, valor, pago_em)
select tests.cli('CR-RUIM'), 'NF-' || n, h.d - 200 - 60 * n + 30, 5000, h.d - 200 - 60 * n + 70 from hoje h, generate_series(0, 3) n;

create temp table r1 as select public.rodar_regua((select d from hoje)) as res;
select is((select prioridade from public.tarefas where cliente_id = tests.cli('CR-BOM') and status = 'aberta'), 1::smallint,
  'bom pagador sumido: prioridade máxima');
select ok((select motivo from public.tarefas where cliente_id = tests.cli('CR-BOM') and status = 'aberta') like 'Bom pagador sumido%',
  'motivo diz que é bom pagador');
select is((select prioridade from public.tarefas where cliente_id = tests.cli('CR-RUIM') and status = 'aberta'), 2::smallint,
  'quem paga atrasado fica com prioridade normal');
select ok((select (res ->> 'tarefas_bom_pagador')::int >= 1 from r1), 'resumo da régua conta os bons pagadores');

select null from public.rodar_regua((select d + 4 from hoje));
select is((select prioridade::text || ' ' || nivel from public.tarefas where cliente_id = tests.cli('CR-BOM') and status = 'aberta'),
  '1 chefe', 'escalada para o chefe mantém a prioridade');

select * from finish();
rollback;
